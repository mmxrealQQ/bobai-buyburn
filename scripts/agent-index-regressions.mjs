// THE AGENT CHARTS A SEARCH ENGINE MAY KEEP (operator 14.12.2026: "Ja, nur gute Seiten").
//
// History: /agent/<id> said noindex for all agents from 12.10.; the sitemap listed 873 of them anyway until 16.11.
// (operator's choice "b": out of the sitemap). Since 14.12. the good pages are open — and the page's robots tag and the
// sitemap read ONE list (dashboard/api-agent-index.json, rule in shared/agent-index.js), so they cannot disagree again.
// This replaces scripts/sitemap-agents.mjs (the guard of the 16.11. state).
//
//   node scripts/agent-index-regressions.mjs           offline: the rule, the worker's wiring, the file against the census
//   node scripts/agent-index-regressions.mjs --live    brainonbnb.com: kept pages carry no noindex and are in the
//                                                      sitemap, every other answering agent's page says noindex and is not
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { indexableAgents, isPersona, saysSomething, ringAfter, agentIndexFile } from '../shared/agent-index.js';
import { agentFacts } from '../shared/agent-facts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

if (!process.argv.includes('--live')) {
  // ---- the rule ----
  const long = (w) => `${w} reads a lending position on BNB Chain market by market and returns its health factor with the drawdown that liquidates it.`;
  const A = [
    { id: 1, name: 'Health Monitor', description: long('Health Monitor') },
    { id: 2, name: 'Grid Planner', description: 'Plans a grid.' },                                       // too short
    { id: 3, name: 'BubbleAIAgent', description: long('The first bubble') },                             // name twice
    { id: 4, name: 'bubbleaiagent', description: long('The second bubble') },
    { id: 5, name: 'Trader One', description: 'Autonomous trading agent, simple mode, risk profile balanced, trades the pairs its owner allows on PancakeSwap, every hour, by itself. One' },
    { id: 6, name: 'Trader Two', description: 'Autonomous trading agent, simple mode, risk profile balanced, trades the pairs its owner allows on PancakeSwap, every hour, by itself. Two' }, // template text
    { id: 7, name: '@someone · Ensoul', description: long('Someone is a person on a social network, and this') }, // a persona about a person
    { id: 8, name: 'Cuanairdrop', description: 'Free Airdrop. Early airdrop information, tutorials, sharing with friends and help in on airdrops of every chain there is.' },
    { id: 9, name: '42', description: long('A number') },                                                // no letters
    { id: 10, name: 'Fee Tier Placement', description: long('Fee Tier Placement') },
    { id: 11, name: 'BASICAI', description: 'BASICAI'.repeat(12) },                                      // its name twelve times, no text
    { id: 12, name: 'biuai', description: Array(20).fill('biuai').join('\n\n') },
  ];
  const ids = indexableAgents(A);
  c(ids.join() === '1,10', `only the agents with a name and a text of their own are kept (got ${ids.join() || 'none'})`);
  c(isPersona('@henok · Ensoul') && isPersona('Ensoul Guide') && !isPersona('Brain on BNB — DeFi Agent') && !isPersona('mail@agent'), 'a persona written about a person is told from an agent');
  c(!saysSomething('BASICAI'.repeat(12)) && !saysSomething('') && saysSomething('Watches a team multisig and reports every outflow, new signer and threshold change.'), 'a name written twelve times is no description; a sentence is');

  // ---- what we measured stands in the page's HTML, not only in its script (2026-12-15) ----
  const rec = { owner: '0x536075ae050de6f438f5b9fd22eee123b532080e', speaks: ['mcp', '<b>x</b>'], tools: [1, 2], skills: [],
    pulse: { since: '2026-10-12', last_30d: { days_measured: 30, uptime_pct: 100, median_ms: 462 } }, state: { state: 'up', at: '2026-10-18T11:15:41.936Z' },
    evidence: { score: 40, parts: [{ part: 'uptime', max: 40, points: 40, basis: '100% of 30 measured days' }, { part: 'delivers paid work', max: 30, points: 0, basis: 'no funded escrow job on record' }] } };
  const f = agentFacts(rec).join(' | ');
  c(/answered on 100% of 30 measured days \(30-day window\), in 462 ms at the median\. We ask once a day, since 2026-10-12\./.test(f), 'the pulse is said as a sentence with its days, its median and its start');
  c(/Now: up, since 2026-10-18\./.test(f) && /uptime 40 of 40, 100% of 30 measured days; delivers paid work 0 of 30, no funded escrow job on record\./.test(f), 'the state and the score part by part, each with its basis');
  c(/Speaks MCP and names 2 tools\./.test(f) && !f.includes('<b>') && /owned by 0x5360…080e\./.test(f), 'what it speaks (an outside value that is no protocol name is left out) and who owns it');
  c(agentFacts(null).length === 0 && agentFacts({ name: 'x' }).length === 0 && agentFacts({ pulse: { last_30d: { days_measured: 0, uptime_pct: null } }, state: { state: 'unknown' } }).length === 0, 'a record without measurements says nothing rather than a guess');
  c(/import \{ agentFacts \} from '\.\.\/shared\/agent-facts\.js';/.test(read('dashboard/_worker.js')) && /agentFacts\(c\)\.map\(\(f\) => `<br>\$\{escapeHtml\(f\)\}`\)/.test(read('dashboard/_worker.js')), 'the page worker writes those sentences into the page, escaped');
  c(indexableAgents(null).length === 0 && indexableAgents([{ id: 'x', name: 'Good Name', description: long('x') }]).length === 0, 'no list, or an id that is no number: nothing kept');

  // ---- the worker reads one list for both ----
  const w = read('dashboard/_worker.js'), html = read('dashboard/agent.html');
  c(/<meta name="robots" content="noindex">/.test(html), 'agent.html says noindex by itself (a page the worker did not open stays closed)');
  c(/const kept = await agentIndex\(env, url\.origin\);\s+const keep = !missing && !!about && kept\.ids\.has\(Number\(id\)\);/.test(w), 'a chart is kept only when the list names it, the registry holds it and its text was read');

  // ---- the kept charts name each other (2026-12-15: 142 of 203 were linked from no page at all) ----
  const ring = [3, 5, 8, 13, 21, 34, 55, 89], inbound = new Map();
  for (const id of ring) for (const n of ringAfter(ring, id, 6)) inbound.set(n, (inbound.get(n) || 0) + 1);
  c(ringAfter(ring, 55, 3).join() === '89,3,5' && ring.every((id) => inbound.get(id) === 6 && !ringAfter(ring, id, 6).includes(id)), 'each kept chart names the next six of the list, round in a ring: six links out, six in, never itself');
  c(ringAfter(ring, 4, 6).length === 0 && ringAfter([7], 7, 6).length === 0 && ringAfter([1, 2, 3], '2', 6).join() === '3,1', 'a chart outside the list names none; a short list is not walked twice');
  const fileOf = agentIndexFile(A, '2026-12-15T00:00:00Z');
  c(Object.keys(fileOf.names).join() === fileOf.ids.join() && fileOf.names[1] === 'Health Monitor', 'the published list carries the name of every kept chart, and of no other');
  c(/const more = keep \? ringAfter\(kept\.order, id, 6\)\.filter\(\(n\) => kept\.names\[n\]\)\.map\(\(n\) => `<a href="\/agent\/\$\{n\}">\$\{escapeHtml\(kept\.names\[n\]\)\}<\/a>`\) : \[\];/.test(w) && /\.on\('#ch', \{ element\(e\) \{ if \(moreLine\) e\.after\(moreLine, \{ html: true \}\); \} \}\)/.test(w), 'the page worker writes that line under a kept chart only, the names escaped');
  c(/\.on\('meta\[name="robots"\]', \{ element\(e\) \{ if \(keep\) e\.remove\(\); \} \}\)/.test(w), '… and only then loses its noindex');
  c(/keep \? `<link rel="canonical" href="https:\/\/brainonbnb\.com\/agent\/\$\{id\}">` : ''/.test(w), '… and names itself as the one address');
  c(/const ai = await agentIndex\(env, url\.origin\), ti = await tokenIndex\(env, url\.origin\);[\s\S]{0,900}<loc>https:\/\/brainonbnb\.com\/agent\/\$\{id\}<\/loc>/.test(w), 'the sitemap takes its agent charts from the same list');
  // (2026-12-26) the same copy is also filed under the list of token pages (shared/token-index.js): both lists name it
  c(/const ai = await agentIndex\(env, url\.origin\), ti = await tokenIndex\(env, url\.origin\);\s+const cache = caches\.default, key = new Request\(url\.origin \+ '\/sitemap\.xml#[^']+' \+ \(AR_LIVE \? '1' : '0'\) \+ (?:\(ZH_LIVE \? 'z' : ''\) \+ )?'-' \+ ai\.sig \+ '-' \+ ti\.sig\);/.test(w) && /sig: `\$\{ids\.size\}\.\$\{day\}\.\$\{sum\}`/.test(w), 'the kept copy of the sitemap is filed under the list it was built from (a changed list is a new sitemap at once, not an hour later)');
  c(!/<loc>https:\/\/brainonbnb\.com\/agent\//.test(read('dashboard/sitemap.xml')), 'the sitemap FILE carries no agent chart (a second, stale list)');
  c(/status: missing \? 404 : t\.status/.test(w), '/agent/<unknown id> is a 404, not a kept page');

  // ---- the published file is the rule applied to the published census ----
  const census = JSON.parse(read('dashboard/api-agents.json')), file = fs.existsSync(path.join(ROOT, 'dashboard/api-agent-index.json')) ? JSON.parse(read('dashboard/api-agent-index.json')) : null;
  const want = indexableAgents(census.agents);
  c(!!file && file.ids.join() === want.join(), `api-agent-index.json is the rule applied to api-agents.json (${file ? file.ids.length : 'no file'} vs ${want.length}; run node scripts/build-agent-index.mjs)`);
  c(want.length >= 50 && want.length <= census.agents.length * 0.6, `the rule keeps a plausible share of the census (${want.length} of ${census.agents.length})`);
  c(/agentIndexFile\(directory, api\.measured_at\)/.test(read('scripts/erc8004-publish.mjs')), 'the Plaza publish writes the file with every run');
} else {
  const SITE = 'https://brainonbnb.com', O = (process.argv.find((a) => a.startsWith('--origin=')) || '').slice(9) || SITE, H = { 'user-agent': 'Mozilla/5.0 brainonbnb-check' }, bust = '?r=' + Date.now();
  const get = async (p) => { const r = await fetch(O + p, { headers: H, signal: AbortSignal.timeout(40000) }); return { status: r.status, text: await r.text() }; };
  const idx = JSON.parse((await get('/api-agent-index.json' + bust)).text), census = JSON.parse((await get('/api-agents.json' + bust)).text);
  const sm = (await get('/sitemap.xml' + bust)).text, inMap = new Set([...sm.matchAll(/<loc>https:\/\/brainonbnb\.com\/agent\/(\d+)<\/loc>/g)].map((m) => Number(m[1])));
  const kept = new Set(idx.ids);
  c(idx.ids.length >= 50, `the list is served (${idx.ids.length} charts)`);
  c(inMap.size === kept.size && [...kept].every((id) => inMap.has(id)), `the sitemap names exactly the kept charts (${inMap.size} of ${kept.size})`);
  const pick = (arr, n) => arr.filter((_, i) => i % Math.max(1, Math.floor(arr.length / n)) === 0).slice(0, n);
  for (const id of pick(idx.ids, 4)) {
    const p = await get(`/agent/${id}`);
    c(p.status === 200 && !/<meta name="robots"/.test(p.text) && p.text.includes(`<link rel="canonical" href="${SITE}/agent/${id}">`), `/agent/${id} (kept): 200, no noindex, canonical to itself`);
    c(new RegExp(`<title>[^<]{3,} · AI agent #${id} on BNB Chain, measured</title>`).test(p.text) && !/Reading this agent from the chain/.test(p.text), `/agent/${id} carries its own title and text in the HTML`);
    c(/<p[^>]*id="loading"[^>]*>[^]*?<br>[^<]*(Daily pulse: it answered on|The score, part by part:)[^]*?<\/p>/.test(p.text), `/agent/${id} carries what we measured in the HTML (pulse or score, as sentences)`);
  }
  // every kept chart is named by another kept chart: walk the whole ring once through four pages' lines and the list
  const linkedFrom = new Map();
  for (const id of pick(idx.ids, 4)) {
    const p = await get(`/agent/${id}`), line = (p.text.match(/<p class="muted ag-more"[^>]*>[^]*?<\/p>/) || [''])[0];
    const to = [...line.matchAll(/href="\/agent\/(\d+)"/g)].map((m) => Number(m[1]));
    c(to.length === 6 && to.join() === ringAfter(idx.ids, id, 6).join() && to.every((n) => kept.has(n)) && /href="\/registry"/.test(line), `/agent/${id} names the next six kept charts and Brain Plaza (${to.length} links)`);
  }
  for (const id of idx.ids) for (const n of ringAfter(idx.ids, id, 6)) linkedFrom.set(n, (linkedFrom.get(n) || 0) + 1);
  c(idx.ids.every((id) => linkedFrom.get(id) === 6) && idx.names && idx.ids.every((id) => typeof idx.names[id] === 'string' && idx.names[id].length >= 3), `no kept chart is known from the sitemap alone: each of the ${idx.ids.length} is named by six others, by its name`);
  const others = census.agents.map((a) => Number(a.id)).filter((id) => !kept.has(id));
  for (const id of pick(others, 4)) {
    const p = await get(`/agent/${id}`);
    c(!/ag-more/.test(p.text), `/agent/${id} (not kept) carries no such line`);
    c(/<meta name="robots" content="noindex">/.test(p.text) && !/rel="canonical"/.test(p.text) && !inMap.has(id), `/agent/${id} (not kept): noindex, no canonical, not in the sitemap`);
  }
  const gone = await get('/agent/999999999');
  c(gone.status === 404 && /<meta name="robots" content="noindex">/.test(gone.text), '/agent/999999999: 404 and noindex');
  const ar = await get(`/ar/agent/${idx.ids[0]}`);
  const en = await get(`/agent/${idx.ids[0]}`), n = (ar.text.match(/<meta name="robots" content="noindex">/g) || []).length;
  c(ar.status === 200 && n === 1 && !/hreflang=/.test(ar.text) && !/hreflang=/.test(en.text), `/ar/agent/${idx.ids[0]} is no second copy for a search engine: one noindex, and neither page names the other as its twin (${n} noindex)`);
  const arOther = await get(`/ar/agent/${others[0]}`), m = (arOther.text.match(/<meta name="robots" content="noindex">/g) || []).length;
  c(m === 1, `/ar/agent/${others[0]} (not kept): one noindex, not two (${m})`);
}
console.log(bad ? `${bad} FAIL` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
