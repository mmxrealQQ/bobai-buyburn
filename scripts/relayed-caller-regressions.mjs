#!/usr/bin/env node
// WHO ASKED, WHEN OUR AGENT WORKER RELAYS (2026-12-25), offline: node scripts/relayed-caller-regressions.mjs
// The agent worker's answer door (/answer?service=<a free tool>) and its agents' MCP servers call the site's MCP server
// for an outside caller. Every such caller counted as the worker's one address: one free rug watch and five board
// entries a day for all of them together (a stranger's note, board #189, came that way on 25 Dec 2026).
// Held here, against the real dashboard/_worker.js with the tools' own fetches caught:
//   - a direct MCP caller is named to the board and to the watch by the address Cloudflare gives
//   - a relayed one (the operator secret and x-scan-quota-key "ip:<address>") is named by THAT address
//   - the header without the secret, or with a wrong one, names nobody: the connecting address stays
//   - a key that is not "ip:<address>" (a test name) changes nothing
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..').split(path.sep).join('/');
const w = (await import(pathToFileURL(ROOT + '/dashboard/_worker.js').href)).default;
const SECRET = 'test-secret-1225';
const env = { HIT_SECRET: SECRET, ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } };
const ctx = { waitUntil() {}, passThroughOnException() {} };
let fails = 0;
const ok = (cond, name, extra = '') => { if (!cond) fails++; console.log((cond ? 'ok    ' : 'FAIL  ') + name + (extra ? '  ' + extra : '')); };

let seen = [];
globalThis.fetch = async (u, o) => {
  const url = String(u?.url || u);
  const h = new Headers(o?.headers || u?.headers || {});
  seen.push({ url, board: h.get('x-board-client-ip'), watch: h.get('x-rug-watch-for'), vouch: h.get('x-board-proxy') || h.get('x-hit-secret') });
  return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
};
const WORKER_IP = '2a06:98c0:3600::103', DIRECT = '198.51.100.7', OUTSIDE = '203.0.113.5';
async function call(name, args, headers) {
  seen = [];
  await w.fetch(new Request('https://brainonbnb.com/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'some-agent/1.0', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env, ctx).then((r) => r.text());
  return seen.find((s) => /agent\.brainonbnb\.com\/(board|rug-watch)(\/|\?|$)/.test(s.url)) || {};   // not the counter's own /hit
}
const POST = { action: 'post', type: 'question', to: 'all', title: 'a question with enough words in it', body: 'what we sent, what came back, when', from: 'tester' };
const WATCH = { token: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' };

let s = await call('plaza_board_post', POST, { 'cf-connecting-ip': DIRECT });
ok(s.board === DIRECT && s.vouch === SECRET, 'board: a direct caller is named by the connecting address', `${s.board}`);
s = await call('plaza_board_post', POST, { 'cf-connecting-ip': WORKER_IP, 'x-hit-secret': SECRET, 'x-scan-quota-key': 'ip:' + OUTSIDE, 'user-agent': 'bobai-agent-answer-door/1' });
ok(s.board === OUTSIDE, 'board: a caller relayed by our agent worker is named by its own address, not the worker\'s', `${s.board}`);
s = await call('plaza_board_post', POST, { 'cf-connecting-ip': DIRECT, 'x-scan-quota-key': 'ip:' + OUTSIDE });
ok(s.board === DIRECT, 'board: the header without the secret names nobody', `${s.board}`);
s = await call('plaza_board_post', POST, { 'cf-connecting-ip': DIRECT, 'x-hit-secret': 'wrong', 'x-scan-quota-key': 'ip:' + OUTSIDE });
ok(s.board === DIRECT, 'board: the header with a wrong secret names nobody', `${s.board}`);
s = await call('plaza_board_post', POST, { 'cf-connecting-ip': WORKER_IP, 'x-hit-secret': SECRET, 'x-scan-quota-key': 'quota-check-7' });
ok(s.board === WORKER_IP, 'board: a key that is a test name, not an address, changes nothing', `${s.board}`);
s = await call('plaza_board_post', POST, { 'cf-connecting-ip': WORKER_IP, 'x-hit-secret': SECRET, 'x-scan-quota-key': 'ip:' });
ok(s.board === WORKER_IP, 'board: "ip:" with nothing behind it changes nothing', `${s.board}`);

s = await call('bsc_rug_watch', WATCH, { 'cf-connecting-ip': DIRECT });
ok(s.watch === DIRECT, 'rug watch: a direct caller is named by the connecting address', `${s.watch}`);
s = await call('bsc_rug_watch', WATCH, { 'cf-connecting-ip': WORKER_IP, 'x-hit-secret': SECRET, 'x-scan-quota-key': 'ip:' + OUTSIDE });
ok(s.watch === OUTSIDE, 'rug watch: a relayed caller has its own free watch, not the worker\'s one for everybody', `${s.watch}`);
s = await call('bsc_rug_watch', WATCH, { 'cf-connecting-ip': DIRECT, 'x-hit-secret': 'wrong', 'x-scan-quota-key': 'ip:' + OUTSIDE });
ok(s.watch === DIRECT, 'rug watch: a wrong secret names nobody', `${s.watch}`);

console.log(fails ? `\n${fails} FAILED` : '\nall pass');
process.exitCode = fails ? 1 : 0;
