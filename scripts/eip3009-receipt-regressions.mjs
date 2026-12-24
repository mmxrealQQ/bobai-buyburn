// A SETTLEMENT THAT WAS SENT IS NOT "FAILED" BECAUSE ONE NODE WAS SLOW (A-Z 24.12.2026). settleEip3009 (worker-agent/
// x402-eip3009.js) asked one node for the receipt for 60 s and called no answer a failure: the buyer got a 402 while the
// transfer could still land, and the same payload sent again was refused as "nonce already used". Pinned here: what the
// chain's answer means (settleOutcome), when a used authorization is ours to take up again (usedOutcome), and, with a
// stand-in chain and a stand-in KV, settleEip3009 itself for a buyer who comes back (really signed authorizations; the
// send itself is not played here: it needs a wallet and a chain).
// Run: node scripts/eip3009-receipt-regressions.mjs
import { readFileSync } from 'node:fs';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { settleOutcome, usedOutcome, settleEip3009, EIP3009_TOKENS } from '../worker-agent/x402-eip3009.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

ok('a receipt that says success: settled', settleOutcome({ status: 'success' }, null) === 'settled');
ok('a receipt that says reverted: reverted, whatever the token says', settleOutcome({ status: 'reverted' }, true) === 'reverted' && settleOutcome({ status: 'reverted' }, null) === 'reverted');
ok('no receipt, the token says the authorization is spent: landed (the money is with us)', settleOutcome(null, true) === 'landed');
ok('no receipt, not spent: unknown, never "failed"', settleOutcome(null, false) === 'unknown');
ok('no receipt, the token not read either: unknown', settleOutcome(null, null) === 'unknown' && settleOutcome(undefined, undefined) === 'unknown');
const H = '0x' + 'ab'.repeat(32);
ok('a used authorization whose settlement we sent is taken up again', usedOutcome(H) === 'resume');
ok('a used authorization we never sent is spent elsewhere', usedOutcome(null) === 'used' && usedOutcome('') === 'used' && usedOutcome('0x12') === 'used' && usedOutcome('holder:x') === 'used');

const src = readFileSync(new URL('../worker-agent/x402-eip3009.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('export async function settleEip3009'));
ok('the hash is kept under the authorization before the receipt is waited for', body.indexOf('env.AGENT?.put(sentKey(message.from, message.nonce), hash.toLowerCase()') > 0 && body.indexOf('env.AGENT?.put(sentKey(') < body.indexOf('waitForTransactionReceipt'));
ok('no receipt from the first node: the others are asked', /if \(!rc\) for \(const c of others\) \{ rc = await c\.getTransactionReceipt\(\{ hash \}\)/.test(body));
ok('no receipt anywhere: the token is asked whether the authorization is spent', /if \(!rc\) for \(const c of others\) \{ spent = await c\.readContract\(\{ address: token\.address, abi: ABI, functionName: 'authorizationState'/.test(body));
ok('three nodes are known', (src.match(/const RPCS = \[([^\]]*)\]/)?.[1].split(',').length || 0) >= 3);
ok('"did not succeed" is said of no settlement any more', !/did not succeed/.test(body));
ok('a reverted one says nothing was taken; an unknown one says to send the same request again', /reverted on the chain: nothing was taken/.test(body) && /Send the same request again in a minute/.test(body) && /pending: true/.test(body));
ok('a used authorization is looked up before it is refused', body.indexOf("usedOutcome(sent) === 'resume') return { ok: true, tx: sent") > 0 && body.indexOf("usedOutcome(sent) === 'resume') return { ok: true") < body.indexOf("'this authorization nonce has already been used'"));
ok('the terms are checked before anything else (a resumed payment must still pay THIS price to OUR wallet)', body.indexOf('const bad = eip3009Mismatch(inner, { payTo, price });') > 0 && body.indexOf('eip3009Mismatch(inner, { payTo, price })') < body.indexOf('usedOutcome(sent)'));

const ix = readFileSync(new URL('../worker-agent/index.js', import.meta.url), 'utf8');
ok('the 402 of a settlement on its way says so and how to come back', /error: st\.pending \? 'payment on its way' : 'payment not accepted'/.test(ix) && /retry_after_seconds: 60/.test(ix));
// a resumed payment goes through the same one-time claim as any other: one transaction buys one answer
{ const at = ix.indexOf('const st = await settleEip3009(env, inner, { payTo, price });'), claim = ix.indexOf('claimPayment(env, tx, sold)', at);
  ok('after the settlement the transaction is claimed once, resumed or not', at > 0 && claim > at && claim - at < 6000, String(claim - at)); }

// THE BUYER WHO COMES BACK, played: a stand-in node that answers authorizationState, a stand-in KV
{
  const TYPES = { TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }] };
  const payTo = '0x690E950214980BC329823A2DB2fD90C06Bd54dE4', price = 50000000000000000n, buyer = privateKeyToAccount(generatePrivateKey());
  const now = Math.floor(Date.now() / 1000);
  const sign = async ({ token = EIP3009_TOKENS[0], to = payTo, value = price, validBefore = now + 300, nonce = '0x' + '5a'.repeat(32) } = {}) => {
    const message = { from: buyer.address, to, value, validAfter: 0n, validBefore: BigInt(validBefore), nonce };
    const signature = await buyer.signTypedData({ domain: token.domain, types: TYPES, primaryType: 'TransferWithAuthorization', message });
    return { signature, authorization: { from: buyer.address, to, value: String(value), validAfter: '0', validBefore: String(validBefore), nonce } };
  };
  const realFetch = globalThis.fetch; let calls = 0, spent = true, down = false;
  globalThis.fetch = async (url, init = {}) => {
    calls++; if (down) throw new Error('node down');
    const one = (q) => ({ jsonrpc: '2.0', id: q.id, result: q.method === 'eth_chainId' ? '0x38' : q.method === 'eth_call' ? '0x' + (spent ? '1' : '0').padStart(64, '0') : null });
    const q = JSON.parse(init.body || '{}');
    return new Response(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q)), { headers: { 'content-type': 'application/json' } });
  };
  const SENT = '0x' + 'cd'.repeat(32);
  const kv = (hash) => ({ AGENT: { get: async (k) => (hash && /^eip3009tx:0x[0-9a-f]{40}:0x[0-9a-f]{64}$/.test(k) ? hash : null), put: async () => {} } });
  const terms = { payTo, price };
  try {
    let r = await settleEip3009(kv(SENT), await sign(), terms);
    ok('spent on the chain and sent by us: the sale goes on with that transaction', r.ok === true && r.tx === SENT && r.resumed === true && r.value === price && r.label === 'USD1', JSON.stringify(r, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
    r = await settleEip3009(kv(null), await sign(), terms);
    ok('spent on the chain, never sent by us: refused as before', r.ok === false && /already been used/.test(r.reason), r.reason);
    r = await settleEip3009(kv(SENT), await sign({ validBefore: now - 60 }), terms);
    ok('the same after the signed window has run out: still taken up (the money arrived)', r.ok === true && r.resumed === true, r.reason || '');
    spent = false; r = await settleEip3009(kv(SENT), await sign({ validBefore: now - 60 }), terms);
    ok('window run out and NOT spent: refused, nothing is sent for it', r.ok === false && /expires too soon/.test(r.reason), r.reason);
    spent = true; r = await settleEip3009(kv(SENT), await sign({ token: EIP3009_TOKENS[1] }), terms);
    ok('a $U payment is taken up the same way (it had no other proof)', r.ok === true && r.resumed === true && r.label === '$U', r.reason || r.label);
    calls = 0; r = await settleEip3009(kv(SENT), await sign({ to: '0x000000000000000000000000000000000000dEaD' }), terms);
    ok('paid to another wallet: refused before the chain is asked, whatever is stored', r.ok === false && /authorization\.to must be/.test(r.reason) && calls === 0, r.reason + ' · calls ' + calls);
    r = await settleEip3009(kv(SENT), await sign({ value: price - 1n }), terms);
    ok('signed for less than this price: refused, whatever is stored', r.ok === false && /below the price/.test(r.reason), r.reason);
    r = await settleEip3009(kv(SENT), await sign({ value: price + 1n }), terms);
    ok('signed for more than this price: refused', r.ok === false && /above the price/.test(r.reason), r.reason);
    { const x = await sign(); x.authorization.from = '0x000000000000000000000000000000000000bEEF'; r = await settleEip3009(kv(SENT), x, terms);
      ok('another address put in as the payer: the signature does not match, refused', r.ok === false && /signature/.test(r.reason), r.reason); }
    down = true; r = await settleEip3009(kv(SENT), await sign(), terms);
    ok('the token cannot be read: nothing is assumed, refused with "try again"', r.ok === false && /could not be read/.test(r.reason), r.reason);
  } finally { globalThis.fetch = realFetch; }
}

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
