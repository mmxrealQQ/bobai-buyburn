// LIQUIDITY AGAINST MARKET CAP, SAID WHERE AN AGENT READS (operator 14.12.2026: "mcap and liq percent is super, few
// memetokens are like this" — /token shows it to people, but no answer an agent reads carried the figure). Pins the math (2 x the pool's $BOBAI /
// circulating supply, price-independent), that the price and the liquidity answers carry it, and that llms.txt, the
// skill text and the token facts name the live field. FAIL before 14.12.: no depthOf, no field, no sentence.
//   node scripts/depth-ratio-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
// dashboard/ and shared/ are ES modules without a package.json saying so (as in guessed-names-regressions.mjs)
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const ROOT = path.resolve(import.meta.dirname, '..');
const W = await import(pathToFileURL(path.join(ROOT, 'dashboard/_worker.js')).href).catch((e) => ({ err: e }));
c(typeof W.depthOf === 'function', 'the page worker has depthOf' + (W.err ? ' (' + String(W.err.message).slice(0, 80) + ')' : ''));
if (typeof W.depthOf === 'function') {
  const E = 10n ** 18n;
  const d = W.depthOf(218046080n * E, 366n * E / 10n, 448, 871715151n);
  c(d.liquidity_pct_of_market_cap === 50 && d.pool_share_of_circulating_pct === 25, `the 14.12. reserves give 50.0% of market cap, 25.0% of circulating in the pool (got ${d.liquidity_pct_of_market_cap}, ${d.pool_share_of_circulating_pct})`);
  c(d.liquidity_usd === Math.round(2 * 36.6 * 448), 'liquidity in dollars counts both sides at the pool price');
  const cheap = W.depthOf(218046080n * E, 36n * E / 10n, 448, 871715151n), dear = W.depthOf(218046080n * E, 366n * E, 448, 871715151n);
  c(cheap.liquidity_pct_of_market_cap === 50 && dear.liquidity_pct_of_market_cap === 50, 'the ratio does not move with the price (a tenth and ten times the BNB in the pool: the same)');
  c(W.depthOf(436092160n * E, 366n * E / 10n, 448, 871715151n).liquidity_pct_of_market_cap === 100.1, 'twice the $BOBAI in the pool is twice the ratio');
  c(Object.keys(W.depthOf(0n, 1n, 448, 871715151n)).length === 0 && Object.keys(W.depthOf(1n, 1n, 448, 0n)).length === 0, 'an empty pool or no supply read: no figure, not a wrong one');
}
const w = fs.readFileSync(path.join(ROOT, 'dashboard/_worker.js'), 'utf8'), llms = fs.readFileSync(path.join(ROOT, 'dashboard/llms.txt'), 'utf8');
c(/\.\.\.depthOf\(rBOBAI, rWBNB, bnbUsd, circulating\),/.test(w), 'the price answer carries the figure (bobai_token what=price, /api/price)');
c(/liquidity_pct_of_market_cap: depth\.liquidity_pct_of_market_cap/.test(w), 'the liquidity answer carries it (what=liquidity, /api/liquidity)');
c(/liquidity_against_market_cap: '[^']*liquidity_pct_of_market_cap/.test(w), 'the token facts say it and name the live field');
c(/liquidity in USD and as % of market cap/.test(w) && /liquidity as % of market cap/.test(w), 'the skill text and the question list name it');
c(/Liquidity against market cap: about half[^\n]*liquidity_pct_of_market_cap[^\n]*api\/price/.test(llms), 'llms.txt says it and names the live field');
c(/liquidity is about half of market cap, as our texts say \(45-55%\)/.test(fs.readFileSync(path.join(ROOT, 'scripts/lib/health-checks.mjs'), 'utf8')), 'the health check turns red when "about half" stops being true');
console.log(bad ? `${bad} FAIL` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
