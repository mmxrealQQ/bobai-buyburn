# scripts/

Every script here is plan-by-default: run bare, it reads and prints; it moves
money or writes on-chain only with `--confirm`. Every checker has `--self-test`
where a wrong checker would be indistinguishable from a passing one. Nothing in
this folder is a cron; the crons are the `worker-*` folders.

## Is everything running?
| script | answers |
|---|---|
| `health.mjs` | are all systems alive (bots, agents, site, gas, the two daily Telegram posts) — one command; the checks live in `lib/health-checks.mjs` because `worker-health/` runs the same body every day at 09:10 UTC and reports to the operator on Telegram |
| `self-tests.mjs` | every script's own `--self-test`, one after the other, in a minute — the list is discovered from the code, so a new checker is in it the day it is written; `--browser` adds the ones that drive Chrome over the live site. Written 2026-09-20, when one self-test was found to have thrown for weeks and another to pin a fact about the chain that had stopped being true: a self-test nobody runs is a promise nobody keeps. Run it after touching anything in this folder |
| `brainscreener-regressions.cjs` | brainScreener's scoring, 25 pins from the two reviews of 2026-09-20 (EAT-26 subscales and grading, PHQ-9 item 9 and the crisis box, IQ percentile and answer positions, WHODAS "Not applicable", the childhood scale's threshold of 36, and that no page, result text or llms.txt lists the WURS-K as an instrument used — the childhood scale is based on it); offline, part of `self-tests.mjs`. Run it after any change under `dashboard/brainscreener/assets/js/` |
| `preflight-regressions.mjs` | what `bsc_token_preflight` (`dashboard/preflight.js`, 2026-09-20) makes of a pool scan and a route answer: a sell that does not go through stops, a simulation that did not run is "not checked" and never "sellable", an unknown tax stays null and never 0, the lines for a high tax / a thin unburned LP / a size above the 1% depth, the cost ladder read between its rungs when no route answers, the four.meme curve, no "safe" and no score. 15 pins, offline; part of `self-tests.mjs`. Run it after any change to `preflight.js` or to the fields of the scan or the route it reads |
| `registry-regressions.mjs` | the /registry category section as `erc8004-publish.mjs` builds it (2026-10-09): three quote answers (Quotes / Answers… / Did not answer, red ones a muted "Try anyway") in that order, the loose-word category rule in `worker-agent/categories.js` (fixtures; /find uses the same call), one "Best evidence" line per category, only proven cards and ours open with the rest folded, the hero's "of the N scanned <date>", "last delivery" on the hire chip. 12 pins, offline; `<file.html>` checks another build, `--categories <file>` another classifier — an older one must FAIL. Part of `self-tests.mjs`. Run it after regenerating the page |
| `rug-watch-regressions.mjs` | the free rug watch (`worker-agent/rug-watch.js`, 2026-10-09): every alert rule fires and stays quiet under its line, the 6 h repeat rule, a failed read is no alert until the 4th in a row, the holder proof (EIP-191 over the exact message; wrong wallet / stale / altered refused — throwaway keys in memory only), the tier limits (1 free per caller, 25 per holder wallet, 50 free and 200 in all), the callback URL check, the HMAC header, the status never showing the secret — then through the real worker's routes and cron, and the MCP tool `bsc_rug_watch` on the site. 95 pins, offline; part of `self-tests.mjs`. Run it after any change to `rug-watch.js`, its routes, or the preflight fields it reads |
| `stats-detail-regressions.mjs` | the "what was asked for" counters behind `agent.brainonbnb.com/stats/detail` (2026-09-20): what `dashboard/_worker.js` posts to `/hit` for an MCP method and tool, a page of ours against a caller from outside, a crawler inventing routes and tool names (a path we do not serve is `rest:unknown`, whatever referer it carries) — and on the agent worker one KV key per isolate and day, names cleaned and capped, the smoke test left out, nothing of it in `count:*` (the public totals of `/stats`), the pool-scan and scan-pass names written to KV at once (2026-10-19). 28 pins, offline, runs the real worker code; part of `self-tests.mjs`. Run it after any change to the counting in either worker |
| `smoke-health-worker.mjs` | the morning health worker's two decisions: red is asked twice before it is reported, and the message (one line green, failing checks by name red), 9 pins both ways |
| `smoke-whale.mjs` | the whale tracker's quiet floor ($5), retire rule (empty 7 daily snapshots) and one-screen recap, and the cron run dry at 06:05 (no gate may log an out-of-scope name), 29 pins both ways; `--render` shows the recap and the small-wallet line from the live KV |
| `buy-fold-check.mjs` | one transaction is one buy: the buy alert (worker-tg-bot) and the Buy Drops minter (worker-nft-mint) fold a pair's Swap logs per transaction before sizing a buy — pinned with the split order of 2026-09-18 ($366 read as $184), the two copies compared letter for letter, 10 pins, offline |
| `giggle-pot-check.mjs` | the Giggle pot table's running sum: the newest send stands first and carries the whole pot, the first send carries itself alone — lifted from `dashboard/app.js` and run against a stand-in page; the function as it was until 2026-09-19 (summed down the table as shown) must fail; 9 pins, offline |
| `tax-phase-check.mjs` | the tax split in three places says one thing: the page's schedule (app.js), the split `bobai_tokenomics` answers with as data (`current_phase`, dashboard/_worker.js) and the bot's dates — windows, percentages, the 3% sum, the hand-over minute; 8 pins, offline |
| `pool-scan-infinity-check.mjs` | a token whose market is a PancakeSwap Infinity CL pool is measured there (2026-10-19): offline, the id derived from GWEI/USDT's key is its pool id; live, GWEI, DNA, KII, AEON (none of the last three in any index) and COLLECT (native BNB) are quotable on their Infinity pool with pool id, quoter and hook named, a full cost ladder, the 1% depth each way and a price within 10% of DexScreener's; CAKE and BOBAI keep their V2 pools. 33 checks. Run it after any change to scanner-chain.js or scanner-scan.js |
| `x402-schema-check.mjs` | every 402 we send passes the x402 schema (2026-10-25, Marque's "bad_schema"): asks all 15 paid doors (6 answers GET+POST, watch, scan pass, tip) for their terms and checks each accepts[] entry for the fields v2 and v1 require (maxTimeoutSeconds, mimeType …); read only, nothing paid. Run it after any change to a 402 |
| `payrefused-check.mjs` | a payment that did not buy is kept with its reason (2026-10-25): sends one unverifiable x402 payment to an answer, then GET /buys/refused must hold it with product, status, reason, user agent and proof shape, never the proof; 6 pins, live. Run it after any change to the paid routes |
| `payment-payer-check.mjs` | who paid (2026-10-19): the payer of a payment is the sender of the transfer into the income wallet, not of the transaction — an EIP-3009 payment is sent by our provider wallet 0x7380, and /buys filed Mandate's paid calls as our own tests; a made-up receipt offline and Mandate's real payment of 19.10. on chain; 7 pins, read only. Run it after any change to verifyPayment |
| `payment-ledger-check.mjs` | one payment buys one answer: the x402 sale's ledger (worker-agent/ledger.js: claimed -> delivered or credit, owner nonce, read-back) run through the race that made one payment worth any number of answers; which service a sentence asks for and what it cannot start without (asked before the money is taken); and a scan of every source file for control bytes — a word boundary typed through a shell that ate its backslash is a backspace, found in five places on 2026-09-18; 16 pins, offline |
| `lp-fork-test.mjs` | the DeFi agent's money paths RUN on a local fork of BNB Chain (anvil, `~/.foundry/bin`; needs the archive RPC in `BSC_RPC_KEYED_URL_2`): the wallet is impersonated — no key is read, nothing leaves 127.0.0.1 — a whale moves the pool's price and the same execute functions the worker runs go against PancakeSwap's real contracts and the agent's real positions: re-set upward with the merge, re-set downward with the profit share sold out of the CAKE fees, growing a reserve the price is in, finishing a re-set whose mint failed beside the reserve, the collect that takes the reserve range's fees along. 37 checks on what the chain says afterwards — and on how many RPC requests each path made, against half of Cloudflare's 1000 subrequests per invocation (the heaviest, a re-set upward with the merge, makes about 115) (ids, ticks beside the price at the mint, nothing loose, value kept, $BOBAI bought). `--only up|down|resume|collect`; ~3 min. Run it after any change to `shared/lp-agent.js` |
| `x402-permit2-regressions.mjs` | the reading of a standard x402 Permit2 payment (shared/x402-permit2.js), offline, both ways: price, token, payee, spender, a life long enough for the queue, the settle calldata, the receipt's transfer. self-tests runs it |
| `x402-permit2-fork-test.mjs` | the x402 Permit2 queue RUN on a local fork (anvil, archive RPC in `BSC_RPC_KEYED_URL_2`, two throwaway keys, nothing leaves 127.0.0.1): a buyer swaps, approves Permit2 and signs as the official client does; worker-agent's door, then worker-lp's settleX402Queue: settled, a replay, a revoke after the answer, too little, too short, expired in the queue, a run cut off after sending. Run it after any change to shared/x402-permit2.js or worker-lp/x402-settle.js |
| `buyback-fork-test.mjs` | the tax bot and the dev sweep RUN on a local fork (anvil, throwaway keys, the workers' own `scheduled()`): exact bps to every recipient, every leg status success, both burns, 5% between minimum and received, one builder's failed transfer leaves the others paid; the liquidity add that rests between boosts is called by name and runs too (minimums 95% of what the router then uses, nothing left approved); the liquidity HAND script runs too, as a copy on a throwaway wallet (no .env, its own environment, its record in temp/): its add goes out with the bot's own minimums instead of 0 and 0; offline pins for the receipt helpers, the RPC fallback, the fallback script's heartbeat refusal, the liquidity hand script and the log append that parks what it cannot write (`--offline`) |
| `nft-gift-mint.mjs` | a Buy Drops NFT minted by hand for a buy the minter sized wrong (plan by default, `--confirm` sends): tier named by the person, rarity rolled by the slots left on chain as the worker rolls it, the id read off the receipt, the ledger entry printed for KV `recent_drops` — which MUST be put in, or the positional ids of the list shift by one |
| `smoke-agent-surface.mjs` | does everything offered to a machine work end to end |
| `site-audit.mjs` · `site-fix.mjs` | every page against one checklist; the fixer applies what the audit found |
| `layout-audit.mjs` | does every page render at every width (real browser) |
| `asset-audit.mjs` · `link-audit.mjs` | does every image/script load; does every promise the site makes resolve |
| `secret-audit.mjs` | can the repository be published (worktree and history) |
| `gas-check.mjs` · `gas-refill.mjs` | can every bot still pay; top up the ones that cannot |
| `dispatch-safety.mjs` | does the router only call read-only tools, on both origins |
| `sync-mcp-stdio.mjs` | copies the hosted MCP tool descriptions/schemas into the stdio package (`--check` exits 1 on drift); run after a tool wording change is deployed |
| `revoke-own-feedback.mjs` | lists ERC-8004 feedback our own wallets gave our own agents; `--confirm` revokes it on chain (from the NFT relayer) |
| `a2a-notify-funded-check.mjs` | every agent card (the six own + the hub) declares notify_funded with job_id and an example, and each endpoint routes it (no job id sent, nothing delivered) |
| `a2a-free-half-check.mjs` | asks our agents the way a checker does (a sentence, a data part {wallet}, the MCP tool with `wallet`): the free reading with in_range / current_tick (= slot0), health_factor, venus_usdt_rate_pct at the top; Mandate's grid question (levels, bounds, allocations) and the range question to the fee-tier agent and the portfolio pricer |
| `pool-scan-offer-check.mjs` | the free pool scan (REST and MCP) ends with `watch_this_pool`, the paid pool watch on that pool filled in (half today's 1% depth), the reading whole, none on the site's own pages, and the offer's request opens the purchase (402) |
| `payment-fate-check.mjs` | source + live: every paid reply (answer, scan day pass, pool watch) says where its money goes (`your_payment`, `follow`), the sweep still splits 50/50, GET agent.brainonbnb.com/buys lists every payment /stats counts with its $BOBAI status, the sweeps, what waits under the gas floor and the income wallet's $BOBAI from the chain. Terminal side: `temp/newpage/qa/sweepline.mjs` |
| `listing-open-check.mjs` | live: the agent listing is open (18.10.) — /list 200 (not 302), sitemap + llms.txt name it, the Plaza strip shows its /list link before the first paid listing, check/quote (USD1, BNB, $BOBAI to 0x5c82…) and /listings answer; 4 FAIL while hidden |
| `agent-promise-check.mjs` | offline + live: the outside review of 18.10. (19 mismatches) pinned — card skill ids answer over A2A, negotiate reads `task`, plain words keep holdings/targets/rates, per-agent MCP paid tools carry holder_pass, every "free" text names the pool scan's 50 a day, tip/money flow, root card holder pass, catalogue 402 wording; 15 FAIL on the code before |
| `scan-quota-check.mjs` | offline + live: the pool scan is free for 1,000 scans per caller and UTC day (counted under a test name via x-hit-secret + x-scan-quota-key), scan 1,001 is 429 `free_limit` with Retry-After, a day pass from `agent.brainonbnb.com/scan-pass` (402 terms, holder pass read for it) sent as `X-Scan-Pass` carries on, a forged one is 402 `bad_scan_pass`, MCP refuses the same way; 6 FAIL on the code before 18.10. |
| `uniswap-v3-check.mjs` | live: a token whose market is a Uniswap V3 pool on BNB Chain is measured there (factory() asked independently is Uniswap's 0xdb1d…), price within 10% of the index, the sell test through Uniswap's SwapRouter02, 1% depth from its QuoterV2, a pasted Uniswap V3 pool scanned, CAKE still on PancakeSwap; 2 FAIL before. Checkers that scan send `scripts/lib/own-test-headers.mjs` (uncounted against the 50 a day) |
| `flap-curve-check.mjs` | live: a token on flap.sh's bonding curve is answered from the Portal (curve.platform flap.sh), its reserve equals the Portal's own read here, price within 5% of the index, sells above the reserve unpayable, the index's virtual figure named, the preflight stops a sell the curve cannot pay; 5 FAIL on the code before. Page side: `temp/newpage/qa/scanflap.mjs` |
| `pool-scan-indexed-check.mjs` | live: a token whose market is a PancakeSwap V2/V3 pool quoted in CAKE, SOL, GMEB… is measured (`indexedPool`), the quote's pricing pool is stated (`price.quotePricedVia`, ≥ $1,000), price within 10% of the index; 0/4 on the code before 18.10. Page side: `temp/newpage/qa/scanindexed.mjs` |
| `pool-scan-shape-check.mjs` | offline: `scanShape` names each pool-scan answer apart (v2, v3, curve, onesided, sliver, elsewhere, nopool), REST and MCP count `poolscan:nooffer:<shape>`, a refused outside scan counts `poolscan:err:<code>` and its client under `poolscanua` |
| `e2e-agent-journey.mjs` | a stranger AI agent end to end, live and read-only: discover, measure, find, hire (quote), pay (terms), trust |
| `phase-parity.mjs` | do the two copies of the tax split agree |
| `dashboard-check/` | browser-driven checks of single pages and panels (see its README) |
| `dashboard-check/style-arrival.mjs` | does every visible class on every page meet a rule in a loaded stylesheet (the /advantage lesson) |
| `scanner-audit/` | drives `/scanner` in headless Chrome over a few dozen live BSC tokens and checks that every figure is a figure (see its README) |

## The measurements the tools are built on
| script | checks |
|---|---|
| `band-depth-check.mjs` | working capital against the pool's own quoter |
| `range-replay-check.mjs` | the range replay's identities — the halving is measured across the widths as they were replayed (snapped onto the pool's tick grid), and the bounds a row prints have to be those |
| `route-check.mjs` | best route, round trip, transfer tax (a quiet hour is skipped, not red) |
| `sell-sim-check.mjs` | the sell simulation: sellable tokens sell, a withheld allowance is refused, keccak vector; `--offline` (the self-tests) holds the classifier and the tax arithmetic without asking the chain |
| `curve-check.mjs` | live (asks BNB Chain, by hand): the four.meme launch curve: read only for a curve, graduated tokens fall through, a size the curve cannot fill is flagged; exit 2 = not checked (no log node answered, or no token raising) |
| `binance-route-crosscheck.mjs` · `binance-web3-check.mjs` | a second opinion from Binance's API; the signing, proven |
| `goplus-check.mjs` | the GoPlus key and signature |
| `probe/build-probe.mjs` | the sell-probe bytecode the scanner places by state override — reproducible from the Solidity, `--check` against what the page carries |

## The DeFi agent
| script | does |
|---|---|
| `lp-plan.mjs` | where the tools would put the project's money |
| `lp-windows.mjs` | the width record, several windows, never one; since 2026-09-16 every width is replayed with one-sided re-sets (beside the price, no trade, gas alone) and the pick is the width that ended the most ahead against holding over the last week, fees included, kept unless another leads it by a tenth; the ten-minute price tape is walked beside the hourly heads, and 1.5/3/4/7% are derived between the replayed widths; `--self-test` pins all of it |
| `lp-pools.mjs` | RETIRED 2026-09-11 — the agent stays in CAKE/BNB 0.05% (HOME_POOL); the pool record's functions and pins stay as the record of how twelve pools were compared |
| `lp-portfolio.mjs` | the portfolio model as the page, the bot and the 05:00 card see it; `--self-test` pins its rules both ways |
| `lp-open.mjs` | open the position the tools chose |
| `lp-agent.mjs` | the daily worker's steps by hand: sweep, collect, rebalance (one-sided since 2026-09-16), increase; the ladder (a reserve range below the price from waiting BNB, gated by LP_LADDER) lives in the worker and is only planned here (`--step ladder`); since 2026-09-17 the script reads the worker's ladder record from `/lp/agent` (field `ladder`), so a wallet with a reserve range reads as one position, as the worker sees it; `--self-test` pins the guards, the ladder rule, the tick math and the trade sizing |
| `create-lp-wallet.mjs` | one-time: the wallet that holds the position |

## The census and the marketplace (ERC-8004 / ERC-8183)
Run in the order the header of `erc8004-publish.mjs` gives.
| script | does |
|---|---|
| `erc8004-scan.mjs` · `erc8004-probe.mjs` · `erc8004-a2a-confirm.mjs` · `erc8004-enrich.mjs` | read every id, contact every endpoint, settle the cards, fill in what the scan lacks |
| `erc8183-job-scan.mjs` | every escrow job, who was paid |
| `erc8004-hire-confirm.mjs` | ask every hireable agent for a price |
| `erc8004-publish.mjs` | write `/registry` and the JSON from all of the above |
| `census-sync.mjs` | hand the scan to the live worker |
| `erc8004-reputation-scan.mjs` · `erc8004-give-feedback.mjs` · `erc8004-append-response.mjs` | read the reputation registry; write measured feedback; answer ratings on our agents |
| `erc8183-job-watch.mjs` | our own jobs until each completes; `--settle` when the window has passed, `--refund` for a funded job nobody delivered |
| `register-own-agents.mjs` · `update-own-agents.mjs` · `hire-own-agent.mjs` | our five agents: register, republish, hire one for real |
| `update-8004-metadata.mjs` · `verify-8004-metadata.mjs` | agent #49467's document: write it, read it back |
| `a2a-card-audit.mjs` · `erc8183-encoding-check.mjs` | how many A2A cards really speak A2A; the hand-rolled calldata |
| `create-provider-wallet.mjs` · `fund-provider-wallet.mjs` | one-time: the wallet our agents sign as, and its gas |

## The paid service (x402) and the catalogues
| script | does |
|---|---|
| `x402-catalog-proof.mjs` | the ownership proofs in the catalogue, signed offline |
| `x402-buy-usd1.mjs` · `fund-service-wallet.mjs` · `create-x402-wallet.mjs` | one-time: the service wallet, its gas, a real paid request |
| `x402-buy-answer.mjs` | buy one of the six answers over x402 the way a stranger would: read the 402, pay 0.10 USD1 (or `--in bobai`: the same in $BOBAI, bought first), get the document; plan by default, `--confirm` spends |
| `x402-bazaar-scan.mjs` | what is inside the Coinbase Bazaar (measured, then declined) |
| `b402-register.mjs` | the Binance Bazaar listing — waits on the permission |
| `mcp-registry-publish.mjs` | the server entry in the official MCP registry |

## Publishing
| script | does |
|---|---|
| `build-library.mjs` | the code bundles on the homepage — after every change to a bundled file |
| `build-services.mjs` | `/services` from the catalogue |
| `build-skill.mjs` | the installable agent skill |
| `deploy-dashboard.mjs` | THE way the site is deployed since 2026-09-19: builds `.dashboard-build/` beside `dashboard/` (every page without its HTML comments — 11.5% of a homepage delivery — every other file as it is), checks every page a second way (same tags, same script/style bytes, same text, nothing shrunk by a fifth, no comment left) and only then runs `wrangler pages deploy`; `--dry` builds and checks, `--self-test` pins the stripping both ways; importing it does nothing |
| `build-mirror.mjs` · `publish-source.mjs` | the public source mirror; then `--verify` |
| `indexnow-ping.mjs` | announces every Brain Board library page (brainonbnb.com/board/<id>) to IndexNow (2026-10-27); dry run by default, `--confirm` sends. New entries by verified writers are announced by the board itself; run this after a change to the page itself |
| `advantage-report.mjs` · `advantage-publish.mjs` | the Agent Advantage Report, measured then rendered |
| `altana-session.mjs` | the agent's spending session in the Altana KeyStore |
| `dashboard-check/submission-screens.mjs` | screenshots for the hackathon submission, to files only |

## Left over
`lp-origin-scan.js` (whose LP is which, for the manual liquidity adds),
`generate-brainscreener-images.mjs` (one-time artwork), `tg/` (Telegram
updates), `worldcup/` (the 2026 tip game, archived), `lib/` (shared pieces).
