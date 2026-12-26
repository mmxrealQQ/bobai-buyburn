#!/usr/bin/env node
// THE BRAIN PLAZA, KEPT CURRENT BY ITSELF (2026-10-24, operator: "ist das ganze Ecosystem aktuell mit den Zahlen? Brain
// Plaza usw." — the page still said "Measured 2026-10-13": the full pipeline only ran by hand; then "ja, beide Punkte
// machen"). One command for the whole chain in erc8004-publish.mjs's header, in its order, stopping at the first step
// that fails (a half-run must never deploy): scan (resumes, only new ids) → enrich → probe → a2a-confirm → publish →
// deploy site + worker → hire-confirm → publish → deploy site → census-sync → the Plaza page check live. Every step's
// tail and the result go to data/plaza-refresh.log. Run weekly by the Windows task "BOBAI Plaza refresh"
// (scripts/plaza-refresh-task.cmd); by hand: node scripts/plaza-refresh.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tellOperator, brokenRun, brokenRunLine } from './lib/task-alarm.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const LOG = path.join(ROOT, 'data', 'plaza-refresh.log');
const say = (t) => { const l = `[${new Date().toISOString().slice(0, 19).replace('T', ' ')}] ${t}`; console.log(l); fs.appendFileSync(LOG, l + '\n'); };
const STEPS = [
  ['scan', 'node', ['scripts/erc8004-scan.mjs', '--dir', 'erc8004-v2']],
  ['enrich', 'node', ['scripts/erc8004-enrich.mjs', '--dir', 'erc8004-v2']],
  ['probe', 'node', ['scripts/erc8004-probe.mjs', '--dir', 'erc8004-v2']],
  ['a2a-confirm', 'node', ['scripts/erc8004-a2a-confirm.mjs', '--dir', 'erc8004-v2']],
  // the jobs too (2026-10-30): the page said 'jobs 28 Oct' beside fresh quotes, and four of our agents' charts stood empty
  ['job scan', 'node', ['scripts/erc8183-job-scan.mjs']],
  ['agent jobs', 'node', ['scripts/agent-jobs-export.mjs']],
  // /advantage too (2026-11-19: a Build the Era page still "measured 2026-11-02" with the ended sale price); it keeps
  // the old report when a run is not whole and never stops the chain for that
  ['advantage', 'node', ['scripts/advantage-refresh.mjs']],
  // the ReputationRegistry too (2026-11-19: /api-reputation.json was 25 days old — it only ever ran by hand). Optional: a
  // failed read keeps the last full file (the scan refuses a narrow run itself) and the chain goes on
  ['reputation', 'node', ['scripts/erc8004-reputation-scan.mjs', '--all'], { optional: true }],
  // The scanner's token pages too (2026-12-26, operator: "ja bau den täglichen lauf ein"): the list behind
  // /scanner/<address> (dashboard/api-token-index.json) is measured once a day from the newest pairs of the factory
  // (30,000, about two days; what was found before is kept in data/token-index/state.json and measured again).
  // Optional: a run that fails, or keeps nothing, leaves the file as it was, and a record older than three days leaves
  // the index by itself (shared/token-index.js), so a list nobody renews empties instead of going stale.
  ['token pages', 'node', ['scripts/token-index.mjs', '--write', '--pairs=30000'], { optional: true }],
  // Private read's routing report too (2026-12-17): one real run of the scanner through the Nym mixnet a day, written
  // to dashboard/api-private-read.json, which the scanner shows under its switch. Optional: a day the mixnet does not
  // route is written as that (the script itself never fails); a check that could not run leaves the file as it was
  ['private read report', 'node', ['scripts/private-read-daily.mjs'], { optional: true }],
  ['publish', 'node', ['scripts/erc8004-publish.mjs', '--dir', 'erc8004-v2']],
  // the source mirror too (2026-12-12, operator: "ja"): git clone https://brainonbnb.com/source.git stood at 6 Dec on
  // 11 Dec — it only ever ran by hand. Built and packed before the deploy that ships it. Optional: a refused build
  // (its two gates) keeps the mirror that was there, publish-source then refuses the stale tree itself, and the
  // operator is told, because the live clone check below compares the clone with this same local mirror and would pass
  ['source mirror', 'node', ['scripts/build-mirror.mjs'], { optional: true, tell: true }],
  ['source publish', 'node', ['scripts/publish-source.mjs'], { optional: true }],
  ['deploy site', 'node', ['scripts/deploy-dashboard.mjs']],
  // the day's token pages said to IndexNow (2026-12-26): Bing, Yandex and the others knew them from the sitemap alone.
  // After the deploy that ships the list; it reads the list from the LIVE site. Optional: an engine that does not
  // answer changes nothing on the site
  ['token pages announced', 'node', ['scripts/indexnow-ping.mjs', '--tokens', '--confirm'], { optional: true }],
  ['deploy worker', 'npx', ['wrangler', 'deploy', '--config', 'worker-agent/wrangler.toml']],
  ['hire-confirm', 'node', ['scripts/erc8004-hire-confirm.mjs', '--dir', 'erc8004-v2']],
  ['publish again', 'node', ['scripts/erc8004-publish.mjs', '--dir', 'erc8004-v2']],
  ['deploy site again', 'node', ['scripts/deploy-dashboard.mjs']],
  ['census-sync', 'node', ['scripts/census-sync.mjs', '--dir', 'erc8004-v2']],
  ['plaza page check (live)', 'node', ['temp/newpage/qa/reg1024.mjs', 'https://brainonbnb.com']],
  // last, minutes after the deploy: right after one the edge can still serve the old refs to the new pack
  ['source clone check (live)', 'node', ['scripts/publish-source.mjs', '--verify', 'https://brainonbnb.com/source.git'], { optional: true, tell: true }],
];
// NEVER SHIP UNFINISHED WORK (2026-11-19, the run became daily): before it starts and before every deploy, the working
// tree may hold changes only in what this chain writes itself — dashboard/api-*.json, registry.html, advantage.html
// (and data/, which is not deployed); a change in any other dashboard file or in worker-agent/ or shared/ stops it.
const OWN_OUTPUT = /^dashboard\/(api-[a-z0-9-]+\.json|registry\.html|advantage\.html)$/;
function foreignChanges() {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', 'dashboard', 'worker-agent', 'shared'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) return ['(git status failed)'];
  return r.stdout.split('\n').filter(Boolean).map((l) => l.slice(3).trim().replace(/^"|"$/g, '')).filter((f) => !OWN_OUTPUT.test(f));
}
// a stopped run tells the operator (scripts/lib/task-alarm.mjs, 2026-11-28)
// A BUSY TREE IS NO ALARM (operator 2.12.2026: "a TG alert came because of the plaza — make them not come"): work in
// progress in the same folder is not a failure; the run logs "waited" and ends quietly, the next daily run tries again.
// Only a tree busy for more than two days turns the health check red (taskLogVerdict), so a stuck chain is still seen.
const wait = (msg) => { say(msg); process.exit(0); };
const stop = async (msg) => { say(msg); await tellOperator('⚠️ Plaza refresh (local task): ' + msg + ' · log data/plaza-refresh.log'); process.exit(1); };
// the run before this one, if it ended without a word, is said now and told to the operator once (A-Z 24.12.2026)
{ let before = ''; try { before = fs.readFileSync(LOG, 'utf8'); } catch { before = ''; }
  const b = brokenRun(before); if (b) { say(brokenRunLine(b)); await tellOperator('⚠️ Plaza refresh (local task): ' + brokenRunLine(b) + ' · log data/plaza-refresh.log'); } }
say('Plaza refresh started');
for (const [name, cmd, args, opt = {}] of STEPS) {
  if (name === 'scan' || name.startsWith('deploy')) {
    const other = foreignChanges();
    if (other.length) await wait(`waited before "${name}": the working tree holds work this chain did not write (${other.slice(0, 5).join(', ')}${other.length > 5 ? ' …' : ''}) — nothing deployed, the next run tries again`);
  }
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32', timeout: 3 * 3600e3, maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n').filter((l) => !/UV_HANDLE_CLOSING/.test(l));
  const tail = out.slice(-3).map((l) => '    ' + l.slice(0, 200)).join('\n');
  // the page check reads its own verdict: Node on Windows can abort on exit after the browser closed (UV_HANDLE_CLOSING)
  const ok = name.startsWith('plaza page check') ? /all PASS/.test(out.join('\n')) : r.status === 0;
  say(`${ok ? 'ok  ' : 'FAIL'} ${name} (${Math.round((Date.now() - t0) / 1000)} s)\n${tail}`);
  if (!ok && opt.optional) {
    say(`"${name}" failed and is optional — its last good output stays, the chain goes on`);
    if (opt.tell) await tellOperator(`⚠️ Plaza refresh (local task): "${name}" failed, the chain went on · ${out.slice(-1)[0]?.slice(0, 160) || ''} · log data/plaza-refresh.log`);
    continue;
  }
  if (!ok) { await stop(`stopped at "${name}" — nothing after it ran`); }
}
const page = await fetch('https://brainonbnb.com/registry?r=' + Date.now()).then((r) => r.text()).catch(() => '');
say(`done · ${(page.match(/Measured [^<]{0,80}/) || ['the page did not answer'])[0]}`);
