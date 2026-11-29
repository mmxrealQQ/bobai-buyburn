#!/usr/bin/env node
// A skill installed straight from GitHub runs (2026-11-29). skills/bsc-pool-depth/scripts held only the thin CLIs;
// the six files they import were added to the tarball at build time and nowhere else, so skills.sh, the crawler
// directories and every catalog pinning the repo path installed scripts that died on ERR_MODULE_NOT_FOUND.
//
// Pins: every pulled file is in skills/<name>/, equal to what build-skill.mjs makes of its source (so it cannot
// drift), and every CLI in the folder starts without a missing module.
//
//   node scripts/skill-repo-runnable-regressions.mjs      (self-tests.mjs runs it as it is)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PULLED_FOR, pulledSource } from './lib/skill-pulled.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

for (const [name, pulled] of Object.entries(PULLED_FOR)) {
  for (const [from, to] of Object.entries(pulled)) {
    const at = path.join(ROOT, 'skills', name, to);
    const have = fs.existsSync(at) ? fs.readFileSync(at, 'utf8') : null;
    ok(`${name}/${to} is in the repo`, have != null);
    if (have != null) ok(`${name}/${to} equals ${from} (run node scripts/build-skill.mjs)`, have === pulledSource(ROOT, name, from));
  }
  const dir = path.join(ROOT, 'skills', name, 'scripts');
  const own = new Set(Object.values(pulled).map((t) => path.basename(t)));
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !own.has(f))) {
    // no argument: each CLI prints its usage and exits 2, before any network
    const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8', timeout: 30000 });
    const err = (r.stderr || '') + (r.stdout || '');
    ok(`${name}/scripts/${f} starts (no missing module)`, !/ERR_MODULE_NOT_FOUND|Cannot find module/.test(err), err.split('\n').find((l) => /ERR_|Cannot find/.test(l)) || '');
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nskill-repo-runnable-regressions: all pass');
process.exit(fails ? 1 : 0);
