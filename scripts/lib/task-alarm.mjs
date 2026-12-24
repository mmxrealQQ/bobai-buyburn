// THE LOCAL TASKS SAY WHEN THEY STOP (2026-11-28, operator: "ja, mach 1"). The Windows task "BOBAI jobs refresh" stopped
// every day from 21.11. to 28.11. ("dashboard/ holds work this chain did not write") and nobody saw it: its log is on
// this machine, and the daily health message is written by a Cloudflare Worker that cannot read it. Now a stopped or
// failed run of the Plaza refresh or the jobs refresh sends one line to the operator's private Telegram chat (the TG
// bot's /broadcast with target operator — never the group), and scripts/health.mjs reads both logs (taskLogVerdict).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function secret() {
  if (process.env.BROADCAST_SECRET) return process.env.BROADCAST_SECRET;
  try {
    const m = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/^BROADCAST_SECRET=(.*)$/m);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
  } catch { return null; }
}

// A RUN THAT ENDED WITHOUT A WORD (A-Z 24.12.2026). On 7.12. the Plaza refresh wrote "started", "ok enrich" and then
// nothing: the PC went to sleep eleven minutes in. A run that dies says nothing, so nobody is told until the health
// check of the next day. The next run reads the log before it writes its own "started": when the run before it has
// neither "done" nor "stopped" nor "waited" and its last line is over ninety minutes old (the longest step, the probe,
// is silent for up to fifty), it ended without a word. Returns { started, after, last } or null. Pure.
export function brokenRun(text, now = Date.now(), quietMs = 90 * 60e3) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => /^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\]/.test(l));
  let i = -1; lines.forEach((l, k) => { if (/\] .*refresh started$/.test(l)) i = k; });
  if (i < 0) return null;
  const run = lines.slice(i);
  if (run.some((l) => /\] (done|stopped|waited|FAIL live|the run of )/.test(l))) return null;
  const last = run[run.length - 1], at = Date.parse(last.slice(1, 20).replace(' ', 'T') + 'Z');
  if (!(now - at > quietMs)) return null;
  const step = [...run].reverse().map((l) => l.match(/\] (?:ok|FAIL)\s+(.+?) \(\d+ s\)$/)).find(Boolean);
  return { started: run[0].slice(1, 17), after: step ? step[1] : null, last: last.slice(1, 17) };
}
export const brokenRunLine = (b) => `the run of ${b.started} UTC ended without a word ${b.after ? `after "${b.after}"` : 'right after its start'} (last line ${b.last} UTC: the PC slept or the process died) — nothing after that step ran that day`;

// one line to the operator's private chat; never throws (a task's own result must not hang on Telegram)
export async function tellOperator(text, { fetchImpl = fetch } = {}) {
  const s = secret();
  if (!s) return { ok: false, error: 'no BROADCAST_SECRET' };
  try {
    const r = await fetchImpl('https://bobai-tg-bot.bobbuildonbnb.workers.dev/broadcast', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-broadcast-secret': s },
      body: JSON.stringify({ text: String(text).slice(0, 900).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), target: 'operator', once: 'task-alarm:' + String(text).slice(0, 100) + ':' + new Date().toISOString().slice(0, 10) }),
      signal: AbortSignal.timeout(15000),
    });
    return await r.json().catch(() => ({ ok: r.ok }));
  } catch (e) { return { ok: false, error: String(e?.message || e) }; }
}
