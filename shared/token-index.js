// THE SEARCH DOOR OF THE SCANNER (2026-12-26, operator: "ja bau die such-tür als vorschau").
//
// A scan had no address of its own: every result lived under /scanner, the sitemap named that one page, and search
// brought 0 to 1 visitors a day. Somebody who is about to buy a BSC token asks a search engine for its contract
// address, its tax, whether it can be sold. /scanner/<address> is the page for that question: what the preflight
// measured for this token, as sentences in the HTML itself, and the live scan under it for whoever has a browser.
//
// ONE RULE, READ BY THE PAGE AND BY THE SITEMAP (the lesson of the agent charts, shared/agent-index.js): a token is in
// the published file exactly when its page may be kept by a search engine. A good page:
//   - the preflight answered for a pool (not a launch curve, not "no pool")
//   - a symbol and a name that are words: no link, no handle, no invisible character, 20 and 40 characters at most
//     (a token's name is written by whoever deployed it, and some are an advertisement for a website)
//   - not the symbol of an established token on another address (a second "USDT" is somebody borrowing a name)
//   - not a name that borrows a company’s: the first run kept "币安支付" (Binance Pay) and "币安美股" (Binance US
//     stocks), tokens of strangers under Binance’s name. We measure them like any other; our title does not repeat it
//   - 10,000 dollars or more on the pool’s hard side when measured: below that the figures move with every trade
//   - measured three days ago at most: the page says so itself, and an older record is no longer indexed
//   - a pool that is a day old or more. Measured on the first run (26.12.): the factory makes about 18,000 pairs a
//     day, and 3 of the 11 newest with 10,000 dollars or more were empty eight minutes later. A page that says "a
//     sell went through" about a pool an hour old is read days later, about a token that is gone
//   - the test sell went through and nothing stops the trade. A stop is said to whoever asks (the scan, the API), it
//     is not PUBLISHED: on the first run seven of 41 day-old tokens carried one, one of them lost it within the hour
//     (红山量化: "not sellable" on the list run, no stop and three executed sells when asked again), and a standing page that
//     says "the sell did NOT go through" about a stranger's token has to be right for as long as it stands. A sell
//     that was not tested is left out too: such a page would have no answer to the one question it is opened for.
// Everything else gets the scanner page with the address filled in, noindex.
//
// The record is small on purpose: the figures and the scanner's own short sentences, nothing rewritten. The sentences
// of the page are built from it here, so the wording can change without measuring again.

export const DOOR_MIN_HARD_USD = 10000;
export const DOOR_MAX_AGE_DAYS = 3;
export const DOOR_MIN_POOL_HOURS = 24;
export const DOOR_SIZE_USD = 100;
export const DOOR_RULE = 'the preflight answered for a pool; a symbol and a name without a link, a handle or an invisible character; not the symbol of an established token on another address; not a name that borrows a company’s, a broadcaster’s or a well-known person’s (Binance, PancakeSwap, Trust Wallet); 10,000 dollars or more on the pool’s hard side when measured; a pool that is a day old or more; the test sell went through and nothing stops the trade; measured three days ago at most';

export const isTokenAddress = (a) => /^0x[0-9a-f]{40}$/.test(String(a || ''));

// the symbols nobody else may carry into a title of ours: the address that really is that token, lower case
export const OWN_SYMBOLS = new Map([
  ['BNB', '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c'], ['WBNB', '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c'],
  ['USDT', '0x55d398326f99059ff775485246999027b3197955'], ['USDC', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d'],
  ['BUSD', '0xe9e7cea3dedca5984780bafc599bd69add087d56'], ['USD1', '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d'],
  ['CAKE', '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82'], ['ETH', '0x2170ed0880ac9a755fd29b2688956bd959f933f8'],
  ['BTCB', '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c'], ['BTC', '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c'],
  ['BOBAI', '0x245c386dcfed896f5c346107596141e5edcbffff'],
]);

// 29.12.: the list kept "ElonMusk" and a token named after the state broadcaster's gala mascot. A living person's name and a
// broadcaster's are borrowed the same way a company's is.
export const BORROWED = /binance|币安|幣安|pancake\s?swap|trust\s?wallet|bitcoin|比特币|比特幣|ethereum|以太坊|tether|泰达币|银行|銀行|\bbank of\b|elon|musk|马斯克|馬斯克|trump|特朗普|川普|赵长鹏|趙長鵬|changpeng|央视|央視|cctv|春晚/i;
const LINKISH =/https?:|www\.|t\.me|@|\.(com|io|xyz|org|net|app|fun|vip|top|cc|me|gg|ai|co|finance|exchange|live|site|online|club|pro|link)(\b|$)/i;

// A label a deployer wrote, as a word of ours may carry it: trimmed, inner spaces single; null when it is no word.
export function cleanLabel(s, max) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!t || [...t].length > max) return null;
  if (/[\p{C}\p{Z}]/u.test(t.replace(/ /g, ''))) return null;      // control, format (zero width, bidi), odd spaces
  if (/[<>"`\\]/.test(t)) return null;
  if (LINKISH.test(t)) return null;
  if (!/[\p{L}\p{N}]/u.test(t)) return null;                        // at least one letter or digit
  return t;
}

const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const names = (list) => (Array.isArray(list) ? list.map((x) => String(x?.name ?? x ?? '')).filter(Boolean).slice(0, 6) : []);
const shorts = (list) => (Array.isArray(list) ? list.map((x) => ({ code: String(x?.code || ''), short: String(x?.short || x?.why || '').slice(0, 240) })).filter((x) => x.short).slice(0, 8) : []);

// The compact record of one preflight answer (dashboard/preflight.js shape()); null when it is not a pool answer.
export function tokenRecord(p) {
  if (!p || p.kind !== 'pool' || !isTokenAddress(p.token?.address)) return null;
  const c = p.control || {}, lv = c.levers || {}, lp = p.lp_custody || {};
  return {
    a: p.token.address, s: String(p.token.symbol ?? ''), n: String(p.token.name ?? ''),
    at: String(p.measured_at || ''), block: num(p.block), size: num(p.size_usd), gate: String(p.gate || ''),
    price: num(p.token.price_usd),
    sellable: p.exit?.sellable === true ? true : p.exit?.sellable === false ? false : null,
    keep: num(p.exit?.round_trip_keep_pct), cost: num(p.exit?.round_trip_cost_pct),
    buy_tax: num(p.tax?.buy_pct), sell_tax: num(p.tax?.sell_pct),
    buy_src: String(p.tax?.buy_source || ''), sell_src: String(p.tax?.sell_source || ''),
    route: String(p.entry?.route || ''), venue: String(p.entry?.venue || ''), pool: String(p.depth?.pool || p.entry?.pool || ''),
    hard: num(p.depth?.pool_hard_side_usd), one_buy: num(p.depth?.one_percent_buy_usd), mcap: num(p.depth?.market_cap_usd),
    lp_read: String(lp.read || ''), lp_burned: num(lp.burned_pct ?? p.lp_burned_pct), lp_locked: num(lp.locked_pct), lp_wallet: num(lp.wallet_pct),
    lp_farm: num(lp.farm_pct), lp_contract: num(lp.contract_pct), lp_unread: num(lp.unread_pct),
    control: c.read === true, owner: String(c.owner?.kind || ''), owner_note: String(c.owner_note || '').slice(0, 240),
    proxy: !!c.proxy, mint: c.mint_selector === true,
    levers: { pause: names(lv.pause), blacklist: names(lv.blacklist), seize: names(lv.seize), fee: names(lv.fee) },
    age_h: num(p.age_hours?.pool),
    stop: shorts(p.stop), caution: shorts(p.caution),
  };
}

// Why a record is not a page a search engine may keep; null when it is one. `now` in milliseconds.
export function doorRefusal(rec, now = Date.now()) {
  if (!rec || !isTokenAddress(rec.a)) return 'no pool answer';
  const s = cleanLabel(rec.s, 20), n = cleanLabel(rec.n, 40);
  if (!s) return 'the symbol is no word';
  if (!n) return 'the name is no word';
  const own = OWN_SYMBOLS.get(s.toUpperCase().replace(/^\$/, ''));
  if (own && own !== rec.a) return 'carries the symbol of an established token';
  if (own !== rec.a && (BORROWED.test(s) || BORROWED.test(n))) return 'borrows a company’s or a person’s name';   // CAKE is "PancakeSwap Token" on its own address
  if (/\d{6,}/.test(n) || /\d{6,}/.test(s)) return 'the name carries a number to call';              // "群号1121553246": a chat group's number as the token's name
  if (!(rec.hard >= DOOR_MIN_HARD_USD)) return 'under 10,000 dollars on the hard side';
  if (!(rec.age_h >= DOOR_MIN_POOL_HOURS)) return rec.age_h == null ? 'the pool’s age was not read' : 'the pool is younger than a day';
  const t = Date.parse(rec.at);
  if (!Number.isFinite(t)) return 'no measuring time';
  if (now - t > DOOR_MAX_AGE_DAYS * 86400e3) return 'measured more than three days ago';
  if (!rec.block) return 'no block';
  if (rec.gate === 'stop' || (rec.stop || []).length) return 'carries a stop (said to whoever asks, not published)';
  if (rec.sellable !== true) return 'the test sell did not run or did not go through';
  return null;
}

const usd = (v) => '$' + Math.round(Number(v)).toLocaleString('en-US');
const pct = (v, d = 2) => String(+Number(v).toFixed(d)) + '%';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function doorDay(at) { const d = new Date(at); return Number.isFinite(d.getTime()) ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : ''; }
export function doorTime(at) { const d = new Date(at); return Number.isFinite(d.getTime()) ? `${doorDay(at)}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC` : ''; }
const shortAddr = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const age = (h) => { const n = Math.max(1, Math.round(h)); return h < 48 ? `${n} hour${n === 1 ? '' : 's'}` : `${Math.round(h / 24)} days`; };

const sellWords = (rec) => (rec.sellable === true ? 'a sell went through in our simulation' : rec.sellable === false ? 'the sell did NOT go through in our simulation' : 'the sell could not be read');
const taxWords = (rec) => (rec.buy_tax == null && rec.sell_tax == null ? 'tax not read' : `buy tax ${rec.buy_tax == null ? 'not read' : pct(rec.buy_tax)}, sell tax ${rec.sell_tax == null ? 'not read' : pct(rec.sell_tax)}`);

// WHO CAN TAKE THE LIQUIDITY STANDS FIRST (2026-12-29). The first list of the chain had 22 pages; on ten of them 99 to
// 100% of the LP tokens sat in wallets that can withdraw them, and the description a search engine shows said
// "a sell went through in our simulation, buy tax 0%, sell tax 0%, LP 0% burned": the heaviest fact of the read came
// as the tenth line of the page. A sell that goes through today says nothing about a pool one wallet can empty, so
// from half the LP upward that sentence comes before the sell and the tax, in the description and in the claim.
export const DOOR_LP_WARN_PCT = 50;
export function lpWarning(rec) { return rec.lp_wallet >= DOOR_LP_WARN_PCT ? `${pct(rec.lp_wallet)} of the liquidity can be withdrawn by the wallets holding the LP` : ''; }
// the short LP word of the description when there is no warning: the largest part that was attributed, nothing when
// nothing was (CAKE read "LP 0% burned" with its LP in farms and thousands of wallets the read does not follow)
function lpShort(rec) {
  const parts = [[rec.lp_burned, 'burned'], [rec.lp_locked, 'locked']].filter(([v]) => v >= 1).sort((x, y) => y[0] - x[0]);
  return parts.length ? 'LP ' + parts.map(([v, w]) => `${pct(v)} ${w}`).join(', ') : '';
}
// a part of the LP as a figure a reader can add up: two decimals, four under a hundredth of a percent
const part = (v) => pct(v, (v > 0 && v < 0.01) || (v > 99.99 && v < 100) ? 4 : 2);

// All of these return plain text: whoever writes them into HTML escapes them.
export function doorTitle(rec) { return `${cleanLabel(rec.s, 20)} token (${shortAddr(rec.a)}) on BNB Chain: tax, sell check, liquidity`; }
export function doorHeadline(rec) { return cleanLabel(rec.s, 20); }
export function doorDescription(rec) {
  const w = lpWarning(rec), lp = w ? '' : lpShort(rec);
  return `${cleanLabel(rec.n, 40)} (${cleanLabel(rec.s, 20)}), ${rec.a}: ${w ? w + ', ' : ''}${sellWords(rec)}, ${taxWords(rec)}, ${usd(rec.hard)} on the pool’s hard side${lp ? ', ' + lp : ''}. Measured ${doorDay(rec.at)} at block ${rec.block} by the BOBAI Pool Scanner, read from the chain. Not advice.`;
}
export function doorClaim(rec) {
  return `${cleanLabel(rec.n, 40)} (${cleanLabel(rec.s, 20)}) on BNB Chain, measured ${doorTime(rec.at)}: ${lpWarning(rec) ? lpWarning(rec) + ', ' : ''}${sellWords(rec)}, ${taxWords(rec)}${rec.keep != null ? `, a ${usd(rec.size || DOOR_SIZE_USD)} round trip keeps ${pct(rec.keep)}` : ''}.`;
}

// What we measured, one sentence a line. The stop and caution lines are the scanner's own short sentences, unchanged.
export function doorFacts(rec) {
  const f = [];
  f.push(`Contract: ${rec.a}`);
  for (const s of rec.stop) f.push(`Stop: ${s.short}`);
  f.push(rec.sellable === true ? 'Selling: a sell went through in our simulation from a fresh address at this block.'
    : rec.sellable === false ? 'Selling: the sell did NOT go through in our simulation from a fresh address at this block.'
      : 'Selling: the sell could not be read at this block.');
  if (rec.buy_tax != null || rec.sell_tax != null) {
    const src = rec.buy_src && rec.buy_src === rec.sell_src ? rec.buy_src : [rec.buy_src && `buy: ${rec.buy_src}`, rec.sell_src && `sell: ${rec.sell_src}`].filter(Boolean).join('; ');
    f.push(`Transfer tax: ${rec.buy_tax == null ? 'not read' : pct(rec.buy_tax)} on a buy, ${rec.sell_tax == null ? 'not read' : pct(rec.sell_tax)} on a sell${src ? ` (${src})` : ''}.`);
  } else f.push('Transfer tax: not read.');
  if (rec.keep != null) f.push(`Round trip: buying ${usd(rec.size || DOOR_SIZE_USD)} and selling it again keeps ${pct(rec.keep)}${rec.cost != null ? `, so the trip costs ${pct(rec.cost)}` : ''}${rec.route ? ` (${[rec.venue, rec.route].filter(Boolean).join(' ')})` : ''}.`);
  if (rec.hard != null) f.push(`Liquidity: ${usd(rec.hard)} on the pool’s hard side${rec.one_buy != null ? `; a buy of ${usd(rec.one_buy)} moves the price by 1%` : ''}${rec.mcap != null ? `; market cap ${usd(rec.mcap)}` : ''}.`);
  if (rec.lp_burned != null || rec.lp_locked != null || rec.lp_wallet != null) {
    const parts = [rec.lp_burned != null && `${part(rec.lp_burned)} burned`, rec.lp_locked != null && `${part(rec.lp_locked)} locked`, rec.lp_wallet != null && `${part(rec.lp_wallet)} in wallets that can withdraw it`,
      rec.lp_farm > 0 && `${part(rec.lp_farm)} in a farm`, rec.lp_contract > 0 && `${part(rec.lp_contract)} in other contracts`, rec.lp_unread > 0 && `${part(rec.lp_unread)} not read`].filter(Boolean);
    // the parts a record carries may not add up (a record of before 29.12. kept three of six): say what is missing
    const sum = [rec.lp_burned, rec.lp_locked, rec.lp_wallet, rec.lp_farm, rec.lp_contract, rec.lp_unread].reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const rest = 100 - sum;
    f.push(`Who holds the liquidity: of the pool’s LP tokens ${parts.join(', ')}${rest > 1 ? `; the other ${part(rest)} was not attributed by this read` : ''}.`);
  }
  if (rec.control) {
    if (rec.owner_note) f.push(`Owner: ${rec.owner_note}`);
    const lv = Object.entries(rec.levers || {}).filter(([, l]) => l.length).map(([k, l]) => `${k} (${l.join(', ')})`);
    f.push(lv.length ? `Levers found in the bytecode: ${lv.join('; ')}.` : 'Levers: no pause, blacklist, seize or fee function found in the bytecode.');
    if (rec.mint) f.push('The bytecode carries a mint function.');
    if (rec.proxy) f.push('The contract is a proxy: the code behind it can be replaced.');
  }
  if (rec.age_h != null) f.push(`Age: the pool is ${age(rec.age_h)} old.`);
  for (const c of rec.caution) f.push(`To weigh: ${c.short}`);
  f.push(`Measured at block ${rec.block} on ${doorTime(rec.at)}. One block: it can change after it. Measurement, not advice.`);
  return f;
}

// the kept pages name each other, round in a ring (the same reason as the agent charts)
export function doorRing(order, a, n = 6) {
  const list = Array.isArray(order) ? order : [], at = list.indexOf(a);
  if (at < 0 || list.length < 2) return [];
  const out = [];
  for (let k = 1; k <= Math.min(n, list.length - 1); k++) out.push(list[(at + k) % list.length]);
  return out;
}

// In which order a run measures, cut at `max`: the tokens always measured, the pages that stand, this run's finds,
// then whatever else is known.
export function measureOrder(always, kept, found, known, max) {
  return [...new Set([...always, ...kept, ...found, ...known])].filter(isTokenAddress).slice(0, max);
}

// This run's records plus the records of the last file this run has no answer for. "No answer" is: not measured at
// all, or measured with the test sell not run (sellable null and no stop). A record carried keeps its own measuring
// time, so the three-day rule ends it.
export function carryOver(records, last, now = Date.now()) {
  const mine = new Map((Array.isArray(records) ? records : []).filter(Boolean).map((r) => [r.a, r]));
  const out = [...mine.values()], carried = [];
  for (const old of Array.isArray(last) ? last : []) {
    if (!old || doorRefusal(old, now)) continue;
    const r = mine.get(old.a);
    const unanswered = !r || (r.sellable == null && r.gate !== 'stop' && !(r.stop || []).length);
    if (!unanswered) continue;
    if (r) out.splice(out.indexOf(r), 1);
    out.push(old); carried.push(old.a);
  }
  return { records: out, carried };
}

// The published file (dashboard/api-token-index.json): every record that is a good page at `now`, our own token first, then newest pool first.
export function tokenIndexFile(records, measuredAt, now = Date.parse(measuredAt) || Date.now()) {
  const seen = new Set(), kept = [], left = {};
  for (const r of Array.isArray(records) ? records : []) {
    if (!r || seen.has(r.a)) continue;
    seen.add(r.a);
    const why = doorRefusal(r, now);
    if (why) left[why] = (left[why] || 0) + 1; else kept.push(r);
  }
  // our own token first (29.12.: newest pool first put it second to last, and the line on /scanner names thirty)
  const own = OWN_SYMBOLS.get('BOBAI');
  kept.sort((x, y) => (y.a === own) - (x.a === own) || (x.age_h ?? 1e12) - (y.age_h ?? 1e12) || (x.a < y.a ? -1 : 1));
  return {
    what_this_is: 'The tokens whose scan has a page of its own a search engine may keep (brainonbnb.com/scanner/<address>): what bsc_token_preflight measured at the block named, at a 100 dollar size. Presence here is about the page having figures worth reading, not a rating of the token. A stop is a fact that ends an automated trade, not a verdict on the people behind it.',
    rule: DOOR_RULE,
    measured_at: measuredAt || null,
    read: seen.size, count: kept.length, left_out: left,
    tokens: kept,
  };
}
