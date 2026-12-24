// A BUNDLE CARRIES WHAT ITS FILES IMPORT (A-Z 24.12.2026). Seven of the seventeen library bundles could not run: a
// bundled script imported a file beside it that the bundle did not hold (buyback-bot.js requires ./shared/tax-owed.js;
// the agent tools' _worker.js imports sixteen files). scripts/build-library.mjs now follows every relative import.
// This reads the bundles as published (dashboard/code/<slug>.txt, the same files as the zip) and, for each script in
// them, resolves each relative import against the bundle's own file list: it must be there, or be named in the
// bundle's README as left out, or not exist in the repository at all (an import inside a comment or a string).
// Run: node scripts/library-imports-regressions.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { posix } from 'node:path';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };
const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const inRepo = (p) => { try { return statSync(new URL(p, ROOT)).isFile(); } catch { return false; } };

const builder = read('scripts/build-library.mjs');
const reSrc = builder.match(/export const IMPORT_RE = (\/.*\/g);/);
ok('the builder exports the pattern it follows', !!reSrc);
ok('the builder follows imports when it collects a bundle', /bundle\.leftOut = followImports\(files\)/.test(builder));
const IMPORT_RE = reSrc ? (0, eval)(reSrc[1]) : /$^/g;

// the pattern itself, both ways
{
  const hits = (s) => [...s.matchAll(IMPORT_RE)].map((m) => m[2]);
  ok('pattern: import … from, export … from, import(), require()', hits(`import a from './a.js';\nexport { b } from "../b.mjs";\nconst c = await import('./c.js');\nconst d = require('./shared/d');\nimport './e.js';`).join(',') === './a.js,../b.mjs,./c.js,./shared/d,./e.js');
  ok('pattern: a package or a URL is not followed', hits(`import { x } from 'viem';\nimport y from 'node:fs';\nfetch('./not-an-import');\nconst u = 'https://example.org/./x.js';`).length === 0);
}

const manifest = JSON.parse(read('dashboard/code/manifest.json'));
let scripts = 0, imports = 0;
for (const b of manifest.bundles) {
  const txt = read(`dashboard/code/${b.slug}.txt`);
  const parts = txt.split(/\n={78}\n=== FILE: (.+)\n={78}\n\n/);
  const files = new Map(); for (let i = 1; i < parts.length; i += 2) files.set(parts[i], parts[i + 1]);
  const readme = files.get(`${b.slug}/README.md`) || [...files].find(([p]) => /README\.md$/.test(p))?.[1] || '';
  const missing = [];
  for (const [path, body] of files) {
    if (!/\.(m?js|cjs)$/.test(path)) continue;
    scripts++;
    for (const m of body.matchAll(IMPORT_RE)) {
      imports++;
      const base = posix.join(posix.dirname(path), m[2].replace(/[?#].*$/, ''));   // ./scanner-chain.js?v=45 is scanner-chain.js
      const cands = [base, base + '.js', base + '.mjs', base + '.cjs', base + '/index.js'];
      if (cands.some((c) => files.has(c))) continue;
      const real = cands.find(inRepo);
      if (!real) continue;                               // names nothing in the repository: not an import that can be met
      if (real.split('/').includes('node_modules')) continue;
      if (readme.includes('`' + real + '`')) continue;   // named as left out
      missing.push(`${path} -> ${m[2]}`);
    }
  }
  ok(`${b.slug}: every relative import is in the bundle or named as left out (${files.size} files)`, missing.length === 0, missing.slice(0, 4).join('; ') + (missing.length > 4 ? ` … ${missing.length} in all` : ''));
}
ok('the bundles were read (scripts and imports found)', scripts > 100 && imports > 100, `${scripts} scripts, ${imports} imports`);

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
