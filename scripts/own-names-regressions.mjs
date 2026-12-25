#!/usr/bin/env node
// ONLY ITS OWN NAMES (2026-12-25). The tables the agent worker reads with a name from outside (the services, the agents'
// paths, the category aliases) were plain objects, and a plain object also answers to "constructor", "toString",
// "valueOf", "hasOwnProperty" and "__proto__". Seen on live that day: /answer?service=constructor answered 402 with
// payment terms for a service named "Object"; an A2A ask for the skill "constructor" was told it "is sold by
// https://agent.brainonbnb.com/function Object() { [native code] }/a2a"; /find?category=constructor named the same
// function in its error; /example?service=constructor answered 503 instead of 400. The day's counter showed a caller
// trying exactly these names at the paying door.
// Offline, against the real worker-agent code (every fetch fails on purpose):
//   node scripts/own-names-regressions.mjs
//   node scripts/own-names-regressions.mjs --live   the same asks on agent.brainonbnb.com (nothing is paid or signed)
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const LIVE = process.argv.includes('--live');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (extra ? ' — ' + extra : '')); if (!cond) fails++; };
const BORROWED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf', 'toLocaleString'];
const NATIVE = /\[native code\]|\[object Object\]|function Object/;

const realFetch = globalThis.fetch;
let ask;
if (LIVE) {
  ask = async (p, init = {}) => { const r = await realFetch('https://agent.brainonbnb.com' + p, { ...init, headers: { 'user-agent': 'brainonbnb-test own-names', ...(init.headers || {}) }, redirect: 'manual', signal: AbortSignal.timeout(30000) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* text */ } return { status: r.status, t, j: j || {}, loc: r.headers.get('location') }; };
} else {
  globalThis.fetch = async (u) => { if (String(u).includes('/hit')) return new Response('{"ok":true}'); throw new Error('offline test: no network'); };
  const sell = await imp('worker-agent/sell.js');
  // the tables themselves
  for (const k of BORROWED) ok(`SERVICES has no "${k}"`, sell.SERVICES[k] === undefined && sell.AGENT_SERVICE[k] === undefined, typeof sell.SERVICES[k]);
  ok('the six services are still there, by name and in a list', Object.keys(sell.SERVICES).length === 6 && sell.SERVICES.health_factor?.id === 'health_factor' && Object.values(sell.SERVICES).every((s) => s.id && s.name), Object.keys(sell.SERVICES).join(','));
  ok('the six agents still name their service', Object.keys(sell.AGENT_SERVICE).length === 6 && sell.AGENT_SERVICE['health-factor'] === 'health_factor');
  ok('pickService: a borrowed name picks nothing by itself, a real id still picks its service', sell.pickService('', 'grid_plan')?.id === 'grid_plan' && BORROWED.every((k) => { const p = sell.pickService('', k); return !p || typeof p.id === 'string'; }));
  const worker = (await imp('worker-agent/index.js')).default;
  const store = new Map();
  const env = { X402_WALLET: '0x690E950214980BC329823A2DB2fD90C06Bd54dE4', AGENT: {
    get: async (k) => (store.has(k) ? store.get(k) : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); },
    list: async ({ prefix }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
  ask = async (p, init = {}) => { const r = await worker.fetch(new Request('https://agent.brainonbnb.com' + p, { ...init, headers: { 'cf-connecting-ip': '203.0.113.9', 'user-agent': 'some-agent/1.0', ...(init.headers || {}) } }), env, ctx); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* text */ } return { status: r.status, t, j: j || {}, loc: r.headers.get('location') }; };
}

// the paying door: a name that is no service is refused, and no price is quoted for it
for (const k of BORROWED) {
  const g = await ask(`/answer?service=${k}`);
  ok(`GET /answer?service=${k}: 400 unknown service, no payment terms`, g.status === 400 && g.j.error === 'unknown service' && g.j.charged === false && !g.j.accepts && !NATIVE.test(g.t), `${g.status} ${String(g.j.error).slice(0, 40)}${g.j.accepts ? ' · accepts ' + g.j.accepts.length : ''}`);
  const p = await ask(`/answer?service=${k}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'x' }) });
  ok(`POST /answer?service=${k}: 400 unknown service, no payment terms`, p.status === 400 && p.j.error === 'unknown service' && !p.j.accepts, `${p.status} ${String(p.j.error).slice(0, 40)}`);
}
// a real service is still sold
{ const g = await ask('/answer?service=health_factor');
  ok('GET /answer?service=health_factor is still the 402 with its terms', g.status === 402 && Array.isArray(g.j.accepts) && g.j.accepts.length >= 3, `${g.status} · accepts ${g.j.accepts?.length}`); }
// the example, the category, the agents' own paths
{ const e = await ask('/example?service=constructor');
  ok('/example?service=constructor: 400 unknown service (not "could not be produced right now")', e.status === 400 && /unknown service/.test(String(e.j.error)), `${e.status} ${String(e.j.error).slice(0, 60)}`);
  const f = await ask('/find?category=constructor');
  ok('/find?category=constructor: 400, the error names the word asked and no function', f.status === 400 && /unknown category "constructor"/.test(String(f.j.error)) && !NATIVE.test(f.t), `${f.status} ${String(f.j.error).slice(0, 70)}`);
  for (const k of ['constructor', 'toString']) { const c = await ask(`/${k}/a2a/.well-known/agent-card.json`); ok(`/${k}/a2a is no agent of ours: 404`, c.status === 404, String(c.status)); }
}
// A2A: the skill asked by name
for (const k of ['constructor', 'toString', '__proto__']) {
  const r = await ask('/health-factor/a2a', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'data', data: { skill: k } }] } } }) });
  ok(`A2A skill "${k}": the answer names no function and sends nobody to a path that does not exist`, r.status === 200 && !NATIVE.test(r.t) && !new RegExp(`answer\\?service=${k}\\b`).test(r.t), `${r.status} ${r.t.replace(/\s+/g, ' ').slice(70, 230)}`);
}

// the spec asked on this host (2026-12-25: /openapi.json and /swagger.json stood among the day's unknown paths, though the
// spec describes this host's routes): sent to the site's file, like /llms.txt
for (const p of ['/openapi.json', '/swagger.json', '/openapi.yaml', '/llms.txt']) { const r = await ask(p); ok(p + ' on the agent host goes to the site\'s file', r.status === 302 && r.loc === 'https://brainonbnb.com/' + (p === '/llms.txt' ? 'llms.txt' : 'openapi.json'), r.status + ' ' + r.loc); }

console.log(fails ? `\n${fails} FAILED` : '\nall pass' + (LIVE ? ' (live)' : ' (offline; --live for agent.brainonbnb.com)'));
process.exitCode = fails ? 1 : 0;
