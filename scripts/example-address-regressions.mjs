#!/usr/bin/env node
// NO DOCUMENT OF OURS HANDS OUT AN ADDRESS THAT IS REFUSED (2026-12-29). On 27 Dec 54 of 133 outside calls to the five
// address routes were the placeholder of one of our own examples, sent back to us ("address=0x..."): the agent
// worker's root JSON, five rows of llms.txt, the REST map of the MCP guide, the x402 page and four answers carried a
// full https URL with a placeholder where the address goes, and whatever follows links asked for it. Offline; the
// self-tests run it as it is.
//
//   node scripts/example-address-regressions.mjs
// What it pins: (1) no absolute URL of the five routes carries a placeholder in any source we serve; (2) a refused
// address on a REST route is answered with a call that works, and a symbol whose contract is a constant of the chain
// with that contract, never resolved silently; (3) the OpenAPI names an example for every parameter of those routes;
// (4) the local MCP server does not call a writing tool read-only; (5) the smaller answers of the same day.
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js(\?.*)?$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, got = '') => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}${got !== '' ? `  → ${String(got).slice(0, 300)}` : ''}`); } };

// ---- 1. the sources we serve ----
const BAD = /https?:\/\/[a-z.]*brainonbnb\.com\/api\/(preflight|best-route|pool-scan|fee-tiers|range-plan)\?address=(0x…|0x\.\.\.|<[^>]*>|\{[^}]*\}|YOUR[_A-Z]*)/g;
const served = ['dashboard/llms.txt', 'dashboard/_worker.js', 'README.md', 'mcp/server.mjs',
  ...fs.readdirSync(path.join(ROOT, 'worker-agent')).filter((f) => f.endsWith('.js')).map((f) => 'worker-agent/' + f),
  ...fs.readdirSync(path.join(ROOT, 'dashboard')).filter((f) => f.endsWith('.html')).map((f) => 'dashboard/' + f),
  ...fs.readdirSync(path.join(ROOT, 'skills')).map((d) => `skills/${d}/SKILL.md`).filter((f) => fs.existsSync(path.join(ROOT, f)))];
const hits = [];
for (const f of served) for (const m of read(f).matchAll(BAD)) hits.push(`${f}: ${m[0]}`);
ok('no full URL of the five address routes carries a placeholder', hits.length === 0, `${hits.length}: ${hits.slice(0, 4).join(' | ')}`);
ok('… and the pattern sees one (the detector can fail)', 'x https://brainonbnb.com/api/fee-tiers?address=0x... y'.match(BAD)?.length === 1 && 'https://brainonbnb.com/api/pool-scan?address=<token>'.match(BAD)?.length === 1 && !'https://brainonbnb.com/api/pool-scan?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82'.match(BAD));
const cat = read('worker-agent/catalog.js');
ok('the catalogue’s "where" of those routes is a form without a host, its "example" a real call', (cat.match(/where: 'GET \/api\/(preflight|fee-tiers|range-plan|best-route)\?address=<token address>/g) || []).length === 4 && (cat.match(/example: 'https:\/\/brainonbnb\.com\/api\/[a-z-]+\?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82/g) || []).length >= 4);
const llms = read('dashboard/llms.txt');
ok('llms.txt: the five rows of the tool table are calls that answer', (llms.match(/^\| (bsc_token_preflight|pancakeswap_best_route|bsc_pool_scan|pancakeswap_fee_tiers|pancakeswap_range_plan) \|.*\?address=0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82/gm) || []).length === 5);
ok('llms.txt: the escrow tool is the wallet’s list, the single job is named beside it', /^\| erc8183_escrow_status \|[^|]*wallet[^|]*job\?id=<job id>[^|]*\| https:\/\/agent\.brainonbnb\.com\/escrow\/for\/<wallet> \|$/m.test(llms));
ok('the rug watch keeps its placeholder on purpose (a copied token would use up a caller’s free watch)', /rug-watch \{"token":"0x(…|\.\.\.)"\}/.test(llms));

// ---- 2. the refusal on a REST route ----
const W = await import(pathToFileURL(path.join(ROOT, 'dashboard/_worker.js')).href);
const help = (u, shape) => W.restAddressHelp(new URL('https://brainonbnb.com' + u), shape);
const C = '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82';
const ph = help('/api/fee-tiers?address=0x...', 'placeholder');
ok('a placeholder gets this route’s own example and is told what it sent', ph.example === `https://brainonbnb.com/api/fee-tiers?address=${C}` && /placeholder of an example/.test(ph.what_you_sent || '') && !ph.did_you_mean, JSON.stringify(ph));
const sy = help('/api/preflight?address=cake&usd=40', 'symbol');
ok('a symbol whose contract is a constant of the chain is named with it, the caller’s own size kept', sy.did_you_mean?.address === C && sy.did_you_mean.retry === `https://brainonbnb.com/api/preflight?address=${C}&usd=40` && /check it is the one you mean/.test(sy.did_you_mean.note), JSON.stringify(sy));
ok('… also written with a dollar sign, also sent as ?token=', help('/api/pool-scan?token=$BOBAI', 'symbol').did_you_mean?.retry === 'https://brainonbnb.com/api/pool-scan?address=0x245c386dcfed896f5c346107596141e5edcbffff');
const un = help('/api/preflight?address=PEPE', 'symbol');
ok('any other symbol is not resolved: the example, nothing guessed', !un.did_you_mean && un.example === `https://brainonbnb.com/api/preflight?address=${C}&usd=250`, JSON.stringify(un));
ok('a route that takes no address gets nothing added', JSON.stringify(help('/api/price', 'empty')) === '{}');
ok('an empty address gets the example too', help('/api/best-route', 'empty').example === `https://brainonbnb.com/api/best-route?address=${C}&usd=250`);
const src = read('dashboard/_worker.js');
ok('the REST catch adds it and counts the route beside the shape', src.includes('Object.assign(body, restAddressHelp(url, e.addrShape))') && src.includes('`rest:badaddr:${e.addrShape}:${url.pathname.slice(5, 25)}`'));
ok('the symbol is still refused by the tool itself (nothing resolves before the refusal)', src.includes("A symbol is not taken: many tokens share one"));

// ---- 3. the OpenAPI ----
ok('every parameter of a trading route takes the value of the route’s example call', src.includes("const v = new URLSearchParams(ex).get(x.name);") && src.includes("...(v != null ? { example: x.type === 'number' ? Number(v) : v } : {})"));

// ---- 4. the local MCP server ----
const stdio = read('mcp/server.mjs');
ok('stdio: a tool’s own annotations win over the read-only default', stdio.includes('annotations: { readOnlyHint: true, destructiveHint: false, ...(t.annotations || {}) }') && !stdio.includes('...(t.annotations || {}), readOnlyHint: true'));
const hosted = JSON.parse(stdio.match(/const HOSTED = (\{.*\});?\r?\n/)[1]);
ok('… and the three writing tools carry readOnlyHint false in its copy of the hosted list', ['bsc_rug_watch', 'plaza_board_post', 'bnb_brainbook'].every((t) => hosted[t]?.annotations?.readOnlyHint === false));

// ---- 5. the smaller answers ----
ok('a position look with nothing named shows the DeFi agent’s own position and says so', src.includes("const unnamed = pos === '' && addr === '';") && src.includes('if (unnamed) addr = DEFI_AGENT_WALLET;') && src.includes('no position was named: this is the position the DeFi Agent runs itself'));
ok('/api/health answers', src.includes("if (url.pathname === '/api/health') return new Response(JSON.stringify({ ok: true"));
const red = read('dashboard/_redirects');
ok('the guessed addresses of the MCP card lead to it', /^\/\.well-known\/mcp\.json \/\.well-known\/mcp\/server-card\.json 301$/m.test(red) && /^\/\.well-known\/mcp \/\.well-known\/mcp\/server-card\.json 301$/m.test(red) && fs.existsSync(path.join(ROOT, 'dashboard/.well-known/mcp/server-card.json')));
ok('the README counts the prompts as they are served', /Plus 5 guided prompts on the hosted server \(the local stdio server carries the two about \$BOBAI\)/.test(read('README.md')) && (src.match(/^  \{ name: '(evaluate_bobai|prepare_bobai_swap|check_token_before_trade|fix_bnb_error|find_agent_for_task)'/gm) || []).length === 5);

console.log(`\nexample-address regressions: ${pass} pass, ${fail} FAIL`);
process.exitCode = fail ? 1 : 0;
