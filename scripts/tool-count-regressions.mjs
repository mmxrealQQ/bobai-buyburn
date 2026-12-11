// EVERY STATED TOOL COUNT IS THE TOOL LIST'S (the review of 11 Dec 2026). The free MCP server had grown to 20 tools
// (17 read-only) while skill.md still said "16 of 19", llms.txt said "19 free MCP tools" nine lines above its own
// "20 free tools", and four texts of the agent worker said "19 tools". The same review found two pointers to the Agent
// ID Book's MCP server on a host that answers 404 (agent.brainonbnb.com/mcp/agent-id; it lives on brainonbnb.com).
// Offline: the site's worker is asked for tools/list here, nothing is fetched.
//   node scripts/tool-count-regressions.mjs
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const ROOT = path.resolve(import.meta.dirname, '..');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const realFetch = globalThis.fetch;
globalThis.fetch = async () => new Response('{}', { headers: { 'content-type': 'application/json' } });
const quiet = console.log; console.log = () => {};
const site = (await import(pathToFileURL(path.join(ROOT, 'dashboard/_worker.js')).href)).default;
const env = { HIT_SECRET: 'hs', ASSETS: { fetch: async () => new Response('asset') } }, ctx = { waitUntil: () => {} };
const list = await (await site.fetch(new Request('https://brainonbnb.com/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '9.9.9.9' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), env, ctx)).json();
const skill = await (await site.fetch(new Request('https://brainonbnb.com/skill.md'), env, ctx)).text();
console.log = quiet; globalThis.fetch = realFetch;

const tools = list.result?.tools || [], N = tools.length, R = tools.filter((t) => t.annotations?.readOnlyHint === true).length;
ok(`the free server lists its tools (${N}, ${R} read-only)`, N >= 20 && R > 0 && R < N);

const all = (text, re) => [...text.matchAll(re)].map((m) => Number(m[1]));
const llms = fs.readFileSync(path.join(ROOT, 'dashboard/llms.txt'), 'utf8');
const inLlms = [...all(llms, /\b(\d+) free (?:MCP )?tools\b/g), ...all(llms, /\bAll (\d+) tools\b/g)];
ok(`llms.txt: every count of the free tools is ${N}`, inLlms.length >= 3 && inLlms.every((n) => n === N), inLlms.join(', '));
const ro = (llms.match(/(\d+) read-only, `bsc_rug_watch`/) || [])[1];
ok(`llms.txt: "${R} read-only" beside it`, Number(ro) === R, String(ro));
const sk = skill.match(/mostly read-only: (\d+) of (\d+) MCP tools; (\d+) write/);
ok(`skill.md: "${R} of ${N} MCP tools; ${N - R} write"`, !!sk && Number(sk[1]) === R && Number(sk[2]) === N && Number(sk[3]) === N - R, sk ? sk[0] : skill.slice(0, 120));

const agent = fs.readFileSync(path.join(ROOT, 'worker-agent/index.js'), 'utf8');
const inAgent = [...all(agent, /free toolbox for any BSC token, (\d+) tools/g), ...all(agent, /\bThe (\d+) free tools of Brain On BNB AI\b/g)];
ok(`the agent worker: every count of the free tools is ${N}`, inAgent.length === 4 && inAgent.every((n) => n === N), inAgent.join(', '));

// the Agent ID Book's MCP server is on the site, not on the agent's host (which answers 404 there)
const everywhere = [agent, fs.readFileSync(path.join(ROOT, 'worker-agent/sell.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'dashboard/_worker.js'), 'utf8'), llms];
ok('nothing points to agent.brainonbnb.com/mcp/agent-id', !everywhere.some((s) => /agent\.brainonbnb\.com\/mcp\/agent-id|SELF_ORIGIN\}\/mcp\/agent-id/.test(s)));
ok('the agent card and the paid server name https://brainonbnb.com/mcp/agent-id', /mcp_agent_id: 'https:\/\/brainonbnb\.com\/mcp\/agent-id'/.test(agent) && /has its own server at https:\/\/brainonbnb\.com\/mcp\/agent-id\./.test(agent));

console.log(fails ? `\n${fails} FAILED` : '\ntool counts: all pins hold');
process.exitCode = fails ? 1 : 0;
