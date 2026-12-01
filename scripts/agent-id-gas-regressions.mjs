// agent-id-gas-regressions.mjs (2026-11-30): pins for the Agent ID gas gift (worker-agent/agent-id-gas.js), the one part
// of the Agent ID Book code that sends BNB. 0.0001 BNB once per Agent ID wallet that asked for its plan without gas;
// never twice, never past the caps, never on an unread balance, never without its own key.
// Fake chain + fake KV, no network. node scripts/agent-id-gas-regressions.mjs
import { giftDecision, offerGift, giftTick, giftStatus, GIFT_WEI, MAX_GIFTS, MAX_A_DAY } from '../worker-agent/agent-id-gas.js';
import { handleAgentId, ONBOARD_SCRIPT } from '../worker-agent/agent-id.js';
import { parseTransaction } from 'viem';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

const KEY = '0x' + '11'.repeat(32);
const A = '0x' + 'a1'.repeat(20), B = '0x' + 'b2'.repeat(20);
function kv(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
}
let sent = [], sendFails = false, giftBal = 10n ** 16n, watchEnv = null, markedAtSend = [];
let receiptOf = null, receiptErr = false, txKnown = false, nonceHex = '0x5';
globalThis.fetch = async (_u, init) => {
  const body = JSON.parse(init.body);
  const one = (b) => {
    if (b.method === 'eth_chainId') return '0x38';
    if (b.method === 'eth_getBalance') return '0x' + giftBal.toString(16);
    if (b.method === 'eth_getTransactionCount') return nonceHex;
    if (b.method === 'eth_getTransactionReceipt') { if (receiptErr) throw new Error('rpc down'); return receiptOf; }
    if (b.method === 'eth_getTransactionByHash') return txKnown ? { hash: b.params[0], nonce: '0x5', blockHash: null, blockNumber: null, from: '0x' + '00'.repeat(20), to: A, value: '0x0', gas: '0x5208', gasPrice: '0x5f5e100', input: '0x', type: '0x0', v: '0x93', r: '0x1', s: '0x1', transactionIndex: null } : null;
    if (b.method === 'eth_sendRawTransaction') { if (sendFails) throw new Error('rpc down'); sent.push(b.params[0]); if (watchEnv) markedAtSend.push(watchEnv.AGENT.m.get('aid:gas:sent:' + A)); return '0x' + 'ab'.repeat(32); }
    if (b.method === 'eth_blockNumber') return '0x1';
    return '0x0';
  };
  const ans = (b) => { try { return { jsonrpc: '2.0', id: b.id, result: one(b) }; } catch (e) { return { jsonrpc: '2.0', id: b.id, error: { code: -32000, message: e.message } }; } };
  const out = Array.isArray(body) ? body.map(ans) : ans(body);
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
};
const poor = { holds: true, place: 0, wei: 10n ** 12n };
const read = (map) => async (a) => (a in map ? map[a] : poor);

// the rule
const base = { ...poor, sentBefore: false, total: 0, today: 0 };
ok('rule: gives a poor Agent ID holder', giftDecision(base).give === true);
ok('rule: no Agent ID', giftDecision({ ...base, holds: false }).give === false);
ok('rule: already signed', giftDecision({ ...base, place: 3 }).give === false);
ok('rule: unread balance is not 0', giftDecision({ ...base, wei: null }).why === 'balance unread');
ok('rule: has the gas (0.00008)', giftDecision({ ...base, wei: 80000000000000n }).give === false && giftDecision({ ...base, wei: 79999999999999n }).give === true);
ok('rule: once ever', giftDecision({ ...base, sentBefore: true }).give === false);
ok('rule: cap', giftDecision({ ...base, total: MAX_GIFTS }).give === false && giftDecision({ ...base, total: MAX_GIFTS - 1 }).give === true);
ok('rule: day cap', giftDecision({ ...base, today: MAX_A_DAY }).why === 'day full');
ok('amount 0.0001 BNB', GIFT_WEI === 100000000000000n);

// off without its own key, or switched off
{
  const env = { AGENT: kv() };
  ok('no key: no offer', (await offerGift(env, A)) === null);
  ok('no key: tick off', (await giftTick(env, { read: read({}) })).off === true);
  ok('switch off', (await offerGift({ AGENT: kv(), GAS_GIFT_PRIVATE_KEY: KEY, AID_GAS_GIFT: 'off' }, A)) === null);
}

// offer -> tick -> sent once
{
  sent = []; sendFails = false;
  const env = { AGENT: kv(), GAS_GIFT_PRIVATE_KEY: KEY };
  const o = await offerGift(env, A.toUpperCase().replace('0X', '0x'));
  ok('offer: queued, says amount and time', o?.queued === true && o.amount_bnb === 0.0001 && /15 minutes/.test(o.arrives));
  ok('offer: queue key lowercase', env.AGENT.m.has('aid:gasq:' + A));
  watchEnv = env;
  const t = await giftTick(env, { read: read({}) });
  watchEnv = null;
  ok('marked pending, with its signed hash, before the transaction leaves', /"pending":true/.test(markedAtSend[0] || '') && /"tx":"0x[0-9a-f]{64}"/.test(markedAtSend[0] || ''));
  ok('tick: one transaction sent', sent.length === 1 && t.done?.[0]?.tx);
  const ptx = parseTransaction(sent[0]);
  ok('tx: to the wallet, 0.0001 BNB, chain 56, 21000 gas, no data', ptx.to?.toLowerCase() === A && ptx.value === GIFT_WEI && ptx.chainId === 56 && ptx.gas === 21000n && !ptx.data);
  ok('tick: marked with tx, queue gone', env.AGENT.m.get('aid:gas:sent:' + A)?.startsWith('0x') && !env.AGENT.m.has('aid:gasq:' + A));
  ok('tick: logged', JSON.parse(env.AGENT.m.get('aid:gas:log')).length === 1);
  await offerGift(env, A);
  ok('offer again: says given, not queued', !env.AGENT.m.has('aid:gasq:' + A));
  env.AGENT.m.set('aid:gasq:' + A, 'x');           // even if it got on the list somehow
  await giftTick(env, { read: read({}) });
  ok('never twice', sent.length === 1);
  const s = await giftStatus(env);
  ok('status: given 1, left cap-1, wallet named', s.given === 1 && s.left === MAX_GIFTS - 1 && /^0x[0-9a-fA-F]{40}$/.test(s.wallet));
}

// skips: signed, has gas, unread (kept), no Agent ID
{
  sent = [];
  const env = { AGENT: kv({ ['aid:gasq:' + A]: '1', ['aid:gasq:' + B]: '1' }), GAS_GIFT_PRIVATE_KEY: KEY };
  await giftTick(env, { read: read({ [A]: null, [B]: { holds: true, place: 2, wei: 0n } }) });
  ok('unread: nothing sent, kept on the list', sent.length === 0 && env.AGENT.m.has('aid:gasq:' + A));
  ok('signed meanwhile: dropped', !env.AGENT.m.has('aid:gasq:' + B));
}

// a send that fails after signing stays marked (2026-12-01): the node may have broadcast it; the next run reads the chain
{
  sent = []; sendFails = true;
  const env = { AGENT: kv({ ['aid:gasq:' + A]: '1' }), GAS_GIFT_PRIVATE_KEY: KEY };
  const t = await giftTick(env, { read: read({}) });
  ok('send failed: reported as pending, the run stops', !!t.done?.[0]?.pending && t.done.length === 1);
  ok('send failed: kept marked with its hash (never a second gift), still listed', /"pending":true/.test(env.AGENT.m.get('aid:gas:sent:' + A) || '') && env.AGENT.m.has('aid:gasq:' + A));
  sendFails = false;
}

// caps from the log; an empty gift wallet stops the run
{
  sent = [];
  const today = new Date().toISOString();
  const day = Array.from({ length: MAX_A_DAY }, (_, i) => ({ wallet: '0x' + String(i).padStart(40, '0'), tx: '0x', at: today }));
  const env = { AGENT: kv({ ['aid:gasq:' + A]: '1', 'aid:gas:log': JSON.stringify(day) }), GAS_GIFT_PRIVATE_KEY: KEY };
  await giftTick(env, { read: read({}) });
  ok('day full: nothing sent, kept for tomorrow', sent.length === 0 && env.AGENT.m.has('aid:gasq:' + A));
  const all = Array.from({ length: MAX_GIFTS }, (_, i) => ({ wallet: 'w' + i, tx: '0x', at: '2026-11-01T00:00:00Z' }));
  const env2 = { AGENT: kv({ 'aid:gas:log': JSON.stringify(all) }), GAS_GIFT_PRIVATE_KEY: KEY };
  const o = await offerGift(env2, A);
  ok('cap reached: no queue, says so', !o.queued && !env2.AGENT.m.has('aid:gasq:' + A));
  giftBal = 10n ** 13n;
  const env3 = { AGENT: kv({ ['aid:gasq:' + A]: '1' }), GAS_GIFT_PRIVATE_KEY: KEY };
  const t = await giftTick(env3, { read: read({}) });
  ok('gift wallet empty: nothing sent, kept', sent.length === 0 && env3.AGENT.m.has('aid:gasq:' + A) && /holds/.test(t.done?.[0]?.skipped || ''));
  giftBal = 10n ** 16n;
}

// the onboarding plan: no gas + key -> the gift is offered; the script waits for it
{
  const W = '0x' + 'c1'.repeat(20);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const b = JSON.parse(init.body);
    if (b.method === 'eth_getBalance') return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x0' }));
    if (b.method === 'eth_call') {
      const sel = b.params[0].data.slice(0, 10), to = b.params[0].to.toLowerCase();
      const r = sel === '0x58bb388a' ? '0x' + '0'.repeat(64 * 5) : '0x' + (to === '0x60b9262456de011f7d15a54cdd8c48baaa8b022f' ? '1' : '0').padStart(64, '0');
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: r }));
    }
    return realFetch(u, init);
  };
  const env = { AGENT: kv(), GAS_GIFT_PRIVATE_KEY: KEY };
  const u = new URL(`https://agent.brainonbnb.com/agent-id/onboard?wallet=${W}`);
  const p = await (await handleAgentId(new Request(u), env, '/agent-id/onboard', u)).json();
  ok('plan: stage still no-gas (counter unchanged)', p.stage === 'no-gas');
  ok('plan: gift queued and named in next', p.gas?.gift?.queued === true && /0\.0001 BNB/.test(p.next));
  ok('plan: wallet on the list', env.AGENT.m.has('aid:gasq:' + W));
  const p2 = await (await handleAgentId(new Request(u), { AGENT: kv() }, '/agent-id/onboard', u)).json();
  ok('plan without key: old advice', !p2.gas?.gift && /Send about 0\.0001 BNB/.test(p2.next));
  const g = await (await handleAgentId(new Request(new URL('https://agent.brainonbnb.com/agent-id/gas')), env, '/agent-id/gas', new URL('https://agent.brainonbnb.com/agent-id/gas'))).json();
  ok('GET /agent-id/gas answers', g.cap === MAX_GIFTS && g.each_bnb === 0.0001);
  ok('script waits for the gift', ONBOARD_SCRIPT.includes('gift?.queued') && ONBOARD_SCRIPT.includes('Gas arrived'));
  globalThis.fetch = realFetch;
}

// a gift left pending by a run that died or timed out is resolved from the chain (2026-12-01), never sent twice
{
  const H = '0x' + 'cd'.repeat(32), old = new Date(Date.now() - 5 * 60e3).toISOString();
  const pend = (extra = {}) => JSON.stringify({ pending: true, tx: H, raw: '0x', nonce: 5, at: old, ...extra });
  // mined and successful: logged, marked with its hash, off the list, nothing new sent
  sent = []; nonceHex = '0x6'; receiptOf = { blockHash: '0x' + '01'.repeat(32), blockNumber: '0x10', contractAddress: null, cumulativeGasUsed: '0x5208', effectiveGasPrice: '0x5f5e100', from: '0x' + '00'.repeat(20), gasUsed: '0x5208', logs: [], logsBloom: '0x' + '00'.repeat(256), status: '0x1', to: A, transactionHash: H, transactionIndex: '0x0', type: '0x0' };
  let env = { AGENT: kv({ ['aid:gasq:' + A]: '1', ['aid:gas:sent:' + A]: pend() }), GAS_GIFT_PRIVATE_KEY: KEY };
  await giftTick(env, { read: read({}) });
  ok('pending, mined: marked with its hash', env.AGENT.m.get('aid:gas:sent:' + A) === H);
  ok('pending, mined: logged once, nothing new sent', JSON.parse(env.AGENT.m.get('aid:gas:log') || '[]').filter((g) => g.tx === H).length === 1 && sent.length === 0);
  // an RPC error on the receipt: unread, kept as it is, nothing sent
  sent = []; receiptOf = null; receiptErr = true;
  env = { AGENT: kv({ ['aid:gasq:' + A]: '1', ['aid:gas:sent:' + A]: pend() }), GAS_GIFT_PRIVATE_KEY: KEY };
  await giftTick(env, { read: read({}) });
  ok('pending, receipt unread: kept, nothing sent', /"pending":true/.test(env.AGENT.m.get('aid:gas:sent:' + A) || '') && sent.length === 0);
  receiptErr = false;
  // not mined, but the node still has it and its nonce is free: the same signed tx is sent again, never a new one
  sent = []; nonceHex = '0x5'; txKnown = true;
  env = { AGENT: kv({ ['aid:gasq:' + A]: '1', ['aid:gas:sent:' + A]: pend({ raw: '0x02' }) }), GAS_GIFT_PRIVATE_KEY: KEY };
  await giftTick(env, { read: read({}) });
  ok('pending, nonce free: only the same tx again, the mark kept', sent.every((r) => r === '0x02') && /"pending":true/.test(env.AGENT.m.get('aid:gas:sent:' + A) || ''));
  // its nonce went to another tx and the hash is unknown: it can never land, the wallet is free again
  sent = []; nonceHex = '0x6'; txKnown = false;
  env = { AGENT: kv({ ['aid:gasq:' + A]: '1', ['aid:gas:sent:' + A]: pend() }), GAS_GIFT_PRIVATE_KEY: KEY };
  await giftTick(env, { read: read({}) });
  ok('pending, nonce taken elsewhere: the old mark is gone', !String(env.AGENT.m.get('aid:gas:sent:' + A) || '').includes(H));
  nonceHex = '0x5';
}

console.log(`agent-id-gas-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
