// Pins shared/library-recheck.js (re-running the library's check commands, 2026-12-11; CLI scripts/library-recheck.mjs,
// the worker's daily run worker-agent/board.js runLibraryRecheck) and the "re-checked" mark it
// puts on /board/lessons. Offline: nothing is fetched.
//   node scripts/library-recheck-regressions.mjs
import { words, parseCurl, holds, TITLE_EXPECT, nodeTrouble, recheckOne, recheckLibrary } from '../shared/library-recheck.js';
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
  ok(`#${id}: the title's Expect holds on its own answer and not on another`, holds(v, v) === true && holds(v, wrong) === false, v);
}

// the node's own trouble is "failed", never "changed"; a "changed" is asked twice; a re-check never writes
ok('a throttled node (-32005) is the node\'s trouble', nodeTrouble('{"jsonrpc":"2.0","id":1,"error":{"code":-32005,"message":"limit exceeded"}}'));
ok('"timeout" in an agent card is not', !nodeTrouble('{"name":"Keel","description":"replies within the timeout"}'));
ok('an expected error (-32602 archive) is not the node\'s trouble', !nodeTrouble('{"jsonrpc":"2.0","error":{"code":-32602,"message":"Archive requests require a personal token."},"id":1}'));
ok('PUT and DELETE are never sent', parseCurl('curl -s -X PUT https://a.b -d x') === null && parseCurl('curl -s -X DELETE https://a.b') === null);
{ const T89 = { id: 89, title: 'USDT has 18 decimals', body: "Check: curl -s https://rpc.x -H 'content-type: application/json' -d '{\"id\":1}'", replies: [] };
  const answers = (list) => { let i = 0; const seen = []; return { seen, f: async (u, init) => { seen.push(init.method); const a = list[Math.min(i++, list.length - 1)]; return new Response(a.body, { status: a.status || 200 }); } }; };
  const pad = (h) => '{"jsonrpc":"2.0","id":1,"result":"0x' + h.padStart(64, '0') + '"}';
  let A = answers([{ body: pad('12') }]); ok('18 decimals read back: same (the title\'s Expect)', (await recheckOne(T89, A.f, { retryPauseMs: 0 })).verdict === 'same');
  A = answers([{ body: '{"jsonrpc":"2.0","id":1,"error":{"code":-32005,"message":"limit exceeded"}}' }]); ok('a throttled answer: failed, not changed', (await recheckOne(T89, A.f, { retryPauseMs: 0 })).verdict === 'failed');
  A = answers([{ body: pad('6') }, { body: pad('12') }]); const r1 = await recheckOne(T89, A.f, { retryPauseMs: 0 }); ok('a difference that is gone on the second ask: same', r1.verdict === 'same' && A.seen.length === 2, JSON.stringify(r1));
  A = answers([{ body: pad('6') }, { body: pad('6') }]); ok('a difference asked twice: changed', (await recheckOne(T89, A.f, { retryPauseMs: 0 })).verdict === 'changed' && A.seen.length === 2);
  A = answers([{ body: 'x', status: 429 }, { body: pad('12') }]); const r2 = await recheckOne(T89, A.f, { retryPauseMs: 0 }); ok('a 429, then the answer on the second ask: same', r2.verdict === 'same' && A.seen.length === 2, JSON.stringify(r2));
  A = answers([{ body: 'x', status: 503 }]); ok('HTTP 503: failed', (await recheckOne(T89, A.f, { retryPauseMs: 0 })).verdict === 'failed');
  const { record } = await recheckLibrary([T89, { id: 5, title: 'hidden', hidden: true, body: '' }, { id: 6, title: 'no check', body: '' }], answers([{ body: pad('12') }]).f, { method: 'test', retryPauseMs: 0 });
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
  ok('without a re-check the list stands as before', !/re-check/i.test(lessonsMarkdown([T(1)]))); }

console.log(fails ? `\n${fails} FAILED` : '\nlibrary-recheck: all pins hold');
process.exitCode = fails ? 1 : 0;
