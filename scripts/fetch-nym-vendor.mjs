#!/usr/bin/env node
// THE MIXNET CODE, PINNED AND CHECKED (2026-12-16). The scanner's Private read (dashboard/scanner-private.js) loads
// Nym's tunnel from our own host, never from a CDN. The tunnel is 18.5 MB of WebAssembly in one file, so it is not in
// the repo: this script fetches the two published packages from the npm registry in the exact versions named here,
// checks the registry's own sha512 of each archive and our sha256 of each file we serve, and writes three files to
// dashboard/vendor/nym-3.1.2/ (gitignored). A file that does not match is not written. The deploy refuses to build
// without the three files in exactly these hashes (scripts/deploy-dashboard.mjs imports nymVendorProblems).
//   node scripts/fetch-nym-vendor.mjs            fetch, check, write
//   node scripts/fetch-nym-vendor.mjs --check    only say whether dashboard/vendor/nym-3.1.2/ is whole (exit 1 if not)
// One line of mix-fetch's index.js is rewritten: its import of '@nymproject/mix-tunnel' becomes './mix-tunnel.js',
// because a browser has no package names. The hash of the upstream file is checked BEFORE that line changes.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto';
const ROOT = path.resolve(import.meta.dirname, '..');
export const NYM_DIR = path.join(ROOT, 'dashboard', 'vendor', 'nym-3.1.2');
const PACKAGES = [
  { tarball: 'https://registry.npmjs.org/@nymproject/mix-fetch/-/mix-fetch-3.1.2.tgz',
    sha512: 'BRAU5woM/G4YcJ3jF252LPaYLpdxxZCb5B3909Lt4LwxmJp8b0rx6e1q6aljm9s+iNdlaLpZn+TKPGm0lOlmPA==',
    files: [
      { from: 'package/dist/index.js', upstream: '3a7a5890bfa22edaa4ab75591890852f10674ab2709086415b94aba317d8b3e0', to: 'mix-fetch.js',
        rewrite: ["from '@nymproject/mix-tunnel'", "from './mix-tunnel.js'"] },
      { from: 'package/dist/request.js', upstream: 'c239f00d0f5f09fee997c6d298f51b3737a9db2fc56352e0387fe4498f5a6810', to: 'request.js' },
    ] },
  { tarball: 'https://registry.npmjs.org/@nymproject/mix-tunnel/-/mix-tunnel-0.3.7.tgz',
    sha512: 'bbB7A5h8Ckl8QLDXBmIiTRvBCw+LjZiOUMd28ZIrk/iaSyzBvC0/6rHa8XGaP12IAfByn3rq+m4KmcoMbeQ7tw==',
    files: [{ from: 'package/dist/esm/index.js', upstream: '62dbfcf3cfff6968946c8b4f49b47693298212565f12003176278fda0afaecee', to: 'mix-tunnel.js' }] },
];
// what the three files we serve must hash to (mix-fetch.js after its one line changed)
export const NYM_SERVED = {
  'mix-fetch.js': 'aa4b8406fc8ecb41c6553b72ca03c52f4919158c3788ce8191c775d0e264a399',
  'request.js': 'c239f00d0f5f09fee997c6d298f51b3737a9db2fc56352e0387fe4498f5a6810',
  'mix-tunnel.js': '62dbfcf3cfff6968946c8b4f49b47693298212565f12003176278fda0afaecee',
};
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
// a list of what is wrong with the folder; empty = whole
export function nymVendorProblems(dir = NYM_DIR) {
  const out = [];
  for (const [name, want] of Object.entries(NYM_SERVED)) {
    const f = path.join(dir, name);
    if (!fs.existsSync(f)) out.push(`vendor/nym-3.1.2/${name} is missing — run: node scripts/fetch-nym-vendor.mjs`);
    else if (sha256(fs.readFileSync(f)) !== want) out.push(`vendor/nym-3.1.2/${name} is not the pinned file (sha256 differs) — run: node scripts/fetch-nym-vendor.mjs`);
  }
  return out;
}
// the files of a .tar: 512-byte headers (name, octal size, type), each file padded to 512
function untar(buf) {
  const files = new Map();
  for (let p = 0; p + 512 <= buf.length;) {
    const h = buf.subarray(p, p + 512); if (h.every((b) => b === 0)) break;
    const str = (a, b) => { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); };
    const prefix = str(345, 500), name = (prefix ? prefix + '/' : '') + str(0, 100), size = parseInt(str(124, 136).trim() || '0', 8), type = String.fromCharCode(h[156] || 48);
    if (type === '0') files.set(name, buf.subarray(p + 512, p + 512 + size));
    p += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  if (process.argv.includes('--check')) { const p = nymVendorProblems(); console.log(p.length ? p.join('\n') : 'vendor/nym-3.1.2: three files, all pinned hashes match'); process.exit(p.length ? 1 : 0); }
  const ready = [];
  for (const pkg of PACKAGES) {
    const r = await fetch(pkg.tarball); if (!r.ok) { console.error(`STOP: ${pkg.tarball} answered HTTP ${r.status}`); process.exit(1); }
    const tgz = Buffer.from(await r.arrayBuffer());
    if (crypto.createHash('sha512').update(tgz).digest('base64') !== pkg.sha512) { console.error(`STOP: ${pkg.tarball} is not the archive the registry published under this version (sha512 differs)`); process.exit(1); }
    const files = untar(zlib.gunzipSync(tgz));
    for (const f of pkg.files) {
      let body = files.get(f.from); if (!body) { console.error(`STOP: ${f.from} is not in ${pkg.tarball}`); process.exit(1); }
      if (sha256(body) !== f.upstream) { console.error(`STOP: ${f.from} is not the pinned upstream file`); process.exit(1); }
      if (f.rewrite) { const s = body.toString('utf8'); if (s.split(f.rewrite[0]).length !== 2) { console.error(`STOP: ${f.from} does not hold the import line exactly once`); process.exit(1); } body = Buffer.from(s.replace(f.rewrite[0], () => f.rewrite[1])); }
      if (sha256(body) !== NYM_SERVED[f.to]) { console.error(`STOP: ${f.to} does not hash to the pinned served file`); process.exit(1); }
      ready.push([f.to, body]);
    }
  }
  fs.mkdirSync(NYM_DIR, { recursive: true });
  for (const [name, body] of ready) { fs.writeFileSync(path.join(NYM_DIR, name), body); console.log(`wrote dashboard/vendor/nym-3.1.2/${name} (${body.length.toLocaleString('en-US')} B)`); }
  console.log('all archives and files match their pinned hashes');
}
