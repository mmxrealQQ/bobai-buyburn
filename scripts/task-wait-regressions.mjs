// A BUSY TREE IS NO ALARM (operator 2.12.2026): a local task that only waited for work in progress stays green up to
// two days; a real stop stays red. FAIL on the code before 2.12. (it knew no 'waited' run).
//   node scripts/task-wait-regressions.mjs
import { taskLogVerdict as v } from './lib/health-checks.mjs';
const now = Date.parse('2026-12-02T14:00:00Z');
const done = '[2026-12-02 02:00:00] Plaza refresh started\n[2026-12-02 03:00:00] done\n';
const wt = '[2026-12-02 08:00:00] Plaza refresh started\n[2026-12-02 08:01:00] waited before "deploy site": x\n';
const st = '[2026-12-02 13:00:00] Plaza refresh started\n[2026-12-02 13:01:00] stopped before "deploy site": FAIL\n';
const old = '[2026-11-30 02:00:00] Plaza refresh started\n[2026-11-30 03:00:00] done\n';
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
c(v(done, now).good, 'done today is green');
c(v(done + wt, now).good, 'a waited run after a done run is green');
c(!v(done + st, now).good, 'a real stop is still red');
c(!v(old + wt + wt, now + 86400e3).good, 'busy for more than two days is red');
c(v(done + wt + wt, now).good, 'two waited runs after a fresh done are green');
process.exitCode = bad ? 1 : 0;
