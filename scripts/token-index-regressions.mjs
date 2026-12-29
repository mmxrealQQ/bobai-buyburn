#!/usr/bin/env node
// Pins the rule of the scanner's search door (shared/token-index.js): which scan gets a page a search engine may
// keep, what that page says, and that a deployer's text cannot write into it. Offline; self-tests.mjs runs it as it is.
//
//   node scripts/token-index-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js(\?.*)?$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const T = await import(pathToFileURL(path.join(ROOT, 'shared/token-index.js')).href);

let pass = 0, fail = 0;
const ok = (name, cond, got = '') => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}${got !== '' ? `  → ${got}` : ''}`); } };

const NOW = Date.parse('2026-12-26T12:00:00Z');
const A = '0x1111111111111111111111111111111111111111';
// a preflight answer as dashboard/preflight.js shapes it (the fields the record reads)
const answer = (over = {}) => ({
  kind: 'pool', token: { address: A, symbol: 'MOON', name: 'Moon Cat', price_usd: 0.001 }, size_usd: 100, block: 141577058,
  measured_at: '2026-12-26T09:33:00.000Z', gate: 'weigh', stop: [], caution: [{ code: 'lp_withdrawable', short: 'The token’s creator holds 100% of the LP', why: 'long' }],
  entry: { route: 'V2 0.25%', venue: 'PancakeSwap', pool: '0x2222222222222222222222222222222222222222' },
  exit: { sellable: true, round_trip_keep_pct: 92.62, round_trip_cost_pct: 7.38 },
  tax: { buy_pct: 3, sell_pct: 3, buy_source: 'measured from executed trades on-chain', sell_source: 'simulated on-chain at this block from a fresh address' },
  depth: { pool: '0x2222222222222222222222222222222222222222', one_percent_buy_usd: 89, pool_hard_side_usd: 17896, market_cap_usd: 73435 },
  lp_custody: { read: 'full', burned_pct: 99.9997, locked_pct: 0, wallet_pct: 0 },
  age_hours: { pool: 30 },
  control: { read: true, owner: { kind: 'renounced' }, owner_note: 'The owner is the zero or dead address: ownership was given up.', proxy: null, mint_selector: false, levers: { pause: [], blacklist: [{ name: 'blacklist(address)' }], seize: [], fee: [] } },
  ...over,
});
const rec = (over) => T.tokenRecord(answer(over));

// ---- the record ----
const r = rec();
ok('a pool answer becomes a record', r && r.a === A && r.s === 'MOON' && r.hard === 17896 && r.sellable === true && r.buy_tax === 3, JSON.stringify(r));
ok('a launch curve is no record', T.tokenRecord(answer({ kind: 'curve' })) === null);
ok('an answer without an address is no record', T.tokenRecord(answer({ token: { symbol: 'X' } })) === null);
ok('a lever is kept by its name', r.levers.blacklist[0] === 'blacklist(address)', JSON.stringify(r.levers));
ok('the scanner’s short sentence is kept unchanged', r.caution[0].short === 'The token’s creator holds 100% of the LP');
ok('an unread sell is null, not false', rec({ exit: {} }).sellable === null);

// ---- the rule, both ways ----
ok('a good record is kept', T.doorRefusal(r, NOW) === null, T.doorRefusal(r, NOW));
ok('a stop is not published', /stop/.test(T.doorRefusal(rec({ gate: 'stop', stop: [{ code: 'not_buyable', short: 'A test buy did not go through.' }] }), NOW) || '') && /stop/.test(T.doorRefusal(rec({ gate: 'stop' }), NOW) || ''));
ok('a sell that failed or was not tested: out', /test sell/.test(T.doorRefusal(rec({ exit: { sellable: false } }), NOW) || '') && /test sell/.test(T.doorRefusal(rec({ exit: {} }), NOW) || ''));
ok('… a caution alone does not take a token out', T.doorRefusal(rec({ gate: 'weigh' }), NOW) === null && r.caution.length === 1);
ok('under 10,000 dollars: out', /10,000/.test(T.doorRefusal(rec({ depth: { pool_hard_side_usd: 9999 } }), NOW) || ''));
ok('exactly 10,000 dollars: in', T.doorRefusal(rec({ depth: { pool_hard_side_usd: 10000 } }), NOW) === null);
ok('a pool 23 hours old: out; 24 hours: in', /younger than a day/.test(T.doorRefusal(rec({ age_hours: { pool: 23.9 } }), NOW) || '') && T.doorRefusal(rec({ age_hours: { pool: 24 } }), NOW) === null);
ok('a pool whose age was not read: out', /not read/.test(T.doorRefusal(rec({ age_hours: {} }), NOW) || ''));
ok('the hard side unread: out', T.doorRefusal(rec({ depth: {} }), NOW) !== null);
ok('measured three days ago: in', T.doorRefusal(r, Date.parse(r.at) + 3 * 86400e3) === null);
ok('measured three days and a minute ago: out', /three days/.test(T.doorRefusal(r, Date.parse(r.at) + 3 * 86400e3 + 60e3) || ''));
ok('no measuring time: out', T.doorRefusal(rec({ measured_at: '' }), NOW) !== null);
const sym = (s, n = 'Moon Cat') => T.doorRefusal(rec({ token: { address: A, symbol: s, name: n } }), NOW);
ok('a symbol that is a link: out', sym('MOON.com') !== null && sym('t.me/moon') !== null && sym('https://x') !== null);
ok('a name that is an advertisement: out', sym('MOON', 'Visit moon.xyz to claim') !== null && sym('MOON', '@mooncat') !== null);
ok('markup in a name: out', sym('MOON', '<img src=x>') !== null && sym('<b>') !== null);
ok('an invisible character in a symbol: out', sym('MO\u200bON') !== null && sym('MOON\u202e') !== null);
ok('a symbol of 21 characters: out; of 20: in', sym('A'.repeat(21)) !== null && sym('A'.repeat(20)) === null);
ok('an empty symbol or name: out', sym('') !== null && sym('MOON', '   ') !== null && sym('!!!') !== null);
ok('a Chinese name is a word', sym('索拉拉', '索拉拉') === null, sym('索拉拉', '索拉拉'));
ok('a dollar sign and a dot inside a word are fine', sym('$MOON', 'Moon v2.0 Cat') === null, sym('$MOON', 'Moon v2.0 Cat'));
ok('a second USDT: out', /established/.test(sym('USDT', 'Tether USD') || '') && /established/.test(sym('usdt') || '') && /established/.test(sym('$BOBAI') || ''));
ok('a name that borrows Binance’s: out', /company/.test(sym('币安支付', '币安支付') || '') && /company/.test(sym('BPAY', 'Binance Pay') || '') && /company/.test(sym('CAKE2', 'Pancake Swap v9') || ''));
ok('a second Bitcoin, a bank’s name: out', /company/.test(sym('比特币', '比特币') || '') && /company/.test(sym('BOC', '中国银行') || '') && /company/.test(sym('BTC2', 'Bitcoin 2') || ''));
ok('a chat group’s number as the name: out', /number/.test(sym('蝴蝶首富2027', '群号1121553246') || '') && sym('MOON2027', 'Moon 2027') === null);
ok('CAKE on its own address keeps its name "PancakeSwap Token"', T.doorRefusal(T.tokenRecord(answer({ token: { address: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', symbol: 'Cake', name: 'PancakeSwap Token' } })), NOW) === null);
ok('… a name that only sounds near it: in', sym('BINA', 'Bina Cat') === null && sym('PAN', 'Pancake Dog') === null);
const usdt = T.doorRefusal(T.tokenRecord(answer({ token: { address: '0x55d398326f99059ff775485246999027b3197955', symbol: 'USDT', name: 'Tether USD' } })), NOW);
ok('… the real USDT on its own address: in', usdt === null, usdt);

// ---- what the page says ----
const title = T.doorTitle(r), desc = T.doorDescription(r), facts = T.doorFacts(r);
ok('the title names the symbol, the address in short and the chain', title === 'MOON token (0x1111…1111) on BNB Chain: tax, sell check, liquidity', title);
ok('the title fits a search result', title.length <= 70 && T.doorTitle(rec({ token: { address: A, symbol: 'W'.repeat(20), name: 'x1' } })).length <= 85);
ok('the description carries the figures and the day', /Moon Cat \(MOON\)/.test(desc) && desc.includes(A) && /buy tax 3%, sell tax 3%/.test(desc) && /\$17,896/.test(desc) && /26 Dec 2026/.test(desc) && /block 141577058/.test(desc), desc);
ok('the description says it is no advice', /Not advice\.$/.test(desc));
ok('a sell that failed is said in capitals, everywhere', (() => { const x = rec({ exit: { sellable: false } }); return /did NOT go through/.test(T.doorDescription(x)) && /did NOT go through/.test(T.doorClaim(x)) && T.doorFacts(x).some((f) => /^Selling: the sell did NOT go through/.test(f)); })());
ok('a sell that was not read is never said to work', (() => { const x = rec({ exit: {} }); return !/went through/.test(T.doorDescription(x) + T.doorClaim(x) + T.doorFacts(x).join(' ')) && /could not be read/.test(T.doorDescription(x)); })());
ok('a tax that was not read is said so, not 0%', (() => { const x = rec({ tax: {} }); return /tax not read/.test(T.doorDescription(x)) && T.doorFacts(x).includes('Transfer tax: not read.') && !/0%/.test(T.doorFacts(x).find((f) => /^Transfer tax/.test(f))); })());
ok('the facts name where each tax comes from', facts.some((f) => /^Transfer tax: 3% on a buy, 3% on a sell \(buy: measured from executed trades on-chain; sell: simulated/.test(f)), facts.join(' | '));
ok('the facts carry the round trip, the depth and the LP', facts.some((f) => /keeps 92.62%, so the trip costs 7.38% \(PancakeSwap V2 0.25%\)/.test(f)) && facts.some((f) => /\$17,896 on the pool’s hard side; a buy of \$89 moves the price by 1%; market cap \$73,435/.test(f)) && facts.some((f) => /99.9997% burned, 0% locked, 0% in wallets/.test(f)), facts.join(' | '));
ok('a lever found is named, none found is said', facts.some((f) => /^Levers found in the bytecode: blacklist \(blacklist\(address\)\)\.$/.test(f)) && T.doorFacts(rec({ control: { read: true, owner: {}, levers: {} } })).some((f) => /^Levers: no pause, blacklist, seize or fee function found/.test(f)));
ok('control not read: no sentence about levers at all', !T.doorFacts(rec({ control: { read: false } })).some((f) => /Levers|Owner/.test(f)));
ok('one hour is "1 hour", three days are days', T.doorFacts(rec({ age_hours: { pool: 1 } })).includes('Age: the pool is 1 hour old.') && T.doorFacts(rec({ age_hours: { pool: 72 } })).includes('Age: the pool is 3 days old.') && facts.includes('Age: the pool is 30 hours old.'));
ok('a stop comes before everything but the contract', (() => { const f = T.doorFacts(rec({ stop: [{ code: 'x', short: 'The sell does not go through.' }] })); return f[0] === `Contract: ${A}` && f[1] === 'Stop: The sell does not go through.'; })());
ok('the last line says when, and that it is one block', /^Measured at block 141577058 on 26 Dec 2026, 09:33 UTC\. One block: it can change after it\. Measurement, not advice\.$/.test(facts.at(-1)), facts.at(-1));
ok('no line says "safe"', !/\bsafe\b/i.test([title, desc, T.doorClaim(r), ...facts].join(' ')));

// ---- the file and the ring ----
const B = '0x3333333333333333333333333333333333333333', C = '0x4444444444444444444444444444444444444444';
const file = T.tokenIndexFile([
  rec({ age_hours: { pool: 50 } }),
  T.tokenRecord(answer({ token: { address: B, symbol: 'NEW', name: 'New One' }, age_hours: { pool: 26 } })),
  T.tokenRecord(answer({ token: { address: C, symbol: 'THIN', name: 'Thin One' }, depth: { pool_hard_side_usd: 500 } })),
  rec(),   // the same address a second time
], '2026-12-26T12:00:00.000Z');
ok('the file keeps the good ones once, the newest pool first', file.count === 2 && file.read === 3 && file.tokens[0].a === B && file.tokens[1].a === A, JSON.stringify(file.tokens.map((t) => t.a)));
ok('… and says how many were left out and why', file.left_out['under 10,000 dollars on the hard side'] === 1, JSON.stringify(file.left_out));
ok('the file carries its rule', file.rule === T.DOOR_RULE && /10,000 dollars/.test(file.rule) && /a day old/.test(file.rule));
ok('a file read three days later keeps nothing', T.tokenIndexFile(file.tokens, '2026-12-30T12:00:00.000Z').count === 0);
ok('the ring names the next ones round', JSON.stringify(T.doorRing(['a', 'b', 'c'], 'c', 6)) === '["a","b"]' && T.doorRing(['a'], 'a').length === 0 && T.doorRing(['a', 'b'], 'x').length === 0);

// ---- the page worker, the scanner and the routes read this rule (source pins) ----
const W = fs.readFileSync(path.join(ROOT, 'dashboard/_worker.js'), 'utf8');
ok('the page, the sitemap and the line on /scanner read ONE list', W.split('await tokenIndex(env, url.origin)').length === 4 && W.split('/api-token-index.json').length === 2, String(W.split('await tokenIndex(env, url.origin)').length - 1));
ok('a record counts in the worker only while the rule holds now', /if \(t && !doorRefusal\(t\) && !recs\.has\(t\.a\)\) recs\.set\(t\.a, t\)/.test(W));
ok('an address outside the list says noindex', /if \(!rec\) \{\s*t = t\.on\('head', \{ element\(e\) \{ e\.append\(`<meta name="robots" content="noindex">/.test(W));
ok('every fact and every name is escaped into the page', /doorFacts\(rec\)\.map\(\(f\) => `<p[^`]*>\$\{escapeHtml\(f\)\}<\/p>`\)/.test(W) && /escapeHtml\(cleanLabel\(ti\.recs\.get\(x\)\.s, 20\)\)/.test(W) && /<em>\$\{escapeHtml\(sym\)\}<\/em>/.test(W));
ok('an address in capitals is sent to the one address', /return Response\.redirect\(`\$\{url\.origin\}\/scanner\/\$\{a\}`, 301\)/.test(W));
// the line on /scanner that names the token pages (2026-12-26)
ok('/scanner names the token pages from the SAME list, thirty at most, every name escaped', /const measuredLine = async \(\) => \{\s+const ti = await tokenIndex\(env, url\.origin\);\s+if \(!ti\.order\.length\) return '';/.test(W) && /ti\.order\.slice\(0, 30\)\.map\(\(x\) => `<a href="\/scanner\/\$\{x\}">\$\{escapeHtml\(cleanLabel\(ti\.recs\.get\(x\)\.s, 20\)\)\}<\/a>`\)/.test(W));
ok('… under the note, and only where no token is asked for', /\(url\.pathname === '\/scanner' \|\| url\.pathname === '\/scanner\.html'\) && !url\.searchParams\.has\('token'\)\) \{[\s\S]{0,500}\.on\('#sc-note', \{ element\(e\) \{ e\.after\(line, \{ html: true \}\); \} \}\)/.test(W));
ok('… its sentence has its Arabic', typeof JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard/i18n/ar.json'), 'utf8')).t['Measured tokens, each with a page of its own'] === 'string' && W.includes('<span>Measured tokens, each with a page of its own</span>'));
const routes = JSON.parse(fs.readFileSync(path.join(ROOT, 'dashboard/_routes.json'), 'utf8')).include;
ok('/scanner/* goes through the worker', routes.includes('/scanner/*'));
const SJ = fs.readFileSync(path.join(ROOT, 'dashboard/scanner.js'), 'utf8');
ok('the scanner reads the address from the path', /get\('token'\)\|\|DOOR,t=parseInput\(raw\)/.test(SJ) && /const DOOR=\(\(location\.pathname\.match\(/.test(SJ));
ok('… and leaves the door for another token', SJ.includes("if(DOOR&&String(input||'').toLowerCase()!==DOOR){location.href=DOOR_HOME+'?token='"));
const pub = path.join(ROOT, 'dashboard/api-token-index.json');
if (fs.existsSync(pub)) {
  const j = JSON.parse(fs.readFileSync(pub, 'utf8'));
  ok('the published file is the shape the worker reads', Array.isArray(j.tokens) && j.count === j.tokens.length && j.rule === T.DOOR_RULE, `${j.count} / ${j.tokens?.length}`);
  ok('… every token in it passed the rule when it was written', j.tokens.every((t) => T.doorRefusal(t, Date.parse(j.measured_at)) === null));
  ok('… no address twice', new Set(j.tokens.map((t) => t.a)).size === j.tokens.length);
}

// ---- 29.12.: who can take the liquidity stands first; the custody sentence adds up; the list keeps its pages ----
{
  const lp = (o) => rec({ lp_custody: { read: 'partial', burned_pct: 0, locked_pct: 0, wallet_pct: 0, ...o } });
  const pulled = lp({ wallet_pct: 99.42 }), cake = lp({ burned_pct: 0.0002, locked_pct: 0.0012, farm_pct: 31.5, contract_pct: 8, unread_pct: 60.4986 }), old = lp({});
  ok('a pool one wallet can empty says so before the sell and the tax, in the description', /: 99\.42% of the liquidity can be withdrawn by the wallets holding the LP, a sell went through/.test(T.doorDescription(pulled)), T.doorDescription(pulled));
  ok('… and in the claim', /: 99\.42% of the liquidity can be withdrawn by the wallets holding the LP, a sell went through/.test(T.doorClaim(pulled)), T.doorClaim(pulled));
  ok('… and it does not say "LP 0% burned" beside it', !/LP 0% burned/.test(T.doorDescription(pulled)));
  ok('just under half the LP in wallets is no warning, half is', T.lpWarning(lp({ wallet_pct: 49.9 })) === '' && T.lpWarning(lp({ wallet_pct: 50 })) !== '');
  ok('a burned LP carries no warning and keeps its short word', T.lpWarning(r) === '' && /hard side, LP 100% burned\./.test(T.doorDescription(r)), T.doorDescription(r));
  ok('an LP nobody attributed is not called "0% burned" in the description', !/LP /.test(T.doorDescription(cake)), T.doorDescription(cake));
  const cf = T.doorFacts(cake).find((f) => f.startsWith('Who holds')), of = T.doorFacts(old).find((f) => f.startsWith('Who holds'));
  ok('the custody sentence names the farm, the contracts and what was not read', /0\.0002% burned, 0\.0012% locked, 0% in wallets that can withdraw it, 31\.5% in a farm, 8% in other contracts, 60\.5% not read\.$/.test(cf), cf);
  ok('a record of before 29.12. says what its three figures leave open', /0% burned, 0% locked, 0% in wallets that can withdraw it; the other 100% was not attributed by this read\.$/.test(of), of);
  ok('a record keeps the three parts', cake.lp_farm === 31.5 && cake.lp_contract === 8 && cake.lp_unread === 60.4986);
  const one = T.doorFacts(rec({ tax: { buy_pct: 0, sell_pct: 0, buy_source: 'simulated on-chain at this block from a fresh address', sell_source: 'simulated on-chain at this block from a fresh address' } })).find((f) => f.startsWith('Transfer tax'));
  ok('one tax source is named once', one.split('simulated on-chain').length === 2, one);
  ok('a person’s name is borrowed like a company’s', /person/.test(T.doorRefusal(rec({ token: { address: A, symbol: 'ElonMusk', name: 'Digital Super' } }), NOW) || '') && /person/.test(T.doorRefusal(rec({ token: { address: A, symbol: '善美祥', name: '央视春晚吉祥物三羊开泰' } }), NOW) || ''));
  ok('… a word that only contains such letters elsewhere is not (POPCZ, Muskrat is: the rule errs to leaving out)', T.doorRefusal(rec({ token: { address: A, symbol: 'POPCZ', name: 'Pop CZ' } }), NOW) === null);
  const B = '0x245c386dcfed896f5c346107596141e5edcbffff', mk = (a, h) => ({ ...rec(), a, age_h: h, s: a === B ? 'BOBAI' : 'MOON' });
  const f = T.tokenIndexFile([mk(A, 30), mk('0x' + '3'.repeat(40), 26), mk(B, 6000)], '2026-12-26T10:00:00.000Z', NOW);
  ok('our own token stands first in the file, the rest newest pool first', f.tokens[0].a === B && f.tokens[1].age_h === 26 && f.tokens[2].age_h === 30, f.tokens.map((t) => t.age_h).join(','));
  ok('the worker puts it first too, whatever the file says', W.includes('.sort((x, y) => (y === TOKEN) - (x === TOKEN))'));
  // the measuring order
  const X = '0x' + '5'.repeat(40), Y = '0x' + '6'.repeat(40), Z = '0x' + '7'.repeat(40);
  ok('a run measures ours, then the standing pages, then the finds, then the rest', JSON.stringify(T.measureOrder([B], [X], [Y], [Z, X, B], 10)) === JSON.stringify([B, X, Y, Z]));
  ok('… and what is cut is the tail, never a standing page', JSON.stringify(T.measureOrder([B], [X], [Y, Z], [], 3)) === JSON.stringify([B, X, Y]));
  // the carry-over
  const oldRec = { ...rec(), a: X }, fresh = { ...rec(), a: Y };
  const c1 = T.carryOver([fresh], [oldRec], NOW);
  ok('a page this run did not reach is carried from the last file', c1.records.length === 2 && c1.carried[0] === X);
  const c2 = T.carryOver([{ ...oldRec, sellable: null, at: '2026-12-26T11:00:00.000Z' }], [oldRec], NOW);
  ok('… and one whose test sell did not run this time keeps its last answer', c2.records.length === 1 && c2.records[0].sellable === true && c2.carried.length === 1);
  const c3 = T.carryOver([{ ...oldRec, sellable: false }], [oldRec], NOW);
  ok('a sell that RAN and failed is an answer: nothing is carried over it', c3.records.length === 1 && c3.records[0].sellable === false && c3.carried.length === 0);
  const c4 = T.carryOver([{ ...oldRec, sellable: null, gate: 'stop', stop: [{ code: 'x', short: 'stop' }] }], [oldRec], NOW);
  ok('… and so is a stop', c4.records[0].gate === 'stop' && c4.carried.length === 0);
  ok('a record older than three days is not carried', T.carryOver([], [oldRec], NOW + 4 * 86400e3).records.length === 0);
  const M = fs.readFileSync(path.join(ROOT, 'scripts/token-index.mjs'), 'utf8');
  ok('the run uses both', M.includes('measureOrder(ALWAYS, keptBefore,') && M.includes('carryOver(records, before?.tokens, now)'));
  ok('the token page takes the preload header off (it named /scanner/styles.css)', W.includes("o.delete('link')") && W.split('unlinked(t.headers)').length === 4);
  ok('our own token’s page has a way to buy, counted by its own name', W.includes('/buy?from=scanner-token') && /'scanner-token'\]\);/.test(W));
}

// ---- the morning check on the list (scripts/lib/health-checks.mjs tokenPagesVerdict), both ways ----
{
  const { tokenPagesVerdict } = await import(pathToFileURL(path.join(ROOT, 'scripts/lib/health-checks.mjs')).href);
  const day = 86400e3, at = '2026-12-26T10:00:00.000Z', t0 = Date.parse(at);
  const X = '0x' + '5'.repeat(40), Y = '0x' + '6'.repeat(40);
  const list = { measured_at: at, tokens: [{ a: X, at }, { a: Y, at }] };
  const map = (...a) => a.map((x) => `<url><loc>https://brainonbnb.com/scanner/${x}</loc></url>`).join('');
  ok('health: a list of this morning with its pages in the sitemap is green', tokenPagesVerdict(list, map(X, Y), t0 + 3600e3).ok === true, JSON.stringify(tokenPagesVerdict(list, map(X, Y), t0 + 3600e3)));
  ok('health: one missed morning (49 h) is not an alarm', tokenPagesVerdict(list, map(X, Y), t0 + 49 * 3600e3).ok === true);
  ok('health: a list 51 hours old is red, a day before the pages leave the index', tokenPagesVerdict(list, map(X, Y), t0 + 51 * 3600e3).ok === false);
  ok('health: a sitemap that names fewer pages than the list is red', tokenPagesVerdict(list, map(X), t0 + 3600e3).ok === false);
  ok('health: a list without a page is red', tokenPagesVerdict({ measured_at: at, tokens: [] }, '', t0 + 3600e3).ok === false);
  ok('health: no list at all is red and says so', tokenPagesVerdict(null, '', t0).ok === false && tokenPagesVerdict(null, '', t0).detail === 'no list');
  ok('health: the detail says how many and how old', /^2 pages, measured 1 h ago, 2 in the sitemap$/.test(tokenPagesVerdict(list, map(X, Y), t0 + 3600e3).detail), tokenPagesVerdict(list, map(X, Y), t0 + 3600e3).detail);
  ok('health: a record older than three days no longer counts as a page', tokenPagesVerdict({ measured_at: new Date(t0 + 4 * day).toISOString(), tokens: [{ a: X, at }] }, '', t0 + 4 * day).ok === false);
}

console.log(`\ntoken-index regressions: ${pass} pass, ${fail} FAIL`);
process.exitCode = fail ? 1 : 0;
