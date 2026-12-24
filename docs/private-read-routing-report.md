# Private read: routing report

Measured 2026-12-24 07:41 UTC by `scripts/private-read-check.mjs` in headless Chrome against https://brainonbnb.com/scanner, one scan of CAKE (`0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82`).
Every figure below is from that one run; run the check again to get your own.

## a. Every outbound flow, mixnet or clearnet

With the switch on:

| Host | Route | Reads | Median, mixnet | Median, direct (switch off) |
|---|---|---|---|---|
| bsc.publicnode.com | mixnet | 46 | 2477 ms | 41 ms |
| api.gopluslabs.io | mixnet | 1 | 1031 ms | 330 ms |
| api.dexscreener.com | mixnet | 1 | 3236 ms | 217 ms |
| bsc.api.pocket.network | mixnet | 7 (+1 failed) | 1295 ms | 58 ms |
| bsc-mainnet.public.blastapi.io | mixnet | 3 | 2868 ms | 162 ms |
| bsc-rpc.publicnode.com | mixnet | 5 | 11129 ms | 209 ms |
| brainonbnb.com | mixnet | 1 | 5955 ms | 4053 ms |
| bsc-dataseed.bnbchain.org | mixnet | 2 | 8037 ms | 217 ms |
| brainonbnb.com (HTML, scripts, styles, pictures, /i18n, /vendor) | clearnet | | | |
| brainonbnb.com/cdn-cgi/trace | clearnet, once | 1 | | |
| mixnet gateway (WebSocket, chosen by the network) | clearnet to the gateway: this is the tunnel itself | | | |

The clearnet exceptions, and why:
- **The site's own files.** The host that served the page has seen the visitor already; fetching its scripts through the tunnel would hide nothing. Its API (`/api/*`) is different: a call there names the token being looked at, so it goes through the tunnel.
- **One echo request** to `/cdn-cgi/trace` on the same host, asked directly once and through the tunnel once, to compare the two addresses (b).
- **Left out, not sent at all** while the switch is on: the quick first card. It is a preview the scan itself replaces, and through the tunnel it arrives after the scan has passed it (36 to 44 s measured). The row says so. Everything the scan's answer is made of is read through the mixnet, the age of the contracts included: until 17 Dec that read was left out as well (the archive node answered 1.2 MB); it now asks "is there code at this address at this block, and when was the block" in two words a block.

## b. The source address the far side sees

The same echo, asked both ways in the page: directly it answered with the visitor's address (not printed here), through the mixnet with **103.106.230.58 (TW)**. The switch only shows "on" when the two differ; if they are equal, or the echo does not answer, the state is "failed" and no read is sent.

## c. A check that detects or prevents a bypass

- **Prevention, in the page:** `window.fetch` is wrapped before any other script runs. With the switch on a read goes through the tunnel or fails; while the tunnel connects it waits; there is no fallback to a direct request. `XMLHttpRequest` to another host throws.
- **Detection, from outside the page:** this check reads Chrome's own network log (DevTools protocol, `Network.requestWillBeSent`) from the moment the switch is turned on. Direct requests in this run: 0 to an RPC node, an outside API or `/api/`. Hosts that were reached directly: brainonbnb.com (own files).
- The check FAILS on a page without the switch, so it can fail.

## d. Latency with and without the mixnet

| | Direct | Mixnet |
|---|---|---|
| Whole scan of CAKE | 5 s | 217 s |
| Connecting (code, tunnel, proof) | – | 23.0 s |
| One read, bsc.publicnode.com (median) | 41 ms | 2477 ms |
| One read, api.gopluslabs.io (median) | 330 ms | 1031 ms |
| One read, api.dexscreener.com (median) | 217 ms | 3236 ms |
| One read, bsc.api.pocket.network (median) | 58 ms | 1295 ms |
| One read, bsc-mainnet.public.blastapi.io (median) | 162 ms | 2868 ms |

66 reads went through the mixnet in this scan, 1 failed.

## e. BNB Chain's own node as a second witness (use of the BNB stack)

Every figure of a scan is read from nodes other companies run. BNB Chain runs RPC endpoints of its own (`bsc-dataseed.bnbchain.org` and its siblings, from BNB Chain's JSON-RPC documentation). When a result stands, the page asks the same few reads (the token's supply, the scanned pool, the pool that prices BNB) at ONE block of both: BNB Chain's own node and the node that carried the scan, and compares the answers word for word. One line under the result says what came back: the same, different (a warning), or not answered.

In this run: through the mixnet **the same** at block 141178328, 3 reads (bsc-dataseed.bnbchain.org / bsc.publicnode.com); in the direct scan **the same** at block 141177784, 3 reads.

- With the switch on, the witness reads travel through the mixnet like every other read; `bsc-dataseed.bnbchain.org` is in the table of (a) with its reads and its latency.
- Why BNB Chain's nodes are the witness and not the carrier, measured 19 Dec 2026: they answer `eth_call`, a batch of 25 and Multicall3 and allow a browser (CORS), but refuse `eth_getLogs` outright and keep state for about 127 blocks, under a minute. A scan needs an hour of swap logs. So the block that is compared is the own node's head less 20.
- What else of BNB Chain the scan stands on: BNB Smart Chain mainnet only (chain 56); Multicall3 at `0xcA11bde05977b3631167028862bE2a173976CA11` for the tick walks; PancakeSwap V2 pairs read by their reserves, V3 and Infinity pools priced through PancakeSwap's own quoter contracts; BEP-20's `getOwner()` beside `owner()`; the CAS20 token address space of BEP-702.
- Pinned offline by `scripts/second-witness-regressions.mjs`: two stand-in nodes that agree, that disagree, that do not answer.


Both scan times run until the last read has ended. The direct one includes the one read the private scan leaves out; on this host that quick first card alone (`/api/preflight`) took 4 s, so the direct result itself stood on the page well before that.

Connecting does not always succeed at the first try: on 16 Dec 2026 about one connection in four ended in "operation timed out", and on 17 Dec six of six, each at the exit. The page can hold more than one tunnel, each its own worker, so it needs no reload: a tunnel that is neither up nor down after 25 s gets a second beside it, one that fails is replaced (three in all), and the first to prove its route carries the reads; the others are closed. Each tunnel leaves an exit that does not answer after about 17 s and tries the next. Without a proven route after 90 s the page says "Not private" with the reason the tunnel gave, sends nothing, and offers "Try again"; if a tunnel is still on its way at that moment, neither up nor failed, the page waits one more minute, once, and says so in the row. A tunnel can also die in the middle of a scan: a read that fails, or has no answer after 30 s, has the tunnel asked for its echo; if that is not answered either, another tunnel is brought up and proven like the first, and the reads that were waiting are sent again through it (every read of the page asks and changes nothing, so a second sending is safe). Each tunnel comes to its gateway under a name of its own, so two tunnels of one page, or of two tabs, are not taken for one client. In this run 1 tunnel was started.
