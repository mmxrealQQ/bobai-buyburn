// MARKET CAP AND THE POOL'S HARD SIDE AGAINST IT, IN THE ANSWER AN AGENT READS (operator 14.12.2026: "weiter mit der
// depth-zeile im scanner"). The scanner page has shown "Hard backing / Mcap" since September; bsc_pool_scan and
// bsc_token_preflight carried the reserve and the supply and left the division to the caller. Pins valuationOf (the
// same figures as the page), that the scan and the preflight carry it, and that the installable skill has the same file.
// FAIL before 14.12.: no valuationOf, no field.
//   node scripts/valuation-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const ROOT = path.resolve(import.meta.dirname, '..');
const S = await import(pathToFileURL(path.join(ROOT, 'dashboard/scanner-scan.js')).href).catch((e) => ({ err: e }));
c(typeof S.valuationOf === 'function', 'scanner-scan.js has valuationOf' + (S.err ? ' (' + String(S.err.message).slice(0, 80) + ')' : ''));
if (typeof S.valuationOf === 'function') {
  // $BOBAI on 14.12.: 1e9 total, 128,284,848 burned, $0.000075035, 36.5996 BNB x $447.03 in the one V2 pool
  const b = S.valuationOf({ supply: 1e9, burned: 128284848.47, px: 0.00007503509, hard: 16361, share: 1, v2: true });
  c(b.marketCapUsd === 65409 && b.hardSidePctOfMarketCap === 25 && b.bothSidesPctOfMarketCap === 50 && !('allPoolsHardSidePctOfMarketCap' in b) && !b.caution, `$BOBAI on 14.12.: $65,409, hard side 25%, both sides 50% (got ${b.marketCapUsd}, ${b.hardSidePctOfMarketCap}, ${b.bothSidesPctOfMarketCap})`);
  const v3 = S.valuationOf({ supply: 1e9, burned: 0, px: 0.01, hard: 500000, share: 0.5, v2: false });
  c(v3.marketCapUsd === 1e7 && v3.hardSidePctOfMarketCap === 5 && v3.allPoolsHardSidePctOfMarketCap === 10 && !('bothSidesPctOfMarketCap' in v3), 'a concentrated pool that is half the market: 5% here, 10% over all pools, and no two-sided figure');
  c(/no two-sided figure/.test(v3.basis) && /twice that/.test(b.basis), 'the basis says which figure is given and why');
  const thin = S.valuationOf({ supply: 1e9, burned: 0, px: 1, hard: 2500, share: 1, v2: true });
  c(thin.hardSidePctOfMarketCap === 0 && thin.hardSidePctOfMarketCap !== null || thin.hardSidePctOfMarketCap < 0.01, `a pool that is a 400,000th of the market cap reads as (nearly) nothing, not as a rounding accident (${thin.hardSidePctOfMarketCap})`);
  const odd = S.valuationOf({ supply: 1e6, burned: 0, px: 0.5, hard: 2.8e6, share: 1, v2: false });
  c(odd.hardSidePctOfMarketCap === 560 && /probably not the real float/.test(odd.caution || ''), 'more in the pool than the whole supply is valued at: said as a caution about the supply read (WHY on 14.12.: 558%)');
  for (const bad1 of [{ supply: null, burned: 0, px: 1, hard: 1, share: 1 }, { supply: 100, burned: 100, px: 1, hard: 1, share: 1 }, { supply: 100, burned: 0, px: 0, hard: 1, share: 1 }]) {
    const n = S.valuationOf({ ...bad1, v2: true });
    c(n.marketCapUsd === null && n.hardSidePctOfMarketCap === null && /could not be computed/.test(n.note), 'no supply, nothing circulating or no price: null with a sentence, never a number');
  }
}
const scan = fs.readFileSync(path.join(ROOT, 'dashboard/scanner-scan.js'), 'utf8'), pf = fs.readFileSync(path.join(ROOT, 'dashboard/preflight.js'), 'utf8');
c(/valuation: valuationOf\(\{ supply, burned, px, hard, share, v2: pool\.kind === 'v2' \}\),/.test(scan), 'the scan answer carries valuation (bsc_pool_scan, /api/pool-scan)');
c(/market_cap_usd: s\.valuation\?\.marketCapUsd \?\? null, hard_side_pct_of_market_cap: s\.valuation\?\.hardSidePctOfMarketCap \?\? null/.test(pf), 'the preflight answer carries it under depth (bsc_token_preflight, /api/preflight)');
const page = fs.readFileSync(path.join(ROOT, 'dashboard/scanner.js'), 'utf8');
c(/Hard backing \/ Mcap/.test(page) && /hard\/mcap\*100/.test(page), 'the page shows the same division to people');
const skill = path.join(ROOT, 'skills/bsc-pool-depth/scripts/scanner-scan.mjs');
c(fs.existsSync(skill) && fs.readFileSync(skill, 'utf8').includes('export function valuationOf'), 'the installable skill carries the same scan (run node scripts/build-skill.mjs)');
console.log(bad ? `${bad} FAIL` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
