#!/usr/bin/env node
// THE ROUTING REPORT, MEASURED EVERY DAY (2026-12-17). Private read on /scanner sends the page's reads through the Nym
// mixnet; the report that says so was one run on one day. This runs the browser check against the live page
// (scripts/private-read-check.mjs: a real Chrome, a real tunnel, a whole scan, Chrome's own network log, and two
// bypasses tried on purpose) and writes what it measured to dashboard/api-private-read.json, which the scanner shows
// under the switch and anyone can read at https://brainonbnb.com/api-private-read.json:
//   latest      the run of today, passed or not: a day the mixnet does not route is a result, and is shown as one
//   last_good   the newest run in which everything passed (the figures a reader can rely on)
//   history     one line a day, the last 30 days
// A step of scripts/plaza-refresh.mjs (optional: it never stops the chain), before its publish and deploy. By hand:
//   node scripts/private-read-daily.mjs            run the check, write the file (then deploy the site)
//   node scripts/private-read-daily.mjs --from=<file>   take a run already measured (--json= of the check) instead
// It never throws and always exits 0: the file keeps its last state when the check itself could not run.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(import.meta.dirname, '..');
export const OUT = path.join(ROOT, 'dashboard', 'api-private-read.json');
const KEEP_DAYS = 30;

// one run, as the public file carries it: figures only, nothing of the machine that measured
export function runOf(j) {
  if (!j || !j.measured_at) return null;
  const base = { measured_at: j.measured_at, ok: j.ok === true, connected: j.connected === true };
  if (!base.connected) return { ...base, said_after_s: j.said_after_s ?? null, tunnels: j.tunnels ?? null, why: j.why || null, line: j.line || null, failed_checks: (j.failed_checks || []).slice(0, 6) };
  return { ...base, connect_s: j.connect_ms != null ? +(j.connect_ms / 1000).toFixed(1) : null, tunnels: j.tunnels ?? null, exit: j.exit ? { ip: j.exit.ip, loc: j.exit.loc } : null,
    private_scan_s: j.private_scan_s ?? null, direct_scan_s: j.direct_scan_s ?? null, reads: j.reads ?? null, failed: j.failed ?? null, left_out: j.left_out || [],
    hosts: (j.hosts || []).map((h) => ({ host: h.host, route: h.route, reads: h.reads, failed: h.failed, median_ms: h.median_ms, direct_median_ms: h.direct_median_ms })),
    direct_requests_to_routed_hosts: j.direct_requests_to_routed_hosts ?? null, echo_asked_directly: j.echo_asked_directly ?? null, page_loads_to_connect: j.page_loads_to_connect ?? null,
    bypass_test: j.bypass_test || null, second_witness: j.second_witness || null, failed_checks: (j.failed_checks || []).slice(0, 6) };
}
const dayLine = (r) => ({ day: r.measured_at.slice(0, 10), ok: r.ok, connected: r.connected, connect_s: r.connect_s ?? null, private_scan_s: r.private_scan_s ?? null, reads: r.reads ?? null,
  failed: r.failed ?? null, direct: r.direct_requests_to_routed_hosts ?? null, why: r.connected ? null : (r.why || 'other') });
// the file after a run: today's line replaces an earlier one of the same day, a run that passed becomes last_good,
// one that did not leaves last_good as it was
export function merge(prev, run) {
  const p = prev && typeof prev === 'object' ? prev : {};
  if (!run) return p.latest ? p : null;
  const history = [...(Array.isArray(p.history) ? p.history : []).filter((h) => h && h.day !== run.measured_at.slice(0, 10)), dayLine(run)]
    .sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-KEEP_DAYS);
  return {
    what_this_is: 'Private read on https://brainonbnb.com/scanner: what one real run of the page measured, every day. A scan of CAKE in headless Chrome with the switch on, through the Nym mixnet, watched from outside the page.',
    how: 'scripts/private-read-check.mjs (in the public source). direct_requests_to_routed_hosts is read from the browser\'s own network log; bypass_test are two direct requests tried on purpose, one the page must stop and one sent around its guard that the log must show.',
    page: 'https://brainonbnb.com/scanner',
    latest: run,
    last_good: run.ok ? run : (p.last_good || null),
    history,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const from = (process.argv.find((a) => a.startsWith('--from=')) || '').slice(7);
  const tmp = from || path.join(os.tmpdir(), `private-read-run-${process.pid}.json`);
  if (!from) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'private-read-check.mjs'), 'https://brainonbnb.com', '--json=' + tmp, '--report'], { cwd: ROOT, encoding: 'utf8', timeout: 15 * 60e3, maxBuffer: 16 * 1024 * 1024 });
    const tail = `${r.stdout || ''}`.trim().split('\n').slice(-2).join(' | ');
    console.log('the check: ' + (tail || 'no output') + (r.error ? ' · ' + r.error.message : ''));
    // A RED RUN KEEPS ITS LINES (2026-12-25): three of eight days the run connected and the scan then stood still (21.,
    // 24., 25.12.), a run alone half an hour later passed each time, and only the last two lines of the red run were
    // kept, so which read stood still could not be read afterwards. The whole output of the newest red run stays in
    // data/private-read-red.log (a .log file: not in git, not in the public copy); a run that passes leaves it alone.
    // EVERY RED RUN STAYS, NOT THE NEWEST ALONE (2026-12-26): the file was written anew each time, so the red run of
    // that day (the ages missing, the scan whole) took the place of whatever a run with a standing scan would have
    // left, and the two kinds of red could not be laid side by side. Appended now, each run under its own line; the
    // file is cut from the front at a run's first line once it passes 400,000 characters.
    if (!/all PASS\s*$/.test(`${r.stdout || ''}`.trim())) {
      try {
        const file = path.join(ROOT, 'data', 'private-read-red.log'), MARK = '\n=== red run ';
        let all = ''; try { all = fs.readFileSync(file, 'utf8'); } catch { all = ''; }
        if (all && !all.includes(MARK.trim())) all = `${MARK.trim()} (kept from before 26 Dec 2026)\n${all}`;   // the one run the file held until then
        all += `${MARK}${new Date().toISOString()}${r.error ? ' · ' + r.error.message : ''}\n${r.stdout || ''}${r.stderr ? '\n--- stderr\n' + r.stderr : ''}\n`;
        while (all.length > 400000 && all.indexOf(MARK, 1) > 0) all = all.slice(all.indexOf(MARK, 1));
        fs.writeFileSync(file, all);
      } catch { /* the report matters more than its log */ }
    }
  }
  let j = null; try { j = JSON.parse(fs.readFileSync(tmp, 'utf8')); } catch { j = null; }
  if (!from) { try { fs.rmSync(tmp, { force: true }); } catch { /* a temp file */ } }
  let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { prev = null; }
  const next = merge(prev, runOf(j));
  if (!j) console.log('private read report: the check wrote no data; the file stays as it was' + (prev ? '' : ' (there is none yet)'));
  else {
    fs.writeFileSync(OUT, JSON.stringify(next));
    const l = next.latest;
    console.log(`private read report: ${l.ok ? 'all passed' : l.connected ? 'connected, ' + l.failed_checks.length + ' check(s) failed' : 'no route (' + (l.why || 'other') + ')'}` +
      (l.connected ? ` · connect ${l.connect_s} s · private scan ${l.private_scan_s} s · ${l.reads} reads, ${l.failed} failed · direct to routed hosts ${l.direct_requests_to_routed_hosts}` : '') + ` · ${next.history.length} day(s) kept`);
  }
  process.exit(0);
}
