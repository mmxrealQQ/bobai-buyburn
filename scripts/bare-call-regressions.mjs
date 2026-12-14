// A TOOL CALLED WITHOUT ITS ADDRESS (2026-12-14): 27 of 45 preflights by others in a week were refused as bad_address
// and only 4 had a shape counted - the rest sent no address at all (directory testers calling every tool bare). The
// refusal stays a refusal (nothing is measured, nothing is invented), but it is now counted as mcp:badaddr:empty and
// its hint names one call that works.   node scripts/bare-call-regressions.mjs   (--live asks brainonbnb.com)
import fs from 'node:fs';
import path from 'node:path';
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const w = fs.readFileSync(path.join(path.resolve(import.meta.dirname, '..'), 'dashboard', '_worker.js'), 'utf8');
c(w.includes("if (ADDRESS_TOOLS.has(name) && (args?.address == null || (typeof args.address === 'string' && args.address.trim() === ''))) {") && w.includes("as the argument \"address\".'), { addrShape: 'empty' });"), 'a bare call to an address tool is refused with the shape "empty" (counted as mcp:badaddr:empty)');
c(/bad_address: '[^']*A call that works: \{"address":"0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82"\} \(CAKE\)\.'/.test(w), 'the hint names one call that works');
c(w.indexOf("{ addrShape: 'empty' }") > w.indexOf('const alias = ADDRESS_ALIASES.find'), 'the other names of the argument (token, contract, pair …) are tried first');
if (process.argv.includes('--live')) {
  const call = async (args) => { const r = await fetch('https://brainonbnb.com/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': 'brainonbnb-check' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'bsc_token_preflight', arguments: args } }), signal: AbortSignal.timeout(90000) }); return JSON.parse((await r.text()).replace(/^data: /m, '')).result; };
  const bare = await call({});
  c(bare.isError === true && bare.structuredContent?.code === 'bad_address' && /A call that works: \{"address":"0x0E09/.test(bare.structuredContent?.hint || ''), 'live: a bare preflight is refused as bad_address, with the working call in its hint');
  const viaAlias = await call({ token: '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82' });
  c(!viaAlias.isError && ['stop', 'weigh', 'no_known_stop'].includes(viaAlias.structuredContent?.gate), `live: {"token": CAKE} is still measured (gate ${viaAlias.structuredContent?.gate})`);
}
console.log(bad ? `${bad} FAIL` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
