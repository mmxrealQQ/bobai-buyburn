// task-alarm-regressions.mjs (2026-11-28): the two local Windows tasks. "BOBAI jobs refresh" stopped every day from
// 21.11. to 28.11. on the Plaza refresh's own output (advantage.html) and nobody saw it. Pins: the jobs refresh accepts
// what the Plaza refresh writes and still refuses anything else; a stopped run reads red in health (taskLogVerdict);
// the alarm goes to the operator's private chat only, escaped, and never throws. Offline.
import fs from 'node:fs';
import { OWN_OUTPUT } from './jobs-refresh.mjs';
import { taskLogVerdict } from './lib/health-checks.mjs';
import { tellOperator } from './lib/task-alarm.mjs';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

// what the jobs refresh lets through
ok('own: advantage.html (the Plaza refresh writes it)', OWN_OUTPUT.test('dashboard/advantage.html'));
ok('own: api-*.json and registry.html', OWN_OUTPUT.test('dashboard/api-registry.json') && OWN_OUTPUT.test('dashboard/registry.html'));
ok('foreign: other pages, the worker, nested files', !OWN_OUTPUT.test('dashboard/index.html') && !OWN_OUTPUT.test('dashboard/_worker.js') && !OWN_OUTPUT.test('dashboard/brain/advantage.html'));

// the health verdict on a task log
const now = Date.parse('2026-11-28T08:00:00Z');
const done = '[2026-11-28 06:30:02] jobs refresh started\n[2026-11-28 06:30:40] ok   job scan (7 s)\n[2026-11-28 06:31:50] done · live measured_at x\n';
const stopped = done + '[2026-11-28 07:30:02] jobs refresh started\n[2026-11-28 07:30:02] stopped before "job scan": dashboard/ holds work this chain did not write (dashboard/advantage.html) — nothing deployed\n';
ok('log: last run done 1.5 h ago -> green', taskLogVerdict(done, now).good === true);
ok('log: last run stopped -> red, with the reason', taskLogVerdict(stopped, now).good === false && /did not write/.test(taskLogVerdict(stopped, now).detail));
ok('log: done 30 h ago -> red', taskLogVerdict(done, now + 28 * 3600e3).good === false);
ok('log: FAIL live -> red', taskLogVerdict('[2026-11-28 06:30:02] jobs refresh started\n[2026-11-28 06:32:00] FAIL live measured_at a ≠ local b\n', now).good === false);
ok('log: a step FAIL then stopped -> red', taskLogVerdict('[2026-11-28 06:30:02] Plaza refresh started\n[2026-11-28 06:31:00] FAIL probe (9 s)\n[2026-11-28 06:31:00] stopped at "probe" — nothing after it ran\n', now).good === false);
ok('log: running 20 min -> green, 4 h -> red', taskLogVerdict('[2026-11-28 07:40:00] Plaza refresh started\n[2026-11-28 07:41:00] ok   scan (5 s)\n', now).good === true
  && taskLogVerdict('[2026-11-28 03:40:00] Plaza refresh started\n[2026-11-28 03:41:00] ok   scan (5 s)\n', now).good === false);
ok('log: empty or missing -> red', taskLogVerdict('', now).good === false && taskLogVerdict(null, now).good === false);
ok('log: CRLF lines read', taskLogVerdict(done.replace(/\n/g, '\r\n'), now).good === true);
// 11.12.: the jobs refresh waited three days for the Plaza refresh, which ran the same job scan each day -> green
{
  const old = '[2026-12-08 06:30:02] jobs refresh started\n[2026-12-08 06:31:43] done · live x\n';
  const wait = (d) => `[2026-12-${d} 06:30:02] jobs refresh started\n[2026-12-${d} 06:30:02] waited before "job scan": the Plaza refresh is still running (data/plaza-refresh.log) — it publishes and deploys these files itself; the next run tries again\n`;
  const jobs = old + wait('09') + wait('10') + wait('11');
  const plaza = '[2026-12-11 04:56:00] Plaza refresh started\n[2026-12-11 05:30:13] ok   job scan (7 s)\n[2026-12-11 05:45:00] done · x\n';
  const at = Date.parse('2026-12-11T06:10:00Z');
  const v = taskLogVerdict(jobs, at, plaza);
  ok('log: waited for the Plaza refresh that ran the job scan -> green, says so', v.good === true && /Plaza refresh ran the job scan/.test(v.detail));
  ok('log: waited for the Plaza refresh, but its job scan is 2 days old -> red', taskLogVerdict(jobs, at, plaza.replace(/2026-12-11/g, '2026-12-09')).good === false);
  ok('log: waited for the Plaza refresh, no Plaza log -> red as before', taskLogVerdict(jobs, at).good === false);
  // A-Z 24.12.: the PC woke late, both tasks started together; the Plaza's last scan was 26.05 h old and its new run on its way
  {
    const late = '[2026-12-23 04:00:02] Plaza refresh started\n[2026-12-23 04:32:05] ok   job scan (6 s)\n[2026-12-23 04:54:19] done · x\n[2026-12-24 05:59:34] Plaza refresh started\n[2026-12-24 06:00:05] ok   enrich (26 s)\n';
    const j = old + wait('24').replace(/06:30:02/g, '05:59:47');
    const v2 = taskLogVerdict(j, Date.parse('2026-12-24T06:35:00Z'), late);
    ok('log: waited for a Plaza refresh that is under way (its last scan over 26 h old) -> green, says so', v2.good === true && /under way/.test(v2.detail), v2.detail);
    ok('log: the Plaza refresh "under way" for four hours -> red', taskLogVerdict(j, Date.parse('2026-12-24T10:05:00Z'), late).good === false);
    ok('log: the Plaza refresh stopped and its scan is old -> red', taskLogVerdict(j, Date.parse('2026-12-24T06:35:00Z'), late + '[2026-12-24 06:10:00] stopped at "probe" — nothing after it ran\n').good === false);
  }
  ok('log: waited for a busy tree (not the Plaza) -> the Plaza scan does not count', taskLogVerdict(old + wait('11').replace(/the Plaza refresh is still running \(data\/plaza-refresh.log\)/, 'dashboard/ holds work this chain did not write (x)'), Date.parse('2026-12-11T06:10:00Z') + 40 * 3600e3, plaza).good === false);
}

// a run that ended without a word (A-Z 24.12.2026; the log of 7.12.: started, ok enrich, then the PC slept)
{
  const { brokenRun, brokenRunLine } = await import('./lib/task-alarm.mjs');
  const good = '[2026-12-06 04:00:02] Plaza refresh started\n[2026-12-06 04:54:00] done · x\n';
  const died = good + '[2026-12-07 04:33:01] Plaza refresh started\n[2026-12-07 04:33:07] ok   scan (6 s)\n[2026-12-07 04:33:33] ok   enrich (26 s)\n    wrote something\n';
  const next = Date.parse('2026-12-08T04:00:00Z');
  const b = brokenRun(died, next);
  ok('broken run: started, two steps, then nothing for a day -> named with its last step', !!b && b.started === '2026-12-07 04:33' && b.after === 'enrich' && b.last === '2026-12-07 04:33');
  ok('broken run: the line says the day, the step and that nothing ran after it', !!b && /run of 2026-12-07 04:33 UTC ended without a word after "enrich"/.test(brokenRunLine(b)));
  ok('broken run: a run that said done -> nothing', brokenRun(good, next) === null);
  ok('broken run: a run that stopped or waited said so itself -> nothing', brokenRun(died + '[2026-12-07 04:40:00] stopped at "probe" — nothing after it ran\n', next) === null && brokenRun(good + '[2026-12-07 06:30:02] jobs refresh started\n[2026-12-07 06:30:02] waited before "job scan": the Plaza refresh is still running\n', next) === null);
  ok('broken run: silent for forty minutes (the probe) -> may still be under way, nothing', brokenRun(died, Date.parse('2026-12-07T05:13:00Z')) === null);
  ok('broken run: silent for two hours -> named', !!brokenRun(died, Date.parse('2026-12-07T06:40:00Z')));
  ok('broken run: died right after its start -> named without a step', (() => { const x = brokenRun(good + '[2026-12-07 04:33:01] Plaza refresh started\n', next); return !!x && x.after === null && /right after its start/.test(brokenRunLine(x)); })());
  ok('broken run: told once — the line itself closes that run for the next reader', brokenRun(died + '[2026-12-08 04:00:01] ' + brokenRunLine(b) + '\n', next + 6 * 3600e3) === null);
  ok('broken run: an empty or missing log -> nothing', brokenRun('', next) === null && brokenRun(null, next) === null);
  const P = fs.readFileSync(new URL('./plaza-refresh.mjs', import.meta.url), 'utf8'), J = fs.readFileSync(new URL('./jobs-refresh.mjs', import.meta.url), 'utf8');
  ok('both tasks read the log for a broken run before they write "started"', P.indexOf('brokenRun(before)') > 0 && P.indexOf('brokenRun(before)') < P.indexOf("say('Plaza refresh started')") && J.indexOf('brokenRun(before)') > 0 && J.indexOf('brokenRun(before)') < J.indexOf("say('jobs refresh started')"));
}

// the alarm
{
  process.env.BROADCAST_SECRET = 'test-secret';
  let sent = null;
  const r = await tellOperator('stopped <b>x</b> & y', { fetchImpl: async (u, init) => { sent = { u, init, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ ok: true }) }; } });
  ok('alarm: to the operator only', sent && sent.body.target === 'operator' && /\/broadcast$/.test(sent.u));
  ok('alarm: HTML escaped', sent && sent.body.text === 'stopped &lt;b&gt;x&lt;/b&gt; &amp; y');
  ok('alarm: secret in the header', sent && sent.init.headers['x-broadcast-secret'] === 'test-secret');
  ok('alarm: once per text per day', sent && /^task-alarm:stopped <b>x<\/b> & y:\d{4}-\d\d-\d\d$/.test(sent.body.once));
  ok('alarm: answered', r.ok === true);
  const t = await tellOperator('x', { fetchImpl: async () => { throw new Error('network down'); } });
  ok('alarm: a failed send never throws', t.ok === false && /network down/.test(t.error));
}

console.log(`task-alarm-regressions: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
