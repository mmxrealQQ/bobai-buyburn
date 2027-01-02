// A QUESTION IN PLAIN WORDS GETS AN ANSWER TO THAT QUESTION (2026-10-13, operator: "our agents must work 100% and be top
// intelligent — Marque lists us"). An outside agent asked our Venus monitor "what is the health factor of 0x489A…?" and
// got the same self-description and the whole catalogue whatever it asked. Now each agent reads the question for what
// its one service needs (an address, a token, an amount, a number of levels, a position), says what it understood and
// what is still missing, and hands back the request that gets the measured answer — filled in, ready to send. Nothing
// is paid or signed here; the price and the paths are the ones the catalogue already states.

const ADDR = /0x[a-fA-F0-9]{40}/g;
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
// A TOKEN NAMED BY ITS SYMBOL (2026-11-15): "grid plan for CAKE" was told to name an address, and "CAKE on BNB Chain" was
// read as WBNB (the chain's name is not the token). The majors of BNB Chain, each with exactly one contract; a sentence
// that names exactly one of them gets that contract, two or none get nothing.
const SYMBOL_TOKENS = { CAKE: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', BNB: WBNB, WBNB, BTCB: '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c', BTC: '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c', ETH: '0x2170ed0880ac9a755fd29b2688956bd959f933f8', BOBAI: '0x245c386dcfed896f5c346107596141e5edcbffff' };
// BTC is BTCB on BNB Chain (2026-12-09: "a BTC/USDT grid" on Pokter was not read)
const SYMBOL_WORDS = /(?<![\w$])\$?(CAKE|WBNB|BNB|BTCB|BTC|ETH|BOBAI)(?!\w)(?!\s*(?:smart\s*)?chain)/gi;
export function tokenBySymbol(text = '') {
  const named = [...new Set([...String(text).matchAll(SYMBOL_WORDS)].map((m) => SYMBOL_TOKENS[m[1].toUpperCase()]))];
  // a pair against BNB ("CAKE/BNB") is about the other token: BNB is the side it is quoted in
  const other = named.length === 2 && named.includes(WBNB) ? named.find((a) => a !== WBNB) : null;
  return named.length === 1 ? named[0] : other;
}
// "with 5000 USDT" is dollars too (2026-10-23: Marque job 57037 named its capital in USDT and was planned at $1,000)
const usd = (t) => { const m = String(t).match(/\$\s?([\d,]+(?:\.\d+)?)\s*(k|K)?/) || String(t).match(/([\d,]+(?:\.\d+)?)\s*(?:usd[tc1]?|busd|fdusd|dollars?)\b/i); if (!m) return null; const v = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1); return v > 0 ? v : null; };

// "$600 CAKE (0x…)", "1000 USD of 0x…", "0x… worth 1k": each address with the dollar figure written beside it (2026-10-18:
// an outside review wrote "1000 USD of 0x… and 1000 USD of 0x…" and was understood as 500 each)
const AMT = '(?:\\$\\s?([\\d,]+(?:\\.\\d+)?)\\s*(k|K)?|([\\d,]+(?:\\.\\d+)?)\\s*(k|K)?\\s*(?:usd[a-z1]*|dollars?|\\$))';
const num = (a, k) => parseFloat(String(a).replace(/,/g, '')) * (k ? 1000 : 1);
// The figure stands on the side the sentence puts it: an address written before the first figure takes the figure after
// it. Only a reading that gives EVERY address its figure counts; anything less is not a portfolio read correctly.
export function readHoldings(t) {
  // THE CARD'S OWN EXAMPLE (2026-10-29, the promise check: "[{"token":"0x55d3…","usd":600},{"token":"0xbb4C…","usd":400}]"
  // was read as 500/500 — the figures stood as "usd":600, which no wording below matches): a JSON list of {token, usd}
  const js = t.match(/\[\s*\{[^\]]*\}\s*\]/);
  if (js) { try { const a = JSON.parse(js[0]); const h = Array.isArray(a) ? a.filter((x) => /^0x[a-fA-F0-9]{40}$/.test(String(x?.token || '')) && Number(x.usd) > 0).map((x) => ({ token: x.token, usd: Number(x.usd) })) : []; if (h.length === a.length && h.length) return h; } catch { /* not JSON: the wordings below */ } }
  const addrs = new Set((t.match(ADDR) || []).map((a) => a.toLowerCase()));
  const firstAddr = t.search(/0x[a-fA-F0-9]{40}/), firstAmt = t.replace(ADDR, (a) => 'x'.repeat(a.length)).search(new RegExp(AMT, 'i'));
  const addrFirst = firstAddr >= 0 && (firstAmt < 0 || firstAddr < firstAmt);
  const rx = addrFirst ? new RegExp('(0x[a-fA-F0-9]{40})[^$\\d]{0,24}?' + AMT, 'gi') : new RegExp(AMT + '[^$\\d]{0,40}?(0x[a-fA-F0-9]{40})', 'gi');
  const h = [], seen = new Set(); let m;
  while ((m = rx.exec(t))) {
    const [token, a, k] = addrFirst ? [m[1], m[2] ?? m[4], m[3] ?? m[5]] : [m[5], m[1] ?? m[3], m[2] ?? m[4]];
    if (!seen.has(token.toLowerCase())) { seen.add(token.toLowerCase()); h.push({ token, usd: num(a, k) }); }
  }
  return h.length === addrs.size ? h : [];
}
// "to 70/30" (weights in the order the holdings were named) or "70% 0x… 30% 0x…"; only when they add up to 100
export function readTargets(t, holdings = []) {
  const out = {};
  const rx = /(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of|in|into|for)?\s*(?:[A-Za-z$]{1,10}\s*)?\(?\s*(0x[a-fA-F0-9]{40})/g; let m;
  while ((m = rx.exec(t))) out[m[2]] = Number(m[1]);
  if (!Object.keys(out).length && holdings.length >= 2) {
    const r = t.match(/(\d{1,3}(?:\.\d+)?(?:\s*\/\s*\d{1,3}(?:\.\d+)?)+)/);
    const w = r ? r[1].split('/').map(Number) : [];
    if (w.length === holdings.length) holdings.forEach((h, i) => { out[h.token] = w[i]; });
  }
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  return Object.keys(out).length >= 2 && Math.abs(sum - 100) < 0.5 ? out : null;
}
// "amountUsd 5000", "from: vUSDT" — a field named the way the card names it is read as that field
const named = (t, key) => t.match(new RegExp('\\b' + key + '\\b["\']?\\s*[:=]?\\s*["\']?([^\\s,;"\'}]+)', 'i'))?.[1];

// A COMPARISON ACROSS LENDERS (2026-12-10, Pokter e76b60fa: "the USDT supply APY on Venus Core Pool, Aave v3 on BNB
// Chain and Lista Lending ... base rate and any reward rate separately, and each market's utilisation"): the yield
// agent then delivers supply-compare.js beside its Venus ranking. Asked = another lender named + supply + a rate word.
export const supplyCompareAsked = (text = '') => /\b(aave|lista)\b/i.test(text) && /\b(supply|supplied|lend|lending|deposit)\b/i.test(text) && /\b(apy|apr|rates?|yield)\b/i.test(text);
export const supplyCompareAsset = (text = '') => (String(text).match(/\b(USDT|USDC|USD1|FDUSD)\b/i)?.[1] || 'USDT').toUpperCase();

// what each service takes, read from the sentence (only the keys the service names in its `needs`)
export function understand(service, text = '') {
  const t = String(text), addrs = [...new Set(t.match(ADDR) || [])], p = {};
  const need = Object.keys(service.needs || {});
  if (need.includes('address') && addrs[0]) p.address = addrs[0];
  if (need.includes('token') && addrs[0]) p.token = addrs[0];
  // "a grid for WBNB/USDT" names the token without its address (Mandate's grid question, 2026-10-15): WBNB is the one
  // token read by name, since BNB Chain's wrapped BNB has exactly one address
  else if (need.includes('token') && tokenBySymbol(t)) p.token = tokenBySymbol(t);
  if (need.includes('position')) { const m = t.match(/position\s*(?:id\s*)?#?\s*(\d{3,})/i); if (m) p.position = m[1]; else if (addrs[0]) p.address = addrs[0]; }
  if (need.includes('capitalUsd')) { const v = usd(t); if (v) p.capitalUsd = v; }
  if (need.includes('amountUsd')) { const v = usd(t) ?? (Number(named(t, 'amountUsd')) > 0 ? Number(named(t, 'amountUsd')) : null); if (v) p.amountUsd = v; }
  if (need.includes('currentApyPct')) {
    // "I earn 2% on USDT today", "currentApyPct 2"
    const m = t.match(/earn(?:s|ing)?\s+(?:about\s+|around\s+)?(\d{1,2}(?:\.\d+)?)\s*%(?:\s*(?:apy|apr))?(?:\s+(?:on|in|from)\s+(v?[A-Za-z]{2,8}))?/i);
    const v = m ? Number(m[1]) : Number(named(t, 'currentApyPct'));
    if (v > 0) p.currentApyPct = v;
    if (need.includes('from') && m?.[2] && !/^(today|now|it|my|the|venus)$/i.test(m[2])) p.from = m[2];
  }
  // THE QUESTION PEOPLE ACTUALLY ASK (2026-12-09, Pokter's yield requests): "My 250 USDT is currently earning 2%. Over
  // 90 days, is there a Venus Core market that beats it by at least 0.5 points": the stablecoin held (after the
  // amount), the period, and the bar to clear. "sitting idle" earns nothing.
  if (need.includes('from') && !p.from) {
    const held = t.match(/\b\d[\d,]*(?:\.\d+)?\s*(USDT|USDC|FDUSD|USD1|DAI|TUSD|lisUSD|USDe)\b/i)?.[1];
    if (held) p.from = held.toUpperCase() === 'LISUSD' ? 'lisUSD' : held.toUpperCase() === 'USDE' ? 'USDe' : held.toUpperCase();
  }
  if (need.includes('currentApyPct') && p.currentApyPct == null && /\b(idle|earning nothing|earns nothing|not earning)\b/i.test(t)) p.currentApyPct = 0;
  if (need.includes('amountUsd') || need.includes('capitalUsd')) {
    const d = t.match(/\b(?:over|for|held|holding it|across|in)\s+(?:the\s+next\s+)?(\d{1,4})\s*days?\b/i) || t.match(/\b(\d{1,4})[- ]day\b/i);
    if (d && Number(d[1]) > 0) p.days = Number(d[1]);
    const g = t.match(/\bby at least\s+(\d+(?:\.\d+)?)\s*(?:percentage\s+)?(?:points?|pp|%)/i) || t.match(/\bat least\s+(\d+(?:\.\d+)?)\s*(?:percentage\s+)?points?\b/i);
    if (g) p.minGainPct = Number(g[1]);
  }
  if (need.includes('from') && !p.from) {
    const v = named(t, 'from') || t.match(/\b(?:from|out of|holding|hold|in)\s+(v[A-Z]{2,8}|[A-Z]{3,6})\b/)?.[1];
    if (v && !/^(USD|BSC|VENUS)$/i.test(v)) p.from = v;
  }
  if (service.id === 'yield_plan' && supplyCompareAsked(t)) p.compare = supplyCompareAsset(t);
  if (need.includes('levels')) { const m = t.match(/(\d{1,3})\s*[- ]?\s*(?:levels?|grids?|steps?)/i); if (m) p.levels = Number(m[1]); }
  // AN EXPLICIT RANGE AND A STOP (2026-10-23): "between 500 and 5500 … stop below 400" (Marque job 57037) is a grid
  // with fixed bounds, not a ± band around the price; the stop is kept and reported, not traded
  if (need.includes('bandPct')) {
    // "range 900 to 1100" too (2027-01-02, Pokter's answer check: its brief says it that way and we planned a ± band
    // around the price instead, 424.5–474.0). Only with the word "range" in front and two plain prices: a percent
    // ("range 5% to 10%") is not a pair of bounds and is left to the band rule below.
    const r = t.match(/between\s+\$?\s?([\d,]+(?:\.\d+)?)\s+and\s+\$?\s?([\d,]+(?:\.\d+)?)/i) || t.match(/from\s+\$?\s?([\d,]+(?:\.\d+)?)\s+to\s+\$?\s?([\d,]+(?:\.\d+)?)/i)
      || t.match(/\brange(?:\s+of)?:?\s+\$?\s?([\d,]+(?:\.\d+)?)(?![\d.,]*\s*%)\s*(?:to|-|–|—)\s*\$?\s?([\d,]+(?:\.\d+)?)(?![\d.,]*\s*%)/i);
    if (r) { const a = parseFloat(r[1].replace(/,/g, '')), b = parseFloat(r[2].replace(/,/g, '')); if (a > 0 && b > a) { p.lowerPrice = a; p.upperPrice = b; } }
    const s = t.match(/stop(?:-loss)?\s+(?:below|under|at)\s+\$?\s?([\d,]+(?:\.\d+)?)/i);
    if (s) p.stopPrice = parseFloat(s[1].replace(/,/g, ''));
  }
  if (need.includes('bandPct')) { const m = t.match(/(?:band|range)\D{0,12}(\d{1,2}(?:\.\d+)?)\s*%|(\d{1,2}(?:\.\d+)?)\s*%\s*(?:band|range|either side|each side|on (?:each|either|both) sides?|above and below)|±\s*(\d{1,2}(?:\.\d+)?)\s*%/i); if (m) p.bandPct = Number(m[1] || m[2] || m[3]); }
  if (need.includes('holdings')) {
    // "$600 CAKE (0x…) and $400 WBNB (0x…)": each address with the dollar figure written just before it
    const h = readHoldings(t);
    if (h.length) p.holdings = h; else if (addrs.length) p.holdings = addrs.map((a) => ({ token: a, usd: usd(t) ? usd(t) / addrs.length : 1000 / addrs.length }));
    if (need.includes('targets') && p.holdings) { const tg = readTargets(t, p.holdings); if (tg) p.targets = tg; }
    // a token of the holdings is not the wallet to read (2026-10-29: the card's example set address to USDT's contract)
    if (p.address && (p.holdings || []).some((h) => String(h.token).toLowerCase() === String(p.address).toLowerCase())) delete p.address;
  }
  return p;
}

// the reply: the sentence first (what a reader sees), the filled-in calls as data (what a machine sends next)
export function understoodReply({ service, text, missing, agentUrl }) {
  const p = understand(service, text), keys = Object.keys(p);
  const got = keys.length ? keys.map((k) => `${k} ${typeof p[k] === 'object' ? JSON.stringify(p[k]) : p[k]}`).join(', ') : null;
  const miss = missing(service.id, p);
  const price = `0.05 USD1 or USDC per answer over x402 (the first answer from each agent free), or ${service.price_display.replace('USD1', '$U')} through the ERC-8183 escrow`;
  const sentence = miss
    ? `I read your question as: ${service.name}. ${got ? `From it I took ${got}. ` : ''}Still missing — ${miss}. Ask again with that, and the measured answer costs ${price}.`
    : `I read your question as: ${service.name}${got ? `, for ${got}` : ' (it needs nothing more from you)'}. The measured answer costs ${price}. The request below is filled in: its first reply is a 402 with the price; pay and send it again. Or hire me over the escrow with a signed quote. A real answer in the same format, free: https://agent.brainonbnb.com/example?service=${service.id}`;
  return {
    sentence,
    data: {
      understood: { service: service.id, params: p },
      missing: miss || null,
      // each route with its own price (2026-10-29, the promise check: 'price: 0.01 USD1' stood next to /answer, which asks
      // 0.10; the 0.01 is the escrow's, in $U)
      price,
      pay_per_answer: { method: 'POST', url: `https://agent.brainonbnb.com/answer?service=${service.id}`, body: { params: p }, price: '0.05 USD1 or USDC over x402 (half price in $BOBAI; your first answer from this agent is free: POST without payment)', note: 'the first reply is HTTP 402 with the price and how to pay; pay, then send the same request again' },
      escrow: { endpoint: agentUrl, price: service.price_display.replace('USD1', '$U'), send: { kind: 'data', data: { skill: 'negotiate-erc8183-job', task_description: text, terms: { deliverables: service.deliverables } } } },
      example: `https://agent.brainonbnb.com/example?service=${service.id}`,
    },
  };
}
