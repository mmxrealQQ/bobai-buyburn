// "READ 3.0 DAYS AGO" UNDER A CHAIN THAT READ EVERY MORNING (17.12.2026): api-agent-jobs.json's measured_at was the
// scan state's updatedAt, which moves only when a new job id appears. 14.-16.12. the kernel had no new job, the Plaza
// refresh read the escrow on all three days, and the health check went red with "the daily task did not run".
// FAIL on the code before 17.12. (no jobsMeasuredAt, so the import throws).
//   node scripts/jobs-measured-at-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
import { jobsMeasuredAt as at } from './lib/job-aggregate.mjs';
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
// the state as it stood on 16.12. (git HEAD of that day)
const quiet = { cursor: 57299, jobCounter: 57298, updatedAt: '2026-12-14T05:44:41.986Z', finishedAt: '2026-12-16T06:35:27.583Z', counterIsStale: false };
c(at(quiet) === '2026-12-16T06:35:27.583Z', 'three days without a new job: the reading is the last finished run, not the last new job');
c(at({ ...quiet, counterIsStale: true }) === '2026-12-14T05:44:41.986Z', 'a run that could not read the live counter is no new reading: the older time stays');
c(at({ updatedAt: '2026-08-25T10:00:00.000Z' }) === '2026-08-25T10:00:00.000Z', 'a scan that never finished: the time its cursor last moved');
c(at({}) === null && at(null) === null, 'no state: no time (the health check then says not readable)');
const src = fs.readFileSync(path.join(import.meta.dirname, 'agent-jobs-export.mjs'), 'utf8');
c(/measured_at: jobsMeasuredAt\(/.test(src) && !/measured_at:[^\n]*\)\.updatedAt/.test(src), 'agent-jobs-export writes measured_at through jobsMeasuredAt');
process.exitCode = bad ? 1 : 0;
