// The buy-alert purchase is said where an agent looks first, and answers the way it is said (2026-12-13):
// llms.txt, skill.md, the agent card, the MCP instructions, the guide and the NFT steps name tier= / address=;
// the REST route and the A2A endpoint (as a data part and in plain words) return that tier's plan.
//   node scripts/agent-docs-buy-tier-check.mjs [site origin] [agent origin]
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, ''), AG = (process.argv[3] || 'https://agent.brainonbnb.com').replace(/\/$/, '');
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const text = async (u) => (await fetch(u + (u.includes('?') ? '&' : '?') + 'c=' + Date.now(), { headers: { 'user-agent': 'brainonbnb-docs-check', 'cache-control': 'no-cache' } })).text(); // past the edge's copy
const mcp = async (method, params) => { const t = await (await fetch(O + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': 'brainonbnb-docs-check' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).text(); return JSON.parse(t.replace(/^[\s\S]*?(\{)/, '$1')).result; };
const a2a = async (parts) => { const j = await (await fetch(AG + '/a2a', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { role: 'user', kind: 'message', messageId: 'c' + Date.now(), parts } } }) })).json(); return j?.result?.parts?.[0]?.text || JSON.stringify(j).slice(0, 200); };
const TIERS = /tier=nice\|big\|huge\|whale\|thunder\|kraken/;
const llms = await text(O + '/llms.txt');
ok(TIERS.test(llms) && /api\/purchase-guide\?tier=/.test(llms) && /\/buy\?tier=/.test(llms), 'llms.txt names the tier call, its REST route and the page for a person');
const skill = await text(O + '/skill.md');
ok(TIERS.test(skill) && !/add ~5% headroom/.test(skill), 'skill.md names the tier call and no longer sends an agent to convert by hand');
const card = JSON.parse(await text(O + '/.well-known/agent-card.json')), pg = (card.skills || []).find((s) => s.id === 'purchase_guide');
ok(!!pg && /tier/.test(pg.description) && /unsigned/.test(pg.description), 'the agent card\'s purchase skill says tier and unsigned transaction');
const init = await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'docs-check', version: '1' } });
ok(/what=purchase with tier=/.test(init.instructions || ''), 'the MCP instructions name bobai_token what=purchase with tier=');
const guide = JSON.parse((await mcp('tools/call', { name: 'bobai_token', arguments: { what: 'guide' } })).content[0].text);
ok(JSON.stringify(guide).includes('"tier":"nice"'), 'the guide lists the buy-alert transaction as something to do');
const nft = JSON.parse((await mcp('tools/call', { name: 'bobai_token', arguments: { what: 'nft_drop' } })).content[0].text);
ok(/tier=nice\|big/.test((nft.how_an_agent_earns_one || []).join(' ')), 'the NFT steps start with the tier call');
const rest = await (await fetch(O + '/api/purchase-guide?tier=nice')).json();
ok(rest.alert_tier === 'NICE BUY' && Number(rest.bnb_in) > 0, 'REST /api/purchase-guide?tier=nice answers the NICE plan', `${rest.bnb_in} BNB`);
const d = await a2a([{ kind: 'data', data: { skill: 'purchase_guide', tier: 'thunder' } }]);
ok(/"alert_tier": "THUNDER BUY"/.test(d), 'A2A, as a data part: the THUNDER plan');
const w = await a2a([{ kind: 'text', text: 'buy a kraken alert of BOBAI' }]);
ok(/"alert_tier": "KRAKEN BUY"/.test(w), 'A2A, in plain words: "buy a kraken alert of BOBAI" is the KRAKEN plan', w.slice(0, 60).replace(/\s+/g, ' '));
const h = await a2a([{ kind: 'text', text: 'How do I buy $BOBAI safely?' }]);
ok(/"summary": "Buy \$BOBAI with BNB/.test(h), 'A2A: the plain question still gets the plain guide');
console.log(fail ? `${fail} FAIL` : 'ALL PASS'); process.exitCode = fail ? 1 : 0; // not process.exit: on Windows it tore down a socket mid-close and printed an assertion as the last line
