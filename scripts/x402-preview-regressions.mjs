#!/usr/bin/env node
// A REAL ANSWER IN THE 402 (2026-12-11, operator: "1 mach"). On 11.12. by 05:00 UTC the paid answers' terms were read
// ~300 times (directory probes: node, paidbybotsprobe, agent-tools …) and 2 were bought. A probe reads the 402 and
// leaves; it never follows the example link. Now the 402 itself carries `preview`: the headline and facts of a real
// answer this agent produced (the cached example, same code a payment buys), with its time and the filled-in request.
// Offline, against the real worker-agent code:
//   - with an example in KV: the 402 (GET and POST without input) has preview.headline, produced_at, request
//   - the preview is read from KV only: an empty KV gives the 402 without preview, no work is started
//   - the 402 body stays small (< 16 KB) and the price/accepts are unchanged
//   - the MCP paid tool's terms carry the same preview (read in the source)
//   node scripts/x402-preview-regressions.mjs
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

let netCalls = 0;
globalThis.fetch = async (u) => { if (!String(u).includes('/hit')) netCalls++; throw new Error('offline test: no network'); };
const worker = (await imp('worker-agent/index.js')).default;
const store = new Map();
const env = { X402_WALLET: '0x690E950214980BC329823A2DB2fD90C06Bd54dE4', AGENT: {
  get: async (k, type) => { if (!store.has(k)) return null; const v = store.get(k); return type === 'json' ? JSON.parse(v) : v; },
  put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); },
  list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
const call = async (method, service, body) => {
  const r = await worker.fetch(new Request(`https://agent.brainonbnb.com/answer?service=${service}`, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'paidbybotsprobe/1.0' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, ctx);
  const text = await r.text();
  return { status: r.status, text, j: JSON.parse(text || '{}') };
};

// an example as exampleFor() stores it (health_factor shape, shared/job-summary.js reads position + drawdown)
const EX = { service: 'health_factor', name: 'Venus health factor', task: 'health factor of 0xabc…', produced_at: '2026-12-11T04:30:00.000Z', took_ms: 900,
  request: { method: 'POST', url: 'https://agent.brainonbnb.com/answer?service=health_factor', body: { params: { address: '0x1111111111111111111111111111111111111111' } } },
  result: { position: { has_position: true, account: '0x1111111111111111111111111111111111111111', health_factor: 1.8421, verdict: 'safe', borrowed_usd: 1200, collateral_usd: 2900, headroom_usd: 1010 }, drawdown: { tolerable_collateral_drop_pct: 34.8 }, big: 'x'.repeat(40000) } };

// 1. empty KV: the 402 as before, no preview, nothing computed
netCalls = 0;
let r = await call('GET', 'health_factor');
ok('empty KV: still the 402', r.status === 402, String(r.status));
ok('empty KV: no preview, and no work started for one', !r.j.preview && !/0x1111/.test(r.text), JSON.stringify(r.j.preview || null).slice(0, 80));

// 2. with the example cached
store.set('example:health_factor', JSON.stringify(EX));
r = await call('GET', 'health_factor');
ok('GET 402 carries preview', r.status === 402 && !!r.j.preview, `${r.status} keys ${Object.keys(r.j).join(',')}`);
ok('… with the real headline and facts', /Health factor 1\.842/.test(String(r.j.preview?.headline)) && Array.isArray(r.j.preview?.facts) && r.j.preview.facts.length > 0, String(JSON.stringify(r.j.preview)).slice(0, 200));
ok('… its time and the request that produced it', r.j.preview?.produced_at === EX.produced_at && r.j.preview?.request?.body?.params?.address === EX.request.body.params.address);
ok('… and says it is a sample, not the caller\'s answer', /sample|example/i.test(String(r.j.preview?.what)));
ok('… without the full result (the body stays small)', r.text.length < 16000 && !r.text.includes('xxxxxxxxxx'), `${r.text.length} bytes`);
ok('price and accepts unchanged', Array.isArray(r.j.accepts) && r.j.accepts.length >= 3 && r.j.error === 'payment required');

r = await call('POST', 'health_factor', {});
ok('POST without input: 402 with the preview too', r.status === 402 && /Health factor/.test(String(r.j.preview?.headline)), `${r.status}`);

// 3. a broken cache entry never breaks the 402
store.set('example:health_factor', '{not json');
r = await call('GET', 'health_factor');
ok('a broken cached example: the 402 without preview', r.status === 402 && !r.j.preview, String(r.status));

// 4. the MCP paid tool hands the same preview on
const src = fs.readFileSync(path.join(ROOT, 'worker-agent/index.js'), 'utf8');
ok('source: the MCP paid tool terms pass t.preview on', /payment_required: true,[^\n]*preview: t\.preview/.test(src));

// 5. the grid sample is WBNB (2026-12-11, operator: "grid auf WBNB"): on $BOBAI its 3% tax made every cycle lose
//    (-4.26%), a poor first look; WBNB is also what the hire box on /registry opens with
const { SEED_TASKS } = await imp('worker-agent/sell.js');
ok('grid sample runs on WBNB', /0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c/i.test(SEED_TASKS.grid_plan) && !/0x245c386d/i.test(SEED_TASKS.grid_plan), SEED_TASKS.grid_plan);

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
