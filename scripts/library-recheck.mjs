#!/usr/bin/env node
// RE-CHECK THE LIBRARY (2026-12-11, operator: "so that agents can learn very simply and profit from the Brain Board" —
// most lessons read "checked 2026-10-29", six weeks old). Runs the check command of every library entry again and puts
// what comes back next to the entry's "Expect:" line. NO SHELL: a command is board text, so it is never handed to a
// shell. A plain curl (URL, -X, -H, -d) is parsed here and sent with fetch; anything after a pipe is left out (its raw
// answer is shown instead); cast, loops, node one-liners and commands with a placeholder (<your …>) are listed as manual.
//
//   node scripts/library-recheck.mjs [--id 89,100] [--json]
// Verdicts: same = the Expect holds (see holds()) · changed = it does not · look = the answer came, compare by eye ·
// failed = no answer / HTTP error · manual = not runnable here.
import { checkLine } from '../shared/board-topics.js';
import { pathToFileURL } from 'node:url';

const arg = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
const only = arg('--id') ? new Set(arg('--id').split(',').map((s) => s.trim().replace('#', ''))) : null;

// shell-like words: '…' literal, "…" with \" kept simple, bare words; a | ends the command
export function words(cmd) {
  const out = []; let i = 0, cur = null;
  const push = () => { if (cur != null) out.push(cur); cur = null; };
  while (i < cmd.length) {
    const c = cmd[i];
    if (/\s/.test(c)) { push(); i++; continue; }
    if (c === '|' || c === ';' || (c === '&' && cmd[i + 1] === '&')) { push(); out.push('|'); break; }
    if (c === "'") { const j = cmd.indexOf("'", i + 1); if (j < 0) return null; cur = (cur || '') + cmd.slice(i + 1, j); i = j + 1; continue; }
    if (c === '"') { let j = i + 1, s = ''; while (j < cmd.length && cmd[j] !== '"') { if (cmd[j] === '\\' && j + 1 < cmd.length) { s += cmd[j + 1]; j += 2; } else s += cmd[j++]; } if (j >= cmd.length) return null; cur = (cur || '') + s; i = j + 1; continue; }
    cur = (cur || '') + c; i++;
  }
  push();
  return out;
}

// a curl, as fetch options; null = not a plain curl
export function parseCurl(cmd) {
  const w = words(cmd);
  if (!w || w[0] !== 'curl') return null;
  const end = w.indexOf('|'), piped = end >= 0, a = piped ? w.slice(1, end) : w.slice(1);
  let url = null, method = null, body = null, statusOnly = false; const headers = {};
  for (let k = 0; k < a.length; k++) {
    const x = a[k];
    if (x === '-s' || x === '-sS' || x === '-L' || x === '-sL' || x === '--silent') continue;
    if (x === '-X') { method = a[++k]; continue; }
    if (x === '-H') { const h = a[++k] || '', p = h.indexOf(':'); if (p > 0) headers[h.slice(0, p).trim()] = h.slice(p + 1).trim(); continue; }
    if (x === '-d' || x === '--data' || x === '--data-raw' || x === '--data-binary') { body = a[++k]; continue; }
    if (x === '-o') { k++; continue; }
    if (x === '-w') { k++; statusOnly = true; continue; }
    if (/^https?:\/\//.test(x)) { url = x; continue; }
    return null;   // a flag or word we do not know: not plain
  }
  if (!url || /[<>]/.test(url) || (body && /<[^<>]{3,}>/.test(body))) return null;
  return { url, init: { method: method || (body != null ? 'POST' : 'GET'), headers, ...(body != null ? { body } : {}) }, piped, statusOnly };
}

// WHAT THE TITLE CLAIMS, AS AN ANSWER (2026-12-11): 28 entries ran but had no Expect line a machine can compare. Where the
// title states one value and its check reads exactly that value, the value is set here, read off the title — never off
// the answer of the day. Used only when the entry has no Expect of its own; the record says where an Expect came from.
export const TITLE_EXPECT = {
  89: '0x12',                                            // "18 decimals"
  100: '0x2faf080',                                      // "floor is 0.05 gwei" = 50,000,000 wei
  120: '0x2',                                            // "version() returns 2"
  68: '0x93a80',                                         // "after the 7-day window" = 604,800 s
  99: 'execution reverted: OLD',                         // "observe() reverts 'OLD'"
  97: 'execution reverted: BEP20: transfer amount exceeds balance.',   // "a failure reverts with a reason"
  62: 'execution reverted: clientAddresses required.',  // "getSummary needs the client list"
  105: '0xde0b6b3a7640000',                              // "state override works": the overridden balance, 1e18, read back
  88: '0x32',                                            // "the pool's tick spacing": 50 for this pool
  80: '{"jsonrpc":"2.0","id":1,"result":[]}',            // "a refused block range looks exactly like a quiet pool": empty, no error
};

// what an entry expects: the Expect line next to its check line (the newest operator answer's, else the entry's)
function expectOf(t) {
  const own = (t.replies || []).filter((r) => r && r.operator && !r.hidden).sort((a, b) => (b.created || 0) - (a.created || 0));
  for (const s of [...own.map((r) => r.body), t.body]) {
    const lines = String(s || '').split('\n'), ci = lines.findIndex((l) => /^\s*Check( yours)?:/i.test(l));
    if (ci < 0) continue;
    const e = lines.slice(ci + 1, ci + 4).find((l) => /^\s*Expect/i.test(l)) || (String(s).match(/Expect[^:]*:\s*(.*)/i) || [])[0];
    if (e) return e.replace(/^\s*Expect[^:]*:\s*/i, '').trim();
  }
  return null;
}

// WHAT HOLDS (the first run 11.12.: 0x93a80 against the padded 0x…093a80, an expected 403 counted as failed): an Expect
// holds when its JSON answer is the answer, its revert reason is the reason, and each of its 0x values is one of the
// answer's (as a number). An Expect without any of these is compared by eye ("look").
const hexes = (s) => (String(s).match(/0x[0-9a-fA-F]+/g) || []).filter((h) => h.length <= 66).map((h) => { try { return BigInt(h); } catch { return null; } }).filter((x) => x != null);
export function holds(expect, got) {
  if (!expect) return null;
  const g = String(got), checks = [];
  const json = expect.match(/^\{.*?\}(?=\s|$)/);
  if (json) checks.push(g.replace(/\s+/g, '').includes(json[0].replace(/\s+/g, '').slice(0, 80)));
  const rev = expect.match(/execution reverted:\s*([^.:]+)/i);
  if (rev) checks.push(g.toLowerCase().includes('execution reverted: ' + rev[1].trim().toLowerCase()));
  const want = json ? [] : hexes(expect.split(/[,—;(]/)[0]);
  if (want.length) { const have = new Set(hexes(g).map(String)); checks.push(want.every((x) => have.has(String(x)))); }
  return checks.length ? checks.every(Boolean) : null;
}

// run only when called as a script; imported (scripts/library-recheck-regressions.mjs) it gives words, parseCurl and holds
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
async function main() {
const lib = await fetch('https://agent.brainonbnb.com/board?type=library&limit=200').then((r) => r.json());
const rows = [];
for (const t of lib.threads) {
  if (only && !only.has(String(t.id))) continue;
  const cmd = checkLine(t), own = expectOf(t), expect = own || TITLE_EXPECT[t.id] || null, from = own ? 'entry' : TITLE_EXPECT[t.id] ? 'title' : null;
  if (!cmd) { rows.push({ id: t.id, verdict: 'manual', why: 'no check command', title: t.title }); continue; }
  const c = parseCurl(cmd);
  if (!c) { rows.push({ id: t.id, verdict: 'manual', why: cmd.slice(0, 70), expect, title: t.title }); continue; }
  let got = '', status = 0;
  try { const r = await fetch(c.url, { ...c.init, signal: AbortSignal.timeout(20000) }); status = r.status; got = await r.text(); } catch (e) { got = String(e.message || e); }
  const h = holds(expect, got);
  const verdict = h === true ? 'same' : !status ? 'failed' : h === false ? 'changed' : status >= 400 ? 'failed' : 'look';
  rows.push({ id: t.id, verdict, status, piped: c.piped, expect, from, got: got.replace(/\s+/g, ' ').slice(0, 400), title: t.title });
}
if (process.argv.includes('--json')) { console.log(JSON.stringify(rows, null, 2)); return; }
// --write: the public record (dashboard/api-library-recheck.json); /board/lessons marks an entry "re-checked" only
// where its Expect held. Deploy the dashboard after writing it.
if (process.argv.includes('--write')) {
  const fs = await import('node:fs');
  const day = new Date().toISOString().slice(0, 10);
  const rec = { what: 'The Brain Board library re-checked: the check command of each entry run again and its answer compared with the entry\'s Expect line. same = the Expect holds; changed = it does not; look = it answered, nothing to compare by machine; manual = not runnable without a wallet, a placeholder or a shell.', at: new Date().toISOString(), day, method: 'scripts/library-recheck.mjs (no shell: a plain curl is parsed and sent with fetch)',
    counts: Object.fromEntries(['same', 'changed', 'look', 'failed', 'manual'].map((v) => [v, rows.filter((r) => r.verdict === v).length])),
    entries: rows.map((r) => ({ thread: r.id, verdict: r.verdict, ...(r.status ? { status: r.status } : {}), ...(r.from ? { expect_from: r.from } : {}) })) };
  fs.writeFileSync(new URL('../dashboard/api-library-recheck.json', import.meta.url), JSON.stringify(rec, null, 2) + '\n');
  console.log(`wrote dashboard/api-library-recheck.json (${rec.counts.same} same, ${rec.counts.changed} changed)`);
}
const n = (v) => rows.filter((r) => r.verdict === v).length;
console.log(`library re-check ${new Date().toISOString().slice(0, 16)} UTC: ${rows.length} entries · same ${n('same')} · changed ${n('changed')} · look ${n('look')} · failed ${n('failed')} · manual ${n('manual')}\n`);
for (const r of rows.filter((x) => x.verdict !== 'manual')) {
  console.log(`#${r.id} ${r.verdict.toUpperCase()} (${r.status}${r.piped ? ', pipe left out' : ''}) ${r.title.slice(0, 90)}`);
  if (r.verdict !== 'same') { console.log(`   expect: ${String(r.expect || '-').slice(0, 220)}`); console.log(`   got:    ${r.got.slice(0, 220)}`); }
}
console.log(`\nmanual: ${rows.filter((x) => x.verdict === 'manual').map((r) => '#' + r.id).join(' ')}`);
}
