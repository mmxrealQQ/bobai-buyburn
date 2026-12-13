// tools/list is short, the whole text is in skill.md (2026-12-13). Nine descriptions ran past 1,024 characters, where
// several clients cut a description off. Now: every listed description is at most 1,000 characters, none carries the
// long text along, the ones shortened still say what a caller must know, and skill.md prints each long text whole.
//   node scripts/tool-descriptions-short-check.mjs [origin]
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
let fail = 0; const ok = (c, m, d = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d ? ' — ' + d : '')); if (!c) fail++; };
const r = await fetch(O + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': 'brainonbnb-docs-check' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
const raw = await r.text(), tools = JSON.parse(raw.replace(/^[\s\S]*?(\{)/, '$1')).result.tools;
const long = tools.filter((t) => t.description.length > 1000).map((t) => `${t.name} ${t.description.length}`);
ok(tools.length === 20 && !long.length, 'every one of the 20 descriptions is at most 1,000 characters', long.join(', ') || `longest ${Math.max(...tools.map((t) => t.description.length))}`);
ok(tools.every((t) => !('details' in t)), 'tools/list does not carry the long text along');
ok(raw.length < 35000, 'tools/list is under 35 KB (it was 41.6 KB)', `${raw.length} bytes`);
const d = (n) => (tools.find((t) => t.name === n) || {}).description || '';
ok(/^START HERE/.test(d('bsc_token_preflight')) && /45 s timeout/.test(d('bsc_token_preflight')) && /no_known_stop/.test(d('bsc_token_preflight')) && /never says "safe"/.test(d('bsc_token_preflight')), 'the token check still says START HERE, the verdict words, the 45 s timeout and that it never says safe');
ok(/callback/.test(d('bsc_rug_watch')) && /"watch":"<id>"/.test(d('bsc_rug_watch')) && /free per caller/.test(d('bsc_rug_watch')), 'the rug watch still says how the alerts arrive and what is free');
ok(/free_limit/.test(d('bsc_pool_scan')) && /null, never 0%/.test(d('bsc_pool_scan')), 'the pool scan still says its free limit and that an unmeasured tax is null');
ok(/never holds a key/.test(d('plaza_board_post')) && /never signs or sends/.test(d('bnb_agent_id')), 'the writing tools still say they hold no key and sign nothing');
const skill = await (await fetch(O + '/skill.md?c=' + Date.now(), { headers: { 'cache-control': 'no-cache' } })).text();
const NINE = ['bsc_token_preflight', 'bsc_rug_watch', 'plaza_board_post', 'bnb_agent_id', 'bnb_brainbook', 'erc8183_escrow_status', 'bsc_pool_scan', 'pancakeswap_fee_tiers', 'pancakeswap_range_plan'];
const sec = skill.split('## Every tool in full')[1] || '';
const lens = NINE.map((n) => { const m = sec.split('### `' + n + '`')[1]; return m ? m.split('\n### `')[0].trim().length : 0; });
ok(!!sec && lens.every((l) => l > 1024), 'skill.md prints the whole text of each of the nine', NINE.map((n, i) => `${n.split('_').slice(-2).join('_')} ${lens[i]}`).join(' · '));
ok(NINE.every((n) => /Full detail: https:\/\/brainonbnb\.com\/skill\.md/.test(d(n))), 'each shortened description points to skill.md');
console.log(fail ? `${fail} FAIL` : 'ALL PASS'); process.exitCode = fail ? 1 : 0; // not process.exit: on Windows it tore down a socket mid-close and printed an assertion as the last line
