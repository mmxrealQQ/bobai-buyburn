// Grid trading parameters for any BNB Chain pool, costed against the real pool.
//
// This is the second of the four categories the marketplace has to cover, and
// like the health-factor agent it computes rather than claims.
//
// THE NUMBER EVERY GRID BOT LEAVES OUT
// A grid earns the spacing between two levels and pays the round trip to get
// there: buy at level n, sell at level n+1. The round trip costs the swap fee
// twice, the price impact of each fill, and the transfer tax twice if the token
// charges one. If the spacing is narrower than that, every completed cycle
// loses money — reliably, quietly, and faster the better the grid "performs",
// because more fills means more losses.
//
// So the first thing this returns is the break-even spacing. A grid tighter
// than that number cannot work on that pool, no matter how it is tuned, and
// saying so is worth more than any parameter set.
//
// WHERE THE COSTS COME FROM
// The pool scanner behind brainonbnb.com/scanner, called over our own MCP
// endpoint. One implementation of the pool arithmetic, used by the page, the
// installable skill, the Telegram bot and now this — the same rule that made
// the BNB price a single Chainlink read everywhere. Costs come back MEASURED:
// the transfer tax is read from executed trades rather than from a label,
// because those disagree, sometimes by more than a point.
//
// WHAT THIS DOES NOT DO
// It does not trade, hold funds, or tell anybody what a price will do. It sizes
// a grid against measured liquidity and states what that grid costs to run. The
// direction of the market is not a thing we can measure, so we do not sell it.

const SCANNER = 'https://brainonbnb.com/mcp';

// Ten levels over a ±15% band is the shape most grid UIs default to. Kept as a
// default rather than a recommendation: the interesting output is what that
// costs, not the shape itself.
const DEFAULTS = { levels: 10, bandPct: 15, capitalUsd: 1000 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// A RANGE WITH ITS BASIS (2026-12-09, Pokter's grid requests: "size the range from recent volatility", "a range with no
// basis given" is a rejection). Where Chainlink publishes the token's price on BNB Chain, its own past rounds are the
// history: read on chain, no outside API, about one round an hour over the look-back. The band is one standard
// deviation of those hourly moves scaled to the period the grid runs (σ_hour x √(24 x days)); under a random walk the
// price stays inside it about two thirds of the time. Feeds checked by description() on 9 Dec 2026.
const CHAINLINK = {
  '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82': ['0xB6064eD41d4f67e353768aA239cA86f4F73665a1', 'CAKE / USD'],
  '0x2170ed0880ac9a755fd29b2688956bd959f933f8': ['0x9ef1B8c0E4F7dc8bF5719Ea496883DC6401d5b2e', 'ETH / USD'],
  '0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c': ['0x264990fbd0A4796A3E3d8E37C4d5F87a3aCa5Ebf', 'BTC / USD'],
  '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c': ['0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE', 'BNB / USD'],
};
const RPC = 'https://bsc-dataseed1.defibit.io';
async function ethCall(to, data) {
  for (const url of [RPC, 'https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com']) {
    try {
      const j = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: to ? 'eth_call' : 'eth_blockNumber', params: to ? [{ to, data }, 'latest'] : [] }), signal: AbortSignal.timeout(12000) })).json();
      if (j.result) return j.result;
    } catch { /* next */ }
  }
  return null;
}
// σ of hourly log moves over `lookbackDays`, from the feed's own rounds
export function hourlyVolatility(points) {
  const p = points.filter((x) => x.price > 0).sort((a, b) => a.t - b.t);
  // realized volatility: the squared log moves summed over the hours they span — the same figure however unevenly the
  // rounds fall in time (9.12.: a per-interval σ moved 20% between two runs minutes apart as the sample grid shifted)
  let sq = 0, hours = 0, n = 0;
  for (let i = 1; i < p.length; i++) { const hrs = (p[i].t - p[i - 1].t) / 3600; if (hrs <= 0) continue; sq += Math.log(p[i].price / p[i - 1].price) ** 2; hours += hrs; n++; }
  if (n < 24 || hours <= 0) return null;
  const sd = Math.sqrt(sq / hours);
  return { sigma_hour: sd, samples: n, low: Math.min(...p.map((x) => x.price)), high: Math.max(...p.map((x) => x.price)), from: p[0].t, to: p[p.length - 1].t };
}
async function volatilityOf(token, lookbackDays = 7) {
  const feed = CHAINLINK[String(token).toLowerCase()];
  if (!feed) return null;
  const { multicallReads } = await import('./yield.js');
  const latest = await ethCall(feed[0], '0xfeaf968c');
  if (!latest) return null;
  const rid = BigInt('0x' + latest.slice(2, 66)), t0 = Number(BigInt('0x' + latest.slice(2 + 192, 2 + 256)));
  const probe = await ethCall(feed[0], '0x9a6fc8f5' + (rid - 2000n).toString(16).padStart(64, '0'));
  const t1 = probe ? Number(BigInt('0x' + probe.slice(2 + 192, 2 + 256))) : 0;
  if (!(t0 > t1 && t1 > 0)) return null;
  const perHour = 2000 / ((t0 - t1) / 3600);
  const want = Math.min(400, Math.round(48 * lookbackDays)), step = BigInt(Math.max(1, Math.round(perHour * 24 * lookbackDays / want)));
  const phaseStart = (rid >> 64n) << 64n, calls = [];
  for (let i = 0; i <= want; i++) { const id = rid - step * BigInt(i); if (id <= phaseStart) break; calls.push({ to: feed[0], data: '0x9a6fc8f5' + id.toString(16).padStart(64, '0') }); }
  const res = await multicallReads(calls).catch(() => null);
  if (!res) return null;
  const pts = res.filter(Boolean).map((h) => ({ price: Number(BigInt.asIntN(256, BigInt('0x' + h.slice(2 + 64, 2 + 128)))) / 1e8, t: Number(BigInt('0x' + h.slice(2 + 192, 2 + 256))) }));
  const v = hourlyVolatility(pts);
  return v ? { ...v, feed: feed[0], feed_name: feed[1], lookback_days: lookbackDays } : null;
}

async function scanPool(address) {
  const r = await fetch(SCANNER, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'bsc_pool_scan', arguments: { address } },
    }),
    signal: AbortSignal.timeout(45000),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'the pool could not be measured');
  const text = j.result?.content?.[0]?.text;
  if (!text) throw new Error('the scanner returned nothing readable');
  // A tool that could not answer says why in plain words with isError set
  // (MCP's way). Parsing that as JSON turned "every BSC endpoint refused …"
  // into "Unexpected token 'e'" — and a throttled node into a fault of ours
  // on the readiness check (2026-09-20).
  if (j.result?.isError) throw new Error(String(text).slice(0, 300));
  const scan = JSON.parse(text);
  if (!scan.quotable) throw new Error(`${scan.symbol || address} has no pool that can be priced`);
  return scan;
}

// What one fill of `usd` actually costs, in percent, as a one-way trade.
//
// The scanner measures a fixed ladder of sizes. Inside that ladder the answer is
// interpolated between two measurements; beyond it, it is derived from the
// pool's 1%-depth, which for a constant-product pool is a straight line through
// the origin. The two cases are labelled differently in the output on purpose —
// a measured number and a derived one should never look alike.
function costOfFill(scan, usd, side) {
  const key = side === 'buy' ? 'buyCostPct' : 'sellCostPct';
  const rows = (scan.tradeCost || []).filter((r) => typeof r[key] === 'number');
  if (!rows.length) return null;

  const first = rows[0];
  const last = rows[rows.length - 1];

  if (usd <= first.sizeUsd) return { pct: first[key], basis: 'measured' };

  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    if (usd <= b.sizeUsd) {
      const t = (usd - a.sizeUsd) / (b.sizeUsd - a.sizeUsd);
      return { pct: +(a[key] + t * (b[key] - a[key])).toFixed(4), basis: 'measured' };
    }
  }

  // Past the measured ladder. Split the last measurement into its fixed part
  // (swap fee plus tax, which do not grow with size) and its impact part, then
  // scale only the impact.
  const depth = side === 'buy' ? scan.onePercentDepth?.buyUsd : scan.onePercentDepth?.sellUsd;
  const fixedPct = (scan.pool?.swapFeePct || 0)
    + ((side === 'buy' ? scan.tax?.buyPct : scan.tax?.sellPct) || 0);
  if (!depth) return { pct: last[key], basis: 'measured-ceiling' };
  const impactPct = (usd / depth) * 1;
  return { pct: +(fixedPct + impactPct).toFixed(4), basis: 'derived from 1% depth' };
}

/**
 * Plan a grid and cost it against the live pool.
 * Read-only: measures, computes, and signs nothing.
 */
export async function gridPlan(input = {}) {
  const address = String(input.token || input.address || '').match(/0x[a-fA-F0-9]{40}/)?.[0];
  if (!address) throw new Error('Give a BSC token or pool address.');

  const levels = Math.round(clamp(Number(input.levels) || DEFAULTS.levels, 2, 100));
  const named = Number(input.bandPct) > 0;
  let bandPct = clamp(Number(input.bandPct) || DEFAULTS.bandPct, 0.5, 90);
  const days = Number(input.days) > 0 ? clamp(Number(input.days), 1, 90) : 7;
  const capitalUsd = clamp(Number(input.capitalUsd) || DEFAULTS.capitalUsd, 10, 10_000_000);

  const scan = await scanPool(address);
  const price = scan.price?.usd;
  if (!price) throw new Error('no live price for that pool');

  // Geometric spacing, not arithmetic. A grid earns a percentage per cycle, so
  // the levels have to be a percentage apart — evenly spaced dollars would make
  // the bottom of the range earn several times what the top earns, on the same
  // capital, and no explanation of the result would make sense.
  // the buyer's own bounds when it names them ("between 500 and 5500", 2026-10-23), else ± bandPct around the price
  const lo = Number(input.lowerPrice), hi = Number(input.upperPrice);
  const fixed = lo > 0 && hi > lo;
  // the band's basis, said (2026-12-09): the bounds or band the buyer named, else the token's own recent volatility, else the default
  const [vol, blockHex] = await Promise.all([fixed || named ? null : volatilityOf(address, 7).catch(() => null), ethCall(null)]);
  let rangeBasis;
  if (fixed) rangeBasis = 'the bounds the buyer named';
  else if (named) rangeBasis = `the ±${bandPct}% the buyer named`;
  else if (vol) {
    bandPct = +clamp(vol.sigma_hour * Math.sqrt(24 * days) * 100, 1, 60).toFixed(2);
    rangeBasis = `one standard deviation of the last ${vol.lookback_days} days' price moves (realized σ ${(vol.sigma_hour * 100).toFixed(3)}% an hour from ${vol.samples} samples of the Chainlink ${vol.feed_name} feed ${vol.feed}, read on chain), scaled to the ${days} days the grid runs: ±${bandPct}%. Under a random walk the price stays inside about two thirds of the time. The last ${vol.lookback_days} days ranged ${+vol.low.toPrecision(6)}–${+vol.high.toPrecision(6)}.`;
  } else rangeBasis = `the default ±${bandPct}%: no on-chain price history (a Chainlink feed on BNB Chain) was found for this token, so the band is not sized from volatility — name bandPct or bounds to set it`;
  const low = fixed ? lo : price * (1 - bandPct / 100);
  const high = fixed ? hi : price * (1 + bandPct / 100);
  const ratio = Math.pow(high / low, 1 / (levels - 1));
  const spacingPct = (ratio - 1) * 100;

  const perLevelUsd = capitalUsd / levels;
  const buy = costOfFill(scan, perLevelUsd, 'buy');
  const sell = costOfFill(scan, perLevelUsd, 'sell');
  if (!buy || !sell) throw new Error('the pool could not be costed at that size');

  const roundTripPct = +(buy.pct + sell.pct).toFixed(4);
  const netPerCyclePct = +(spacingPct - roundTripPct).toFixed(4);
  const viable = netPerCyclePct > 0;

  // The spacing at which a cycle breaks exactly even, and the widest grid that
  // still fits in the band at that spacing. Both are what somebody actually
  // needs in order to fix an unviable grid.
  const breakEvenSpacingPct = roundTripPct;
  const maxLevelsAtBreakEven = Math.max(2, Math.floor(
    Math.log(high / low) / Math.log(1 + breakEvenSpacingPct / 100) + 1,
  ));

  const gridLevels = [];
  const sym = scan.symbol || 'the token';
  for (let i = 0; i < levels; i++) {
    const p = low * Math.pow(ratio, i);
    const side = p < price ? 'buy' : 'sell';
    // a buy level waits with dollars; a sell level waits with the token bought at the setup swap, at today's price
    const units = side === 'buy' ? perLevelUsd / p : perLevelUsd / price;
    gridLevels.push({
      level: i + 1,
      price: +p.toPrecision(8),
      side,
      capital_usd: +perLevelUsd.toFixed(2),
      order: side === 'buy' ? `limit buy ${+units.toPrecision(6)} ${sym} at ${+p.toPrecision(8)} (${perLevelUsd.toFixed(2)} USD)` : `limit sell ${+units.toPrecision(6)} ${sym} at ${+p.toPrecision(8)}`,
      token_amount: +units.toPrecision(8),
    });
  }
  // THE SETUP SWAP: the sell levels need the token before the grid starts
  const sellLevels = gridLevels.filter((g) => g.side === 'sell'), buyLevels = gridLevels.filter((g) => g.side === 'buy');
  const setupUsd = perLevelUsd * sellLevels.length;
  const setupCost = setupUsd > 0 ? costOfFill(scan, setupUsd, 'buy') : null;
  const setupSwap = setupUsd > 0 ? { buy_usd: +setupUsd.toFixed(2), receive_token: +(setupUsd / price * (1 - (setupCost?.pct || 0) / 100)).toPrecision(8), token: sym, cost_pct: setupCost?.pct ?? null, cost_usd: setupCost ? +(setupUsd * setupCost.pct / 100).toFixed(4) : null, cost_basis: setupCost?.basis ?? null, why: `the ${sellLevels.length} sell level(s) above today's price start holding ${sym}; the ${buyLevels.length} buy level(s) below keep dollars` } : { buy_usd: 0, why: 'every level is below today’s price: the grid starts in dollars, no swap needed' };
  // IF THE PRICE LEAVES THE RANGE: below it every buy has filled, above it every sell has
  const tokensBelow = buyLevels.reduce((a, g) => a + g.token_amount, 0) + sellLevels.reduce((a, g) => a + g.token_amount, 0);
  const usdAbove = buyLevels.length * perLevelUsd + sellLevels.reduce((a, g) => a + g.token_amount * g.price, 0);
  const outOfRange = {
    below_lower: `all ${sym}: about ${+tokensBelow.toPrecision(6)} ${sym}, worth about ${(tokensBelow * low).toFixed(2)} USD at the lower bound, and less below it`,
    above_upper: `all dollars: about ${usdAbove.toFixed(2)} USD, and none of the move above the upper bound`,
  };

  // A grid level big enough to move the price it is trading against is not a
  // grid level, it is the market. Worth saying out loud, because the capital
  // figure that triggers it looks perfectly reasonable on a thin pool.
  const depthRef = scan.onePercentDepth?.buyUsd || 0;
  const shareOfDepth = depthRef ? perLevelUsd / depthRef : null;

  const warnings = [];
  if (!viable) {
    warnings.push(`At ${levels} levels across ${fixed ? `${+low.toPrecision(6)}–${+high.toPrecision(6)}` : `±${bandPct}%`} the spacing is ${spacingPct.toFixed(3)}% and one round trip costs ${roundTripPct.toFixed(3)}%. Every completed cycle loses ${Math.abs(netPerCyclePct).toFixed(3)}%. This grid cannot be tuned into profit — it needs fewer levels, a wider band, or a deeper pool.`);
  }
  if (shareOfDepth != null && shareOfDepth > 0.25) {
    warnings.push(`Each fill is ${(shareOfDepth * 100).toFixed(0)}% of the size that moves this pool 1%. Fills of that size move the price against the next fill, and the cost figures here do not model a grid trading against itself.`);
  }
  if (scan.tax?.buyPct === null || scan.tax?.sellPct === null) {
    warnings.push('No transfer tax could be established for this token, so the costs above exclude it. If it charges one, every figure here is optimistic by twice that rate.');
  }
  if (fixed && (price < low || price > high)) warnings.push(`The price now (${+price.toPrecision(6)}) is outside the bounds named (${+low.toPrecision(6)}–${+high.toPrecision(6)}): every level starts on one side.`);
  if (scan.pool?.partialMarket) {
    warnings.push('Only part of this token\'s liquidity sits in the pool that was read, so real costs may be lower than shown.');
  }

  return {
    token: { address: scan.address, symbol: scan.symbol, name: scan.name, price_usd: price },
    pool: {
      address: scan.pool?.address, venue: scan.pool?.venue,
      swap_fee_pct: scan.pool?.swapFeePct,
      liquidity_usd: scan.pool?.liquidityUsd,
      one_pct_depth_usd: scan.onePercentDepth?.buyUsd,
    },
    transfer_tax: {
      buy_pct: scan.tax?.buyPct, sell_pct: scan.tax?.sellPct,
      source: scan.tax?.source,
    },
    grid: {
      levels, ...(fixed ? { range: 'the bounds the buyer named' } : { band_pct: bandPct }), capital_usd: capitalUsd,
      range_basis: rangeBasis, runs_days: days,
      ...(Number(input.stopPrice) > 0 ? { stop_below: Number(input.stopPrice), stop_note: 'named by the buyer; a stop is an order the grid does not place — it is reported, not planned' } : {}),
      lower_price: +low.toPrecision(8), upper_price: +high.toPrecision(8),
      spacing_pct: +spacingPct.toFixed(4),
      capital_per_level_usd: +perLevelUsd.toFixed(2),
      prices: gridLevels,
      setup_swap: setupSwap,
      if_price_leaves_range: outOfRange,
    },
    // The whole point of the exercise.
    economics: {
      cost_per_buy_pct: buy.pct,
      cost_per_sell_pct: sell.pct,
      cost_basis: buy.basis === sell.basis ? buy.basis : `${buy.basis} / ${sell.basis}`,
      round_trip_cost_pct: roundTripPct,
      net_per_completed_cycle_pct: netPerCyclePct,
      net_per_completed_cycle_usd: +(perLevelUsd * netPerCyclePct / 100).toFixed(4),
      viable,
      // the step against the pool fee alone, twice (a buy and a sell): the floor before impact and tax
      clears_pool_fee_twice: spacingPct > 2 * (scan.pool?.swapFeePct || 0),
      break_even_spacing_pct: +breakEvenSpacingPct.toFixed(4),
      max_levels_that_still_break_even: maxLevelsAtBreakEven,
      explanation: 'A cycle is one buy at a level and one sell at the level above. It earns the spacing and pays the round trip: swap fee twice, price impact of each fill, and the transfer tax twice where the token charges one. Spacing below the round-trip cost loses money on every fill.',
    },
    warnings,
    what_this_is_not: 'A view on the price. Nothing here predicts direction — it sizes a grid against measured liquidity and states what running it costs. Measurement only, not financial advice.',
    measured_at: new Date().toISOString(),
    read_at_block: blockHex ? parseInt(blockHex, 16) : null,
    source: 'Pool measured live via https://brainonbnb.com/scanner — the same arithmetic the public scanner and the installable skill run.',
  };
}
