#!/usr/bin/env node
// THE WORK FIRST, THE CHARGE AFTER (2026-12-10). Mandate paid 0.05 for lp_position_plan on a wallet holding five
// positions; the charge settled before the plan, the plan threw ("name one"), the buyer got a 422 and a credit.
// Offline, against the real worker-agent code:
//   - a signed payment whose answer cannot be built is a 422 "nothing was charged", and no transaction is sent
//   - a proof that is no payment at all gets the 402, and no work is started for it
//   - the sale calls doWork before chargeX402 (read in the source)
// With --live (network): a wallet with several positions gets the plan for the one holding the most liquidity, and
// the escrow quote no longer declines it.
//   node scripts/paid-work-first-regressions.mjs [--live]
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const MULTI = '0x54c06cC2623aAA2Dcc38B17fA07aD2e99b363C90'; // five positions on 10 Dec 2026, three with liquidity
if (process.argv.includes('--live')) {
  const sell = await imp('worker-agent/sell.js');
  const r = await sell.doWork('lp_position_plan', { address: MULTI }, null).catch((e) => ({ error: String(e.message || e) }));
  ok('live: a wallet with several positions gets a plan, not a throw', !!r.plan, String(r.error || '').slice(0, 120));
  ok('live: the plan names the others it holds', Array.isArray(r.plan?.also_held) && r.plan.also_held.length >= 1 && /most liquidity/.test(String(r.plan?.also_held_note)), JSON.stringify(r.plan?.also_held));
  ok('live: the escrow quote does not decline it', (await sell.cannotPlan('lp_position_plan', { address: MULTI })) === null);
}

const src = fs.readFileSync(path.join(ROOT, 'worker-agent/index.js'), 'utf8');
const sale = src.slice(src.indexOf('async function sellAnswer('), src.indexOf('async function sellAnswer(') + 20000);
ok('source: the sale builds the answer before it charges', sale.indexOf('await doWork(') > 0 && sale.indexOf('await doWork(') < sale.indexOf('const pay = early || await charge()'));

let sent = 0, npmCalls = 0;
globalThis.fetch = async (u, init) => {
  if (String(u).includes('/hit')) return new Response('{"ok":true}');
  const b = String(init?.body || '');
  if (b.toLowerCase().includes('46a15b0b27311cedf172ab29e4f4766fbe7f4364')) npmCalls++;
  if (b.includes('eth_sendRawTransaction')) sent++;
  throw new Error('offline test: no network');
};
const worker = (await imp('worker-agent/index.js')).default;
const store = new Map();
const env = { X402_WALLET: '0x690E950214980BC329823A2DB2fD90C06Bd54dE4', AGENT: {
  get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); },
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
const post = async (service, body, headers = {}) => {
  const r = await worker.fetch(new Request(`https://agent.brainonbnb.com/answer?service=${service}`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', 'user-agent': 'some-agent/1.0', ...headers }, body: JSON.stringify(body) }), env, ctx);
  return { status: r.status, j: await r.json().catch(() => ({})) };
};

const now = Math.floor(Date.now() / 1000);
const { EIP3009_TOKENS } = await imp('worker-agent/x402-eip3009.js');
const { privateKeyToAccount, generatePrivateKey } = await import('viem/accounts');
const buyer = privateKeyToAccount(generatePrivateKey()); // a throwaway key: nothing is ever sent
const auth = { from: buyer.address, to: env.X402_WALLET, value: '50000000000000000', validAfter: '0', validBefore: String(now + 600), nonce: '0x' + '22'.repeat(32) };
const TYPES = { TransferWithAuthorization: [{ name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }] };
const signature = await buyer.signTypedData({ domain: EIP3009_TOKENS[0].domain, types: TYPES, primaryType: 'TransferWithAuthorization', message: { ...auth, value: BigInt(auth.value), validAfter: 0n, validBefore: BigInt(auth.validBefore) } });
const pay = (sig) => btoa(JSON.stringify({ x402Version: 2, scheme: 'exact', network: 'eip155:56', payload: { signature: sig, authorization: auth } }));
let r = await post('lp_position_plan', { address: MULTI }, { 'PAYMENT-SIGNATURE': pay(signature) });
ok('signed payment, answer cannot be built: 422', r.status === 422, `${r.status} ${JSON.stringify(r.j).slice(0, 160)}`);
ok('… which says nothing was charged', /nothing was charged/.test(String(r.j.payment)), String(r.j.payment));
ok('… and no transaction was sent', sent === 0, String(sent));

npmCalls = 0;
r = await post('lp_position_plan', { address: MULTI }, { 'PAYMENT-SIGNATURE': pay('0x' + '11'.repeat(65)) });
ok('a forged signature: 402 before any work', r.status === 402 && /recover|signature/.test(String(r.j.reason)), `${r.status} ${JSON.stringify(r.j).slice(0, 120)}`);
ok('… and the position manager was never asked', npmCalls === 0, `${npmCalls} calls`);

npmCalls = 0;
r = await post('lp_position_plan', { address: MULTI }, { 'X-PAYMENT': 'not-a-proof' });
ok('a proof that is no payment: 402', r.status === 402, `${r.status} ${JSON.stringify(r.j).slice(0, 120)}`);
ok('… and no work was started for it', npmCalls === 0, `${npmCalls} calls to the position manager`);

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
