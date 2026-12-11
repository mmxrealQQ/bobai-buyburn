// Where an asset earns most on Venus, and how long a move takes to pay for
// itself.
//
// The third of the four categories. Like the other two it computes rather than
// claims, and like the other two the interesting output is not the headline
// number everybody publishes but the one that decides whether acting on it is
// worth doing.
//
// THE NUMBER EVERY YIELD DASHBOARD GETS WRONG
// Venus quotes interest as a rate per block. Turning that into an APY needs the
// number of blocks in a year, and almost everything published about BSC still
// uses 10,512,000 — the figure for three-second blocks.
//
// BSC does not have three-second blocks any more. Measured against the chain on
// 2026-08-26, one hundred thousand blocks took 45,042 seconds: 0.4504 s per
// block, about 70 million blocks a year. An APY computed with the old constant
// is wrong by a factor of roughly 6.7, and wrong in the flattering direction
// for anyone quoting borrow costs.
//
// So the block time is measured here, from two blocks a hundred thousand apart,
// every time. Nothing is hardcoded, because the last constant everybody trusted
// was also right when it was written.
//
// AND IT IS CHECKED AGAINST THE PROTOCOL
// The health-factor agent cross-checks its arithmetic against Venus's own
// getAccountLiquidity, and says so when the two disagree rather than printing
// the prettier number. The same rule applies here: our APY is compared against
// the APY Venus itself publishes, and a market where they diverge is reported
// as divergent. A yield figure nobody has second-sourced is a guess with a
// decimal point.
//
// THE OUTPUT THAT IS ACTUALLY WORTH PAYING FOR
// Not "market X pays 5.3%". That is on a dozen dashboards for free. It is:
// moving costs gas and, if the asset differs, a swap through a pool of finite
// depth — so at your size, how many days until the better rate has paid for the
// move? Below a certain position size the answer is never, and saying so is
// worth more than a ranked list.
//
// WHAT THIS DOES NOT DO
// It does not move funds, sign anything, or predict where rates go. Venus
// rates float with utilisation and can change in the next block.

import { chain, VENUS } from './venus.js';

const { batchCall, decodeString, word, uint, addrAt, addrArg, SEL, RPCS, BATCH_RPCS } = chain;

const YSEL = {
  supplyRatePerBlock: '0xae9d70b0',
  borrowRatePerBlock: '0xf8f9da28',
  getCash: '0x3b1d21a2',
  totalBorrows: '0x47bd3718',
  supplyCaps: '0x02c3bcbb',
  totalReserves: '0x8f840ddd',
  reserveFactorMantissa: '0x173b9904',
};

// THE SECOND DERIVATION, FROM THE CHAIN (operator, 2026-10-13: "directly from the chain" — Venus's API refuses our
// Workers with 403 for weeks, so the cross-check that needed it never ran). A Venus market's supply rate is not a free
// number: its rate model pays suppliers the borrow rate times utilisation, less the reserve factor —
// supply = borrow x borrows / (cash + borrows - reserves) x (1 - reserveFactor). Five more reads per market, recomputed
// here in integers the way the contract does; when that does not land on the supplyRatePerBlock the market states, the
// read or the market is off and the row says so. Measured 2026-10-13: 54 of 55 exact, one 1 wei/block apart (rounding).
export function derivedSupplyRate(borrowRate, cash, borrows, reserves, reserveFactor) {
  const E18 = 10n ** 18n, den = cash + borrows - reserves;
  if (den <= 0n) return 0n;
  return ((borrowRate * ((borrows * E18) / den)) / E18) * (E18 - reserveFactor) / E18;
}
export const rateAgrees = (stated, derived) => { const d = stated > derived ? stated - derived : derived - stated; return d <= 2n || d * 10000n <= stated; };

const SECONDS_PER_YEAR = 31_536_000;

// An eth_call answer can carry more than one word — a Venus rate came back as
// three, and reading the whole thing as one integer produced 4.26e+144 and an
// APY of Infinity. Only ever take the first word.
const firstWord = (hex) => {
  if (!hex || hex === '0x') return null;
  return BigInt('0x' + word(hex, 0));
};

async function rpc(method, params) {
  for (let i = 0; i < RPCS.length * 2; i++) {
    try {
      const r = await fetch(RPCS[i % RPCS.length], {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(12000),
      });
      const j = await r.json();
      if (j.result !== undefined) return j.result;
    } catch { /* next endpoint */ }
  }
  throw new Error(`no BSC endpoint answered ${method}`);
}

/**
 * Seconds per block, measured rather than assumed.
 * Two blocks a hundred thousand apart: long enough that a single slow block
 * cannot skew it, recent enough to reflect the chain as it runs today.
 */
export async function measureBlockTime(span = 100_000) {
  const latest = Number(BigInt(await rpc('eth_blockNumber', [])));
  const [a, b] = await Promise.all([
    rpc('eth_getBlockByNumber', ['0x' + (latest - span).toString(16), false]),
    rpc('eth_getBlockByNumber', ['0x' + latest.toString(16), false]),
  ]);
  const dt = Number(BigInt(b.timestamp)) - Number(BigInt(a.timestamp));
  if (!(dt > 0)) throw new Error('block timestamps did not advance — cannot measure block time');
  const secondsPerBlock = dt / span;
  return {
    seconds_per_block: +secondsPerBlock.toFixed(4),
    blocks_per_year: Math.round(SECONDS_PER_YEAR / secondsPerBlock),
    measured_over_blocks: span,
    from_block: latest - span,
    to_block: latest,
  };
}

const apyFromRate = (ratePerBlock, blocksPerYear) => {
  const r = Number(ratePerBlock) / 1e18;
  if (!(r > 0)) return 0;
  // Compounding per block. expm1/log1p rather than pow, because (1+3e-10)
  // rounds to 1 in float64 and pow would return exactly zero.
  return (Math.expm1(Math.log1p(r) * blocksPerYear)) * 100;
};

// Venus's own published APY, used as the second source. Fetched, not trusted:
// if it does not answer, the result says the figures are unconfirmed rather
// than quietly presenting one source as two.
async function venusPublished() {
  venusPublished.why = null;
  try {
    // limit=100: the API pages at 20 by default, and the core pool has 55
    // markets — without it the "second source" could cover a third of them
    // at most (2026-09-18). A browser-like agent header, because a bare
    // Worker fetch is what the API has been refusing.
    const r = await fetch('https://api.venus.io/markets/core-pool?chainId=56&limit=100', {
      headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; brainonbnb-yield/1.0; +https://brainonbnb.com)' },
      // 6 s, not 15 (2026-10-05): the API answers in a fraction of a second or not at all, and the buyer waited the difference
      signal: AbortSignal.timeout(6000),
    });
    // WHY it did not answer goes into the document (2026-10-05): "did not answer" for days on end, with the reason swallowed here
    if (!r.ok) { venusPublished.why = `HTTP ${r.status}`; return null; }
    const j = await r.json();
    const arr = j.result?.markets || j.result || [];
    const by = new Map();
    for (const m of arr) {
      if (!m.address) continue;
      by.set(String(m.address).toLowerCase(), {
        supplyApy: Number(m.supplyApy),
        borrowApy: Number(m.borrowApy),
        symbol: m.symbol,
      });
    }
    if (!by.size) venusPublished.why = 'an answer without markets';
    return by.size ? by : null;
  } catch (e) { venusPublished.why = e?.name === 'TimeoutError' ? 'no answer within 6 s' : String(e?.message || e).slice(0, 80); return null; }
}

// The chunked plain batch (the reasons are written where venusMarkets calls it): the way when Multicall3 fails.
async function chunkedReads(calls) {
  const CHUNK = 40;
  const res = [];
  for (let i = 0; i < calls.length; i += CHUNK) {
    const slice = calls.slice(i, i + CHUNK);
    const n = i / CHUNK;
    const rotated = BATCH_RPCS.slice(n % BATCH_RPCS.length).concat(BATCH_RPCS.slice(0, n % BATCH_RPCS.length));
    let part;
    try {
      part = await batchCall(slice, { rpcs: rotated });
    } catch {
      await new Promise((r) => setTimeout(r, 400));
      part = await batchCall(slice, { rpcs: rotated });
    }
    res.push(...part);
    if (i + CHUNK < calls.length) await new Promise((r) => setTimeout(r, 120));
  }
  return res;
}

// Multicall3 aggregate3 with allowFailure on, encoded and decoded as in dashboard/scanner-chain.js (byte offsets,
// tuple-relative): a failed read is null. Split in two so no single eth_call runs near a node's gas cap.
const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const w256 = (v) => BigInt(v).toString(16).padStart(64, '0');
function encodeAggregate3(calls) {
  const structs = calls.map((c) => {
    const d = c.data.slice(2), pad = d + '0'.repeat((64 - (d.length % 64)) % 64);
    return '0'.repeat(24) + c.to.slice(2).toLowerCase() + w256(1) + w256(0x60) + w256(d.length / 2) + pad;
  });
  let off = 32 * calls.length, offs = '';
  for (const s of structs) { offs += w256(off); off += s.length / 2; }
  return '0x82ad56cb' + w256(0x20) + w256(calls.length) + offs + structs.join('');
}
function decodeAggregate3(hex, n) {
  const b = hex.slice(2), at = (o) => b.slice(o * 2, o * 2 + 64);
  const arr = Number(BigInt('0x' + at(0)));
  const len = Number(BigInt('0x' + at(arr)));
  if (len !== n) throw new Error(`multicall returned ${len} of ${n}`);
  const head = arr + 32, out = [];
  for (let i = 0; i < len; i++) {
    const o = head + Number(BigInt('0x' + at(head + i * 32)));
    const ok = BigInt('0x' + at(o)) === 1n;
    const dOff = o + Number(BigInt('0x' + at(o + 32)));
    const bytes = Number(BigInt('0x' + at(dOff)));
    out.push(ok && bytes ? '0x' + b.slice((dOff + 32) * 2, (dOff + 32) * 2 + bytes * 2) : null);
  }
  return out;
}
export async function multicallReads(calls) {
  const half = Math.ceil(calls.length / 2), parts = [calls.slice(0, half), calls.slice(half)];
  const got = await batchCall(parts.map((p) => ({ to: MULTICALL3, data: encodeAggregate3(p) })));
  return parts.flatMap((p, i) => decodeAggregate3(got[i], p.length));
}

/**
 * Read every Venus core-pool market and rank it by what it pays a supplier.
 * Read-only.
 */
export async function venusMarkets() {
  const clock = await measureBlockTime();
  const B = clock.blocks_per_year;

  const [marketsHex] = await batchCall([{ to: VENUS.UNITROLLER, data: SEL.getAllMarkets }]);
  const count = Number(uint(marketsHex, 1));
  const vTokens = [];
  for (let i = 0; i < count; i++) vTokens.push(addrAt(marketsHex, 2 + i));

  const [oracleHex] = await batchCall([{ to: VENUS.UNITROLLER, data: SEL.oracle }]);
  const oracle = addrAt(oracleHex, 0);

  // Seven reads per market, not eight. The eighth was underlying(), whose
  // result this function never looked at — 52 calls per run spent on nothing,
  // found while cutting the request count down. Nine since 2026-10-13: reserves and reserve factor, for the
  // second derivation of the supply rate (derivedSupplyRate above).
  const PER_MARKET = 9;
  const calls = vTokens.flatMap((v) => ([
    { to: v, data: SEL.symbol },
    { to: v, data: YSEL.supplyRatePerBlock },
    { to: v, data: YSEL.borrowRatePerBlock },
    { to: v, data: YSEL.getCash },
    { to: v, data: YSEL.totalBorrows },
    { to: oracle, data: SEL.getUnderlyingPrice + addrArg(v) },
    { to: VENUS.UNITROLLER, data: SEL.markets + addrArg(v) },
    { to: v, data: YSEL.totalReserves },
    { to: v, data: YSEL.reserveFactorMantissa },
  ]));
  // Three hundred and sixty-four calls, and a public BSC endpoint rejects a
  // JSON-RPC batch anywhere near that size outright. batchCall insists on a
  // complete answer — correctly, since a dropped market is a missing market —
  // so the whole run failed with "no endpoint answered the batch" rather than
  // degrading. Our own telemetry caught it, twice.
  //
  // Chunked, sequentially, with a pause between chunks and one retry each.
  // Sequentially because firing the chunks together at one host recreates the
  // rate limit this project once measured and nearly published as a finding
  // about somebody else.
  //
  // The first attempt used 96 per chunk. It passed from a laptop three runs in
  // a row and failed from the Worker, where the egress address is shared and
  // the public endpoints throttle it far sooner — a reminder that "works on my
  // machine" is a statement about an IP address as much as about code. Smaller
  // chunks, a breath between them, and a second attempt before giving up: a
  // throttled endpoint recovers in well under a second, and failing an entire
  // run over one refused chunk is what took the agent offline.
  // And the chunks are spread across the endpoints rather than queued at one.
  //
  // batchCall walks its endpoint list from index 0 on every call, so ten chunks
  // in a row all hit the same host inside a second and the tenth got refused.
  // That is this project's own lesson arriving in a new place: the census once
  // reported 54 MCP agents instead of 235 for exactly this reason, and nearly
  // published it as a finding about the chain. Rotating the list by chunk gives
  // each endpoint a fifth of the work.
  //
  // FIRST, Multicall3 (2026-10-07): the same reads as two eth_calls in one request. From the Worker the ten chunks
  // below took 26 s (the shared egress throttled chunk after chunk); one request is not throttled into a queue.
  // A read that fails inside comes back null, as it does in a batch; when the multicall itself fails, the chunks run.
  let res = await multicallReads(calls).catch(() => null);
  if (!res) res = await chunkedReads(calls);

  const published = await venusPublished();
  const markets = [];
  const disagreements = [];
  // the raw reads, for the net-of-costs table (2026-12-09): never in the output (BigInt), kept beside it by vToken
  const raw = new Map();

  for (let i = 0; i < vTokens.length; i++) {
    const o = i * PER_MARKET;
    const v = vTokens[i];
    const symbol = decodeString(res[o]) || v.slice(0, 8);
    const supplyRate = firstWord(res[o + 1]);
    const borrowRate = firstWord(res[o + 2]);
    if (supplyRate === null || borrowRate === null) continue;

    const supplyApy = apyFromRate(supplyRate, B);
    const borrowApy = apyFromRate(borrowRate, B);

    const cash = firstWord(res[o + 3]) ?? 0n;
    const borrows = firstWord(res[o + 4]) ?? 0n;
    // The oracle prices one whole underlying token, scaled so that price times
    // amount lands in 1e18 regardless of the underlying's own decimals.
    const price = firstWord(res[o + 5]) ?? 0n;
    const collateralFactor = res[o + 6] ? Number(uint(res[o + 6], 1)) / 1e18 : null;

    const liquidityUsd = Number((cash * price) / 10n ** 18n) / 1e18;
    const borrowedUsd = Number((borrows * price) / 10n ** 18n) / 1e18;
    const supplied = liquidityUsd + borrowedUsd;
    const utilisation = supplied > 0 ? borrowedUsd / supplied : 0;

    const reserves = firstWord(res[o + 7]), reserveFactor = firstWord(res[o + 8]);
    const derived = reserves !== null && reserveFactor !== null ? derivedSupplyRate(borrowRate, cash, borrows, reserves, reserveFactor) : null;
    const chainOk = derived === null ? null : rateAgrees(supplyRate, derived);
    let agreement = chainOk === null ? 'unconfirmed — its reserves could not be read, so the rate was not re-derived'
      : chainOk ? 'agrees with its own rate model, re-derived from the chain'
        : `DISAGREES with its own rate model: it states ${supplyApy.toFixed(4)}%, borrow rate x utilisation x (1 - reserve factor) gives ${apyFromRate(derived, B).toFixed(4)}%`;
    if (chainOk === false) disagreements.push({ market: symbol, ours: +supplyApy.toFixed(4), rate_model: +apyFromRate(derived, B).toFixed(4) });
    // Venus's own API, when it answers, is a third look on top (it has refused our Workers with 403 since early October)
    const theirs = published?.get(v.toLowerCase());
    if (theirs && Number.isFinite(theirs.supplyApy)) {
      const diff = Math.abs(theirs.supplyApy - supplyApy);
      // A tenth of a point. Rates move between their snapshot and our block, so
      // exact equality would be the suspicious result, not the reassuring one.
      agreement += diff <= 0.1
        ? '; and with Venus\'s published APY'
        : `; DISAGREES with Venus's published APY: they publish ${theirs.supplyApy.toFixed(4)}%, we compute ${supplyApy.toFixed(4)}%`;
      if (diff > 0.1) disagreements.push({ market: symbol, ours: +supplyApy.toFixed(4), venus: +theirs.supplyApy.toFixed(4) });
    }

    raw.set(v.toLowerCase(), { cash, borrows, reserves, reserveFactor, price });
    markets.push({
      vtoken: v,
      symbol,
      supply_apy_pct: +supplyApy.toFixed(4),
      borrow_apy_pct: +borrowApy.toFixed(4),
      utilisation_pct: +(utilisation * 100).toFixed(2),
      available_liquidity_usd: Math.round(liquidityUsd),
      total_supplied_usd: Math.round(supplied),
      collateral_factor: collateralFactor,
      cross_check: agreement,
    });
  }

  // A deprecated market keeps its last rate forever while its liquidity goes to
  // zero. vUST currently computes to 1.0e14 % APY that way. Compounding a stale
  // per-block rate over seventy million blocks produces a number that is
  // arithmetically correct and completely meaningless, and printing it at the
  // top of a ranked list would discredit every honest row beneath it.
  //
  // Excluded, not hidden: the reason is returned alongside, because a silent
  // filter is indistinguishable from a bug.
  const PLAUSIBLE_MAX_APY = 1000;
  const excluded = [];
  const live = [];
  for (const m of markets) {
    if (m.supply_apy_pct > PLAUSIBLE_MAX_APY) {
      excluded.push({ symbol: m.symbol, vtoken: m.vtoken, computed_supply_apy_pct: m.supply_apy_pct, available_liquidity_usd: m.available_liquidity_usd, reason: 'rate compounds to an implausible APY — a deprecated market whose per-block rate stopped being updated while its liquidity drained' });
      continue;
    }
    live.push(m);
  }

  live.sort((a, b) => b.supply_apy_pct - a.supply_apy_pct);
  // What "second-sourced" and "disagrees" are counted over: the markets that
  // are ranked. `confirmed` was the size of Venus's list ("55 of 54"), and a
  // market this function itself excludes as deprecated (vUST, 1e14 %) stood in
  // the disagreements (2026-09-18, the first day the API answered in full).
  // A market with next to nothing supplied is left out of the comparison too:
  // Venus publishes 0 for it, the chain still computes its last rate.
  const ranked = new Set(live.map((m) => m.symbol));
  const dust = new Set(live.filter((m) => m.total_supplied_usd < 10000).map((m) => m.symbol));
  const confirmedLive = live.filter((m) => !/^unconfirmed/.test(m.cross_check)).length;
  const realDisagreements = disagreements.filter((d) => ranked.has(d.market) && !dust.has(d.market));
  return { clock, markets: live, excluded, disagreements: realDisagreements, oracle, confirmed: confirmedLive, apiAnswered: !!published, raw };
}

// NET OF EVERY COST, AT THIS SIZE, OVER THIS TIME (2026-12-09, operator: "yield und grid nachrüsten"). Pokter's
// paid requests ask: over N days, which Venus Core stablecoin market beats what I earn by at least X points once the
// swap and gas are counted — with the supply rate AFTER my deposit, what each market can take and give back, and the
// block. The ranking above is the gross rate before the deposit; this is the answer they pay for. Per market: the
// rate model asked what it pays once this deposit is in (IRM.getSupplyRate with the cash it will have), the swap
// quoted by PancakeSwap at this size when the market holds another stablecoin (V3 0.01% and 0.05%, V2, the best),
// gas for approve + mint, the swap, and the redeem at the end at the gas price and BNB price read now, the supply cap
// headroom, and the withdrawable cash. A market that cannot take the amount, or whose swap cannot be quoted, is
// listed and never named best.
const STABLE_V = /^v(USDT|USDC|FDUSD|USD1|DAI|TUSD|lisUSD|USDe|USDD)$/i;
const NSEL = { irm: '0xf3fdb15a', underlying: '0x6f307dc3', supplyCaps: '0x02c3bcbb', getSupplyRate: '0xb8168816', decimals: '0x313ce567', quoteV3: '0xc6a5026a', amountsOut: '0xd06ca61f' };
const QUOTER_V3 = '0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997', ROUTER_V2 = '0x10ED43C718714eb63d5aA57B78B54704E256024E', USDT_BSC = '0x55d398326f99059ff775485246999027b3197955';
const GAS = { approve: 46000, mint: 250000, redeem: 220000, swap: 160000 };
const h64 = (n) => BigInt(n).toString(16).padStart(64, '0');
const a64 = (a) => '0'.repeat(24) + String(a).slice(2).toLowerCase();
export function netRow({ amountUsd, days, baselinePct, apyAfterPct, swapCostUsd, gasUsd }) {
  const grossUsd = amountUsd * apyAfterPct / 100 * days / 365;
  const baselineUsd = amountUsd * baselinePct / 100 * days / 365;
  const netUsd = grossUsd - (swapCostUsd || 0) - gasUsd;
  const netAprPct = amountUsd > 0 && days > 0 ? netUsd / amountUsd * 365 / days * 100 : 0;
  return { gross_usd: +grossUsd.toFixed(4), net_usd: +netUsd.toFixed(4), net_apr_pct: +netAprPct.toFixed(4), beats_baseline_by_pct: +(netAprPct - baselinePct).toFixed(4), baseline_usd: +baselineUsd.toFixed(4) };
}
async function netAfterCosts({ amountUsd, fromSymbol, baselinePct, days, minGainPct }, markets, raw, clock) {
  const B = clock.blocks_per_year;
  const blockHex = await rpc('eth_blockNumber', []);
  const block = parseInt(blockHex, 16);
  const cands = markets.filter((m) => STABLE_V.test(m.symbol) && m.total_supplied_usd >= 10000 && raw.has(m.vtoken.toLowerCase()));
  const from = fromSymbol ? markets.find((m) => m.symbol.toUpperCase() === 'V' + fromSymbol.toUpperCase()) : null;
  const all = [...cands, ...(from && !cands.includes(from) ? [from] : [])];
  // round 1: rate model, underlying, supply cap, decimals of the underlying
  const meta = await multicallReads(all.flatMap((m) => [{ to: m.vtoken, data: NSEL.irm }, { to: m.vtoken, data: NSEL.underlying }, { to: VENUS.UNITROLLER, data: NSEL.supplyCaps + a64(m.vtoken) }]));
  const info = new Map(all.map((m, i) => [m.vtoken, { irm: meta[i * 3] ? '0x' + meta[i * 3].slice(-40) : null, und: meta[i * 3 + 1] ? '0x' + meta[i * 3 + 1].slice(-40).toLowerCase() : null, cap: meta[i * 3 + 2] ? BigInt('0x' + meta[i * 3 + 2].slice(2, 66)) : null }]));
  const decs = await multicallReads(all.map((m) => ({ to: info.get(m.vtoken).und || m.vtoken, data: NSEL.decimals })));
  all.forEach((m, i) => { info.get(m.vtoken).dec = decs[i] ? Number(BigInt('0x' + decs[i].slice(2, 66))) : 18; });
  const fromUnd = from ? info.get(from.vtoken)?.und : null, fromDec = from ? info.get(from.vtoken)?.dec ?? 18 : 18;
  const amountIn = BigInt(Math.round(amountUsd * 1e6)) * 10n ** BigInt(fromDec) / 1000000n;   // a stablecoin: 1 unit ≈ $1 (the oracle price is used for the result)
  // round 2: the swap into each market that holds another stablecoin, at this size
  const quoteCalls = [], quoteOf = new Map();
  for (const m of cands) {
    const und = info.get(m.vtoken).und;
    if (!fromUnd || !und || und === fromUnd) continue;
    const at = quoteCalls.length;
    for (const fee of [100, 500]) quoteCalls.push({ to: QUOTER_V3, data: NSEL.quoteV3 + a64(fromUnd) + a64(und) + h64(amountIn) + h64(fee) + h64(0) });
    const path = fromUnd !== USDT_BSC && und !== USDT_BSC ? [fromUnd, USDT_BSC, und] : [fromUnd, und];
    quoteCalls.push({ to: ROUTER_V2, data: NSEL.amountsOut + h64(amountIn) + h64(64) + h64(path.length) + path.map(a64).join('') });
    quoteOf.set(m.vtoken, { at, path });
  }
  const quotes = quoteCalls.length ? await multicallReads(quoteCalls) : [];
  // gas and BNB, read now
  let gwei = 0.05, bnbUsd = 0, gasBasis;
  try {
    const [gp, feed] = await Promise.all([rpc('eth_gasPrice', []), rpc('eth_call', [{ to: '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE', data: '0xfeaf968c' }, 'latest'])]);
    gwei = Number(BigInt(gp)) / 1e9; bnbUsd = Number(BigInt('0x' + String(feed).slice(2 + 64, 2 + 128))) / 1e8;
    gasBasis = `${gwei} gwei at $${bnbUsd.toFixed(0)} a BNB (Chainlink), read at block ${block}`;
  } catch { gasBasis = 'gas price or BNB price could not be read; 0.05 gwei and $1,000 a BNB assumed'; bnbUsd = 1000; }
  const gasUsdFor = (units) => +(units * gwei * 1e-9 * bnbUsd).toFixed(4);
  // round 3: what each rate model pays once this deposit is in
  const rows = [], rateCalls = [];
  for (const m of cands) {
    const r = raw.get(m.vtoken.toLowerCase()), inf = info.get(m.vtoken);
    const priceUsd = Number(r.price) / 10 ** (36 - inf.dec);   // the oracle's price of one whole underlying token
    let addUnits = null, swapCostUsd = 0, swapVia = null;
    // no coin named (2026-12-11): priced as if the caller holds this market's own stablecoin — no swap — instead of
    // declining every market; a stablecoin: 1 unit ≈ $1, as amountIn above
    if (!fromUnd) addUnits = BigInt(Math.round(amountUsd * 1e6)) * 10n ** BigInt(inf.dec) / 1000000n;
    else if (inf.und === fromUnd) addUnits = amountIn;
    else if (quoteOf.has(m.vtoken)) {
      const q = quoteOf.get(m.vtoken);
      const outs = [quotes[q.at] ? BigInt('0x' + quotes[q.at].slice(2, 66)) : 0n, quotes[q.at + 1] ? BigInt('0x' + quotes[q.at + 1].slice(2, 66)) : 0n,
        quotes[q.at + 2] ? BigInt('0x' + quotes[q.at + 2].slice(2 + 64 * (2 + q.path.length - 1), 2 + 64 * (2 + q.path.length))) : 0n];
      const bestI = outs.reduce((bi, v, i) => (v > outs[bi] ? i : bi), 0);
      if (outs[bestI] > 0n) {
        addUnits = outs[bestI];
        swapCostUsd = +(amountUsd - Number(outs[bestI]) / 10 ** inf.dec * priceUsd).toFixed(4);
        swapVia = ['PancakeSwap V3 0.01% pool', 'PancakeSwap V3 0.05% pool', `PancakeSwap V2 (${q.path.length === 3 ? 'through USDT' : 'direct'})`][bestI];
      }
    }
    const supplied = r.cash + r.borrows - r.reserves;
    const cap = inf.cap, unlimited = cap != null && cap >= (1n << 255n);
    const headroom = cap == null ? null : unlimited ? null : cap - supplied;
    const canTake = addUnits == null ? null : cap == null ? null : unlimited ? true : headroom >= addUnits;
    rows.push({ m, inf, priceUsd, addUnits, swapCostUsd, swapVia, headroom, canTake, unlimited });
    if (addUnits != null && inf.irm) rateCalls.push({ i: rows.length - 1, call: { to: inf.irm, data: NSEL.getSupplyRate + h64(r.cash + addUnits) + h64(r.borrows) + h64(r.reserves) + h64(r.reserveFactor) } });
  }
  const rates = rateCalls.length ? await multicallReads(rateCalls.map((x) => x.call)) : [];
  rateCalls.forEach((x, k) => { const v = rates[k] ? BigInt('0x' + rates[k].slice(2, 66)) : null; rows[x.i].rateAfter = v; });
  const out = rows.map((x) => {
    const sameAsset = !fromUnd || x.inf.und === fromUnd;
    const gasUnits = GAS.approve + GAS.mint + GAS.redeem + (sameAsset ? 0 : GAS.swap + GAS.approve);
    const gasUsd = gasUsdFor(gasUnits);
    const apyBefore = x.m.supply_apy_pct;
    const apyAfter = x.rateAfter != null ? +apyFromRate(x.rateAfter, B).toFixed(4) : null;
    const why = x.addUnits == null ? `no PancakeSwap quote from ${fromSymbol} into ${x.m.symbol.slice(1)} at this size`
      : x.canTake === false ? `its supply cap leaves room for ${(Number(x.headroom) / 10 ** x.inf.dec).toFixed(0)} ${x.m.symbol.slice(1)}, less than this deposit`
        : apyAfter == null ? 'its rate model could not be asked what it pays after this deposit' : null;
    const net = apyAfter != null ? netRow({ amountUsd, days, baselinePct, apyAfterPct: apyAfter, swapCostUsd: x.swapCostUsd, gasUsd }) : null;
    return {
      market: x.m.symbol, vtoken: x.m.vtoken, underlying: x.inf.und,
      supply_apy_before_pct: apyBefore, supply_apy_after_deposit_pct: apyAfter,
      swap: !fromUnd ? `none — priced as if you already hold ${x.m.symbol.slice(1)}` : sameAsset ? 'none — the market holds what you hold' : x.addUnits != null ? { cost_usd: x.swapCostUsd, via: x.swapVia } : null,
      gas_usd: gasUsd, gas_units: gasUnits,
      withdrawable_today_usd: x.m.available_liquidity_usd,
      supply_cap_headroom: x.unlimited ? 'no cap' : x.headroom != null ? +(Number(x.headroom) / 10 ** x.inf.dec).toFixed(0) : null,
      can_take_this_amount: x.canTake,
      ...(net || {}),
      ...(why ? { not_ranked_because: why } : {}),
    };
  });
  const rankable = out.filter((r) => !r.not_ranked_because && r.net_apr_pct != null).sort((a, b) => b.net_apr_pct - a.net_apr_pct);
  const best = rankable[0] || null, runner = rankable[1] || null;
  const needed = baselinePct + (minGainPct || 0);
  let verdict;
  if (!best) verdict = `Decline: no Venus Core stablecoin market could be priced net of costs at $${amountUsd} — ${out.map((r) => `${r.market}: ${r.not_ranked_because}`).join('; ')}.`;
  else if (best.net_apr_pct >= needed) verdict = `${best.market}: ${best.net_apr_pct}% net APR on $${amountUsd} over ${days} days ($${best.net_usd} after ${best.swap?.cost_usd != null ? `a $${best.swap.cost_usd} swap and ` : ''}$${best.gas_usd} of gas), with ${best.supply_apy_after_deposit_pct}% supply APY after your deposit — ${(best.net_apr_pct - baselinePct).toFixed(2)} points above the ${baselinePct}% you earn now${minGainPct ? `, clearing your ${minGainPct}-point bar` : ''}.${runner ? ` Runner-up: ${runner.market} at ${runner.net_apr_pct}% net.` : ''}`;
  else verdict = `Decline: the best market, ${best.market}, nets ${best.net_apr_pct}% APR on $${amountUsd} over ${days} days after costs — ${minGainPct ? `short of the ${needed}% (your ${baselinePct}% plus ${minGainPct} points) it would have to reach` : `not above the ${baselinePct}% you earn now`}. Stay where you are.${runner ? ` Runner-up: ${runner.market} at ${runner.net_apr_pct}% net.` : ''}`;
  return {
    question: { amount_usd: amountUsd, holding: fromSymbol || null, ...(fromUnd ? {} : { holding_note: 'No stablecoin named: each market is priced as if you already hold its own coin (no swap). To price the swap from what you hold, name `from` (e.g. "from": "USDT").' }), earning_now_pct: baselinePct, over_days: days, must_beat_by_pct: minGainPct || 0 },
    read_at_block: block, gas_basis: gasBasis,
    assumes: `each market keeps the rate it pays after your deposit for all ${days} days. Venus rates float with utilisation every block; a market above its rate model's kink (high utilisation) can fall back quickly, so a far higher rate than its neighbours is the least likely to last.`,
    best: best ? best.market : null, runner_up: runner ? runner.market : null,
    verdict,
    markets_compared: out,
    method: 'Supply APY after the deposit: each market\'s own rate model (interestRateModel().getSupplyRate) asked with its cash plus this deposit, borrows, reserves and reserve factor as read at this block, compounded over the measured blocks per year. Swap: PancakeSwap QuoterV2 (0.01% and 0.05% pools) and the V2 router at this exact amount, the best taken. Gas: approve + mint + redeem (+ swap and its approve) at the gas price and Chainlink BNB price read now. Net = interest over the period minus swap and gas, as an APR.',
  };
}

/**
 * The whole point: given an amount and where it sits today, is moving it worth
 * the cost, and after how long?
 */
export async function yieldPlan(input = {}) {
  const amountUsd = Number(input.amountUsd ?? input.amount_usd ?? input.usd ?? 0);
  const fromSymbol = input.from ? String(input.from).toUpperCase() : null;
  const currentApy = input.currentApyPct != null ? Number(input.currentApyPct) : null;

  const { clock, markets, excluded, disagreements, oracle, confirmed, apiAnswered, raw } = await venusMarkets();
  if (!markets.length) throw new Error('no Venus market could be read');

  // A market with no liquidity left cannot take a deposit out again, which
  // makes its rate irrelevant however good it looks.
  const usable = markets.filter((m) => m.available_liquidity_usd > 0 && m.supply_apy_pct > 0);
  const best = usable[0] || null;

  const from = fromSymbol
    ? markets.find((m) => m.symbol.toUpperCase() === fromSymbol || m.symbol.toUpperCase() === 'V' + fromSymbol)
    : null;
  const baseline = currentApy != null ? currentApy : (from ? from.supply_apy_pct : null);

  const result = {
    measured_block_time: clock,
    // Stated in the answer, not just in a comment: this is the figure the rest
    // of the market gets wrong, and a buyer can check it in one call.
    why_the_block_time_is_here: `Venus quotes interest per block, so an APY depends entirely on how many blocks a year has. BSC now produces a block every ${clock.seconds_per_block} s — about ${clock.blocks_per_year.toLocaleString('en-US')} a year, not the 10,512,000 that three-second blocks implied and that most published BSC yield figures still assume. Using the old constant understates these rates by roughly ${(clock.blocks_per_year / 10_512_000).toFixed(1)}x.`,
    markets_read: markets.length,
    ranked: markets.slice(0, 12),
    // Named rather than implied. A market Venus's own API does not cover is not
    // confirmed by anything, and calling the whole set "cross-checked" because
    // some of it was would be the same overstatement this project keeps finding
    // in other people's numbers.
    cross_check: {
      // Agreement needs something to agree WITH. With no market confirmed the
      // second source did not answer, and "agrees: true" beside "0 of 54" was
      // one source presented as two (2026-09-18). null = not checked.
      agrees: confirmed > 0 ? disagreements.length === 0 : null,
      how: 'Each market\'s supply rate is read, then re-derived from five other reads of the same market — borrow rate x borrows / (cash + borrows - reserves) x (1 - reserve factor), the rule Venus\'s rate model pays suppliers by — and the two must meet. Everything from the chain, nothing from a third party.' + (apiAnswered ? ' Venus\'s published APY answered too and is compared on top.' : ` Venus's published APY was not used: their API did not answer${venusPublished.why ? ` (${venusPublished.why})` : ''}.`),
      second_sourced: `${confirmed} of ${markets.length} live markets re-derived from the chain and agreeing${confirmed < markets.length ? '; the rest say why per row' : ''}.`,
      ...(disagreements.length
        ? { disagreements, note: 'On these markets the stated rate and its re-derivation (or Venus\'s published APY) differ. Rates move between snapshots, but a gap is a reason to read the market directly before acting.' }
        : { note: confirmed > 0
          ? `Every market whose rate could be re-derived agrees with its own rate model${apiAnswered ? ' and with Venus\'s published APY within 0.1 points' : ''}; the APY then follows from the measured block time, not from a constant.`
          : 'No market could be re-derived this time, so nothing here is cross-checked: every figure is one read from the chain.' }),
    },
    ...(excluded.length ? { excluded_from_ranking: excluded } : {}),
    oracle,
    measured_at: new Date().toISOString(),
    what_this_is_not: 'A forecast. Venus rates float with utilisation and can change in the next block; nothing here predicts where they go. Measurement only, not financial advice.',
  };

  // an amount named: the net-of-costs answer leads (2026-12-09), the gross ranking above stays as the evidence
  if (amountUsd > 0) {
    const days = Number(input.days ?? input.horizonDays ?? input.overDays ?? 30) > 0 ? Number(input.days ?? input.horizonDays ?? input.overDays ?? 30) : 30;
    const minGainPct = Number(input.minGainPct ?? 0) > 0 ? Number(input.minGainPct) : 0;
    try {
      result.net_of_costs = await netAfterCosts({ amountUsd, fromSymbol, baselinePct: baseline ?? 0, days, minGainPct }, markets, raw, clock);
      result.verdict = result.net_of_costs.verdict;
      return result;
    } catch (e) {
      result.net_of_costs = { error: `the net-of-costs table could not be built: ${String(e.message || e).slice(0, 160)}` };
    }
  }

  if (!best) {
    result.verdict = 'No Venus core-pool market currently pays a positive supply rate with liquidity available to withdraw.';
    return result;
  }

  result.best_available = { symbol: best.symbol, supply_apy_pct: best.supply_apy_pct, available_liquidity_usd: best.available_liquidity_usd };

  if (!(amountUsd > 0)) {
    result.verdict = `${best.symbol} pays the most at ${best.supply_apy_pct}% supply APY. Give amountUsd (and optionally from, the market you are in now) to find out whether moving there pays for itself, and after how long.`;
    return result;
  }

  if (baseline == null) {
    result.verdict = `${best.symbol} pays ${best.supply_apy_pct}%. Give "from" (the Venus market you hold today) or currentApyPct to price the move against what you already earn.`;
    return result;
  }

  const deltaPct = best.supply_apy_pct - baseline;
  const extraPerYearUsd = amountUsd * deltaPct / 100;

  // What moving costs. Gas on BSC is small and knowable; a Venus move is a
  // redeem and a mint, and a different underlying needs a swap on top. The swap
  // is priced by the rebalancing agent, which measures the pool — here the cost
  // is stated as gas only and says so, rather than inventing a swap cost this
  // function has not measured.
  // MEASURED, NOT ROUNDED UP (2026-09-18). This was a constant $0.25; BSC clears
  // at 0.05 gwei and a redeem plus a mint is about 450,000 gas — two cents. A
  // cost ten times too high made the break-even ten times too long and told
  // small positions "not worth it". Gas price and the BNB price are read; if
  // either read fails the old generous figure stands and says it was assumed.
  const MOVE_GAS = 450000;
  let gasUsd = 0.25, gasBasis = 'assumed (the gas price could not be read): a generous $0.25';
  try {
    const [gp, feed] = await Promise.all([rpc('eth_gasPrice', []), rpc('eth_call', [{ to: '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE', data: '0xfeaf968c' }, 'latest'])]);
    const gwei = Number(BigInt(gp)) / 1e9, bnbUsd = Number(BigInt('0x' + String(feed).slice(2 + 64, 2 + 128))) / 1e8;
    if (gwei > 0 && bnbUsd > 0) {
      gasUsd = +Math.max(0.01, (gwei * 1e-9) * MOVE_GAS * bnbUsd * 1.5).toFixed(2);   // with half again as headroom, never under a cent
      gasBasis = `measured: ${gwei} gwei x ${MOVE_GAS.toLocaleString('en-US')} gas (a redeem and a mint) at $${bnbUsd.toFixed(0)} a BNB, with half again as headroom`;
    }
  } catch { /* the assumed figure stands */ }
  const sameAsset = from && best.symbol.toUpperCase() === from.symbol.toUpperCase();
  const costUsd = gasUsd;

  const daysToBreakEven = extraPerYearUsd > 0 ? (costUsd / (extraPerYearUsd / 365)) : Infinity;

  // One threshold table, read by both the flag and the sentence. The first
  // version of this had 90 days in the boolean and 365 in the wording, so a
  // move could come back worth_it:false under the heading "Worth it." — the
  // exact kind of self-contradiction this marketplace exists to point out in
  // other people's data.
  const payback = !Number.isFinite(daysToBreakEven) ? 'never'
    : daysToBreakEven <= 30 ? 'quick'
      : daysToBreakEven <= 365 ? 'slow'
        : 'never-in-a-year';

  result.move = {
    from: from ? from.symbol : `an outside position earning ${baseline}%`,
    to: best.symbol,
    amount_usd: amountUsd,
    apy_now_pct: +Number(baseline).toFixed(4),
    apy_after_pct: best.supply_apy_pct,
    apy_gain_pct: +deltaPct.toFixed(4),
    extra_per_year_usd: +extraPerYearUsd.toFixed(2),
    cost_usd: costUsd,
    cost_basis: gasBasis + '. BSC gas for a redeem and a mint. If the underlying differs the move also needs a swap, whose real cost depends on pool depth — that is measured by the rebalancing agent, and is NOT included here.',
    same_underlying: !!sameAsset,
    days_to_break_even: Number.isFinite(daysToBreakEven) ? +daysToBreakEven.toFixed(1) : null,
    payback,
    worth_it: payback === 'quick' || payback === 'slow',
  };

  // The honest verdict, including the one nobody publishes.
  const money = `$${amountUsd.toLocaleString('en-US')} at ${best.supply_apy_pct}% instead of ${Number(baseline).toFixed(2)}% earns $${extraPerYearUsd.toFixed(2)} more a year, and the move costs about $${costUsd} in gas`;
  if (deltaPct <= 0) {
    result.verdict = `Do not move. You already earn ${Number(baseline).toFixed(2)}%, and the best market available pays ${best.supply_apy_pct}% — the move costs money and gains nothing.`;
  } else if (payback === 'never') {
    result.verdict = 'The move gains nothing per year, so it never pays for itself.';
  } else if (payback === 'never-in-a-year') {
    result.verdict = `Not worth it at this size. ${money} — which takes ${daysToBreakEven.toFixed(0)} days to break even, longer than a year. The rate difference is real; at your size it does not pay for the transaction.`;
  } else if (payback === 'slow') {
    result.verdict = `Marginal. ${money}, so it pays for itself after ${daysToBreakEven.toFixed(0)} days. Worth doing only if the money is staying put for longer than that.`;
  } else {
    // "Worth it" is about the gas. A move into another underlying also needs a
    // swap this function has not priced, and the verdict has to say so itself.
    result.verdict = `Worth it${sameAsset ? '' : ' on gas alone'}. ${money}. It pays for itself in ${daysToBreakEven.toFixed(1)} days.${sameAsset ? '' : ` Moving from ${from ? from.symbol : 'your asset'} into ${best.symbol} also needs a swap, which is NOT in this figure — price it first (rebalance_plan measures it).`}`;
  }

  if (amountUsd > best.available_liquidity_usd) {
    result.warning = `${best.symbol} has $${best.available_liquidity_usd.toLocaleString('en-US')} of withdrawable liquidity and you are moving $${amountUsd.toLocaleString('en-US')}. A deposit larger than the free liquidity can be supplied but not necessarily withdrawn on demand, and depositing it lowers the very rate that made this market the best one.`;
  }

  return result;
}
