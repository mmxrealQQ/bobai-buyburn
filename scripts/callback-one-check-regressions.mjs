#!/usr/bin/env node
// ONE CHECK FOR EVERY CALLBACK (2026-12-14, the review after an outside probe). The rug watch refused private addresses,
// IPv6 literals, credentials and our own hosts (callbackProblem); the agent watch had a prefix list (127., 10., 192.168.)
// and the pool watch took any https:// string — and both followed redirects. Now all three use callbackProblem and call
// exactly the address that was checked.
//   node scripts/callback-one-check-regressions.mjs
import fs from 'node:fs';
import { addAgentWatch } from '../worker-agent/agent-watch.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const kv = new Map(); const env = { AGENT: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
for (const cb of ['https://[::1]/x', 'https://172.16.0.5/x', 'https://100.64.0.1/x', 'https://0.0.0.0/x', 'https://brainonbnb.com/fix?n=1', 'https://agent.brainonbnb.com/board', 'https://x.bobbuildonbnb.workers.dev/', 'https://user:pw@example.com/x', 'http://example.com/x', 'https://localhost/x', 'https://example.com/' + 'a'.repeat(500)]) {
  const r = await addAgentWatch(env, { agent: '302257', callback: cb });
  ok(r.status === 400, `agent watch refuses ${cb.slice(0, 60)} (${r.status})`);
}
ok(kv.size === 0, 'nothing was stored for a refused callback');
const good = await addAgentWatch(env, { agent: '302257', callback: 'https://hooks.example.com/agent-down' });
ok(good.status === 200 && good.body.ok, 'a public https endpoint is taken as before');

const idx = fs.readFileSync(new URL('../worker-agent/index.js', import.meta.url), 'utf8'), aw = fs.readFileSync(new URL('../worker-agent/agent-watch.js', import.meta.url), 'utf8');
ok(!/callback[^\n]{0,60}\^https:\\\/\\\/\[\^\\s\]/.test(idx), 'the pool watch no longer takes any https:// string');
ok((idx.match(/callbackProblem\((out|spec)\.callback\)/g) || []).length === 4, 'both pool-watch doors ask callbackProblem');
ok(/await fetch\(w\.callback, \{\s*\n\s*method: 'POST',\s*\n\s*redirect: 'manual'/.test(idx), 'the pool watch calls the checked address, no redirect');
ok(/fetch\(w\.cb, \{ method: 'POST', redirect: 'manual'/.test(aw), 'the agent watch calls the checked address, no redirect');
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
