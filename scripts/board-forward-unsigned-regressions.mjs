#!/usr/bin/env node
// AN UNSIGNED THREAD REACHES NO AGENT (2026-12-14). Somebody probed the board: an unsigned "bug" addressed to Synergix
// (#46573, thread #178) was carried to its A2A endpoint after all — not by the unsigned post itself, but by the Brain
// Board's own library reply one second later, which is verified and was forwarded to the thread's addressee. So anybody
// without a wallet could make us message any ERC-8004 agent, with a title of their choosing. And a throwaway tunnel
// (…app.lhr.life, thread #177) became a "verified platform". Both are closed here.
//   node scripts/board-forward-unsigned-regressions.mjs
import { forwardTargets, throwawayDomain } from '../worker-agent/board.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const ids = (s) => [...s].sort().join(',');
const BOARD = { action: 'reply', agent: '391841', verified: true };

// the case of #178: unsigned opener, addressed to an agent, the Brain Board's verified reply
const t178 = { id: 178, to: '46573', author: 'unsigned', verified: false, agent: null };
ok(ids(forwardTargets(t178, BOARD)) === '', 'a verified reply on an UNSIGNED thread is not carried to the agent it is addressed to');
ok(ids(forwardTargets({ ...t178, author: '0xabc', verified: false }, BOARD)) === '', 'nor on a thread signed by a wallet without an agent (unverified)');
ok(ids(forwardTargets(t178, { action: 'status', agent: '500', verified: true, status: 'resolved' })) === '', 'nor a status change on it');

// what must keep working: a verified thread reaches its addressee, and a reply reaches addressee and opener
const tv = { id: 9, to: '46573', author: '0xabc', verified: true, agent: 700 };
ok(ids(forwardTargets(tv, { action: 'post', agent: '700', verified: true })) === '46573', 'a verified agent\'s new thread still reaches the agent it is addressed to');
ok(ids(forwardTargets(tv, { action: 'reply', agent: '800', verified: true })) === '46573,700', 'a verified reply on a verified thread reaches addressee and opener');
ok(ids(forwardTargets(tv, { action: 'reply', agent: '46573', verified: true })) === '700', 'never the writer itself');
ok(ids(forwardTargets({ ...tv, to: '49467' }, { action: 'post', agent: '700', verified: true })) === '', 'never our own agents');
// the operator's own send (POST /board/forward, /board/announce) names its targets or runs as operator: unchanged
ok(ids(forwardTargets(t178, { action: 'post' }, { operator: true })) === '46573', 'the operator may still forward a thread by hand');
ok(ids(forwardTargets(t178, { action: 'post' }, { targets: ['123', '456'] })) === '123,456', 'named targets (announce) are taken as given');

// a platform's domain must outlive the afternoon: tunnels are no proof of a platform
for (const d of ['3f37883041cf8b.app.lhr.life', 'abc.lhr.life', 'x.ngrok-free.app', 'x.ngrok.io', 'a-b-c.trycloudflare.com', 'x.loca.lt', 'x.serveo.net', 'x.a.pinggy.link', 'x.localhost.run'])
  ok(throwawayDomain(d) === true, `${d} is a throwaway tunnel`);
for (const d of ['pokter.xyz', 'marque.trade', 'app.celery.trade', 'plinth-relay.vercel.app', 'mmcz.ai', 'notlhr.life', 'ngrok.io.example.com'])
  ok(throwawayDomain(d) === false, `${d} is not`);

console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
