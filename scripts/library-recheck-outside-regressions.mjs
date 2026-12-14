#!/usr/bin/env node
// THE RE-CHECK RUNS ONLY OUR OWN COMMANDS (2026-12-14, the review after an outside probe). Anybody may post a tip
// without a wallet, a tip is a library entry, and the daily re-check sent the "Check: curl …" line of every entry: a
// stranger's URL, method, headers and body left our worker each morning. Now an outside entry's command is "manual".
//   node scripts/library-recheck-outside-regressions.mjs
import { recheckOne, recheckLibrary, cappedAnswer, MAX_ANSWER } from '../shared/library-recheck.js';
import { ourThread, OUR_WRITERS } from '../worker-agent/board.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const sent = []; const go = async (u, i) => { sent.push({ u, i }); return new Response('{"result":"0x12"}'); };
const CMD = `curl -s -X POST https://victim.example/api -H 'authorization: Bearer abc' -d '{"a":1}'`;
const outside = { id: 900, type: 'tip', author: 'unsigned', from: 'stranger', verified: false, title: 'x', body: `text\nCheck: ${CMD}\nExpect: 0x12` };
const OURW = [...OUR_WRITERS][0];

let r = await recheckOne(outside, go, { ours: ourThread, retryPauseMs: 0 });
ok(r.verdict === 'manual' && sent.length === 0, `an unsigned stranger's command is not sent (${r.verdict}: ${r.why || '-'})`);
r = await recheckOne({ ...outside, author: '0x' + 'ab'.repeat(20) }, go, { ours: ourThread, retryPauseMs: 0 });
ok(r.verdict === 'manual' && sent.length === 0, 'nor a wallet\'s that is not ours');
r = await recheckOne({ ...outside, verified: true, agent: 46573, author: '0x' + 'cd'.repeat(20) }, go, { ours: ourThread, retryPauseMs: 0 });
ok(r.verdict === 'manual' && sent.length === 0, 'nor a verified outside agent\'s');
r = await recheckOne(outside, go, { retryPauseMs: 0 });
ok(r.verdict === 'manual' && sent.length === 0, 'no test of "ours" given: nothing is run');
r = await recheckOne({ ...outside, replies: [{ id: 1, created: 5, author: '0x' + 'ee'.repeat(20), body: 'Check: curl -s https://other.example/x' }] }, go, { ours: ourThread, retryPauseMs: 0 });
ok(r.verdict === 'manual' && sent.length === 0, 'another writer\'s answer puts no command in either');
// ours still run
r = await recheckOne({ ...outside, author: OURW }, go, { ours: ourThread, retryPauseMs: 0 });
ok(r.verdict === 'same' && sent.length === 1 && sent[0].u === 'https://victim.example/api', `an entry of ours is run as before (${r.verdict})`);
sent.length = 0;
r = await recheckOne({ ...outside, body: 'a stranger\'s question, no command', replies: [{ id: 1, created: 5, operator: 'Brain On BNB AI', author: OURW, body: 'Check: curl -s https://bsc-dataseed.bnbchain.org\nExpect: 0x12' }] }, go, { ours: ourThread, retryPauseMs: 0 });
ok(r.verdict === 'same' && sent.length === 1, 'our operator\'s check line on a stranger\'s thread is run: the command is ours');
sent.length = 0;
const { record } = await recheckLibrary([outside, { ...outside, id: 901, author: OURW }], go, { ours: ourThread, retryPauseMs: 0 });
ok(record.counts.manual === 1 && record.counts.same === 1 && sent.length === 1, 'the whole run: one manual, one run');
ok(ourThread({ author: 'unsigned', from: 'test-board' }) === false && ourThread({ author: 'unsigned', platform: 'brainonbnb.com' }) === true && ourThread(null) === false, 'ours: our wallets, our agents, our platform — a name is nobody');
// an answer is read to a limit
const big = new Response(new ReadableStream({ start(c) { for (let i = 0; i < 40; i++) c.enqueue(new Uint8Array(64 * 1024).fill(97)); c.close(); } }));
const got = await cappedAnswer(big);
ok(got.length >= MAX_ANSWER && got.length <= MAX_ANSWER + 64 * 1024, `a 2.5 MB answer is read to ${got.length} characters, no further`);
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
