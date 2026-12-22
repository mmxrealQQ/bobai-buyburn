// Health factor for a Venus position on BNB Smart Chain.
//
// This is the working half of one of the four categories the marketplace has to
// cover, and it is deliberately not a wrapper around somebody's API. Every
// number below comes from a contract read: the markets an account has entered,
// its balance and debt in each, the collateral factor the protocol applies, and
// the oracle price the protocol itself uses for liquidation. Nothing is fetched
// from a dashboard, so nothing can be stale in a way we cannot see.
//
// WHY A HEALTH FACTOR AND NOT "liquidity"
// Venus answers getAccountLiquidity() with a surplus or a shortfall in dollars.
// That is the number the protocol acts on, but it is useless for deciding when
// to worry: $5,000 of headroom means something completely different on a
// $10,000 position than on a $3,000,000 one. The ratio does not have that
// problem, which is why every lending UI shows it and why an agent monitoring a
// position needs it.
//
//   health factor = weighted collateral / borrowed
//   liquidatable at < 1.0
//
// THE SELF-CHECK THAT MAKES THIS TRUSTWORTHY
// We compute the position market by market, then compare our own
// (weighted collateral − borrowed) against Venus's own getAccountLiquidity.
// The protocol is the authority on its own arithmetic; if our number disagrees
// with its number, ours is wrong, and the caller is told so rather than handed
// a plausible figure. A monitoring agent whose maths is silently off is worse
// than no monitoring agent, because somebody will act on it.

const UNITROLLER = '0xfD36E2c2a6789Db23113685031d7F16329158384';

// Selectors, computed from the signatures rather than copied:
//   getAllMarkets()                    0xb0772d0b
//   getAssetsIn(address)               0xabfceffc
//   markets(address)                   0x8e8f294b   -> (isListed, collateralFactorMantissa, isVenus)
//   oracle()                           0x7dc0d1d0
//   getAccountLiquidity(address)       0x5ec88c79   -> (error, liquidity, shortfall)
//   getAccountSnapshot(address)        0xc37f68e2   -> (error, vTokenBalance, borrowBalance, exchangeRateMantissa)
//   getUnderlyingPrice(address)        0xfc57d4df
//   symbol()                           0x95d89b41
//   underlying()                       0x6f307dc3
//   decimals()                         0x313ce567
//   mintedVAIs(address)                0x2bc7e29e   -> VAI minted against the account (the principal), 18 decimals
//   vaiController()                    0x9254f5e5
//   getVAIRepayAmount(address)         0x78c2f922   -> on the VAI controller: principal plus accrued interest
const SEL = {
  getAllMarkets: '0xb0772d0b',
  getAssetsIn: '0xabfceffc',
  markets: '0x8e8f294b',
  oracle: '0x7dc0d1d0',
  getAccountLiquidity: '0x5ec88c79',
  getAccountSnapshot: '0xc37f68e2',
  getUnderlyingPrice: '0xfc57d4df',
  symbol: '0x95d89b41',
  underlying: '0x6f307dc3',
  decimals: '0x313ce567',
  mintedVAIs: '0x2bc7e29e',
  vaiController: '0x9254f5e5',
  getVAIRepayAmount: '0x78c2f922',
};

const RPCS = [
  'https://bsc-dataseed1.defibit.io',
  'https://bsc-dataseed.binance.org',
  'https://bsc.publicnode.com',
  'https://bsc-dataseed2.defibit.io',
  'https://bsc-dataseed3.bnbchain.org',
];

// Endpoints that actually answer a JSON-RPC BATCH. This is a different list on
// purpose, and finding out why cost an afternoon.
//
// Of the five above, exactly ONE — bsc.publicnode.com — returns results for a
// batched request. The other four answer 200 with an array containing no
// results at all, so batchCall's careful walk through five endpoints was really
// one endpoint and four silent failures. Every batched read in this worker has
// been running with no failover since it was written; it only ever looked
// healthy because the one that works is usually up.
//
// Measured 2026-08-26 by sending each candidate a 40-call batch and counting
// results. Also refused: bsc.drpc.org (500), rpc.ankr.com/bsc (200, not an
// array), bsc-dataseed1.bnbchain.org (0 of 40). Re-measure before trusting an
// addition — batch support is not something an endpoint advertises.
const BATCH_RPCS = [
  'https://bsc.publicnode.com',
  'https://bsc-rpc.publicnode.com',
  'https://bsc-mainnet.public.blastapi.io',
  'https://1rpc.io/bnb',
];

const addrArg = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const word = (hex, i) => hex.slice(2 + i * 64, 2 + (i + 1) * 64);
const uint = (hex, i) => BigInt('0x' + (word(hex, i) || '0'));
const addrAt = (hex, i) => '0x' + word(hex, i).slice(24);

// One batched eth_call per round trip. Reading a position across 52 markets one
// call at a time is 200+ requests and takes long enough that the price moves
// underneath the answer, which is exactly the kind of quiet inconsistency a
// health factor must not have.
// HEDGED, NOT QUEUED (2026-10-06). The endpoints were tried one after another with 15 s each, so one slow but working
// endpoint held the whole answer: 1rpc.io took 7 s for one chunk, and the yield plan — ten chunks in a row — took 66 s on
// the Worker, longer than most agents wait for a paid answer. Now an endpoint that has not answered within `hedgeMs` gets
// company: the next one starts beside it, the first COMPLETE answer wins and the others are cancelled. A partial answer
// still counts as no answer (below), so the result is the same — only sooner.
async function batchCall(calls, { rpcs = BATCH_RPCS, block = 'latest', hedgeMs = 2500 } = {}) {
  const body = JSON.stringify(calls.map((c, i) => ({
    jsonrpc: '2.0', id: i, method: 'eth_call',
    params: [{ to: c.to, data: c.data }, block],
  })));
  const one = async (url, signal) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    if (!Array.isArray(j)) throw new Error('not a batch answer');
    const out = new Array(calls.length).fill(null);
    let got = 0;
    for (const item of j) {
      if (typeof item.id !== 'number' || item.error) continue;
      out[item.id] = item.result;
      got++;
    }
    // A partial answer would silently drop a market — and a dropped market is
    // either collateral we did not count or debt we did not count, both of
    // which move the health factor in a direction nobody asked for.
    if (got !== calls.length) throw new Error('partial answer');
    return out;
  };
  // two rounds over the list, as before; within a round the endpoints race, staggered
  for (let round = 0; round < 2; round++) {
    try { return await hedged(rpcs.map((url) => (signal) => one(url, signal)), hedgeMs); } catch { /* next round */ }
  }
  throw new Error('no BSC endpoint answered the batch');
}

// Starts the first task, then one more every `gapMs` while none has succeeded (and at once when one fails); resolves
// with the first success and aborts the rest, rejects when all failed. Each task gets 15 s. Pure but for its tasks.
export function hedged(tasks, gapMs) {
  return new Promise((resolve, reject) => {
    const ctls = [];
    let started = 0, failed = 0, done = false, timer = null;
    const finish = () => { done = true; clearTimeout(timer); for (const c of ctls) try { c.abort(); } catch {} };
    const next = () => {
      if (done || started >= tasks.length) return;
      const ctl = new AbortController(); ctls.push(ctl);
      const kill = setTimeout(() => ctl.abort(), 15000);
      const i = started++;
      Promise.resolve().then(() => tasks[i](ctl.signal)).then(
        (v) => { clearTimeout(kill); if (!done) { finish(); resolve(v); } },
        () => { clearTimeout(kill); if (done) return; if (++failed === tasks.length) { finish(); reject(new Error('all failed')); } else { clearTimeout(timer); next(); } },
      );
      clearTimeout(timer);
      if (started < tasks.length) timer = setTimeout(next, gapMs);
    };
    if (!tasks.length) return reject(new Error('nothing to ask'));
    next();
  });
}

// One block for every read of a position (2026-09-24). The protocol's own
// getAccountLiquidity and the per-market reads are two round trips; on
// 'latest' they can land on different blocks, and on a position of a few
// million an oracle tick between them is a four-figure "disagreement" — the
// delivered example said DISAGREES by $1,109 on a position that agrees to the
// cent when both are read at one block. One block behind the head, so an
// endpoint a block late can still answer it.
async function pinnedBlock(rpcs = BATCH_RPCS) {
  for (const url of rpcs) {
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
        signal: AbortSignal.timeout(8000),
      });
      const j = await r.json();
      const n = parseInt(j?.result, 16);
      if (n > 1) return '0x' + (n - 1).toString(16);
    } catch { /* next endpoint */ }
  }
  return 'latest';
}

const decodeString = (hex) => {
  if (!hex || hex === '0x') return null;
  try {
    const len = Number(uint(hex, 1));
    if (!(len > 0) || len > 256) return null;
    const body = hex.slice(2 + 128, 2 + 128 + len * 2);
    const bytes = [];
    for (let i = 0; i < body.length; i += 2) bytes.push(parseInt(body.substr(i, 2), 16));
    return new TextDecoder().decode(new Uint8Array(bytes));
  } catch { return null; }
};

const S = 10n ** 18n;
const num = (v, dp = 2) => Number(v) / 1e18;

/**
 * Reads one account's Venus position and returns its health factor.
 * Read-only: it calls view functions and signs nothing.
 */
export async function healthFactor(account, { block: atBlock = null, rpcs = null } = {}) {
  if (!/^0x[a-fA-F0-9]{40}$/.test(String(account || ''))) {
    throw new Error('not an address');
  }

  // Round 1: which markets is this account in, what does the protocol itself
  // say about its liquidity, and which oracle is authoritative right now.
  // A past block (a task "for this block only") needs an archive-capable
  // endpoint, passed in as rpcs; the default stays one block behind the head.
  const via = rpcs || BATCH_RPCS;
  const block = atBlock ? '0x' + Number(atBlock).toString(16) : await pinnedBlock();
  const [assetsRaw, liqRaw, oracleRaw, vaiRaw, vaiCtlRaw] = await batchCall([
    { to: UNITROLLER, data: SEL.getAssetsIn + addrArg(account) },
    { to: UNITROLLER, data: SEL.getAccountLiquidity + addrArg(account) },
    { to: UNITROLLER, data: SEL.oracle },
    { to: UNITROLLER, data: SEL.mintedVAIs + addrArg(account) },
    { to: UNITROLLER, data: SEL.vaiController },
  ], { block, rpcs: via });
  // VAI MINTED AGAINST THE ACCOUNT IS DEBT (2026-12-22, operator: "vai-schulden in venus.js auch mitzaehlen"). Venus adds
  // it at face value to the borrow side of its own liquidity sum; this file summed only the borrowed markets, so an
  // account with VAI read a health factor too high, and one whose only debt is VAI read "nothing borrowed" (0x2ff8…8c58
  // at block 140773749: "no debt" with 19.06 USD of headroom where Venus says 1.81). What Venus counts is the VAI
  // controller's getVAIRepayAmount, the principal WITH its accrued interest (17.25 for that account against 12.52
  // minted): with mintedVAIs alone the cross-check still disagreed by the interest. Read in round 2, below.
  const vaiMinted = uint(vaiRaw, 0);
  const vaiController = addrAt(vaiCtlRaw, 0);
  const hasVaiController = /^0x[0-9a-fA-F]{40}$/.test(vaiController) && !/^0x0{40}$/.test(vaiController);

  const oracle = addrAt(oracleRaw, 0);
  const venusError = Number(uint(liqRaw, 0));
  const venusLiquidity = uint(liqRaw, 1);
  const venusShortfall = uint(liqRaw, 2);

  const count = Number(uint(assetsRaw, 1));
  const markets = [];
  for (let i = 0; i < count; i++) markets.push(addrAt(assetsRaw, 2 + i));

  if (!markets.length) {
    return {
      account, protocol: 'Venus', chain: 'eip155:56',
      has_position: false,
      note: 'This address has entered no Venus markets. Nothing to monitor — which is an answer, not a failure.',
      measured_at: new Date().toISOString(),
    };
  }

  // Round 2: everything each market knows about this account and about itself.
  const calls = [];
  for (const m of markets) {
    calls.push({ to: m, data: SEL.getAccountSnapshot + addrArg(account) });
    calls.push({ to: UNITROLLER, data: SEL.markets + addrArg(m) });
    calls.push({ to: oracle, data: SEL.getUnderlyingPrice + addrArg(m) });
    calls.push({ to: m, data: SEL.symbol });
  }
  if (vaiMinted > 0n && hasVaiController) calls.push({ to: vaiController, data: SEL.getVAIRepayAmount + addrArg(account) });
  const res = await batchCall(calls, { block, rpcs: via });
  const vaiDebt = vaiMinted > 0n && hasVaiController ? uint(res[markets.length * 4], 0) : vaiMinted;

  let weightedCollateral = 0n; // collateral after the protocol's own haircut
  let rawCollateral = 0n;      // before it, so the haircut is visible
  let borrowingPower = 0n;     // what the collateral factor lets the account borrow against it
  let borrowed = 0n;
  const positions = [];

  for (let i = 0; i < markets.length; i++) {
    const snap = res[i * 4];
    const mkt = res[i * 4 + 1];
    const priceRaw = res[i * 4 + 2];
    const symbol = decodeString(res[i * 4 + 3]) || markets[i].slice(0, 8);

    const snapErr = Number(uint(snap, 0));
    if (snapErr !== 0) continue;
    const vTokens = uint(snap, 1);
    const borrow = uint(snap, 2);
    const exchangeRate = uint(snap, 3);
    const collateralFactor = uint(mkt, 1);
    // LIQUIDATION IS DECIDED ON THE LIQUIDATION THRESHOLD, NOT ON THE COLLATERAL
    // FACTOR (2026-09-18). Venus core now keeps the two apart — markets()
    // returns the collateral factor in its second word (what may be BORROWED
    // against an asset) and the liquidation threshold in its fourth (where the
    // position is LIQUIDATED); vFDUSD reads 0.65 and 0.75. They differ in 23 of
    // the 55 core markets. This file weighted everything by the collateral
    // factor: a health factor of 0.90 "liquidatable right now" on FDUSD
    // collateral is really 1.04, and the cross-check against the protocol's own
    // getAccountLiquidity disagreed by 7% and 10% on two delivered jobs for
    // exactly this reason. A market that reports no threshold keeps the factor.
    const ltRaw = uint(mkt, 3);
    const liquidationThreshold = ltRaw > 0n && ltRaw <= S ? ltRaw : collateralFactor;
    const price = uint(priceRaw, 0);

    // The oracle scales its answer so that (underlying amount * price) / 1e18
    // lands in dollars regardless of the token's own decimals. Keeping every
    // intermediate in BigInt matters: a position of a few million with 18
    // decimals overflows a double long before it reaches a percentage.
    const underlying = (vTokens * exchangeRate) / S;      // underlying units
    const supplyUsd = (underlying * price) / S;
    const borrowUsd = (borrow * price) / S;
    const weightedUsd = (supplyUsd * liquidationThreshold) / S;
    const borrowableUsd = (supplyUsd * collateralFactor) / S;

    rawCollateral += supplyUsd;
    weightedCollateral += weightedUsd;
    borrowingPower += borrowableUsd;
    borrowed += borrowUsd;

    if (supplyUsd > 0n || borrowUsd > 0n) {
      positions.push({
        market: markets[i],
        symbol,
        supplied_usd: num(supplyUsd),
        borrowed_usd: num(borrowUsd),
        collateral_factor: Number(collateralFactor) / 1e18,
        liquidation_threshold: Number(liquidationThreshold) / 1e18,
        // Against liquidation (the threshold); what may still be borrowed is the factor's.
        counts_as_collateral_usd: num(weightedUsd),
        counts_toward_borrowing_usd: num(borrowableUsd),
        // The oracle's raw answer (1e36 / token decimals scaled) and the raw
        // supply, for callers that price a move in one market.
        oracle_price_raw: price.toString(),
        supplied_underlying_raw: underlying.toString(),
      });
    }
  }

  // Venus's own arithmetic, as the check. liquidity and shortfall are mutually
  // exclusive, so their difference is the signed headroom the protocol sees.
  const borrowedMarkets = borrowed;
  borrowed += vaiDebt;
  const venusHeadroom = venusLiquidity - venusShortfall;
  const ourHeadroom = weightedCollateral - borrowed;
  const drift = ourHeadroom - venusHeadroom;
  const driftAbs = drift < 0n ? -drift : drift;
  // A dollar of tolerance across a position that can run into the millions:
  // rounding in the per-market integer divisions is expected, disagreement is
  // not.
  const agrees = driftAbs <= S;

  const hf = borrowed === 0n ? null : Number(weightedCollateral * 10000n / borrowed) / 10000;

  return {
    account,
    protocol: 'Venus',
    chain: 'eip155:56',
    has_position: true,
    health_factor: hf,
    liquidatable: hf !== null && hf < 1,
    // What the number means, said plainly, because a bare 1.34 is not an answer
    // to "should I do something".
    verdict: hf === null
      ? 'Collateral supplied, nothing borrowed. A position with no debt cannot be liquidated.'
      : hf < 1 ? 'Below 1.0 — this position is liquidatable right now.'
      : hf < 1.15 ? 'Under 1.15 — a small adverse move liquidates this.'
      : hf < 1.5 ? 'Thin. Survivable, but not much room.'
      : 'Comfortable.',
    // every borrowed market plus the VAI minted against the account
    borrowed_usd: num(borrowed),
    borrowed_markets_usd: num(borrowedMarkets),
    // what Venus counts: the VAI minted plus its accrued interest (the VAI controller's repay amount)
    vai_debt_usd: num(vaiDebt),
    vai_minted_usd: num(vaiMinted),
    collateral_usd: num(rawCollateral),
    collateral_after_haircut_usd: num(weightedCollateral),
    headroom_usd: num(ourHeadroom),
    // The two questions kept apart: how far from liquidation (above), and how
    // much more could be borrowed (the collateral factor's figure).
    basis: 'health factor, liquidatable and headroom are on each market\'s liquidation threshold; borrowing power is on its collateral factor; debt is every borrowed market plus VAI minted against the account',
    borrowing_power_left_usd: num(borrowingPower - borrowed),
    markets_entered: markets.length,
    positions: positions.sort((a, b) => (b.supplied_usd + b.borrowed_usd) - (a.supplied_usd + a.borrowed_usd)),
    cross_check: {
      what: 'Our per-market arithmetic against the protocol\'s own getAccountLiquidity.',
      venus_headroom_usd: num(venusHeadroom),
      our_headroom_usd: num(ourHeadroom),
      difference_usd: num(drift),
      difference_pct: venusHeadroom === 0n ? null : Number(drift * 1000000n / (venusHeadroom < 0n ? -venusHeadroom : venusHeadroom)) / 10000,
      agrees,
      block: block === 'latest' ? null : parseInt(block, 16),
      venus_error_code: venusError,
    },
    measured_at: new Date().toISOString(),
    source: 'Venus Comptroller ' + UNITROLLER + ', oracle ' + oracle,
  };
}

/**
 * How far the collateral can fall before liquidation, and what that means for
 * the price of the assets actually backing the position.
 *
 * A monitoring agent that only reports today's number is a dashboard. The
 * question somebody hires an agent for is "how much room do I have", and that
 * is answerable exactly: liquidation happens when weighted collateral equals
 * debt, so the tolerable drawdown is 1 − debt/weightedCollateral.
 */
export function drawdownToLiquidation(position) {
  if (!position?.has_position || position.health_factor === null) return null;
  const hf = position.health_factor;
  const tolerable = 1 - 1 / hf; // fraction the collateral may lose
  const stress = [5, 10, 15, 20, 30].map((pct) => ({
    collateral_drop_pct: pct,
    health_factor: Number((hf * (1 - pct / 100)).toFixed(4)),
    liquidatable: hf * (1 - pct / 100) < 1,
  }));
  return {
    tolerable_collateral_drop_pct: Number((tolerable * 100).toFixed(2)),
    note: 'Assumes the borrowed asset holds its price. A stablecoin debt against volatile collateral is the case this models; the reverse is not.',
    stress,
  };
}

export const VENUS = { UNITROLLER };

// Shared with the yield agent, which reads the same protocol through the same
// batched call and the same decoders. Two implementations of "read a Venus
// market" is how two of our own agents end up quoting different numbers for the
// same market on the same block — the failure this project has already fixed
// once for the BNB price and once for the pool arithmetic.
export const chain = { batchCall, decodeString, word, uint, addrAt, addrArg, SEL, RPCS, BATCH_RPCS };
