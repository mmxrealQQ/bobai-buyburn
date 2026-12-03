// THE JOBS REFRESH WAITS FOR A RUNNING PLAZA REFRESH (3.12.2026, a TG alarm "Jobs refresh stopped at publishing"): the
// Plaza refresh ran 05:08-07:xx UTC, the jobs refresh started 06:32 and published between the Plaza's census and its
// list. FAIL on the code before 3.12. (no plazaRunning, so the import throws).
//   node scripts/jobs-plaza-overlap-regressions.mjs
import { plazaRunning as run } from './jobs-refresh.mjs';
const now = Date.parse('2026-12-03T06:32:00Z');
const started = '[2026-12-03 05:08:00] Plaza refresh started\n[2026-12-03 05:09:24] ok   enrich (76 s)\n    2094 read\n';
const done = '[2026-12-02 04:00:00] Plaza refresh started\n[2026-12-02 04:40:00] done · Measured …\n';
const stopped = '[2026-12-03 05:08:00] Plaza refresh started\n[2026-12-03 05:09:00] stopped before "scan": x\n';
const waited = '[2026-12-03 05:08:00] Plaza refresh started\n[2026-12-03 05:09:00] waited before "deploy site": x\n';
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
c(run(done + started, now) === true, 'a Plaza run started 84 min ago without an end: running, the jobs refresh waits');
c(run(done, now) === false, 'the last Plaza run is done: the jobs refresh goes on');
c(run(stopped, now) === false, 'a stopped Plaza run blocks nothing');
c(run(waited, now) === false, 'a waited Plaza run blocks nothing');
c(run(started, now + 7 * 3600e3) === false, 'a start older than 6 h (a crashed run) blocks no longer');
c(run('', now) === false && run(null, now) === false, 'no log: not running');
process.exitCode = bad ? 1 : 0;
