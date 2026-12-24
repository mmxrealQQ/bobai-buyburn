// Pins shared/library-recheck.js (re-running the library's check commands, 2026-12-11; CLI scripts/library-recheck.mjs,
// the worker's daily run worker-agent/board.js runLibraryRecheck) and the "re-checked" mark it
// puts on /board/lessons. Offline: nothing is fetched.
//   node scripts/library-recheck-regressions.mjs
import { words, parseCurl, holds, TITLE_EXPECT, nodeTrouble, recheckOne, recheckLibrary, expectOf, movingExpect } from '../shared/library-recheck.js';
import { lessonsList, lessonsMarkdown, LIBRARY_CHECKED } from '../shared/board-topics.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

// a plain curl becomes fetch options; nothing after a pipe runs; board text is never a shell
{ const c = parseCurl(`curl -s https://bsc-dataseed.bnbchain.org -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_call","params":[{"to":"0x55d3","data":"0x313ce567"},"latest"]}'`);
  ok('a JSON-RPC curl is parsed: POST, header, body', c && c.init.method === 'POST' && c.init.headers['content-type'] === 'application/json' && JSON.parse(c.init.body).method === 'eth_call', JSON.stringify(c)); }
{ const c = parseCurl(`curl -s https://brainonbnb.com/api-registry.json | node -pe 'x'`);
  ok('a pipe is cut: only the curl is sent, and it says so', c && c.url === 'https://brainonbnb.com/api-registry.json' && c.piped === true); }
ok('a command that is not curl is not run (cast, node, loops)', parseCurl('cast call 0x1 "f()"') === null && parseCurl("node -e 'x'") === null && parseCurl('for t in a b; do curl -s x; done') === null);
ok('a placeholder in the URL is not run', parseCurl('curl -s https://<your site>/robots.txt') === null);
ok('a placeholder in the body is not run', parseCurl(`curl -s https://x.y -d '{"data":"0xabfceffc<your address without 0x>"}'`) === null);
ok('an unknown flag is not guessed', parseCurl('curl -s --upload-file /etc/passwd https://x.y') === null);
ok('; and && end the command like a pipe', words('curl -s https://a.b; rm -rf /').includes('|') && words('curl -s https://a.b && rm x').includes('|'));
ok('$(…) inside quotes stays text', parseCurl(`curl -s https://a.b -d '$(rm -rf /)'`)?.init.body === '$(rm -rf /)');

// what holds
ok('a short hex Expect matches the padded answer as a number', holds('0x93a80, which is 604,800 s', '{"result":"0x0000000000000000000000000000000000000000000000000000000000093a80"}') === true);
ok('… a different number does not', holds('0x93a80, which is 604,800 s', '{"result":"0x0000000000000000000000000000000000000000000000000000000000093a81"}') === false);
ok('an expected error answer holds (403 with the same JSON)', holds('{"jsonrpc":"2.0","error":{"code":-32602,"message":"Archive requests require a personal token."},"id":1} for this hash', '{"jsonrpc":"2.0","error":{"code":-32602,"message":"Archive requests require a personal token."},"id":1}') === true);
ok('a revert reason holds when it is the reason', holds('execution reverted: math error. It simulates…', '{"error":{"message":"execution reverted: math error: 0x08c3"}}') === true);
ok('… and not when another reason came', holds('execution reverted: math error.', '{"error":{"message":"execution reverted: OLD"}}') === false);
ok('an Expect in prose only is for the eye (null)', holds('two block numbers, latest first', '{"result":"0x1"}') === null);

// an Expect read off a title is one a machine can judge, both ways (never "look")
for (const [id, v] of Object.entries(TITLE_EXPECT || {})) {
  const wrong = /^0x/.test(v) ? '{"result":"0x' + 'f'.repeat(64) + '"}' : /^execution reverted/.test(v) ? '{"error":{"message":"execution reverted: SOMETHING ELSE"}}' : '{"jsonrpc":"2.0","id":1,"result":["0x1"]}';
  // #100 reads the node's price of the moment (eth_gasPrice), which a busy day lifts above the floor: it confirms, never contradicts
  const other = movingExpect(v) ? null : false;
  ok(`#${id}: the title's Expect holds on its own answer and ${other === null ? 'is for the eye on another (a reading of its day)' : 'not on another'}`, holds(v, v) === true && holds(v, wrong) === other, v);
}
ok('#100 is the one title Expect that moves', Object.entries(TITLE_EXPECT).filter(([, v]) => movingExpect(v)).map(([id]) => id).join() === '100');

// THE REVIEW OF 11.12. — a reading of its day can confirm, never contradict (the entries' own words, #92 and #72)
{ const E92 = '"result":"0x0" most of the time (16 Nov: 0x0) — leftovers are taken within blocks, which is the point: send exactly amountIn, or add refundETH in the same multicall.';
  const E72 = '"result":"0x2faf080" (50,000,000 wei = 0.05 gwei on 16 Nov). Size the refill threshold at 1 gwei — 20 times that — so a busy day does not run the wallet dry.';
  const E6 = '0x93a80, which is 604,800 s: the policy\'s dispute window, read from the contract.';
  ok('#92: an empty router holds', holds(E92, '{"jsonrpc":"2.0","id":1,"result":"0x0"}') === true);
  ok('#92: leftovers in the router are not a changed lesson ("most of the time")', holds(E92, '{"jsonrpc":"2.0","id":1,"result":"0x2386f26fc10000"}') === null);
  ok('#72: 0.05 gwei holds', holds(E72, '{"jsonrpc":"2.0","id":1,"result":"0x2faf080"}') === true);
  ok('#72: a busy day\'s price is not a changed lesson ("on 16 Nov")', holds(E72, '{"jsonrpc":"2.0","id":1,"result":"0x5f5e100"}') === null);
  ok('… a constant stays strict: another dispute window IS a change (#6)', !movingExpect(E6) && holds(E6, '{"result":"0x0000000000000000000000000000000000000000000000000000000000015180"}') === false);
  ok('… a date after the first sentence does not soften it (#142)', !movingExpect('{"jsonrpc":"2.0","id":1,"result":[]} — and the same call to https://x returns 66 receipts (read on 16 Nov 2026).')); }

// THE REVIEW OF 11.12. — the Expect is read from the text of the command, and only from a line that starts with it
{ const cmdA = "curl -s https://a.b -H 'content-type: application/json' -d '{\"id\":1}'", cmdB = "curl -s https://c.d -H 'content-type: application/json' -d '{\"id\":2}'";
  const t113 = { id: 900, title: 't', body: 'x', replies: [{ id: 1, created: 5, operator: 'Brain On BNB AI', body: `Check: ${cmdA}\nExpect: 0x1, the old command's answer` }, { id: 3, created: 9, operator: 'Brain On BNB AI', body: `A newer way.\nCheck: ${cmdB}` }] };
  ok('#113: the newest command without an Expect does not borrow an older command\'s', expectOf(t113) === null, String(expectOf(t113)));
  const t163 = { id: 901, title: 't', body: `Under 5 hours of logs, so expect small numbers.\n\nCheck: ${cmdA}`, replies: [] };
  ok('#163: "…expect small numbers." and the Check line after it are not an Expect', expectOf(t163) === null, String(expectOf(t163)));
  ok('an Expect line right after its command is read', expectOf({ id: 902, title: 't', body: `Check: ${cmdA}\nExpect: 0x12, eighteen`, replies: [] }) === '0x12, eighteen');
  ok('… also "Expect (16 Nov): …" and with a line between', expectOf({ id: 903, title: 't', body: `Check: ${cmdA}\nIt reads the token.\nExpect (16 Nov): 0x12`, replies: [] }) === '0x12'); }

// the node's own trouble is "failed", never "changed"; a "changed" is asked twice; a re-check never writes
ok('a throttled node (-32005) is the node\'s trouble', nodeTrouble('{"jsonrpc":"2.0","id":1,"error":{"code":-32005,"message":"limit exceeded"}}'));
ok('"timeout" in an agent card is not', !nodeTrouble('{"name":"Keel","description":"replies within the timeout"}'));
ok('an expected error (-32602 archive) is not the node\'s trouble', !nodeTrouble('{"jsonrpc":"2.0","error":{"code":-32602,"message":"Archive requests require a personal token."},"id":1}'));
ok('PUT and DELETE are never sent', parseCurl('curl -s -X PUT https://a.b -d x') === null && parseCurl('curl -s -X DELETE https://a.b') === null);
{ const T89 = { id: 89, title: 'USDT has 18 decimals', body: "Check: curl -s https://rpc.x -H 'content-type: application/json' -d '{\"id\":1}'", replies: [] };
  const answers = (list) => { let i = 0; const seen = []; return { seen, f: async (u, init) => { seen.push(init.method); const a = list[Math.min(i++, list.length - 1)]; return new Response(a.body, { status: a.status || 200 }); } }; };
  const pad = (h) => '{"jsonrpc":"2.0","id":1,"result":"0x' + h.padStart(64, '0') + '"}';
  let A = answers([{ body: pad('12') }]); ok('18 decimals read back: same (the title\'s Expect)', (await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true })).verdict === 'same');
  A = answers([{ body: '{"jsonrpc":"2.0","id":1,"error":{"code":-32005,"message":"limit exceeded"}}' }]); ok('a throttled answer: failed, not changed', (await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true })).verdict === 'failed');
  A = answers([{ body: pad('6') }, { body: pad('12') }]); const r1 = await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true }); ok('a difference that is gone on the second ask: same', r1.verdict === 'same' && A.seen.length === 2, JSON.stringify(r1));
  A = answers([{ body: pad('6') }, { body: pad('6') }]); ok('a difference asked twice: changed', (await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true })).verdict === 'changed' && A.seen.length === 2);
  A = answers([{ body: 'x', status: 429 }, { body: pad('12') }]); const r2 = await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true }); ok('a 429, then the answer on the second ask: same', r2.verdict === 'same' && A.seen.length === 2, JSON.stringify(r2));
  // the review of 11.12.: after a failed first read, ONE differing answer stood as "changed"
  A = answers([{ body: 'x', status: 429 }, { body: pad('6') }, { body: pad('12') }]); const r3 = await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true }); ok('a 429, a differing answer, then the right one: same (a difference is asked twice, always)', r3.verdict === 'same' && A.seen.length === 3, JSON.stringify(r3));
  // A-Z 24.12.2026: a busy node is asked a third time, after a longer pause, before the entry stands as failed
  A = answers([{ body: 'x', status: 429 }, { body: 'x', status: 429 }, { body: pad('12') }]); { const r4 = await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true }); ok('a 429 twice, then the answer on the third ask: same', r4.verdict === 'same' && A.seen.length === 3, JSON.stringify(r4)); }
  A = answers([{ body: 'x', status: 429 }, { body: 'x', status: 403 }, { body: 'x', status: 429 }]); { const r5 = await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true }); ok('three refusals: failed, after three asks and no more', r5.verdict === 'failed' && A.seen.length === 3, JSON.stringify(r5)); }
  { const t0 = Date.now(); A = answers([{ body: 'x', status: 429 }, { body: 'x', status: 429 }, { body: pad('12') }]); await recheckOne(T89, A.f, { retryPauseMs: 30, ours: () => true }); const ms = Date.now() - t0; ok('the third ask waits six times the first pause', ms >= 200 && ms < 1500, ms + ' ms'); }
  A = answers([{ body: 'x', status: 429 }, { body: pad('6') }, { body: pad('6') }]); ok('a 429, then the difference twice: changed', (await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true })).verdict === 'changed' && A.seen.length === 3);
  A = answers([{ body: 'x', status: 503 }]); ok('HTTP 503: failed', (await recheckOne(T89, A.f, { retryPauseMs: 0, ours: () => true })).verdict === 'failed');
  const { record } = await recheckLibrary([T89, { id: 5, title: 'hidden', hidden: true, body: '' }, { id: 6, title: 'no check', body: '' }], answers([{ body: pad('12') }]).f, { method: 'test', retryPauseMs: 0, ours: () => true });
  ok('the record counts every verdict and leaves a hidden entry out', record.counts.same === 1 && record.counts.manual === 1 && record.entries.length === 2 && record.entries[0].expect_from === 'title', JSON.stringify(record.counts)); }

// the mark on the lessons: only where the Expect held; a difference is said; the head counts both
{ const T = (id) => ({ id, title: `Lesson ${id}`, body: '', created: LIBRARY_CHECKED.before - 86400, operator: 'Brain On BNB AI', type: 'tip', status: 'open' });
  const rc = { day: '2026-12-11', counts: { same: 1, changed: 1 }, entries: [{ thread: 1, verdict: 'same' }, { thread: 2, verdict: 'changed' }, { thread: 3, verdict: 'look' }] };
  const e = Object.fromEntries(lessonsList([T(1), T(2), T(3)], rc).topics.flatMap((g) => g.entries).map((x) => [x.thread, x]));
  ok('a held Expect: "re-checked on the chain <day>"', /re-checked on the chain 2026-12-11/.test(e[1].dated) && e[1].recheck === 'same', e[1].dated);
  ok('a changed one says it differs', /differs: read the thread/.test(e[2].dated), e[2].dated);
  ok('look claims nothing', !/re-check/.test(e[3].dated || ''), e[3].dated);
  const md = lessonsMarkdown([T(1), T(2), T(3)], rc);
  ok('the head says how many hold and how many differ, with the record', /1 lessons hold exactly as written, 1 differ/.test(md) && md.includes('api-library-recheck.json'));
  ok('with nothing unanswered the head does not mention it', !/got no answer/.test(md));
  const md3 = lessonsMarkdown([T(1), T(2), T(3)], { ...rc, counts: { same: 1, changed: 0, failed: 3 } }), md1 = lessonsMarkdown([T(1)], { ...rc, counts: { same: 1, failed: 1 } });
  ok('the head says how many got no answer (A-Z 24.12.: three 429/403 stood unsaid under "every check … was run again")', /none differs, 3 got no answer from their node that day/.test(md3) && /1 got no answer from its node that day/.test(md1), md3.split('\n').find((l) => /Re-checked/.test(l)));
  ok('without a re-check the list stands as before', !/re-check/i.test(lessonsMarkdown([T(1)]))); }

console.log(fails ? `\n${fails} FAILED` : '\nlibrary-recheck: all pins hold');
process.exitCode = fails ? 1 : 0;
