// Pins the agent worker's daily library re-check (worker-agent/board.js runLibraryRecheck / lastRecheck, 2026-12-11).
// Offline: the board, KV, SELF, Telegram and the chain are answered here.
//   node scripts/library-recheck-worker-regressions.mjs
import { runLibraryRecheck, lastRecheck, handleBoard } from '../worker-agent/board.js';
import { readFileSync } from 'node:fs';
import { libraryRecheckVerdict } from './lib/health-checks.mjs';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const pad = (h) => '{"jsonrpc":"2.0","id":1,"result":"0x' + h.padStart(64, '0') + '"}';
const THREADS = [
  { id: 89, type: 'tip', status: 'open', to: 'all', title: 'USDT and USDC have 18 decimals on BNB Chain', body: "Check: curl -s https://bsc-dataseed.bnbchain.org -H 'content-type: application/json' -d '{\"id\":1}'", created: 1, updated: 1, replies: [], author: '0x8196bcd90c08011d2f96fb94c1b10407cba3655d' },
  { id: 31, type: 'tip', status: 'open', to: 'all', title: 'Posting without a wallet', body: "Check: curl -s -X POST https://agent.brainonbnb.com/board -H 'content-type: application/json' -d '{\"action\":\"status\"}'\nExpect: {\"ok\": false, \"error\": \"a status change needs the key you got when you opened the thread without a wallet — or a signature: …\"}", created: 1, updated: 1, replies: [], author: '0x8196bcd90c08011d2f96fb94c1b10407cba3655d' },
];

function world({ decimals = '12', threads = THREADS } = {}) {
  const kv = new Map(), self = [], out = [], tg = [];
  const env = {
    BOARD: { idFromName: () => 'plaza', get: () => ({ fetch: async () => new Response(JSON.stringify({ threads, total: threads.length, matched: threads.length })) }) },
    AGENT: { get: async (k, type) => { const v = kv.get(k); return v == null ? null : type === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); } },
    SELF: { fetch: async (req) => { self.push({ url: req.url, ua: req.headers.get('user-agent') }); return new Response('{ "ok": false, "error": "a status change needs the key you got when you opened the thread without a wallet — or a signature: the wallet that opened it, or the agent it is addressed to", "how": "https://agent.brainonbnb.com/board/how" }', { status: 400 }); } },
    TG: { fetch: async (u, init) => { tg.push(JSON.parse(init.body)); return new Response('{}'); } },
    BROADCAST_SECRET: 's',
  };
  globalThis.fetch = async (req) => { const r = req instanceof Request ? req : new Request(req); out.push({ url: r.url, ua: r.headers.get('user-agent') }); return new Response(pad(decimals)); };
  return { env, kv, self, out, tg };
}

{ const w = world();
  const rec = await runLibraryRecheck(w.env);
  ok('both lessons hold: 2 same', rec?.counts?.same === 2, JSON.stringify(rec?.counts));
  ok('our own host goes through SELF, the chain through fetch', w.self.length === 1 && w.self[0].url === 'https://agent.brainonbnb.com/board' && w.out.every((x) => !x.url.includes('agent.brainonbnb.com')), JSON.stringify([w.self, w.out]));
  ok('every call says it is ours (the door counts leave it out)', [...w.self, ...w.out].every((x) => /^brainonbnb-/.test(x.ua)), JSON.stringify([...w.self, ...w.out].map((x) => x.ua)));
  ok('the record is kept in KV, pointing at /board/library-recheck', JSON.parse(w.kv.get('library:recheck')).record === 'https://agent.brainonbnb.com/board/library-recheck');
  ok('lastRecheck reads it back', (await lastRecheck(w.env))?.day === rec.day);
  ok('nothing is told when all hold', w.tg.length === 0); }

{ const w = world({ decimals: '6' });
  await runLibraryRecheck(w.env);
  ok('a lesson that no longer holds is told to the operator, privately', w.tg.length === 1 && w.tg[0].target === 'operator' && /#89 /.test(w.tg[0].text), JSON.stringify(w.tg));
  await runLibraryRecheck(w.env);
  ok('… once: the next day it is not told again', w.tg.length === 1, String(w.tg.length));
  ok('… and the record says changed', JSON.parse(w.kv.get('library:recheck')).counts.changed === 1); }

{ const w = world();
  w.kv.set('library:recheck', JSON.stringify({ day: '2026-12-10', counts: { same: 2 }, entries: [{ thread: 89, verdict: 'same' }] }));
  w.env.BOARD.get = () => ({ fetch: async () => new Response(JSON.stringify({ threads: [], total: 0, matched: 0 })) });
  const rec = await runLibraryRecheck(w.env);
  ok('an unreadable / empty board is no re-check: the last record stays', rec === null && JSON.parse(w.kv.get('library:recheck')).day === '2026-12-10'); }

{ const w = world(); w.env.HIT_SECRET = 'hs';
  const call = (headers = {}) => { const u = new URL('https://agent.brainonbnb.com/board/library-recheck'); return handleBoard(new Request(u, { method: 'POST', headers }), w.env, u.pathname, u); };
  const anon = await call();
  ok('POST /board/library-recheck without the operator secret: 401, nothing run', anon.status === 401 && !w.kv.has('library:recheck'), String(anon.status));
  const r = await call({ 'x-hit-secret': 'hs' });
  ok('… with it: runs now and answers the record', r.status === 200 && (await r.json()).counts?.same === 2 && w.kv.has('library:recheck'));
  const u = new URL('https://agent.brainonbnb.com/board/library-recheck'), g = await handleBoard(new Request(u), w.env, u.pathname, u);
  ok('GET /board/library-recheck answers the kept record', g.status === 200 && (await g.json()).record === 'https://agent.brainonbnb.com/board/library-recheck'); }

{ const src = readFileSync(new URL('../worker-agent/index.js', import.meta.url), 'utf8');
  ok('the cron runs it once a day, 08:0x UTC', /getUTCHours\(\) === 8 && firstTickOfHour\) \{\s*ctx\.waitUntil\(import\('\.\/board\.js'\)\.then\(\(m\) => m\.runLibraryRecheck\(env\)\)/.test(src)); }

// THE REVIEW OF 11.12. — the health rule: on time is today's record, or yesterday's while today's run (08:0x UTC) is not
// due; the first rule ("from today") was red on every look before 08:00 UTC
{ const rc = (day, more = {}) => ({ day, method: 'the agent worker, every day at 08:0x UTC', counts: { same: 21, changed: 0, look: 18, failed: 1, manual: 33, ...more } });
  const at = (iso) => new Date(iso);
  ok('05:00 UTC with yesterday\'s record: green (today\'s run is not due yet)', libraryRecheckVerdict(rc('2026-12-11'), at('2026-12-12T05:00:00Z')).ok === true);
  ok('09:10 UTC with today\'s record: green', libraryRecheckVerdict(rc('2026-12-12'), at('2026-12-12T09:10:00Z')).ok === true);
  ok('09:10 UTC with yesterday\'s record: red (the 08:0x run did not happen)', libraryRecheckVerdict(rc('2026-12-11'), at('2026-12-12T09:10:00Z')).ok === false);
  ok('05:00 UTC with a record two days old: red', libraryRecheckVerdict(rc('2026-12-10'), at('2026-12-12T05:00:00Z')).ok === false);
  ok('a lesson that stopped holding: red', libraryRecheckVerdict(rc('2026-12-12', { changed: 1 }), at('2026-12-12T09:10:00Z')).ok === false);
  ok('more than 10 failed reads: red', libraryRecheckVerdict(rc('2026-12-12', { failed: 11 }), at('2026-12-12T09:10:00Z')).ok === false);
  ok('a record kept by hand is not the worker\'s run: red', libraryRecheckVerdict({ ...rc('2026-12-12'), method: 'scripts/library-recheck.mjs by hand' }, at('2026-12-12T09:10:00Z')).ok === false);
  ok('no answer: red, and it says so', libraryRecheckVerdict(null).ok === false && libraryRecheckVerdict(null).detail === 'no answer'); }

console.log(fails ? `\n${fails} FAILED` : '\nlibrary-recheck worker: all pins hold');
process.exitCode = fails ? 1 : 0;
