// WHICH PANCAKESWAP ROUTE, AND CAN YOU GET BACK OUT.
//
// The pool scan next door answers "what does a trade cost" for the pool it
// judged deepest. That is the right answer to a different question. A pair
// lives in up to five PancakeSwap pools at once, they quote differently at
// different sizes, and the deepest one is not reliably the cheapest one for
// the size actually being traded — depth is a fact about the pool, cost is a
// fact about the trade.
//
// So every route is quoted for the exact size, by the venue's own quoter, and
// the winner is whichever really returns the most. Nothing here is derived from
// a depth ranking.
//
// AND THE SECOND HALF, which is the one that matters for an automated swap:
// what comes back if you turn round and sell it again. A token you can buy and
// cannot sell quotes beautifully in one direction. The round trip is simulated
// through the same quoters, against the amount the buy would really have
// produced, so "you would get 3% of it back" is a measurement rather than a
// label from a reputation service.
//
// WHAT THIS IS NOT
// It is not a safety certificate and it does not use the word. It cannot see an
// owner who has not acted yet, a proxy that has not been upgraded yet, or a
// blacklist you are not on today. It measures the round trip as it stands now,
// names the route, and states the slippage that size needs. Everything it
// cannot see is listed in the answer rather than implied away.
import {
  QUOTES, BNB_PAIR, WBNB, QUOTER, SEL as S, V3_FEES,
  call, hx, addrAt, res2, decStr, rpcBatch, quoteCall,
  classify, priceToken, discover, measureTax, simulateRoundTrip, V2_FEE, decOf, rpc, curveInfo, isCas20,
} from './scanner-chain.mjs';

// `code` (2026-10-09): the refusal in one machine-readable word, as ScanError.
export class RouteError extends Error {
  constructor(headline, detail, code) {
    super(headline);
    this.headline = headline;
    this.detail = detail;
    if (code) this.code = code;
  }
}

// Constant product with the fee taken off the input, which is what a V2 pool
// does. No call needed: the reserves are already known by the time this runs.
const v2Out = (amountIn, reserveIn, reserveOut, fee) => {
  const eff = amountIn * (1 - fee);
  return (reserveOut * eff) / (reserveIn + eff);
};

const out0 = (h) => (h && h.length >= 66 ? Number(BigInt('0x' + h.slice(2, 66))) : null);

export async function swapRoute(input, opts = {}) {
  // Lowercased at the door, for the reason spelled out in tier-scan.js.
  const address = String(input || '').toLowerCase();
  const usd = Number(opts.usd) > 0 ? Number(opts.usd) : 250;
  // WBNB IS BNB, WRAPPED (C24, A-Z 24.11.: 'pay 0.452 BNB -> 0.452 WBNB' through a V3 pool, a fee and an impact for
  // nothing). Asked directly, the answer is the wrap; the preflight (codeChecked) still reads WBNB as any token
  if (!opts.codeChecked && address === WBNB.toLowerCase())
    throw new RouteError('WBNB is wrapped BNB: no swap needed.',
      'Wrap and unwrap 1:1 on the WBNB contract 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c itself: deposit() with the BNB as value, withdraw(amount) to get BNB back. No pool, no fee, only gas.', 'is_wbnb');

  // A wallet is said to be one (2026-10-09), asked beside classify() so it costs
  // no time. The preflight has asked already (its scan) and skips it: one
  // outbound call less against the fifty a request may make.
  let what, code = null;
  try {
    [what, code] = await Promise.all([classify(address),
      opts.codeChecked ? null : rpc('eth_getCode', [address, 'latest']).catch(() => null)]);
  }
  catch {
    throw new RouteError('The chain did not answer.',
      'The public BSC node refused or timed out. Nothing is cached here, so a retry in a few seconds usually works.');
  }
  // the zero and the burn address are no wallet anybody holds (C21, A-Z 24.11.: 0x000…000 was called 'a wallet')
  if (/^0x0{40}$/.test(address) || /^0x0{36}dead$/.test(address))
    throw new RouteError('That is the ' + (/dead$/.test(address) ? 'burn address (0x…dEaD)' : 'zero address') + ', not a token.',
      'Tokens are sent there to be burned or minted from; nothing trades at it. Paste the token’s contract address (or its pool, or a link containing one).', 'is_null_address');
  // a CAS20 address (BEP-702) with no code is a token address nobody has created yet, not a wallet (4.12.)
  if (code === '0x' && isCas20(address))
    throw new RouteError('No CAS20 token has been created at that address yet.',
      'It lies in the reserved CAS20 token space of BEP-702 (0xCA52…), but the factory has not created a token there, so there is nothing to route through.', 'cas20_not_created');
  if (code === '0x')
    throw new RouteError('That address is a wallet, not a token.',
      'There is no contract code at it on BNB Smart Chain, so there is nothing to route through. Paste the token’s contract address (or its pool, or a link containing one).', 'is_wallet');
  if (what.kind !== 'token' && what.kind !== 'v2pair' && what.kind !== 'v3pool') {
    throw new RouteError('That address is not a token or a pool.', 'Nothing to route through.', 'not_a_token');
  }

  const base = await rpcBatch([call(BNB_PAIR, S.reserves), call(BNB_PAIR, S.token0)]);
  const br = res2(base[0]);
  const bnbUsd = br ? (addrAt(base[1]) === WBNB ? br[1] / br[0] : br[0] / br[1]) : 0;
  if (!(bnbUsd > 0)) throw new RouteError('Could not price BNB.', 'The reference pool read back empty.');

  // A pasted pool fixes both sides of the pair (the tool's description says
  // so, and the tier tool does it): until 2026-09-18 only the token was taken
  // from it, so the CAKE/USDT pool was answered with five CAKE/BNB routes and
  // the pasted pool was not among them.
  let token = address, pinnedQuote = null;
  if (what.kind === 'v2pair' || what.kind === 'v3pool') {
    const [a, b] = [what.token0, what.token1];
    const qa = QUOTES.find(([x]) => x === a), qb = QUOTES.find(([x]) => x === b);
    token = qa && !qb ? b : qb && !qa ? a : a;
    pinnedQuote = token === a ? b : a;
  }

  const meta = await rpcBatch([call(token, S.decimals), call(token, S.symbol)]);
  const dec = decOf(meta[0]);
  const sym = decStr(meta[1]).slice(0, 12) || null;

  const cands = await discover(token, dec, bnbUsd);
  // STILL ON ITS LAUNCH CURVE (A-Z 1 Dec: a four.meme token on its curve got a plain no_pool): there is no pool yet, and
  // the curve is where it trades; the preflight measures it there
  if (!cands.length) { const cv = await curveInfo(token).catch(() => null);
    if (cv) throw new RouteError('This token is still on its four.meme launch curve: it has no PancakeSwap pool yet, so there is no route.',
      'It trades on the curve until it fills; bsc_token_preflight (or /api/preflight) measures buying and selling there.', 'on_launch_curve'); }
  if (!cands.length)
    throw new RouteError('No pool found for that address.',
      'Every fee tier against BNB, USDT, BUSD, USDC and USD1 was asked directly, and none of them has a pool.', 'no_pool');

  const quote = pinnedQuote && cands.some((c) => c.quote === pinnedQuote) ? pinnedQuote : cands[0].quote;
  const known = QUOTES.find(([x]) => x === quote);
  const quoteSym = known ? known[1] : (await priceToken(quote, bnbUsd)).sym;
  const quoteUsd = known ? (known[2] ? 1 : bnbUsd) : (await priceToken(quote, bnbUsd)).usd;

  // Only routes against the one quote the pair is deepest in, and only
  // PancakeSwap. Comparing a PancakeSwap pool against a Biswap one would answer
  // "where is this cheapest on the chain", which is a fair question and not
  // this one — and mixing the two under one heading is how the previous build
  // of the tier tool was wrong about most of its rows.
  const routes = cands.filter((c) => c.quote === quote
    && (c.kind === 'v3' || c.venue === 'PancakeSwap V2'));
  if (!routes.length)
    throw new RouteError('No PancakeSwap route against this pair\'s deepest quote.',
      'It trades elsewhere. Naming another venue here would answer a different question from the one asked.');

  const amountIn = usd / quoteUsd;
  const amountInRaw = BigInt(Math.floor(amountIn * 1e18));

  // Every V3 tier asked for a real quote at the real size, in one batch. The
  // quoter walks the ticks, so what comes back is the fill including every
  // crossing — an estimate of the trade would be a different number.
  const v3 = routes.filter((r) => r.kind === 'v3');
  const v3Quotes = v3.length
    ? await rpcBatch(v3.map((r) => call(QUOTER, quoteCall(quote, token, amountInRaw, r.feeRaw))))
    : [];

  const legs = [];
  routes.forEach((r) => {
    if (r.kind === 'v3') {
      const i = v3.indexOf(r);
      const got = out0(v3Quotes[i]);
      legs.push({
        route: `V3 ${(r.fee * 100).toFixed(2)}%`, kind: 'v3', pool: r.pair, feeRaw: r.feeRaw,
        out: got == null ? null : got / 10 ** dec,
        quoted: got != null,
      });
    } else {
      // The V2 leg needs no quoter: the pool is two reserves and a fee, and the
      // arithmetic is exact rather than approximate.
      const got = v2Out(amountIn, r.q, r.tok, V2_FEE);
      legs.push({ route: 'V2 0.25%', kind: 'v2', pool: r.pair, out: got, quoted: got > 0, reserves: { quote: r.q, token: r.tok } });
    }
  });

  const quotable = legs.filter((l) => l.quoted && l.out > 0).sort((a, b) => b.out - a.out);
  if (!quotable.length)
    throw new RouteError('No route quoted at this size.',
      `Every PancakeSwap pool for ${sym || 'this token'} against ${quoteSym} refused or returned nothing for $${usd}. That is a statement about this size, not about the token: try a smaller one.`);

  const best = quotable[0];

  // THE TRANSFER TAX FIRST, because the round trip is wrong without it.
  //
  // Measured from trades that executed rather than read off a label, and it has
  // to come before the round trip rather than after: the tax is taken OUTSIDE
  // the pool, so no quoter can see it. The first version of this quoted both
  // legs and reported that $BOBAI — a token with a published 3% tax — returns
  // 98.6% of a round trip. Every digit was correct about the pools and the
  // sentence it formed was false.
  //
  // token0/token1 order is asked of the winning pool rather than assumed. The
  // first version passed null for it and measureTax answered "no readable
  // transfers" on a pair that trades every block — an argument mistake that
  // arrives looking exactly like a quiet token.
  const zero = await rpcBatch([call(best.pool, S.token0)]);
  let tax = await measureTax(token, best.pool, addrAt(zero[0]) === token, best.kind)
    .catch(() => ({ ok: false, reason: 'not measurable' }));
  // A QUIET HOUR IS NOT AN UNTAXED TOKEN, AND IT NEED NOT BE AN UNKNOWN ONE
  // (2026-09-18). With no trade in the window this answered "not measurable"
  // — for $BOBAI most hours of the day — and put the round trip at 97.9% with
  // 158 bps of slippage, while the pool scan, asked the same minute, simulated
  // 3%/3% at this block. The same simulation fills the side no executed trade
  // could: a test balance sold and bought from a fresh address, reading what
  // arrived. A measured side always wins over a simulated one.
  let taxSource = 'measured from executed trades on-chain';
  // EACH SIDE ITS OWN SOURCE (2026-10-09): one combined sentence ("one side measured…, the other simulated") went to
  // both sides, so an agent could not tell which side was which.
  let buySrc = tax.ok && tax.buy != null ? 'measured from executed trades on-chain' : null;
  let sellSrc = tax.ok && tax.sell != null ? 'measured from executed trades on-chain' : null;
  if (!tax.ok || tax.buy == null || tax.sell == null) {
    const sim = await simulateRoundTrip(token, best.pool, addrAt(zero[0]) === token, best.kind).catch(() => null);
    // Only a simulation that went through THIS pool speaks for it (see
    // simulateRoundTrip): a side pair's 0% is not this route's tax.
    const here = sim && sim.ok && sim.through_scanned_pool !== false;
    const sb = here && sim.tax && sim.tax.buy_pct != null ? sim.tax.buy_pct / 100 : null;
    const ss = here && sim.tax && sim.tax.sell_pct != null ? sim.tax.sell_pct / 100 : null;
    if (sb != null || ss != null) {
      const hadTrades = tax.ok;
      tax = { ...tax, ok: true, buy: hadTrades && tax.buy != null ? tax.buy : sb, sell: hadTrades && tax.sell != null ? tax.sell : ss };
      if (!buySrc && sb != null) buySrc = 'simulated on-chain at this block from a fresh address';
      if (!sellSrc && ss != null) sellSrc = 'simulated on-chain at this block from a fresh address';
      taxSource = hadTrades
        ? 'one side measured from executed trades, the other simulated on-chain at this block from a fresh address'
        : 'simulated on-chain at this block: a test balance sold and bought from a fresh address, reading what arrived (no trade could be read in the window)';
    }
  }
  const taxBuy = tax.ok && tax.buy != null ? tax.buy : 0;
  const taxSell = tax.ok && tax.sell != null ? tax.sell : 0;

  // THE ROUND TRIP. Buy at this size, then sell the proceeds straight back on
  // the same route. Both legs are quoted by the venue, and the amounts carried
  // between them are the ones that would really arrive: the tax comes off what
  // the buy delivers, and again off what the sell hands to the pool.
  //
  // BOTH LEGS AT ONE BLOCK (2026-09-21). The buy was quoted before the tax was
  // measured and the sell after it — seconds apart, on a pool that moves every
  // block. AKE at 0.01%, five calls in a row: a $10 trip "keeping" 99.45%, a
  // $2,600 one 100.15% (a round trip cannot return more than went in), and the
  // slippage figure, which is derived from it, swinging from 58 to 95 bps. A
  // V2 leg never had this — both its legs are arithmetic on one read of the
  // reserves. For a V3 leg the head block is taken once, the winning buy is
  // quoted AGAIN at that block and the sell at the same one. If the node will
  // not answer at a named block, it falls back to what it did before.
  let tag = 'latest';
  if (best.kind === 'v3') {
    try {
      const head = await rpc('eth_blockNumber', []);
      const again = out0((await rpcBatch([call(QUOTER, quoteCall(quote, token, amountInRaw, best.feeRaw))], undefined, head))[0]);
      if (again != null && again > 0) { tag = head; best.out = again / 10 ** dec; }
    } catch { /* the quotes below run at 'latest', as before */ }
  }
  const received = best.out * (1 - taxBuy);
  const reachesPool = received * (1 - taxSell);
  let backOut = null;
  if (best.kind === 'v3') {
    const r = await rpcBatch([call(QUOTER, quoteCall(token, quote, BigInt(Math.floor(reachesPool * 10 ** dec)), best.feeRaw))], undefined, tag);
    const g = out0(r[0]);
    backOut = g == null ? null : g / 1e18;
  } else {
    const leg = legs.find((l) => l.kind === 'v2');
    backOut = v2Out(reachesPool, leg.reserves.token, leg.reserves.quote, V2_FEE);
  }
  const roundTripPct = backOut == null ? null : (backOut / amountIn - 1) * 100;

  // The same trip through the pools alone, so the tax's share of the loss is
  // visible as its own cost rather than blamed on depth.
  let poolOnly = null;
  if (taxBuy === 0 && taxSell === 0) {
    poolOnly = backOut;
  } else if (best.kind === 'v2') {
    const leg = legs.find((l) => l.kind === 'v2');
    poolOnly = v2Out(best.out, leg.reserves.token, leg.reserves.quote, V2_FEE);
  } else {
    const r = await rpcBatch([call(QUOTER, quoteCall(token, quote, BigInt(Math.floor(best.out * 10 ** dec)), best.feeRaw))], undefined, tag);
    const g = out0(r[0]);
    poolOnly = g == null ? null : g / 1e18;
  }

  // What slippage this trade actually needs. Two pool fees plus both sides of
  // the tax plus the price the trade itself moves, with headroom. A
  // fee-on-transfer token gets the floor this project already uses, because
  // routers compare the pre-tax quote against the post-tax delivery and a
  // "correct" tolerance rejects the trade every time.
  // FROM THE MEASURED TAX (2026-10-10, operator: "make the slippage from the
  // measured tax"): a flat 1500 for every taxed token reverted a 20% tax and
  // left a 1% tax wide open to sandwiches. Each side now needs its own measured
  // tax, the price this size moves through the pools (half the pools-only round
  // trip), 0.5% for the pool fee and drift, and 200 bps of buffer for a token
  // that sells its own collected tax inside the transfer. A side whose tax
  // could not be measured keeps the 1500 floor.
  const fot = taxBuy > 0.001 || taxSell > 0.001;
  // THE QUOTE ALREADY MOVED THE PRICE (2026-10-29, on chain with eth_call: a $BOBAI buy of $50 to $5,000 and a sell of
  // $50 to $500 go through at exactly 3% and revert at 2.9%; a $2,000 sell passes even at 2.9%): the minimum out is taken from the
  // router's quote, which carries the pool fee and the price this size moves, so only the tax is outside it. Adding the
  // impact again told 10% for a $2,000 trade of a 3% token — room a sandwich takes. Each side: its measured tax, 1%
  // for the price moving before the block (a taxed token trades in thin pools), and the 200 bps buffer for a token that sells its own tax inside the transfer.
  const sideBps = (t) => t == null ? 1500 : Math.ceil((t * 100 + 1) * 100) + 200;
  const mBuy = tax.ok ? tax.buy ?? null : null, mSell = tax.ok ? tax.sell ?? null : null; // null = not measured, never 0
  const slipBuy = fot ? sideBps(mBuy) : null, slipSell = fot ? sideBps(mSell) : null;
  // NO TAX: ONLY THE DRIFT (2026-10-27, a stranger reading /pancakeswap: "0.56% for a trade that moves the price 0.005%
  // invites a sandwich"). The minimum out a router checks is taken from a quote, and that quote already carries the
  // pool fee and the price this size moves — adding them again only widened the room a sandwich can take. What the
  // tolerance has to cover is the price moving between the quote and the block: 50 bps, the usual default. A taxed
  // token is different (the router compares a pre-tax quote with a post-tax delivery) and keeps its sizing above.
  const slippageBps = fot
    ? Math.max(slipBuy, slipSell)
    : 50;

  const refusals = [];
  if (backOut == null)
    refusals.push('The sell side could not be quoted at all on the best route. A buy that quotes and a sell that does not is the exact shape this check exists to catch — do not trade this automatically.');
  if (roundTripPct != null && roundTripPct < -50)
    refusals.push(`An immediate round trip returns ${(100 + roundTripPct).toFixed(1)}% of what went in. Whatever the cause, it is not a cost anybody would accept knowingly.`);

  return {
    // The live name (2026-10-05): the tool was renamed to pancakeswap_best_route
    // so a router that refuses mutating verbs can reach it (_worker.js); the
    // answer still carried the old name a caller cannot call.
    tool: 'pancakeswap_best_route',
    // Which block the figures are for, and when (2026-10-09): the head the V3
    // legs were quoted at, else the head the tax was read at — as the preflight.
    block: tag !== 'latest' ? parseInt(tag, 16) : (tax.block ?? null), measured_at: new Date().toISOString(),
    token: { address: token, symbol: sym, decimals: dec },
    quote: { address: quote, symbol: quoteSym },
    size_usd: usd,
    // What that size is in the quote token, and the exact raw amount the
    // quoter was asked about. Without it nobody can put the same question to
    // a second venue: a cross-check that re-derives the input from its own
    // price feed is comparing two questions, not two answers.
    you_pay: { amount: +amountIn.toFixed(8), symbol: quoteSym, raw: amountInRaw.toString() },
    routes: legs.map((l) => ({
      route: l.route, pool: l.pool,
      quoted: l.quoted,
      out_tokens: l.out == null ? null : +l.out.toFixed(8),
      // How much worse than the best route, at this size. The number an agent
      // is choosing between, rather than the depth every interface shows.
      worse_than_best_pct: l.out > 0 && best.out > 0 ? +(((best.out / l.out) - 1) * 100).toFixed(4) : null,
    })),
    best_route: best.route,
    best_route_pool: best.pool,
    // Named explicitly, because "the deepest pool" is what every other source
    // would have told you and it is regularly not this one.
    best_route_is_the_deepest_pool: best.pool === cands[0].pair,
    you_would_receive: +best.out.toFixed(8),
    // the router's quote knows no transfer tax: what lands in the wallet (2026-11-01). null = tax not measured, never 0
    you_would_receive_after_tax: mBuy == null ? null : +(best.out * (1 - mBuy)).toFixed(8),
    round_trip: {
      sell_back_immediately: backOut == null ? null : +backOut.toFixed(8),
      // THE figure: what actually comes back, transfer tax included.
      you_keep_pct: roundTripPct == null ? null : +(100 + roundTripPct).toFixed(2),
      you_keep_pct_pools_only: poolOnly == null ? null : +((poolOnly / amountIn) * 100).toFixed(2),
      note: 'Buy at this size, sell the proceeds straight back on the same route. Both legs quoted by the venue; the transfer tax (measured, or simulated when the pool did not trade: transfer_tax.source says which) is applied to the amounts carried between them, because it is taken outside the pool where no quoter can see it. Two pool fees and the price your own trade moves are in it too, so a healthy untaxed pair does not return 100% either.',
    },
    transfer_tax: tax.ok
      ? { buy_pct: tax.buy == null ? null : +(tax.buy * 100).toFixed(2),
          sell_pct: tax.sell == null ? null : +(tax.sell * 100).toFixed(2),
          source: taxSource, buy_source: tax.buy == null ? null : buySrc, sell_source: tax.sell == null ? null : sellSrc }
      : { buy_pct: null, sell_pct: null, source: `not measurable (${tax.reason || 'no readable trades'})` },
    slippage_bps_needed: slippageBps,
    ...(fot ? { slippage_bps_needed_buy: slipBuy, slippage_bps_needed_sell: slipSell } : {}),
    slippage_note: fot
      ? `This token takes a cut on transfer, so a router compares its pre-tax quote against a post-tax delivery: the tolerance must cover that side's measured tax (the quote already carries the pool fee and the price this size moves), 100 bps for the price moving before your transaction lands and a 200 bps buffer for a token that sells its own tax inside the transfer — buy ${slipBuy} bps, sell ${slipSell} bps. Under the tax it reverts; the tolerance is not the loss, the tax is taken either way.${mBuy == null || mSell == null ? ' A side whose tax could not be measured is held at 1500 bps.' : ''}`
      : (!tax.ok
        // A quiet hour is not a clean token. The figure above is right for the
        // pools; it is wrong for a taxed token, and this hour cannot tell the
        // two apart. An agent that took 120 bps into a 3% tax would revert.
        ? 'For the pools alone: the quote already includes the pool fee and the price this size moves, so the tolerance only covers the price moving before your transaction lands. No transfer tax could be measured from recent trades in this window, so if this token takes a cut, anything under about 1500 bps reverts; the figure above cannot see that.'
        : 'The quote already includes the pool fee and the price this size moves, so the tolerance only has to cover the price moving before your transaction lands: 50 bps is the usual default. On a deep pool a tighter one (10-30 bps) leaves less room to a sandwich, at the risk of a revert when the price moves first. A wider one costs nothing on a fair fill but is room someone else can take.'),
    refuse_to_trade: refusals,
    // A tax measured on one side only makes the round trip OPTIMISTIC, and the
    // reader has to be told which way the error runs. Silence here would be the
    // same mistake as leaving the tax out entirely, one notch quieter.
    round_trip_caveat: tax.ok && (tax.buy == null || tax.sell == null)
      ? `Only the ${tax.buy == null ? 'sell' : 'buy'} side of the transfer tax could be measured in this window, so the round trip above is better than the real one by whatever the other side charges.`
      : (!tax.ok
        ? 'No transfer tax could be measured from recent trades, so the round trip is the pools alone. If this token takes a cut, the real figure is lower than the one above.'
        : null),
    cannot_see: [
      'An owner who has not acted yet, a proxy that has not been upgraded yet, or a blacklist you are not on today. This is the round trip as it stands right now.',
      'Anything off-chain: the team, the socials, the deployer\'s history.',
      'Routes outside PancakeSwap. The same token often trades on Uniswap V2 and Biswap, and comparing across venues is a fair question this deliberately does not answer.',
    ],
  };
}
