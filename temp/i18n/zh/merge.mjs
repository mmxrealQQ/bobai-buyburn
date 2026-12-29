// Chinese A-Z: the translated batches (out/batch-NN-*.json, keyed by the id of in/batch-NN.json) put together into the
// dictionary dashboard/i18n/zh.json of the folder given (default: the worktree).   node merge.mjs [repo folder]
// A batch that does not pass check.mjs is left out whole and named; names the Arabic kept as they are stay here too.
// An entry of zh-fixes.json ({ "<English key>": "<Chinese>" }) wins over a batch (corrections after reading the pages).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const D = 'D:/ai/fourmeme/temp/i18n/zh/', REPO = (process.argv[2] || 'D:/ai/fourmeme/temp/wt-zh').replace(/\/$/, '');
const OUT = REPO + '/dashboard/i18n/zh.json';
const t = {}; let left = 0;
for (const k of JSON.parse(fs.readFileSync(D + 'kept-names.json', 'utf8'))) t[k] = k;
for (const { name } of JSON.parse(fs.readFileSync(D + 'batches.json', 'utf8'))) {
  try { execFileSync('node', [D + 'check.mjs', name], { stdio: 'pipe' }); } catch (e) { console.log(`batch ${name}: NOT merged — ${String(e.stdout || '').trim().split('\n').pop()}`); left++; continue; }
  const src = JSON.parse(fs.readFileSync(`${D}in/batch-${name}.json`, 'utf8')), out = {};
  for (const f of fs.readdirSync(D + 'out').filter((x) => x.startsWith(`batch-${name}`) && x.endsWith('.json'))) Object.assign(out, JSON.parse(fs.readFileSync(D + 'out/' + f, 'utf8')));
  for (const { i, en } of src) t[en] = out[String(i)];
}
let fixed = 0;
if (fs.existsSync(D + 'zh-fixes.json')) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(D + 'zh-fixes.json', 'utf8')))) {
  const ph = (s) => (s.match(/\{\d+\}/g) || []).sort().join(',');
  if (ph(k) !== ph(v)) { console.log(`fix REFUSED (placeholders): ${k.slice(0, 70)}`); continue; }
  if (t[k] !== v) { t[k] = v; fixed++; }
}
const before = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { v: '0', t: {} };
const changed = JSON.stringify(before.t) !== JSON.stringify(t);
const v = String(Number(before.v || 0) + (changed ? 1 : 0));
fs.writeFileSync(OUT, JSON.stringify({ v, t }) + '\n');
console.log(`zh.json v${v}: ${Object.keys(t).length} entries (${fixed} from zh-fixes.json), ${left} batch(es) left out, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
