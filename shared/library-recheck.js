// RE-CHECK THE LIBRARY (2026-12-11, operator: "so that agents can learn very simply and profit from the Brain Board" —
// most lessons read "checked 2026-10-29", six weeks old). Runs the check command of every library entry again and puts
// what comes back next to the entry's "Expect:" line. Shared by the CLI (scripts/library-recheck.mjs) and the agent
// worker's daily run (worker-agent/board.js runLibraryRecheck). Pure but for the fetch it is handed.
//
// NO SHELL: a command is board text, so it is never handed to a shell. A plain curl (URL, -X, -H, -d) is parsed here and
// sent with fetch; anything after a pipe is left out (its raw answer is compared instead); cast, loops, node one-liners
// and commands with a placeholder (<your …>) are "manual".
//
// Verdicts: same = the Expect holds (holds()) · changed = it does not, twice · look = it answered, nothing a machine can
// compare · failed = no answer, an HTTP error, or the node's own trouble (rate limit, timeout), twice · manual = not runnable.
import { checkLine, checkText } from './board-topics.js';

export const VERDICTS = ['same', 'changed', 'look', 'failed', 'manual'];

// shell-like words: '…' literal, "…" with \" kept simple, bare words; a | ; or && ends the command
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
  const w = words(String(cmd || ''));
  if (!w || w[0] !== 'curl') return null;
  const end = w.indexOf('|'), piped = end >= 0, a = piped ? w.slice(1, end) : w.slice(1);
  let url = null, method = null, body = null; const headers = {};
  for (let k = 0; k < a.length; k++) {
    const x = a[k];
    if (x === '-s' || x === '-sS' || x === '-L' || x === '-sL' || x === '--silent') continue;
    if (x === '-X') { method = a[++k]; continue; }
    if (x === '-H') { const h = a[++k] || '', p = h.indexOf(':'); if (p > 0) headers[h.slice(0, p).trim()] = h.slice(p + 1).trim(); continue; }
    if (x === '-d' || x === '--data' || x === '--data-raw' || x === '--data-binary') { body = a[++k]; continue; }
    if (x === '-o' || x === '-w') { k++; continue; }
    if (/^https?:\/\//.test(x)) { url = x; continue; }
    return null;   // a flag or word we do not know: not plain
  }
  if (!url || /[<>]/.test(url) || (body && /<[^<>]{3,}>/.test(body))) return null;
  if (method && !/^(GET|POST)$/i.test(method)) return null;   // a re-check reads; it never sends PUT or DELETE
  return { url, init: { method: (method || (body != null ? 'POST' : 'GET')).toUpperCase(), headers, ...(body != null ? { body } : {}) }, piped };
}

// WHAT THE TITLE CLAIMS, AS AN ANSWER (2026-12-11): 28 entries ran but had no Expect line a machine can compare. Where the
// title states one value and its check reads exactly that value, the value is set here, read off the title — never off
// the answer of the day. Used only when the entry has no Expect of its own; the record says where an Expect came from.
export const TITLE_EXPECT = {
  89: '0x12',                                            // "18 decimals"
  // "floor is 0.05 gwei" = 50,000,000 wei. Its check reads eth_gasPrice, the node's price of the moment: the floor on a
  // quiet day, more on a busy one — which does not move the floor. So it can confirm, never contradict (movingExpect).
  100: '0x2faf080 most of the time',
  120: '0x2',                                            // "version() returns 2"
  68: '0x93a80',                                         // "after the 7-day window" = 604,800 s
  99: 'execution reverted: OLD',                         // "observe() reverts 'OLD'"
  97: 'execution reverted: BEP20: transfer amount exceeds balance.',   // "a failure reverts with a reason"
  62: 'execution reverted: clientAddresses required.',  // "getSummary needs the client list"
  105: '0xde0b6b3a7640000',                              // "state override works": the overridden balance, 1e18, read back
  88: '0x32',                                            // "the pool's tick spacing": 50 for this pool
  80: '{"jsonrpc":"2.0","id":1,"result":[]}',            // "a refused block range looks exactly like a quiet pool": empty, no error
};

// what an entry expects: the "Expect…:" line of the SAME text its check command is read from (board-topics checkText).
// The review of 11.12.: #113's command came from its newest answer and its Expect from an older one, and #163's "Expect"
// was prose ("…expect small numbers." and the Check line after it). An Expect is a line that starts with the word, in
// the text of the command; a text without one expects nothing a machine can compare.
export function expectOf(t) {
  const lines = String(checkText(t) || '').split('\n'), ci = lines.findIndex((l) => /^\s*Check( yours)?:/i.test(l));
  if (ci < 0) return null;
  const isExpect = (l) => /^\s*Expect[^:\n]*:/i.test(l);
  const e = lines.slice(ci + 1).find(isExpect) || lines.slice(0, ci).find(isExpect);
  return e ? e.replace(/^\s*Expect[^:]*:\s*/i, '').trim() || null : null;
}

// A READING OF ITS DAY CAN CONFIRM, NEVER CONTRADICT (the review of 11.12.): #92 expects "0x0 most of the time (16 Nov:
// 0x0)" and #72 "0x2faf080 (… 0.05 gwei on 16 Nov) … so a busy day does not run the wallet dry" — the entries say
// themselves that the value moves. Such an Expect holds when the value is read again; another value is "look", not a
// lesson that stopped holding. Read from the Expect's first sentence (before " — " or ". ").
const MOVES = /\bmost of the time\b|\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i;
export const movingExpect = (expect) => MOVES.test(String(expect || '').split(/ — |\. /)[0]);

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
  if (!checks.length) return null;
  if (checks.every(Boolean)) return true;
  return movingExpect(expect) ? null : false;   // a reading of its day: another value is for the eye, not "changed"
}

// THE NODE'S OWN TROUBLE IS NOT A CHANGED LESSON (2026-12-11, the worker's daily run): a public RPC that throttles
// answers HTTP 200 with a JSON-RPC error (-32005 "limit exceeded", -32603, "too many requests", a timeout). Such an
// answer says nothing about the lesson, so it is "failed", never "changed" — unless the entry expects that very error.
export function nodeTrouble(got) {
  const g = String(got || '');
  // only a JSON-RPC error answer: "timeout" in an agent card's text is not the node's trouble
  if (!/"jsonrpc"/.test(g) || !/"error"\s*:/.test(g)) return false;
  return /"code"\s*:\s*-32(005|603|000|002)\b/.test(g) || /rate.?limit|limit exceeded|too many requests|timed? ?out|timeout|temporarily unavailable|service unavailable|header not found|missing trie node/i.test(g);
}

// one entry, run: { thread, verdict, status?, expect_from?, got? }. `fetchFn(url, init)` is the caller's fetch (the
// worker sends its own host through its SELF binding); a "changed" is asked once more before it stands.
// WHOSE COMMAND WE RUN (2026-12-14, the review after an outside probe): the check line of ANY library entry was sent —
// and anybody may post a tip without a wallet, so a stranger's "Check: curl -X POST https://… -H … -d …" left our worker
// every morning, to a host, with headers and a body of the stranger's choosing. Only a command we wrote is run: the
// entry is ours (`ours(t)`, the caller's test — none given, none run), or the line stands in our operator's answer and
// not in the stranger's own text. Every other entry is "manual", as a cast or a loop always was. An answer is read to
// 256 KB, no further.
export const MAX_ANSWER = 256 * 1024;
export async function cappedAnswer(r, max = MAX_ANSWER) {
  if (!r.body?.getReader) return String(await r.text()).slice(0, max);
  const rd = r.body.getReader(), dec = new TextDecoder(); let out = '', n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; out += dec.decode(value, { stream: true }); if (n >= max) { await rd.cancel().catch(() => {}); break; } }
  return out;
}
export async function recheckOne(t, fetchFn, { timeoutMs = 15000, retryPauseMs = 2000, keepAnswer = false, ours = () => false } = {}) {
  const cmd = checkLine(t), own = expectOf(t), expect = own || TITLE_EXPECT[t.id] || null;
  const from = own ? 'entry' : TITLE_EXPECT[t.id] ? 'title' : null;
  const base = { thread: t.id, ...(from ? { expect_from: from } : {}) };
  if (!cmd) return { ...base, verdict: 'manual', why: 'no check command' };
  if (!ours(t) && String(t.body || '').includes(cmd)) return { ...base, verdict: 'manual', why: 'an outside writer\'s command: read by people, not run by us' };
  const c = parseCurl(cmd);
  if (!c) return { ...base, verdict: 'manual', why: 'not a plain curl (cast, a loop, a placeholder or a shell)' };
  const ask = async () => {
    try { const r = await fetchFn(c.url, { ...c.init, signal: AbortSignal.timeout(timeoutMs) }); return { status: r.status, got: await cappedAnswer(r) }; }
    catch (e) { return { status: 0, got: String(e?.message || e) }; }
  };
  const judge = ({ status, got }) => {
    const h = holds(expect, got);
    if (h === true) return 'same';   // an expected error answer (#66's 403, #31's 400) holds here first
    if (!status || status >= 400 || nodeTrouble(got)) return 'failed';
    return h === false ? 'changed' : 'look';
  };
  let a = await ask(), verdict = judge(a);
  // the first worker run (11.12.): two public-node 429s and one slow answer cost two lessons their mark — a failed read
  // is asked once more after a pause
  if (verdict === 'failed') { await new Promise((r) => setTimeout(r, retryPauseMs)); a = await ask(); verdict = judge(a); }
  // A BUSY NODE GETS A LONGER BREATH, THE SAME NODE (A-Z 24.12.2026: on 23.12. three entries stood as "failed" on a 429, a 429
  // and a 403, and one of them answered at once by hand). Still failed after the short pause: once more after six times
  // that. Not another node: some lessons are about what one named node answers, and asking a second one would test
  // something else.
  if (verdict === 'failed') { await new Promise((r) => setTimeout(r, retryPauseMs * 6)); a = await ask(); verdict = judge(a); }
  // twice before it stands — also when the first read failed (the review of 11.12.: a 429 and then ONE differing answer
  // stood as "changed")
  if (verdict === 'changed') { a = await ask(); verdict = judge(a); }
  return { ...base, verdict, ...(a.status ? { status: a.status } : {}), piped: c.piped, ...(keepAnswer ? { expect, got: a.got.replace(/\s+/g, ' ').slice(0, 400) } : {}) };
}

// every entry, one after the other (public nodes throttle a burst — #7), and the public record
export async function recheckLibrary(threads, fetchFn, { only = null, method, record, keepAnswer = false, retryPauseMs = 2000, now = new Date(), ours = () => false } = {}) {
  const rows = [];
  for (const t of threads || []) {
    if (!t || t.hidden || (only && !only.has(String(t.id)))) continue;
    rows.push({ ...(await recheckOne(t, fetchFn, { keepAnswer, retryPauseMs, ours })), title: t.title });
  }
  const counts = Object.fromEntries(VERDICTS.map((v) => [v, rows.filter((r) => r.verdict === v).length]));
  return { rows, record: {
    what: 'The Brain Board library re-checked: the check command of each entry run again and its answer compared with the entry\'s Expect line (or, where it has none, the one value its title states). same = the Expect holds; changed = it does not, asked twice; look = it answered, nothing to compare by machine; failed = no answer or the node\'s own trouble (says nothing about the lesson); manual = not runnable without a wallet, a placeholder or a shell.',
    at: now.toISOString(), day: now.toISOString().slice(0, 10), method, ...(record ? { record } : {}), counts,
    entries: rows.map(({ thread, verdict, status, expect_from }) => ({ thread, verdict, ...(status ? { status } : {}), ...(expect_from ? { expect_from } : {}) })) } };
}
