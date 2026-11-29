// Files a skill folder does not own, pulled from the site's own source (build-skill.mjs packs them into the tarball,
// and since 2026-11-29 also writes them into skills/<name>/ so an install straight from GitHub runs: skills.sh, the
// crawler directories and every catalog pinning skills/bsc-pool-depth got scripts that died on ERR_MODULE_NOT_FOUND).
// The copy in skills/ is generated, never edited: skill-repo-runnable-regressions.mjs fails when it drifts from the
// source here.
import fs from 'node:fs';
import path from 'node:path';

// Both layers are pulled: scanner-scan.js decides what to measure, and scanner-chain.js does the arithmetic.
export const PULLED = {
  'dashboard/scanner-chain.js': 'scripts/scanner-chain.mjs',
  'dashboard/scanner-scan.js': 'scripts/scanner-scan.mjs',
  'dashboard/tier-scan.js': 'scripts/tier-scan.mjs',
  'dashboard/range-scan.js': 'scripts/range-scan.mjs',
  'dashboard/swap-route.js': 'scripts/swap-route.mjs',
  // Not 'preflight.mjs': that name is the CLI's, as scan.mjs sits on
  // scanner-scan.mjs and route.mjs on swap-route.mjs.
  'dashboard/preflight.js': 'scripts/token-preflight.mjs',
};

export const PULLED_FOR = { 'bsc-pool-depth': PULLED };

// Renamed on the way in, and the imports renamed with them. The site serves these as .js; a bare .js inside a folder
// with no package.json is CommonJS to Node, so the skill needs .mjs or `import` throws on the installer's machine and
// not on ours. Rewriting the specifier is the other half of that rename.
export function pulledSource(root, name, from) {
  let src = fs.readFileSync(path.join(root, from), 'utf8');
  for (const other of Object.values(PULLED_FOR[name] || {})) {
    const base = path.basename(other, '.mjs');
    src = src.split("'./" + base + ".js'").join("'./" + base + ".mjs'");
  }
  return src;
}
