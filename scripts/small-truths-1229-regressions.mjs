#!/usr/bin/env node
// Three statements that were no longer true on 29 Dec 2026, held to what is true now. Offline.
//   node scripts/small-truths-1229-regressions.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadJobs } from './lib/job-aggregate.mjs';
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, got = '') => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}${got !== '' ? `  → ${String(got).slice(0, 240)}` : ''}`); } };

// 1. a job is counted once, by its last line
const tmp = path.join(os.tmpdir(), `jobs-once-${process.pid}.jsonl`);
fs.writeFileSync(tmp, [{ id: 1, status: 'SUBMITTED' }, { id: 2, status: 'COMPLETED' }, { id: 1, status: 'COMPLETED' }].map((j) => JSON.stringify(j)).join('\n') + '\n\n');
const jobs = [...loadJobs(tmp).values()]; fs.unlinkSync(tmp);
ok('a job appended twice is one job, with its last status', jobs.length === 2 && jobs.find((j) => j.id === 1).status === 'COMPLETED', JSON.stringify(jobs));
const ex = read('scripts/agent-jobs-export.mjs');
ok('the per-agent export reads the jobs through that reader, not line by line', ex.includes('const allJobs = [...loadJobs(JOBS).values()];') && !/readFileSync\(JOBS, 'utf8'\)\.split/.test(ex));

// 2. the second-opinion box on /defi says the pause when the record says it
for (const f of ['dashboard/app.js', 'temp/newpage/lab/app.js']) {
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  const a = read(f);
  ok(`${f}: paused is read from the record`, a.includes('const paused = !!(j && j.paused);'));
  ok(`${f}: paused shows the past tense and the date, not "hires another agent"`, a.includes("(paused ? '<p class=\"agt-note\"><b>Paused since Dec 2, 2026:</b> no outside agent is hired or paid any more.") && a.includes("(paused ? '' : '<p class=\"agt-note\">Every morning and right before every re-set the agent <b>hires another agent</b>"));
}
const ar = JSON.parse(read('dashboard/i18n/ar.json')).t;
ok('the three new sentences have their Arabic', !!ar['A second opinion before money moved'] && !!ar['Paused since Dec {0} {1}:'] && Object.keys(ar).some((k) => k.startsWith('no outside agent is hired or paid any more. Until then')));
ok('every page that loads app.js asks for the new copy', ['archive', 'defi', 'index', 'token', 'brain/index'].every((p) => /app\.js\?v=163/.test(read(`dashboard/${p}.html`))));

// 3. the title of /pop promises no prize
const pop = read('dashboard/pop.html');
ok('/pop: no prize pool in the title; the page says the season is over', !/<title>[^<]*prize/i.test(pop) && /Season 1 is over/.test(pop), (pop.match(/<title>[^<]*<\/title>/) || [])[0]);

console.log(`\nsmall-truths-1229 regressions: ${pass} pass, ${fail} FAIL`);
process.exitCode = fail ? 1 : 0;
