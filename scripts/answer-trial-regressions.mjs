#!/usr/bin/env node
// THE FIRST ANSWER FREE, THEN 0.05 (2026-12-09, operator's go). Offline, against the real worker-agent code:
//   - the price: every 402 for an answer asks 0.05 USD1 (50000000000000000), the escrow 0.05 $U from CUT_AT on, 0.10 before
//   - a POST without payment and without input is the 402, and it says the first answer is free
//   - a POST with input and no payment is the free answer; if it cannot be built the free answer stays unused (no key)
//   - a caller whose free answer is used gets the 402, saying so; a payment is never taken as a trial; our checks neither
// No network: every fetch fails, so a delivery fails on purpose (the success path is checked live after a deploy).
//   node scripts/answer-trial-regressions.mjs
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };
globalThis.fetch = async (u) => { if (String(u).includes('/hit')) return new Response('{"ok":true}'); throw new Error('offline test: no network'); };

const sell = await imp('worker-agent/sell.js');
ok('escrow: 0.10 $U for a quote signed before the cut', sell.escrowWei(sell.CUT_AT - 60) === 100000000000000000n);
ok('escrow: 0.05 $U from the cut on', sell.escrowWei(sell.CUT_AT + 60) === 50000000000000000n);
ok('escrow: every service shows 0.05 $U now', Object.values(sell.SERVICES).every((s) => s.price_display === '0.05 $U'), Object.values(sell.SERVICES).map((s) => s.price_display).join(','));

const worker = (await imp('worker-agent/index.js')).default;
const store = new Map();
const env = { X402_WALLET: '0x690E950214980BC329823A2DB2fD90C06Bd54dE4', AGENT: {
  get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); },
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
const post = async (service, body, headers = {}) => {
  const r = await worker.fetch(new Request(`https://agent.brainonbnb.com/answer?service=${service}`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'some-agent/1.0', ...headers }, body: JSON.stringify(body) }), env, ctx);
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
const trialKeys = () => [...store.keys()].filter((k) => k.startsWith('trial:'));

let r = await post('grid_plan', {});
ok('no input, no payment: the 402', r.status === 402, String(r.status));
ok('the 402 asks 0.05 USD1', (r.j.accepts || []).some((a) => String(a.amount || a.maxAmountRequired) === '50000000000000000'), JSON.stringify((r.j.accepts || []).map((a) => a.amount || a.maxAmountRequired)));
ok('the 402 says the first answer is free', /first answer .*is free/.test(String(r.j.first_answer_free)), String(r.j.first_answer_free));

r = await post('grid_plan', { task: 'grid for CAKE 0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82, 10 levels' });
ok('input, no payment, the read fails: 422, not a 402', r.status === 422, String(r.status));
ok('… and says the free answer is still unused', /still unused/.test(String(r.j.free_answer)), JSON.stringify(r.j).slice(0, 160));
ok('… and no trial key was written', trialKeys().length === 0, trialKeys().join(','));

const { trialKeyOf } = await imp('worker-agent/index.js');
const k = await trialKeyOf(new Request('https://x', { headers: { 'cf-connecting-ip': '203.0.113.7' } }));
ok('the trial key is a hash, not the IP', !!k && !k.includes('203') && k.length === 32, String(k));
// one IPv6 /64 is one caller (13.12.): before, every one of its 2^64 addresses had its own first answer
{ const key = (ip) => trialKeyOf(new Request('https://x', { headers: { 'cf-connecting-ip': ip } }));
  const a = await key('2001:db8:1:2:aaaa::1'), b = await key('2001:0db8:0001:0002:ffff:eeee:dddd:cccc'), c = await key('2001:db8:1:3::1');
  ok('two addresses of one IPv6 /64 share the free answer', a === b, `${a} ${b}`);
  ok('… another /64 has its own', a !== c);
  ok('an IPv4 written as IPv6 is that IPv4', (await key('::ffff:203.0.113.7')) === k);
  ok('two IPv4 addresses stay two callers', (await key('203.0.113.8')) !== k); }
store.set(`trial:grid_plan:${k}`, '2026-12-09T10:00:00Z');
r = await post('grid_plan', { task: 'grid for CAKE 0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' });
ok('free answer used: input without payment is the 402 again', r.status === 402, String(r.status));
ok('… which says it is used and the other agents still give one', /used/.test(String(r.j.first_answer_free)), String(r.j.first_answer_free));
r = await post('health_factor', {});
ok('another agent: its own free answer is still offered', /is free/.test(String(r.j.first_answer_free)), String(r.j.first_answer_free));

store.clear();
r = await post('grid_plan', { task: 'grid for CAKE 0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' }, { 'X-PAYMENT': 'not-a-proof' });
ok('a request with a payment is never a trial', r.status !== 200 && !('free_answer' in r.j), `${r.status} ${JSON.stringify(r.j).slice(0, 120)}`);
r = await post('grid_plan', { task: 'grid for CAKE 0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' }, { 'user-agent': 'brainonbnb-paycheck/1' });
ok('our own checks read the 402, never a trial', r.status === 402, String(r.status));

const idx = await (await worker.fetch(new Request('https://agent.brainonbnb.com/answer'), env, ctx)).json();
ok('GET /answer names the free first answer', /free/.test(String(idx.first_answer_free)));
ok('GET /answer quotes 0.05', /^0\.05 per answer/.test(String(idx.price)), String(idx.price).slice(0, 40));

// THE SERVICE NAMED IN THE BODY (2026-12-25): POST /answer with {"service":"health_factor"} and no ?service= was told
// "unknown service". The body's name counts when the address names none; the address wins when both are there.
{
  store.clear();
  const bare = async (body, q = '') => { const x = await worker.fetch(new Request('https://agent.brainonbnb.com/answer' + q, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.8', 'user-agent': 'brainonbnb-paycheck/1' }, body: body == null ? undefined : JSON.stringify(body) }), env, ctx); return { status: x.status, j: await x.json().catch(() => ({})) }; };
  const res = (x) => String((x.j.accepts || [])[0]?.resource || '');
  let b = await bare({ service: 'health_factor' });
  ok('POST /answer with the service in the body: the 402 of that service', b.status === 402 && /answer\?service=health_factor$/.test(res(b)), `${b.status} ${res(b) || b.j.error}`);
  b = await bare({ service: 'grid_plan' }, '?service=yield_plan');
  ok('the address wins over the body', b.status === 402 && /service=yield_plan$/.test(res(b)), `${b.status} ${res(b)}`);
  b = await bare({ service: 'constructor' });
  ok('a name in the body that is no service: 400, no terms', b.status === 400 && b.j.error === 'unknown service' && !b.j.accepts && !b.j.name_it, `${b.status} ${JSON.stringify(b.j).slice(0, 80)}`);
  b = await bare({ service: 42 });
  ok('a service that is not a word is no service: 400', b.status === 400 && b.j.error === 'unknown service', String(b.status));
  b = await bare(null);
  ok('POST /answer naming nothing: 400, and the answer says where to name it', b.status === 400 && /JSON body/.test(String(b.j.name_it)) && Array.isArray(b.j.services), `${b.status} ${String(b.j.name_it).slice(0, 60)}`);
  b = await bare({ service: 'nope_nothing' });
  ok('a named service that does not exist is not told "none was named"', b.status === 400 && !b.j.name_it, JSON.stringify(b.j).slice(0, 80));
}

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
