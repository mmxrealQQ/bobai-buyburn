#!/usr/bin/env node
// THE DAILY ROUTING REPORT, held offline (2026-12-17): scripts/private-read-daily.mjs turns one run of the browser check
// into dashboard/api-private-read.json. What must never slip: a day without a route is kept as a result and does not
// wipe the last good figures; one line a day, thirty days; nothing of the measuring machine in the public file; the
// Plaza chain runs it as a step that cannot stop the chain, before its publish; the check tries its two bypasses.
import fs from 'node:fs'; import path from 'node:path';
import { runOf, merge } from './private-read-daily.mjs';
const ROOT = path.resolve(import.meta.dirname, '..');
let pass = 0, fail = 0; const is = (what, ok, more = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (more && !ok ? ' — ' + more : '')); ok ? pass++ : fail++; };
const good = (day, extra = {}) => ({ measured_at: day + 'T05:40:00.000Z', base: 'https://brainonbnb.com', page: '/scanner', ok: true, connected: true, failed_checks: [], connect_ms: 13600, exit: { ip: '152.53.84.57', loc: 'DE' }, tunnels: 1,
  private_scan_s: 82, direct_scan_s: 5, reads: 67, failed: 0, left_out: ['the quick first card'], hosts: [{ host: 'bsc.publicnode.com', route: 'mixnet', reads: 50, failed: 0, median_ms: 900, direct_median_ms: 40 }],
  direct_requests_to_routed_hosts: 0, echo_asked_directly: 1, page_loads_to_connect: 0, bypass_test: { xhr_to_rpc_node: 'stopped', beacon_around_the_guard_seen_by_detector: 1 }, ...extra });
const down = (day) => ({ measured_at: day + 'T05:40:00.000Z', base: 'https://brainonbnb.com', page: '/scanner', ok: false, connected: false, failed_checks: ['the route is proven: the far side saw another address'], state: 'failed', said_after_s: 91, tunnels: 2, why: 'noexit', error: 'no exit answered in time', line: 'Not private: no exit of the mixnet answered in time. Nothing was sent directly. Switch off to read directly.' });

const a = merge(null, runOf(good('2026-12-17')));
is('1 a first run that passed is the latest, the last good one and one line of history', a.latest.ok && a.last_good.measured_at === a.latest.measured_at && a.history.length === 1 && a.history[0].day === '2026-12-17' && a.history[0].ok === true && a.latest.connect_s === 13.6 && a.latest.hosts.length === 1);
const b = merge(a, runOf(down('2026-12-18')));
is('2 a day without a route is kept as a result, with its reason, and the last good figures stay', b.latest.connected === false && b.latest.why === 'noexit' && b.latest.said_after_s === 91 && b.last_good.measured_at.startsWith('2026-12-17') && b.history.length === 2 && b.history[1].ok === false && b.history[1].why === 'noexit' && b.history[1].private_scan_s === null);
const c = merge(b, runOf(good('2026-12-18', { private_scan_s: 95 })));
is('3 a second run on the same day replaces that day\'s line: one line a day', c.history.length === 2 && c.history[1].ok === true && c.history[1].private_scan_s === 95 && c.last_good.private_scan_s === 95);
let d = null; for (let i = 1; i <= 40; i++) d = merge(d, runOf(good('2027-01-' + String(i > 31 ? 31 : i).padStart(2, '0') + (i > 31 ? '' : ''), {})));
let e = null; for (let i = 0; i < 40; i++) { const day = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10); e = merge(e, runOf(good(day))); }
is('4 thirty days are kept, the newest last', e.history.length === 30 && e.history[29].day === '2026-12-10' && e.history[0].day === '2026-11-11');
const f = merge(c, null);
is('5 a check that wrote no data changes nothing', f === c && merge(null, null) === null);
const half = merge(c, runOf(good('2026-12-19', { ok: false, failed_checks: ['at 390 px the row fits and the page does not scroll sideways'] })));
is('6 a run that connected but failed a check is the latest, said as not passed, and is no last good', half.latest.ok === false && half.latest.connected === true && half.latest.failed_checks.length === 1 && half.last_good.measured_at.startsWith('2026-12-18') && half.history.at(-1).ok === false && half.history.at(-1).why === null);
const pub = JSON.stringify(merge(null, runOf({ ...good('2026-12-17'), base: 'http://127.0.0.1:9', secret: 'x', error: 'C:\\Users\\someone' })));
is('7 the public file carries figures only: no base address of the run, no field it was not given a place for', !/127\.0\.0\.1|secret|Users/.test(pub) && /"page":"https:\/\/brainonbnb\.com\/scanner"/.test(pub));
is('7b a run without a time is no run', runOf({}) === null && runOf(null) === null);

// THE CHAIN AND THE CHECK
const chain = fs.readFileSync(path.join(ROOT, 'scripts', 'plaza-refresh.mjs'), 'utf8');
const iStep = chain.indexOf("['private read report', 'node', ['scripts/private-read-daily.mjs'], { optional: true }]"), iPub = chain.indexOf("['publish', 'node'"), iDeploy = chain.indexOf("['deploy site', 'node'");
is('8 the Plaza chain runs the report as a step that cannot stop it, before its publish and its deploy', iStep > 0 && iStep < iPub && iPub < iDeploy, JSON.stringify({ iStep, iPub, iDeploy }));
const OWN = String.raw`const OWN_OUTPUT = /^dashboard\/(api-[a-z0-9-]+\.json|registry\.html|advantage\.html)$/;`;
const jobs = fs.readFileSync(path.join(ROOT, 'scripts', 'jobs-refresh.mjs'), 'utf8');
is('8b the file is one of the files both daily chains may leave changed (api-*.json)', chain.includes(OWN) && jobs.includes('export ' + OWN) && /^dashboard\/(api-[a-z0-9-]+\.json|registry\.html|advantage\.html)$/.test('dashboard/api-private-read.json'));
const check = fs.readFileSync(path.join(ROOT, 'scripts', 'private-read-check.mjs'), 'utf8');
is('9 the check tries two bypasses on purpose: one the page must stop, one around the guard that the network log must show', /x\.open\('POST', 'https:\/\/bsc\.publicnode\.com\/\?\$\{MARK\}'\)/.test(check) && /navigator\.sendBeacon\('https:\/\/bsc\.publicnode\.com\/\?\$\{MARK\}', ''\)/.test(check) && /caught\.length === 1/.test(check) && /xhr === 'stopped'/.test(check));
is('9b … and writes its data whether the run passed or not', /if \(JSON_OUT\) \{ J\.ok = fails === 0;/.test(check) && /Object\.assign\(J, \{ connected: false/.test(check) && /Object\.assign\(J, \{ connected: true/.test(check));

// THE PAGE
const mod = fs.readFileSync(path.join(ROOT, 'dashboard', 'scanner-private.js'), 'utf8');
is('10 the scanner shows the report under the switch, loads it from this site\'s own file directly, and only when it is opened', /<details class="prd-rep" id="prd-day"><summary>Measured every day<\/summary>/.test(mod) && /if \(!day\.open \|\| asked\) return; asked = true;\s*direct\('\/api-private-read\.json'/.test(mod) && !/through\('\/api-private-read/.test(mod));
is('10b it shows the last GOOD run\'s figures and says so when the latest run found no route', /const l = d && d\.latest, g = d && d\.last_good/.test(mod) && /if \(!l\.connected\) h \+= /.test(mod) && /The last run found no route through the mixnet\. The page said so and sent nothing directly\./.test(mod));
{ const live = fs.existsSync(path.join(ROOT, 'dashboard', 'api-private-read.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard', 'api-private-read.json'), 'utf8')) : null;
  is('11 the file in the site is whole: a latest run, a history of at most thirty days, the newest last', !!live && !!live.latest && Array.isArray(live.history) && live.history.length >= 1 && live.history.length <= 30 && live.history.at(-1).day === live.latest.measured_at.slice(0, 10) && live.page === 'https://brainonbnb.com/scanner', live ? live.history.length + ' day(s)' : 'the file is not there'); }

console.log(`\nprivate-read-daily-regressions: ${fail ? fail + ' FAIL' : 'all ' + pass + ' pass'}`);
process.exit(fail ? 1 : 0);
