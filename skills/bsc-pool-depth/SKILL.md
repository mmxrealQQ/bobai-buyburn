---
name: bsc-pool-depth
description: Measure what a trade on BNB Smart Chain actually costs before placing it — real pool depth, price impact per trade size, and the transfer tax read off executed trades, not a label. A honeypot / rug-pull pre-trade check (measured, not a certificate) answers at your size: what stops the trade (the sell does not go through, nothing quotes), what to weigh, entry, exit, tax and depth. Also compares the PancakeSwap fee tiers a pair lives in (V2 0.25%, V3 0.01/0.05/0.25/1.00%) by the fees each pool actually paid per dollar of capital in it, and per dollar standing within 2% of the price. And it replays candidate V3 price ranges against real swaps. Any BEP-20 token or pool. Use when asked whether a token is a honeypot, whether it is liquid enough to trade, whether it can be sold again, what slippage to expect, how big a position a pool can absorb, why a swap quote looks worse than the headline price, which fee tier and which price range to provide liquidity in, or which PancakeSwap route a swap should take.
version: 1.7.0
license: MIT
metadata:
  author: brainonbnb
  homepage: https://brainonbnb.com/scanner
---

# BSC Pool Depth

Answers one question for any token on BNB Smart Chain: **what would this trade actually cost me?**

Not the headline price. Not the router's slippage estimate. The whole cost — swap
fee, price impact at the size you are trading, and the token's transfer tax —
measured against the pool as it stands right now.

## Why this exists

A swap quote flatters the trade. A token can show a healthy market cap and a
tidy chart while its pool holds $17,000, where a $1,000 buy costs 8.5% before
anyone has done anything wrong. Nothing on a price chart shows that. This does.

Two things here are measured rather than assumed, and both matter:

**The transfer tax comes from executed trades, not from a reputation service.**
A token security API once reported 4.45% sell tax for a token whose last four
on-chain sells were charged exactly 3.000%. This reads the pool's own swap logs
and the token's Transfer events in the same transaction; the gap between what
the pool sent and what the wallet received is what was actually charged. When
too few recent trades exist to measure, the result says so — `measured: false`,
with the label attributed to its source. Never silently.

**Every venue's swap fee was derived on-chain, not read off a docs page.** For
each router, `factory()` was confirmed and `getAmountsOut` solved against live
reserves. A venue whose fee has not been verified is not scanned and not
guessed at, because applying PancakeSwap's 0.25% to a Uniswap pool understates
the cost by 0.05 points with nothing to say so.

## Before a trade: one answer at your size

```bash
node scripts/preflight.mjs <token-or-pool-address> --usd 250
```

What an automated trade asks before it signs is always the same: can I get in
and out again, and what does the trip cost. This runs the pool scan and the
route check below and returns the part a decision is made on — one short
answer instead of two long ones to join:

| Field | What it tells you |
|---|---|
| `stop[]` | Facts that end the trade: `not_sellable` (a test sell from a fresh address did not go through), `not_buyable`, `not_quotable`, `sell_not_quotable`, and the route's own refusal as `round_trip`. Empty is not a verdict — read `caution[]` |
| `caution[]` | Facts to weigh, each with its figure and the line it was measured against in the sentence, so you can disagree with the line: a tax of 10% or more on one side, a tax the owner can change, a tax nobody could establish, a size above the 1% depth, a deeper pool elsewhere, LP that can be withdrawn from a thin pool, contract flags, unverified source, a sell simulation that did not run |
| `entry` | The PancakeSwap route that returns the most at this size, what you would receive, and `slippage_bps_needed` |
| `exit` | `sellable`, and the round trip: `round_trip_keep_pct`, its cost, and how much of that cost is the pools alone rather than the tax |
| `gate` | The verdict in one word to branch on: `stop` (stop[] is not empty), `weigh` (only caution[] is), `no_known_stop` (neither — what this read found, not a promise). Each stop/caution item with a figure also carries it as `value`, `line` and `unit` (`usd`, `pct`, `bps`) |
| `control` | Who controls the contract, from own reads: `owner()` / `getOwner()` and whether that owner is renounced, a plain wallet (`eoa`) or a contract; an EIP-1967 proxy with its implementation and admin; whether the bytecode carries `mint(address,uint256)`. `owner_is_eoa` in caution[] when one wallet owns a token with a tax, a mint function or a proxy |
| `kind` · `block` · `measured_at` | Which answer this is (`pool`, `curve`, `unquotable`) and the block it describes, on every answer |
| `tax` · `depth` · `lp_burned_pct` | The measured figures behind the lines above (`lp_burned_pct` and `lp_custody.burned_pct` are the same number) |
| `cannot_see` | What no read of the chain shows, in every answer |

`--usd` is the size you are about to trade (default 250); every figure is for
that size. A missing figure stays `null`: an unknown tax is never 0, and a
simulation that did not run is "not checked", never "sellable". When the route
check cannot answer — a venue outside PancakeSwap — entry and exit come from
the measured pool's cost ladder, read between its rungs, and `no_route_quote`
says so. A token still on its four.meme curve is answered from the curve.

There is no "safe" in it and no score. Run the two long forms below when you
want every figure behind the short one.

## Usage: the full pool scan

```bash
node scripts/scan.mjs <token-or-pool-address>
```

Accepts a bare address, or any BscScan / DexScreener / PancakeSwap link
containing one. Pass a **token** address to have the deepest verified pool
found for you; pass a **pool** address to ask about that specific pool.

Requires Node.js 18+. No API key, no account, no install — it reads public BSC
RPC endpoints directly, so it costs nothing and rate-limits nobody.

## What comes back

JSON on stdout. The fields that carry the answer:

| Field | What it tells you |
|---|---|
| `tradeCost[]` | Total cost in percent at $100 / 150 / 250 / 500 / 1k / 2.5k, buy and sell separately — tax, fee and impact combined |
| `onePercentDepth` | USD size that moves the price 1% in each direction. The plainest one-number answer to "how deep is this really" |
| `tax.measured` | **Check this.** `true` = read off real trades in the last hour. `false` = read `tax.source`: either *simulated on-chain at this block* (the same trade run from a fresh address — nearly as good) or *labelled by GoPlus, unverified*. `tax.reason` says why no trade could be read (a quiet pool is final; a refused log range means retry) |
| `block`, `measuredAt` | The block the tax window ended at and when the answer was made — every "at this block" in this answer means this one |
| `pool.shareOfLiquidity` | What fraction of the token's liquidity this pool holds. A low number means you are looking at a side pocket |
| `lp.burnedPct` | Share of LP tokens sent to a burn address and therefore unwithdrawable (V2 pools only) |
| `quotable` | `false` when no pool is deep or representative enough to quote honestly — read `reason` |
| `sellability` | Our own sell test: a sell of one part in a thousand of the reserve, simulated on the router from a fresh address at this block. `sellable:false` carries the router's own reason; `buyable` and `tax.{buy_pct,sell_pct}` are a second, independent tax reading. On a PancakeSwap V3 pool the sell is simulated through the V3 router on that pool's fee tier, and the buy side is not simulated (`buyable: null`); `ok:false` means not checked, never "safe". `pair` and `path` name what it really traded through: the pool that was read where the router can (a pair against USDT is sold token → USDT → BNB); `through_scanned_pool:false` means it had to use the token's side pair against BNB — a fact about that pair, "not checked" for the pool above |
| `deeperPoolElsewhere` | Present when a bigger pool for the same token exists than the one read: its pair and liquidity in USD. Decision-relevant: the figures above describe the pool that was read |
| `tax.simulated` | The tax as a simulated trade at this block measured it, returned beside `tax.measured` as an independent cross-check |
| `contract.properties` · `contract.notChecked` | The contract flags the page shows as chips, three-state (`true` / `false` / `null` = GoPlus returned no value, which is not "no"), with the unchecked ones named. `slippage_modifiable` is the one to read next to a measured tax: it says the rate can be raised later |
| `curve` | Present when the token is still raising on four.meme and has no pool yet: `raised`/`maxRaising`/`progressPct`, `priceUsd`, the platform `feePct`, and `tradeCost[]` quoted by four.meme's own contract for the same sizes as a pool ladder. `quotable` stays `false` because there is no pool |
| `secondRead` | A second witness for the answer above. The scan reads from nodes other companies run; the token's supply, this pool and the pool that prices BNB are asked once more at ONE block of BNB Chain's own node (`bsc-dataseed.bnbchain.org`) and of the scan's node, and compared word for word. `state` is `same`, `differ` (scan again before relying on the figures; `differ[]` names what did not match) or `unread` (one of the two did not answer at that block: no second witness this time, the answer stands as read). `block`, `bnbChainNode` and `scanNode` say where. Two to five extra reads; `--no-second-read` leaves it out |

## Reading the result

**A token still on its four.meme launch curve has no pool, by design.** It comes
back `quotable: false` with a `curve` object instead: how much of the raise is
done, the price, what a buy and a sell of each size would cost through four.meme's
contract (fee included), and where the money sits (in that contract until the
raise completes). A `tradeCost[]` row with `note` "more than the curve has left to
sell" is a size the curve cannot fill — report it as such, not as cheap.

**`quotable: false` is an answer, not a failure.** It means no pool held enough
of this token's liquidity to describe its market. Quoting a ladder off a $338
side pool for a token with $2M in depth elsewhere would produce a confident,
wrong number — so it produces none.

**`tax.measured: false` weakens everything downstream.** The cost figures still
compute, but on an unverified tax rate. Say so when reporting them.

**Cost is not a verdict.** A 3% tax is a design choice on some tokens and a trap
on others; this tool reports the number, not a judgement about the project. Do
not translate a high cost into "scam", or a low one into "safe".

**Depth changes block to block.** A scan describes the pool at the moment it
ran. For anything time-sensitive, re-run rather than reuse.

## The other question: which fee tier to provide liquidity in

```bash
node scripts/tiers.mjs <token-or-pool-address>
```

A pair on PancakeSwap does not live in one pool. It lives in up to five at
once — V2 at 0.25%, and V3 at 0.01%, 0.05%, 0.25% and 1.00% — sharing a price
and competing for the same flow. Every source an LP can consult ranks those
pools by the money already parked in them, which is the one number that does not
answer the question.

This measures each tier over a live window and returns
`fees_per_1000_usd_parked`: the swap fees that pool actually paid out, divided
by both sides of its capital in dollars. Measured on the busiest pairs on the
chain, the tier holding the most capital was routinely not the one paying best,
and a 1.00% pool held real money on every pair while trading on none of them —
`idle_capital` names those.

Three things to hold on to when reporting it:

**It is a sample, not a rate.** The window is around an hour of chain and
is returned with the answer in `measured_window`. Do not annualise it. An
hour of flow says what happened in that hour.

**Capital is both sides of the pool.** Dividing by one side makes the identical
V3 pool look several times better or worse depending on which token you call the
quote, because concentrated liquidity is not balanced.

**A V3 tier figure has two denominators and they disagree.** `capital_usd` is
what the contract holds, which includes liquidity parked outside the current
price range earning nothing; `working_capital_usd` is the part standing within
2% of the price, read from the pool's own tick book. The first is what a
committed position returns on, the second is what a dollar you have not placed
yet would compete with, and `working_capital_changes_the_answer` says when the
choice of denominator flips which tier wins. Impermanent loss is in neither.

## The third question: which price range

```bash
node scripts/ranges.mjs <token-or-v3-pool-address> --usd 1000
```

Having picked a tier, a V3 provider still has to say between which two prices
the money sits, and that decision moves the result far more than the tier does.
On CAKE/BNB a ±0.5% range collected roughly 400 times what the same money
collects spread across every price.

This does not model and does not forecast. The V3 `Swap` event carries the
liquidity that was active when the trade went through, so a position of the
stated size is walked through the swaps that actually happened: in range or not,
and what share of the liquidity standing there it would have been — with its own
size in the denominator, because arriving is what dilutes it.

Per candidate width it returns the fees collected, `share_of_window_in_range_pct`,
and `times_it_crossed_the_edge`. Two things to hold on to:

**"Held" means in range for the whole window**, not "was never seen leaving".
The position is centred on today's price and replayed backwards, so a narrow
range the price wandered into halfway through has left nothing — and reporting
that as held is a real mistake this made once.

**Impermanent loss is not in it, and it is worst exactly where the fees are
best.** The narrow range that collected the most is also the one that ends
furthest from the composition it started in. Fees are not returns.

## Before a swap: which route, and can you get back out

```bash
node scripts/route.mjs <token-or-pool-address> --usd 250
```

Two questions, both of which an automated swap has to answer before it signs.

**Which route.** The pair lives in up to five PancakeSwap pools. Each is quoted
by the venue for the exact size, and the winner is whichever really returns the
most. The deepest pool is regularly not the cheapest one for the trade being
made — depth is a fact about the pool, cost is a fact about the trade. Every
losing route is returned with how much worse it was.

**And whether you can get out.** The proceeds are sold straight back on the same
route, both legs quoted, with the transfer tax measured from executed trades
applied to the amounts carried between them — the tax is taken outside the pool,
where no quoter can see it. `you_keep_pct` includes it;
`you_keep_pct_pools_only` is the same trip through the pools alone, so the tax
appears as its own cost rather than as bad depth.

`slippage_bps_needed` is what that size really needs. A fee-on-transfer token
gets 1500 bps, because a router compares its pre-tax quote against a post-tax
delivery and anything tighter reverts every time — the tolerance is not the
loss, the tax is taken either way.

It does not use the word "safe" and is not a certificate. It cannot see an owner
who has not acted yet, a proxy that has not been upgraded yet, or a blacklist
you are not on today, and `cannot_see` says so in every answer.

## Private read: the same answers, through the Nym mixnet

Every script above reads public RPC nodes and two indexes. Each of those reads
tells the far side two things together: the address of the machine you run on,
and which token you are looking at right now. `private.mjs` runs the same
script with every read sent through the [Nym](https://nym.com) mixnet, so the
far side sees a mixnet exit and not you.

```bash
npm install @nymproject/mix-fetch@3.1.2      # once; Nym's own package, 45 MB, Node 22+
node scripts/private.mjs scan <token-or-pool-address>
node scripts/private.mjs preflight <token-or-pool-address> --usd 250
node scripts/private.mjs route <token-or-pool-address> --usd 250
```

The script's answer is unchanged, on stdout. What it guarantees:

- **Fail closed.** `fetch` is replaced before the script is loaded. A read goes
  through the tunnel or it does not go. If the package is missing, the tunnel
  does not come up, or the route cannot be proven, the script is not started
  and the exit code is `3`. There is no fallback to a direct request.
- **Proof before the first read.** The same echo is asked directly and through
  the tunnel; the script runs only if the far side saw another address. That
  echo is the one direct request, on purpose (`--echo=<url>` to use your own).
- **A tunnel that dies is replaced.** A read that fails or gets no answer for
  30 s has the tunnel asked for its echo; if that is not answered either,
  another tunnel is brought up, proven, and the read sent again.
- **What went where.** On exit, one line of JSON on stderr: the exit address,
  every host read with its count and median time, and every outbound
  connection the process opened. A connection straight to a host that was read
  through the tunnel is named as a leak and the exit code is `4`.

It is slower, and it says so: a read costs about 0.5 to 2 s instead of
milliseconds, a whole scan one to three minutes. It hides the network address,
not the question: the RPC node still sees which contract is read, it no longer
sees who asks. In Node the tunnel asks Nym's own directory for its gateways
directly while it comes up; that request names no token and is listed in the
report.

## What this does not do

It does not place trades, hold keys, or sign anything — it only reads. It runs
one simulated sell (`sellability`) but does not audit contract logic, ownership
traps or hidden switches; pair it with a dedicated security scanner for that.
It covers BNB Smart Chain only.

## Where the numbers come from

Public BSC RPC endpoints (`eth_call`, `eth_getLogs`), a pool of them ordered by
measured latency so one node dropping a request does not become a claim about
someone's token. Pool discovery cross-checks a DEX index so that small venues
are not missed. Contract properties that no `eth_call` reveals — proxy,
mintable, open source — come from GoPlus, always attributed, never allowed to
override a measured figure.

The same chain layer runs the browser version at
[brainonbnb.com/scanner](https://brainonbnb.com/scanner), which is where this
code comes from. That site also exposes an MCP server and plain REST endpoints
for agents that would rather call an API than run a script.

---

Measurement, not financial advice. Verify anything that matters before acting on it.
