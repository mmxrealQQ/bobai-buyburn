# Private read: routing report

Measured 2026-12-16 08:15 UTC by `scripts/private-read-check.mjs` in headless Chrome against https://brainonbnb.com/scanner, one scan of CAKE (`0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82`).
Every figure below is from that one run; run the check again to get your own.

## a. Every outbound flow, mixnet or clearnet

With the switch on:

| Host | Route | Reads | Median, mixnet | Median, direct (switch off) |
|---|---|---|---|---|
| bsc.publicnode.com | mixnet | 57 | 1494 ms | 37 ms |
| api.gopluslabs.io | mixnet | 1 | 1151 ms | 476 ms |
| api.dexscreener.com | mixnet | 1 | 6826 ms | 246 ms |
| bsc.api.pocket.network | mixnet | 6 | 1255 ms | 58 ms |
| bsc-rpc.publicnode.com | mixnet | 4 | 1186 ms | 336 ms |
| brainonbnb.com | mixnet | 1 | 7152 ms | 4136 ms |
| brainonbnb.com (HTML, scripts, styles, pictures, /i18n, /vendor) | clearnet | | | |
| brainonbnb.com/cdn-cgi/trace | clearnet, once | 1 | | |
| mixnet gateway (WebSocket, chosen by the network) | clearnet to the gateway: this is the tunnel itself | | | |

The clearnet exceptions, and why:
- **The site's own files.** The host that served the page has seen the visitor already; fetching its scripts through the tunnel would hide nothing. Its API (`/api/*`) is different: a call there names the token being looked at, so it goes through the tunnel.
- **One echo request** to `/cdn-cgi/trace` on the same host, asked directly once and through the tunnel once, to compare the two addresses (b).
- **Left out, not sent at all** while the switch is on: the quick first card; the age of the contracts. Through the tunnel they cost about half of a scan (an answer of 1.2 MB from the archive node; a card that arrives after the scan has passed it). The row and the result say so.

## b. The source address the far side sees

The same echo, asked both ways in the page: directly it answered with the visitor's address (not printed here), through the mixnet with **38.244.199.123 (AR)**. The switch only shows "on" when the two differ; if they are equal, or the echo does not answer, the state is "failed" and no read is sent.

## c. A check that detects or prevents a bypass

- **Prevention, in the page:** `window.fetch` is wrapped before any other script runs. With the switch on a read goes through the tunnel or fails; while the tunnel connects it waits; there is no fallback to a direct request. `XMLHttpRequest` to another host throws.
- **Detection, from outside the page:** this check reads Chrome's own network log (DevTools protocol, `Network.requestWillBeSent`) from the moment the switch is turned on. Direct requests in this run: 0 to an RPC node, an outside API or `/api/`. Hosts that were reached directly: brainonbnb.com (own files).
- The check FAILS on a page without the switch, so it can fail.

## d. Latency with and without the mixnet

| | Direct | Mixnet |
|---|---|---|
| Whole scan of CAKE | 6 s | 155 s |
| Connecting (code, tunnel, proof) | – | 15.3 s |
| One read, bsc.publicnode.com (median) | 37 ms | 1494 ms |
| One read, api.gopluslabs.io (median) | 476 ms | 1151 ms |
| One read, api.dexscreener.com (median) | 246 ms | 6826 ms |
| One read, bsc.api.pocket.network (median) | 58 ms | 1255 ms |
| One read, bsc-rpc.publicnode.com (median) | 336 ms | 1186 ms |

70 reads went through the mixnet in this scan, 0 failed.

Both scan times run until the last read has ended. The direct one includes the two reads the private scan leaves out; on this host the quick first card alone (`/api/preflight`) took 4 s, so the direct result itself stood on the page well before that.

Connecting does not always succeed at the first try: on 16 Dec 2026 about one connection in four ended in "operation timed out". The tunnel can be set up once per page, so the page then loads again, once, and connects anew with the switch still on; if that fails too it says "Not private" and sends nothing.
