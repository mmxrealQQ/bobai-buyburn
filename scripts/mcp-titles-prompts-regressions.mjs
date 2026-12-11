#!/usr/bin/env node
// WHAT A PERSON SEES WHEN THEY ADD THE SERVER (2026-12-11, operator: "weiter optimieren"). ~1,200 tools/list a day,
// 10-45 tool calls. Claude, Cursor and VS Code show a tool's `title` (MCP 2025-06-18) and offer prompts as slash
// commands; every tool showed its snake_case name and the only two prompts were about $BOBAI. Now:
//   - every listed tool (and every focused server's) has a short human title, unique, not the bare name
//   - three prompts for any BNB Chain user: check_token_before_trade (token, size_usd), fix_bnb_error (error),
//     find_agent_for_task (task) — each walks the tools that exist, with the argument filled in
//   - the two $BOBAI prompts stay as they were
// Offline, against dashboard/_worker.js.
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const ROOT = path.resolve(import.meta.dirname, '..');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

globalThis.fetch = async () => new Response('{}', { headers: { 'content-type': 'application/json' } });
const site = (await import(pathToFileURL(path.join(ROOT, 'dashboard/_worker.js')).href)).default;
const senv = { HIT_SECRET: 'hs', ASSETS: { fetch: async () => new Response('asset') } };
const sctx = { waitUntil: () => {} };
const quiet = console.log;
const mcp = async (url, method, params) => {
  console.log = () => {};
  try { const r = await site.fetch(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '9.9.9.9' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), senv, sctx); return r.json(); }
  finally { console.log = quiet; }
};

const tools = (await mcp('https://brainonbnb.com/mcp', 'tools/list')).result?.tools || [];
ok('tools listed', tools.length >= 15, String(tools.length));
const untitled = tools.filter((t) => typeof t.title !== 'string' || t.title.length < 6 || t.title.length > 60 || t.title === t.name || /_/.test(t.title));
ok('every tool has a short human title', untitled.length === 0, untitled.map((t) => t.name).join(', '));
ok('titles are unique', new Set(tools.map((t) => t.title)).size === tools.length);
ok('the preflight title says what it is for', /rug|honeypot/i.test(tools.find((t) => t.name === 'bsc_token_preflight')?.title || ''), tools.find((t) => t.name === 'bsc_token_preflight')?.title);

// a focused server keeps the titles too
const focused = (await mcp('https://brainonbnb.com/mcp/preflight', 'tools/list')).result?.tools || [];
ok('a focused server lists titled tools', focused.length >= 1 && focused.every((t) => typeof t.title === 'string' && t.title.length >= 6), JSON.stringify(focused.map((t) => [t.name, t.title])));

const prompts = (await mcp('https://brainonbnb.com/mcp', 'prompts/list')).result?.prompts || [];
const names = prompts.map((p) => p.name);
ok('the $BOBAI prompts stay', names.includes('evaluate_bobai') && names.includes('prepare_bobai_swap'), names.join(','));
for (const [name, arg, value, tool] of [['check_token_before_trade', 'token', '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', 'bsc_token_preflight'],
  ['fix_bnb_error', 'error', 'replacement transaction underpriced', 'bnb_fix_lookup'], ['find_agent_for_task', 'task', 'rebalance my portfolio', 'find_agents_on_bnb_chain']]) {
  const p = prompts.find((x) => x.name === name);
  ok(`prompt ${name} listed with a title and a required ${arg}`, !!p && typeof p.title === 'string' && (p.arguments || []).some((a) => a.name === arg && a.required === true), JSON.stringify(p));
  const g = (await mcp('https://brainonbnb.com/mcp', 'prompts/get', { name, arguments: { [arg]: value } })).result;
  const text = g?.messages?.[0]?.content?.text || '';
  ok(`… prompts/get fills the ${arg} in and names ${tool}`, text.includes(value) && text.includes(tool), text.slice(0, 160));
  ok(`… every tool it names exists`, (text.match(/\b(bsc|bnb|plaza|pancakeswap|find|erc8183|bobai)_[a-z0-9_]+/g) || []).every((n) => tools.some((t) => t.name === n)), (text.match(/\b(bsc|bnb|plaza|pancakeswap|find|erc8183|bobai)_[a-z0-9_]+/g) || []).join(','));
}
const bad = (await mcp('https://brainonbnb.com/mcp', 'prompts/get', { name: 'check_token_before_trade', arguments: { token: 'not an address' } }));
ok('a token that is no address is refused, not passed on', !!bad.error || !/not an address/.test(JSON.stringify(bad.result || {})), JSON.stringify(bad).slice(0, 160));

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
