#!/usr/bin/env node
// YIELD NET OF COSTS AND A GRID WITH ITS BASIS (2026-12-09, Pokter's yield and grid requests). Offline:
//   - the buyer's question is read: amount, the stablecoin held, the period, the bar to clear, "idle", BTC = BTCB
//   - net APR = interest over the period minus swap and gas, as an APR; the bar compares against it
//   - hourly volatility from feed rounds: σ of hourly log moves, null with too little history
//   node scripts/yield-grid-net-regressions.mjs
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const { understand } = await imp('worker-agent/understand.js');
const { SERVICES } = await imp('worker-agent/sell.js');
const y = understand(SERVICES.yield_plan, 'My 250 USDT is currently earning 2%. Over 90 days, is there a Venus Core market that beats it by at least 0.5 points once swap costs and gas are counted?');
ok('yield: amount, held stablecoin, earning, days and bar read', y.amountUsd === 250 && y.from === 'USDT' && y.currentApyPct === 2 && y.days === 90 && y.minGainPct === 0.5, JSON.stringify(y));
const idle = understand(SERVICES.yield_plan, 'I have 2500 USDC on BNB Chain sitting idle. Where would it earn the most over 30 days');
ok('yield: "sitting idle" earns 0, USDC held, 30 days', idle.currentApyPct === 0 && idle.from === 'USDC' && idle.days === 30, JSON.stringify(idle));
const g = understand(SERVICES.grid_plan, "I want a BTC/USDT grid with 2500 USDT, ±8% around today's price, for 7 days.");
ok('grid: BTC is BTCB, capital, band and days read', g.token === '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c' && g.capitalUsd === 2500 && g.bandPct === 8 && g.days === 7, JSON.stringify(g));
const c = understand(SERVICES.grid_plan, 'Plan a grid for CAKE against USDT with 500 USDT over the next 14 days');
ok('grid: CAKE over the next 14 days', c.token === '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' && c.days === 14, JSON.stringify(c));

const Y = await imp('worker-agent/yield.js');
ok('netRow is exported', typeof Y.netRow === 'function');
if (Y.netRow) {
  const r = Y.netRow({ amountUsd: 250, days: 90, baselinePct: 2, apyAfterPct: 4, swapCostUsd: 0.25, gasUsd: 0.02 });
  // 250 x 4% x 90/365 = 2.4658; minus 0.27 = 2.1958; as APR: 2.1958/250 x 365/90 = 3.5621%
  ok('net = interest over the period minus swap and gas', Math.abs(r.net_usd - 2.1958) < 0.001, JSON.stringify(r));
  ok('net APR from it, and the gain over the baseline', Math.abs(r.net_apr_pct - 3.5621) < 0.001 && Math.abs(r.beats_baseline_by_pct - 1.5621) < 0.001, JSON.stringify(r));
  const small = Y.netRow({ amountUsd: 100, days: 30, baselinePct: 3, apyAfterPct: 3.4, swapCostUsd: 0.3, gasUsd: 0.02 });
  ok('a better gross rate can lose after costs at a small size', small.net_apr_pct < 3, JSON.stringify(small));
}

const G = await imp('worker-agent/grid.js');
ok('hourlyVolatility is exported', typeof G.hourlyVolatility === 'function');
if (G.hourlyVolatility) {
  const flat = Array.from({ length: 60 }, (_, i) => ({ t: 1_800_000_000 + i * 3600, price: 100 }));
  ok('a flat price has no volatility', G.hourlyVolatility(flat)?.sigma_hour === 0);
  const zig = Array.from({ length: 60 }, (_, i) => ({ t: 1_800_000_000 + i * 3600, price: i % 2 ? 101 : 100 }));
  const v = G.hourlyVolatility(zig);
  ok('±1% every hour gives σ near 1% an hour, with the low and high', v && Math.abs(v.sigma_hour - 0.01) < 0.0015 && v.low === 100 && v.high === 101, JSON.stringify(v));
  ok('too little history: null, never a made-up band', G.hourlyVolatility(flat.slice(0, 10)) === null);
}
console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
