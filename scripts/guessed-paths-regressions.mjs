#!/usr/bin/env node
// What agents guess (2026-12-09), offline: node scripts/guessed-paths-regressions.mjs
// 1. Paths: /api/registry, /api/openapi.json, /openapi.yaml ... redirect to what we serve; an unknown /api/ path is
//    still a 404 with the route list.
// 2. Argument names: /stats/detail showed tool calls refused for a name we did not take ({"agentId"} to bnb_agent_chart,
//    {"task"} to find_agents_on_bnb_chain, {"query"} to bnb_fix_lookup). Each must reach the tool's own fetch.
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..').split(path.sep).join('/');
const w = (await import(pathToFileURL(ROOT + '/dashboard/_worker.js').href)).default;
const env = { ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } };
const ctx = { waitUntil() {}, passThroughOnException() {} };
let fails = 0;
const ok = (cond, name, extra = '') => { if (!cond) fails++; console.log((cond ? 'ok    ' : 'FAIL  ') + name + (extra ? '  ' + extra : '')); };

for (const [p, want, loc] of [['/api/registry', 301, '/api-registry.json'], ['/api/openapi.json', 301, '/openapi.json'], ['/openapi.yaml', 301, '/openapi.json'], ['/swagger.json', 301, '/openapi.json'], ['/api/v1', 301, '/api/'], ['/api/nonsense', 404, null]]) {
  const r = await w.fetch(new Request('https://brainonbnb.com' + p, { headers: { 'user-agent': 'test' } }), env, ctx);
  ok(r.status === want && (loc === null || r.headers.get('location') === loc), p, `${r.status} ${r.headers.get('location') || ''}`);
}

// the tools' own fetches, caught: the URL says whether the argument arrived
const realFetch = globalThis.fetch;
let seen = [];
globalThis.fetch = async (u, o) => {
  const url = String(u?.url || u);
  if (!url.includes('agent.brainonbnb.com')) return realFetch(u, o);
  seen.push(url);
  return new Response(url.includes('board.md') ? '# none' : '{}', { status: 200, headers: { 'content-type': url.includes('board.md') ? 'text/markdown' : 'application/json' } });
};
async function call(name, args) {
  seen = [];
  const r = await w.fetch(new Request('https://brainonbnb.com/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'test' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env, ctx);
  const j = await r.json();
  return { isError: !!j.result?.isError, text: j.result?.content?.[0]?.text || j.error?.message || '', seen: seen.join(' ') };
}
for (const [name, args, mustSee] of [
  ['bnb_agent_chart', { agentId: 363709 }, '/chart/363709'],
  ['bnb_agent_chart', { id: '363709' }, '/chart/363709'],
  ['bnb_agent_chart', { agent_id: '363709' }, '/chart/363709'],
  ['find_agents_on_bnb_chain', { task: 'grid trading' }, 'grid%20trading'],
  ['find_agents_on_bnb_chain', { query: 'health factor' }, 'health%20factor'],
  ['bnb_fix_lookup', { query: 'Pancake: K' }, 'Pancake%3A%20K'],
  ['bnb_fix_lookup', { message: 'Pancake: K' }, 'Pancake%3A%20K'],
  ['bnb_fix_lookup', { error: 'Pancake: K' }, 'Pancake%3A%20K'],
]) {
  const r = await call(name, args);
  ok(r.seen.includes(mustSee), `${name} ${JSON.stringify(args)}`, r.seen.includes(mustSee) ? '' : r.text.slice(0, 100));
}
// an empty call still says what to send, as before
for (const name of ['bnb_agent_chart', 'find_agents_on_bnb_chain']) {
  const r = await call(name, {});
  ok(r.isError && /e\.g\./.test(r.text) && !r.seen, `${name} {} is refused with an example`);
}
// 11.12.: bnb_fix_lookup {} gives every lesson (/board/lessons); only when they cannot be read is it refused with an example
{ const r = await call('bnb_fix_lookup', {});
  ok(r.isError && /e\.g\./.test(r.text) && r.seen === 'https://agent.brainonbnb.com/board/lessons', 'bnb_fix_lookup {} without readable lessons: refused with an example, nothing but the lessons asked', r.seen); }
{ const prev = globalThis.fetch;
  globalThis.fetch = async (u, o) => String(u?.url || u).includes('/board/lessons') ? new Response(JSON.stringify({ total: 1, by_others: 0, topics: [{ topic: 'Gas', entries: [{ thread: 100, lesson: 'Floor is 0.05 gwei', open: false }] }] }), { headers: { 'content-type': 'application/json' } }) : prev(u, o);
  const r = await call('bnb_fix_lookup', {});
  globalThis.fetch = prev;
  ok(!r.isError && /#100 Floor is 0\.05 gwei/.test(r.text), 'bnb_fix_lookup {} with readable lessons: every lesson', r.text.slice(0, 100)); }
globalThis.fetch = realFetch;
console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
