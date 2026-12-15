// WHICH AGENT CHARTS A SEARCH ENGINE MAY KEEP (2026-12-14, operator: "Ja, nur gute Seiten").
//
// /agent/<id> said noindex for every agent since it was built (12.10.), and on 16.11. the 873 charts left the sitemap
// to agree with that. But a measured chart of a named, running agent is what somebody searching that agent's name
// should find, and search is how people reach this site without anyone posting for it. So the good pages open, and
// only those: one rule, read by the page (its robots tag) and by the sitemap (its entries), so the two cannot disagree
// again.
//
// A good page, from the census record of an agent that answered (api-agents.json):
//   - a name of its own: three letters or more, carried by no other answering agent (a farm registers one name many times)
//   - a description of its own: 80 characters or more, its first 120 shared with no other agent (217 agents carry one
//     template sentence, "Autonomous trading agent, simple mode …"), and five different words or more in it
//   - not a persona written about a person: names like "@handle · Ensoul" describe real people in a third party's
//     words (317 of the 1,000 on 14.12.) — we measure them, we do not put them in front of a search engine
//   - not an airdrop notice wearing an agent's registration
// Everything else stays noindex, exactly as before. The list is rebuilt with every Plaza publish.
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const descKey = (s) => norm(s).slice(0, 120);

export const INDEX_RULE = 'a name of its own (3+ letters, no other answering agent carries it), a description of its own (80+ characters, five different words or more, its first 120 shared with no other agent), not a persona written about a person ("@handle", "Ensoul"), not an airdrop notice';

// A TEXT THAT SAYS SOMETHING (2026-12-15): 13 of the 216 kept charts carried the agent's name written twenty times
// ("BASICAIBASICAIBASICAI…") — 80 characters, shared with no other agent, and nothing to read. A description is one
// only with five different words in it; the shortest real ones measured that day had ten.
export function saysSomething(desc) {
  return new Set(String(desc || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2)).size >= 5;
}

export function isPersona(name) { return /^\s*@/.test(String(name || '')) || /\bensoul\b/i.test(String(name || '')); }

export function indexableAgents(agents) {
  const list = Array.isArray(agents) ? agents : [];
  const names = new Map(), descs = new Map();
  for (const a of list) {
    const n = norm(a.name), d = descKey(a.description);
    names.set(n, (names.get(n) || 0) + 1); descs.set(d, (descs.get(d) || 0) + 1);
  }
  const ids = [];
  for (const a of list) {
    const id = Number(a.id), n = norm(a.name), desc = String(a.description || '').trim();
    if (!Number.isInteger(id) || id < 0) continue;
    if (n.replace(/[^\p{L}]/gu, '').length < 3 || names.get(n) !== 1) continue;
    if (desc.length < 80 || descs.get(descKey(desc)) !== 1) continue;
    if (!saysSomething(desc)) continue;
    if (isPersona(a.name)) continue;
    if (/\bairdrop\b/i.test(a.name + ' ' + desc)) continue;
    ids.push(id);
  }
  return ids.sort((x, y) => x - y);
}

// the published file: small (a few KB), read by the page worker for both the robots tag and the sitemap
// THE KEPT CHARTS NAME EACH OTHER (2026-12-15): 142 of the 203 kept charts were linked from no page of the site at
// all — /registry names 61 of them in its HTML, the screener draws its rows by script — so a search engine knew them
// from the sitemap only, and a visitor who landed on one had no next agent to open. Each kept chart now names the
// next few of the list, round in a ring: every chart is linked from as many charts as it links to.
export function ringAfter(ids, id, n = 6) {
  const list = Array.isArray(ids) ? ids : [], at = list.indexOf(Number(id));
  if (at < 0 || list.length < 2) return [];
  const out = [];
  for (let k = 1; k <= Math.min(n, list.length - 1); k++) out.push(list[(at + k) % list.length]);
  return out;
}
const shortName = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 60 ? t.slice(0, 59).trimEnd() + '…' : t; };

export function agentIndexFile(agents, measuredAt) {
  const ids = indexableAgents(agents);
  const byId = new Map((Array.isArray(agents) ? agents : []).map((a) => [Number(a.id), a]));
  return {
    names: Object.fromEntries(ids.map((id) => [id, shortName(byId.get(id).name)])),
    what_this_is: 'The agent charts (brainonbnb.com/agent/<id>) a search engine may keep: the page of every other agent says noindex. Presence here is about the page having a name and a text of its own, not a rating of the agent.',
    rule: INDEX_RULE,
    measured_at: measuredAt || null,
    answered: Array.isArray(agents) ? agents.length : 0,
    count: ids.length,
    ids,
  };
}
