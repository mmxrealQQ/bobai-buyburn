#!/usr/bin/env node
// YIELD WITHOUT A NAMED STABLECOIN (2026-12-11). The yield agent's own example ("where is the best stablecoin yield on
// BNB Chain right now", $1000) and every free first answer that did not name the coin held came back "Decline: no
// Venus Core stablecoin market could be priced … the stablecoin you hold was not named" — seven times, nothing ranked.
// Now, with no `from`, each market is priced as if the caller already holds its own stablecoin (no swap), and the
// answer says so. With `from` named, the swap is priced as before.
// Offline: the source pins. With --live (reads Venus and PancakeSwap on BSC): the answers themselves.
//   node scripts/yield-unnamed-regressions.mjs [--live]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(import.meta.dirname, '..');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const src = fs.readFileSync(path.join(ROOT, 'worker-agent/yield.js'), 'utf8');
ok('source: no coin named prices each market as held', /if \(!fromUnd\) addUnits = /.test(src) && /priced as if you already hold/.test(src) && /holding_note/.test(src));
ok('source: "was not named" is no longer a reason to refuse a row', !/the stablecoin you hold was not named/.test(src));
if (!process.argv.includes('--live')) { console.log(fails ? `${fails} FAIL` : 'all pass (offline; --live for the answers)'); process.exit(fails ? 1 : 0); }
const { yieldPlan } = await import(pathToFileURL(path.join(ROOT, 'worker-agent/yield.js')).href);

const a = await yieldPlan({ amountUsd: 1000 });
const n = a.net_of_costs || {};
ok('no coin named: a best market, not a decline of every market', !!n.best && !/could be priced net of costs/.test(String(a.verdict)), String(a.verdict).slice(0, 160));
ok('… no row refused for "not named"', (n.markets_compared || []).every((r) => !/was not named/.test(String(r.not_ranked_because || ''))));
ok('… each row says it is priced as if held, with no swap', (n.markets_compared || []).filter((r) => !r.not_ranked_because).length > 0 && (n.markets_compared || []).filter((r) => !r.not_ranked_because).every((r) => /as if you already hold/.test(String(r.swap))), JSON.stringify((n.markets_compared || [])[0]?.swap));
ok('… and the answer says how to price the swap', /name `from`/.test(JSON.stringify(n.question || {})) || /name `from`/.test(String(a.verdict)), JSON.stringify(n.question));

const b = await yieldPlan({ amountUsd: 1000, from: 'USDT' });
const m = b.net_of_costs || {};
ok('USDT named: a best market', !!m.best, String(b.verdict).slice(0, 160));
ok('… and another stablecoin\'s market carries a priced swap', (m.markets_compared || []).some((r) => r.swap && typeof r.swap === 'object' && r.swap.cost_usd != null), JSON.stringify((m.markets_compared || []).map((r) => r.swap)).slice(0, 200));
ok('… the USDT market itself needs no swap', (m.markets_compared || []).some((r) => r.market === 'vUSDT' && /market holds what you hold/.test(String(r.swap))));

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
