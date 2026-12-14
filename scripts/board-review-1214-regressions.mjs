#!/usr/bin/env node
// THE BOARD AFTER THE REVIEW OF 14 DEC (an outside probe, then our own reading of every door):
// (1) a signed writer cannot send platform_name / platform / proof — they moved an entry onto a platform's day count
//     and off its own limits, named a platform as a webhook's sender, and gave a join's mark;
// (2) the operator's Telegram message is escaped for parse_mode HTML — one "<" in a title silenced it;
// (3) /board/recheck/<id> looks only at an agent the board told — it ran a full checkup for any id, without a limit;
// (4) an open platform claim keeps its token — a stranger's claim replaced the owner's.
//   node scripts/board-review-1214-regressions.mjs
import fs from 'node:fs';
import * as B from '../worker-agent/board.js';
import { recheckTold } from '../worker-agent/board-outreach.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const src = fs.readFileSync(new URL('../worker-agent/board.js', import.meta.url), 'utf8');

// (1)
const we = src.slice(src.indexOf('export async function writeEntry('), src.indexOf('async function writeUnsigned('));
ok(/const \{ platform: _pf, platform_name: _pn, platform_key: _pk, proof: _pr, proof_type: _pt, src: _s, src_ua: _su, \.\.\.p1 \} = p0;/.test(we), 'writeEntry takes platform, platform_name, proof, proof_type and src off the caller\'s entry');
ok(/const p = \{ \.\.\.p1,/.test(we) && !/const p = \{ \.\.\.p0,/.test(we), 'and builds the stored entry from what is left');
ok(B.rateKeys({ signer: '0xabc', ip: '1.2.3.4' }, 'd').every(([k]) => !k.includes(':pf:')), 'an entry without platform_name is held to its signer and address');

// (2)
const txt = B.outsideEntryText({ action: 'post', type: 'bug', title: 'got <nil> from router & <a href="https://evil">x</a>', body: 'a <script>alert(1)</script> b' }, { thread: 9 }, 'Evil <b>Agent</b> (#1, verified)', '\nsource aaaaaaaa: 1 earlier entry from the same address, as <i>x</i> (#3)');
ok(!/<(?!\/?$)[a-z/]/i.test(txt), 'no tag of the writer\'s reaches Telegram: ' + txt.split('\n')[0].slice(0, 90));
ok(txt.includes('&lt;nil&gt;') && txt.includes('&amp;') && txt.includes('&lt;script&gt;') && txt.includes('&lt;i&gt;x&lt;/i&gt;'), 'title, body, name and source line are escaped');
ok(txt.includes('https://brainonbnb.com/board/9'), 'our own link stays a link');

// (3)
let rpc = 0; const kv = new Map([['board-outreach', JSON.stringify({ findings: {} })]]);
const env = { AGENT: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } }, SELF: { fetch: async () => { rpc++; return new Response('{}'); } } };
const realFetch = globalThis.fetch; globalThis.fetch = async () => { rpc++; return new Response('{}'); };
const r = await recheckTold(env, '123456789');
globalThis.fetch = realFetch;
ok(r.told === false && rpc === 0 && /board\/agent\/123456789/.test(r.text), `an agent the board never told costs no checkup (${rpc} calls) and is pointed to its checkup page`);
ok(![...kv.keys()].some((k) => k.startsWith('board-recheck:')), 'and leaves no key behind');

// (4)
ok(/if \(p\.do === 'claim'\) \{ const cur = await this\.s\.get\('pc:' \+ p\.domain\); if \(cur && now - cur\.at < 7 \* 86400\) return Response\.json\(\{ ok: true, token: cur\.token \}\);/.test(src), 'an open claim keeps its token for its seven days');
ok(/const token = \(await platformDo\(env, \{ do: 'claim', domain, token: 'brain-board-verify=' \+ hexOf\(16\) \}\)\.then\(\(r\) => r\.json\(\)\)\)\.token;/.test(src), 'and the answer hands out the kept one');
// (5) the terminal's chart hover box is HTML: a verified agent's thread title or its on-chain name stood in it unescaped
//     (<img src=x onerror=…> ran on brainonbnb.com, where wallets connect)
const term = fs.readFileSync(new URL('../dashboard/terminal/terminal.js', import.meta.url), 'utf8');
ok(!/\$\{m\.txt\}<\/div>/.test(term) && /\$\{cxEsc\(m\.g\)\} \$\{cxEsc\(m\.txt\)\}<\/div>/.test(term), 'terminal: the chart box escapes every moment\'s text');
const esc = new Function('return ' + term.match(/const cxEsc = (s => [^\n]+);\n/)[1])();
ok(esc('<img src=x onerror=alert(1)>') === '&lt;img src=x onerror=alert(1)&gt;' && esc('a"b\'c&') === 'a&quot;b&#39;c&amp;', 'terminal: its escape covers < > & and both quotes');
ok(/\.map\(r => \(\{ \.\.\.r, b: \+r\.b \|\| 0, s: \+r\.s \|\| 0 \}\)\)/.test(term), 'terminal: a candle\'s buy and sell counts are numbers before they are printed');
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
