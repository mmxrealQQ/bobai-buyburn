#!/usr/bin/env node
// THE PAID PATH AFTER THE REVIEW OF 14 DEC (operator's go). Offline, against the real worker-agent code:
//   (A) several Permit2 payments against one balance: earlier payments of the same wallet that still wait in our queue
//       are added up, and the wallet must hold them and this one — never refusing for money already sent on;
//   (B) a transfer hash that cannot pay (random hex, somebody's failed transfer) gets no work done; "not found" is asked
//       again for a few seconds (a transfer sent a moment ago), and one that confirms meanwhile is worked on as before;
//   (C) the free first answer is taken by one request at a time; a failed answer gives it back.
// No network: the node is a table here.
//   node scripts/paid-path-1214-regressions.mjs
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

// what the node answers, by method: a receipt per hash, everything else fails (offline)
const receipts = new Map(); let rpcCalls = [];
globalThis.fetch = async (u, init) => {
  if (String(u).includes('/hit')) return new Response('{"ok":true}');
  let body = null; try { body = JSON.parse(init?.body || 'null'); } catch { /* not json */ }
  if (body && body.method) {
    rpcCalls.push(body.method);
    if (body.method === 'eth_getTransactionReceipt') return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: receipts.get(String(body.params[0]).toLowerCase()) ?? null }));
    if (body.method === 'eth_blockNumber') return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: '0x100000' }));
  }
  throw new Error('offline test: no network');
};
const idx = await imp('worker-agent/index.js'), worker = idx.default;
const { QUEUE_PREFIX, permit2Id } = await imp('shared/x402-permit2.js');

// ---- (A)
{ const FROM = '0x' + 'a1'.repeat(20), USDC = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', OTHER = '0x' + 'b2'.repeat(20);
  const pay = (nonce, from = FROM, token = USDC, amount = '50000') => ({ permit2Authorization: { from, nonce: String(nonce), permitted: { token, amount } } });
  const kv = new Map(); let lists = 0;
  const env = { AGENT: { get: async (k) => kv.get(k) ?? null, list: async ({ prefix }) => { lists++; return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } } };
  const q = (p, state) => kv.set(QUEUE_PREFIX + permit2Id(p), JSON.stringify({ payload: p, state }));
  let reads = 0; const bal = (n) => async () => { reads++; return '0x' + BigInt(n).toString(16); };
  ok('A: nothing waits: accepted, and the balance is not even read', (await idx.permit2Shortfall(env, pay(1), bal(0))) === null && reads === 0);
  q(pay(1), 'pending');
  let r = await idx.permit2Shortfall(env, pay(2), bal(50000));
  ok('A: one payment waits and the wallet holds one: the second permit is refused', typeof r === 'string' && /1 earlier payment from this wallet still waits/.test(r) && /Nothing was charged/.test(r), String(r));
  ok('A: … the wallet holds both: accepted', (await idx.permit2Shortfall(env, pay(2), bal(100000))) === null);
  ok('A: the same payment sent again is not counted against itself', (await idx.permit2Shortfall(env, pay(1), bal(50000))) === null);
  q(pay(1), 'sent');
  ok('A: a payment already sent on may have left the wallet: not counted, the payer is not refused', (await idx.permit2Shortfall(env, pay(2), bal(50000))) === null);
  q(pay(1), 'settled'); q(pay(7), 'failed');
  ok('A: settled and failed ones are not counted', (await idx.permit2Shortfall(env, pay(2), bal(50000))) === null);
  q(pay(3, OTHER), 'pending'); q(pay(4, FROM, '0x' + 'cc'.repeat(20)), 'pending');
  ok('A: another wallet\'s payment, or one in another coin, is not this wallet\'s debt', (await idx.permit2Shortfall(env, pay(2), bal(50000))) === null);
  q(pay(5), 'pending'); q(pay(6), 'pending');
  r = await idx.permit2Shortfall(env, pay(2), bal(149999));
  ok('A: two wait: three times the amount is needed', /2 earlier payments/.test(String(r)) && (await idx.permit2Shortfall(env, pay(2), bal(150000))) === null, String(r));
  ok('A: a balance that cannot be read changes nothing', (await idx.permit2Shortfall(env, pay(2), async () => { throw new Error('rpc down'); })) === null);
  ok('A: a queue that cannot be listed changes nothing', (await idx.permit2Shortfall({ AGENT: { list: async () => { throw new Error('kv'); } } }, pay(2), bal(0))) === null);
  ok('A: a mixed-case sender is the same wallet', typeof (await idx.permit2Shortfall(env, pay(2, FROM.toUpperCase().replace('0X', '0x')), bal(50000))) === 'string'); }

// ---- the worker, offline
const store = new Map(); const locks = new Map(); let lockLog = [];
const CLAIMS = { idFromName: () => 'claims', get: () => ({ fetch: async (u, init) => { const b = JSON.parse(init.body); lockLog.push(b.op + ' ' + b.key);
  if (b.op === 'take') { const cur = locks.get(b.key); if (cur && cur !== b.owner) return Response.json({ ok: false, held: true }); locks.set(b.key, b.owner); return Response.json({ ok: true }); }
  if (b.op === 'release') { if (locks.get(b.key) === b.owner) locks.delete(b.key); return Response.json({ ok: true }); }
  return Response.json({ ok: true, n: 1 }); } }) };
const env = { X402_WALLET: '0x690E950214980BC329823A2DB2fD90C06Bd54dE4', CLAIMS, AGENT: {
  get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); },
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
const post = async (service, body, headers = {}) => {
  const r = await worker.fetch(new Request(`https://agent.brainonbnb.com/answer?service=${service}`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'some-agent/1.0', ...headers }, body: JSON.stringify(body) }), env, ctx);
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
const TASK = { task: 'grid for CAKE 0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82, 10 levels' };

// ---- (B) every request first quotes $BOBAI for its terms (a pool read, as before); the WORK is what is read after the
// receipt. For a proof that cannot pay, nothing may be read after it.
{ const afterReceipt = () => { const i = rpcCalls.lastIndexOf('eth_getTransactionReceipt'); return i < 0 ? -1 : rpcCalls.length - 1 - i; };
  const FAILED = '0x' + 'f1'.repeat(32), NOPAY = '0x' + 'e2'.repeat(32), UNKNOWN = '0x' + 'd3'.repeat(32);
  receipts.set(FAILED, { status: '0x0', logs: [], blockNumber: '0xfffff', from: '0x' + '11'.repeat(20) });
  receipts.set(NOPAY, { status: '0x1', logs: [], blockNumber: '0xfffff', from: '0x' + '11'.repeat(20) });
  rpcCalls = []; let r = await post('grid_plan', TASK, { 'X-PAYMENT': 'not-a-proof' });
  const quoteOnly = rpcCalls.length;
  ok('B: a proof that is no payment at all is refused before any work, as before', r.status === 402 && afterReceipt() === -1, `${r.status} ${rpcCalls.join(',')}`);
  rpcCalls = []; let t0 = Date.now(); r = await post('grid_plan', TASK, { 'X-PAYMENT': UNKNOWN });
  ok('B: a hash the chain does not know (64 random hex): asked four times over a few seconds, then 402 — no work', r.status === 402 && /transaction not found/.test(String(r.j.reason)) && rpcCalls.filter((m) => m === 'eth_getTransactionReceipt').length === 4 && afterReceipt() === 0 && Date.now() - t0 >= 4000, `${r.status} ${JSON.stringify(r.j).slice(0, 140)} ${rpcCalls.join(',')}`);
  // a transfer sent a moment ago: not found at first, there on the second ask, and it pays 0.05 USD1 to our wallet
  const USD1 = '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d', TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', p32 = (a) => '0x' + a.slice(2).toLowerCase().padStart(64, '0');
  const FRESH = '0x' + 'c4'.repeat(32), PAYER = '0x' + '77'.repeat(20);
  setTimeout(() => receipts.set(FRESH, { status: '0x1', blockNumber: '0xfffff', from: PAYER, logs: [{ address: USD1, topics: [TOPIC, p32(PAYER), p32(env.X402_WALLET)], data: '0x' + (50000000000000000n).toString(16).padStart(64, '0') }] }), 800);
  rpcCalls = []; r = await post('grid_plan', TASK, { 'X-PAYMENT': FRESH });
  ok('B: a transfer that confirms while we ask is worked on as before (offline the work fails: 422, the transfer stays unused)', r.status === 422 && /stays unused|not claimed/.test(String(r.j.payment)) && afterReceipt() > 0, `${r.status} ${JSON.stringify(r.j).slice(0, 200)} ${rpcCalls.join(',')}`);
  rpcCalls = []; r = await post('grid_plan', TASK, { 'X-PAYMENT': FAILED });
  ok('B: a transfer that failed on chain: 402 with its reason', r.status === 402 && /failed on-chain/.test(String(r.j.reason)), `${r.status} ${JSON.stringify(r.j).slice(0, 140)}`);
  ok('B: … and no work was done for it', afterReceipt() === 0, rpcCalls.join(','));
  rpcCalls = []; r = await post('grid_plan', TASK, { 'X-PAYMENT': NOPAY });
  ok('B: a transaction that paid us nothing: 402, no work', r.status === 402 && /paid 0/.test(String(r.j.reason)) && rpcCalls.filter((m) => m !== 'eth_getTransactionReceipt').length <= quoteOnly + 1 && rpcCalls.slice(rpcCalls.indexOf('eth_getTransactionReceipt')).every((m) => m === 'eth_getTransactionReceipt'), `${r.status} ${JSON.stringify(r.j).slice(0, 140)} ${rpcCalls.join(',')}`);
  store.set('paid:' + NOPAY, JSON.stringify({ state: 'delivered' }));
  rpcCalls = []; r = await post('grid_plan', TASK, { 'X-PAYMENT': NOPAY });
  ok('B: a payment already used: 402, no work, not even the receipt', r.status === 402 && /already been used/.test(String(r.j.reason)) && afterReceipt() === -1 && rpcCalls.length <= quoteOnly + 1, `${r.status} ${JSON.stringify(r.j).slice(0, 140)} ${rpcCalls.join(',')}`); }

// ---- (C)
{ const k = await idx.trialKeyOf(new Request('https://x', { headers: { 'cf-connecting-ip': '203.0.113.7' } })), key = `trial:grid_plan:${k}`;
  store.clear(); locks.clear(); lockLog = [];
  let r = await post('grid_plan', TASK);
  ok('C: the free answer is asked for under a lock', lockLog[0] === 'take ' + key, lockLog.join(' | '));
  ok('C: an answer that could not be made gives the free answer back', r.status === 422 && lockLog.includes('release ' + key) && !locks.has(key) && ![...store.keys()].some((x) => x.startsWith('trial:')), `${r.status} ${lockLog.join(' | ')}`);
  locks.set(key, 'another-request'); lockLog = [];
  r = await post('grid_plan', TASK);
  ok('C: while another request of this caller takes it, a second one gets the price, not a second free answer', r.status === 402 && !('free_answer' in r.j), `${r.status} ${JSON.stringify(r.j).slice(0, 120)}`);
  ok('C: … and leaves the other\'s lock alone', locks.get(key) === 'another-request' && !lockLog.some((x) => x.startsWith('release')));
  locks.clear(); const noLock = { ...env, CLAIMS: { idFromName: () => 1, get: () => ({ fetch: async () => { throw new Error('do down'); } }) } };
  const rr = await worker.fetch(new Request('https://agent.brainonbnb.com/answer?service=grid_plan', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'some-agent/1.0' }, body: JSON.stringify(TASK) }), noLock, ctx);
  ok('C: a lock that cannot be asked changes nothing: the free answer is tried as before', rr.status === 422 && /still unused/.test(String((await rr.json()).free_answer)), String(rr.status)); }

console.log(fails ? `\n${fails} FAILED` : '\npaid path 14 Dec: all pins hold');
process.exit(fails ? 1 : 0);
