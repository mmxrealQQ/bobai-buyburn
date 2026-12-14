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
import { indexableAgents, isPersona } from '../shared/agent-index.js';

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
  ];
  const ids = indexableAgents(A);
  c(ids.join() === '1,10', `only the agents with a name and a text of their own are kept (got ${ids.join() || 'none'})`);
  c(isPersona('@henok · Ensoul') && isPersona('Ensoul Guide') && !isPersona('Brain on BNB — DeFi Agent') && !isPersona('mail@agent'), 'a persona written about a person is told from an agent');
  c(indexableAgents(null).length === 0 && indexableAgents([{ id: 'x', name: 'Good Name', description: long('x') }]).length === 0, 'no list, or an id that is no number: nothing kept');

  // ---- the worker reads one list for both ----
  const w = read('dashboard/_worker.js'), html = read('dashboard/agent.html');
  c(/<meta name="robots" content="noindex">/.test(html), 'agent.html says noindex by itself (a page the worker did not open stays closed)');
  c(/const keep = !missing && !!about && \(await agentIndex\(env, url\.origin\)\)\.ids\.has\(Number\(id\)\);/.test(w), 'a chart is kept only when the list names it, the registry holds it and its text was read');
  c(/\.on\('meta\[name="robots"\]', \{ element\(e\) \{ if \(keep\) e\.remove\(\); \} \}\)/.test(w), '… and only then loses its noindex');
  c(/keep \? `<link rel="canonical" href="https:\/\/brainonbnb\.com\/agent\/\$\{id\}">` : ''/.test(w), '… and names itself as the one address');
  c(/const ai = await agentIndex\(env, url\.origin\);[\s\S]{0,200}<loc>https:\/\/brainonbnb\.com\/agent\/\$\{id\}<\/loc>/.test(w), 'the sitemap takes its agent charts from the same list');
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
  }
  const others = census.agents.map((a) => Number(a.id)).filter((id) => !kept.has(id));
  for (const id of pick(others, 4)) {
    const p = await get(`/agent/${id}`);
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
