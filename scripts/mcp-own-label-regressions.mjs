#!/usr/bin/env node
// "OWN" IS A LABEL, NOT A KEY (2026-12-14, found while testing the MCP layer after an outside probe). A request whose
// user agent starts with brainonbnb- / bobai- / plaza-board- is counted under own:* — anybody can send that, and the
// comment said "only a label for counting". But handleMcp also skipped the day's free scans for it: a caller naming
// itself brainonbnb-x called bsc_pool_scan without limit and never met the day pass. Only a request from one of our own
// workers (Cloudflare's address, same zone) goes past the limit now. Also: a tool named "constructor" or "__proto__"
// looked up Object's own members in two plain-object maps and answered with "function Object() { [native code] }".
//   node scripts/mcp-own-label-regressions.mjs [--file <path to a _worker.js>] [--live]
import fs from 'node:fs';
const i = process.argv.indexOf('--file');
const src = fs.readFileSync(i > 0 ? process.argv[i + 1] : new URL('../dashboard/_worker.js', import.meta.url), 'utf8');
let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };

const gate = src.match(/if \((.{0,90})\(DEPRECATED_TOOL_NAMES\[params\?\.name\] \|\| params\?\.name\) === 'bsc_pool_scan'\) \{\s*\n\s*const lim = await scanAllowance/);
ok(!!gate, 'the scan limit stands before bsc_pool_scan in handleMcp');
ok(!!gate && !/\bown\b/.test(gate[1]), `the limit is not lifted by the "own" label (condition: ${gate ? gate[1].trim() || 'none' : '?'})`);
ok(!!gate && /^\(!ourWorker \|\| request\.headers\.get\('x-scan-quota-key'\)\) && $/.test(gate[1]), 'only a request from our own worker goes past it — and not one it relays for a caller (x-scan-quota-key)');
ok(!/bsc_pool_scan' && request\.headers\.get\('sec-fetch-site'\) !== 'same-origin'/.test(src), 'REST: "Sec-Fetch-Site: same-origin" lifts no limit');
const door = fs.readFileSync(new URL('../worker-agent/index.js', import.meta.url), 'utf8');
ok(/'user-agent': 'bobai-agent-answer-door\/1',[^\n]{0,400}'x-scan-quota-key': 'ip:' \+ request\.headers\.get\('cf-connecting-ip'\)/.test(door), 'the answer door relays a free tool with its caller\'s address, so the caller\'s day counts');
const calls = [...src.matchAll(/return handleMcp\(request, [^\n]*/g)].map((m) => m[0]);
ok(calls.length === 2, `handleMcp is called in two places (${calls.length})`);
ok(calls.some((c) => /, isOwn\);/.test(c)) && !calls.some((c) => /ownUa\)|, true\);/.test(c)), 'ourWorker is isOwn (Cloudflare\'s address), never the user agent');
ok(/const isOwn = request\.headers\.get\('cf-connecting-ip'\) === '2a06:98c0:3600::103' && !request\.headers\.get\('cf-worker'\)/.test(src), 'isOwn is still the address check, not a header a caller sets');
ok(/const DEPRECATED_TOOL_NAMES = \{ __proto__: null,/.test(src) && /const BOBAI_PARTS = \{ __proto__: null,/.test(src), 'the two name maps have no prototype');

if (process.argv.includes('--live')) {
  const call = (name, args, ua) => fetch('https://brainonbnb.com/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': ua }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }).then((r) => r.text());
  for (const [name, args] of [['constructor', {}], ['__proto__', {}], ['bobai_token', { what: 'constructor' }], ['bobai_token', { what: 'toString' }]]) {
    const t = await call(name, args, 'brainonbnb-own-label-check');
    ok(!/native code|\[object Object\]/.test(t), `live: ${name} ${JSON.stringify(args)} names no member of Object`);
  }
}
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
