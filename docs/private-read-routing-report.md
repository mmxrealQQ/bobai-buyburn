# Private read: routing report

Measured 2026-12-17 17:15 UTC by `scripts/private-read-check.mjs` in headless Chrome against https://brainonbnb.com/scanner, one scan of CAKE (`0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82`).
Every figure below is from that one run; run the check again to get your own.

## a. Every outbound flow, mixnet or clearnet

With the switch on:

| Host | Route | Reads | Median, mixnet | Median, direct (switch off) |
|---|---|---|---|---|
| bsc.publicnode.com | mixnet | 57 | 2131 ms | 38 ms |
| api.gopluslabs.io | mixnet | 1 | 824 ms | 382 ms |
| api.dexscreener.com | mixnet | 1 | 1784 ms | 316 ms |
| bsc.api.pocket.network | mixnet | 4 (+2 failed) | 3874 ms | 56 ms |
| bsc-rpc.publicnode.com | mixnet | 4 | 4081 ms | 205 ms |
| bsc-mainnet.public.blastapi.io | mixnet | 3 | 3310 ms | 154 ms |
| brainonbnb.com | mixnet | 1 | 2356 ms | 2945 ms |
| brainonbnb.com (HTML, scripts, styles, pictures, /i18n, /vendor) | clearnet | | | |
| brainonbnb.com/cdn-cgi/trace | clearnet, once | 1 | | |
| mixnet gateway (WebSocket, chosen by the network) | clearnet to the gateway: this is the tunnel itself | | | |

The clearnet exceptions, and why:
- **The site's own files.** The host that served the page has seen the visitor already; fetching its scripts through the tunnel would hide nothing. Its API (`/api/*`) is different: a call there names the token being looked at, so it goes through the tunnel.
- **One echo request** to `/cdn-cgi/trace` on the same host, asked directly once and through the tunnel once, to compare the two addresses (b).
- **Left out, not sent at all** while the switch is on: the quick first card. It is a preview the scan itself replaces, and through the tunnel it arrives after the scan has passed it (36 to 44 s measured). The row says so. Everything the scan's answer is made of is read through the mixnet, the age of the contracts included: until 17 Dec that read was left out as well (the archive node answered 1.2 MB); it now asks "is there code at this address at this block, and when was the block" in two words a block.

## b. The source address the far side sees

The same echo, asked both ways in the page: directly it answered with the visitor's address (not printed here), through the mixnet with **188.93.140.71 (SE)**. The switch only shows "on" when the two differ; if they are equal, or the echo does not answer, the state is "failed" and no read is sent.

## c. A check that detects or prevents a bypass

- **Prevention, in the page:** `window.fetch` is wrapped before any other script runs. With the switch on a read goes through the tunnel or fails; while the tunnel connects it waits; there is no fallback to a direct request. `XMLHttpRequest` to another host throws.
- **Detection, from outside the page:** this check reads Chrome's own network log (DevTools protocol, `Network.requestWillBeSent`) from the moment the switch is turned on. Direct requests in this run: 0 to an RPC node, an outside API or `/api/`. Hosts that were reached directly: brainonbnb.com (own files).
- The check FAILS on a page without the switch, so it can fail.

## d. Latency with and without the mixnet

| | Direct | Mixnet |
|---|---|---|
| Whole scan of CAKE | 5 s | 179 s |
| Connecting (code, tunnel, proof) | – | 20.9 s |
| One read, bsc.publicnode.com (median) | 38 ms | 2131 ms |
| One read, api.gopluslabs.io (median) | 382 ms | 824 ms |
| One read, api.dexscreener.com (median) | 316 ms | 1784 ms |
| One read, bsc.api.pocket.network (median) | 56 ms | 3874 ms |
| One read, bsc-rpc.publicnode.com (median) | 205 ms | 4081 ms |

71 reads went through the mixnet in this scan, 2 failed.

Both scan times run until the last read has ended. The direct one includes the two reads the private scan leaves out; on this host the quick first card alone (`/api/preflight`) took 3 s, so the direct result itself stood on the page well before that.

Connecting does not always succeed at the first try: on 16 Dec 2026 about one connection in four ended in "operation timed out", and on 17 Dec six of six, each at the exit. The page can hold more than one tunnel, each its own worker, so it needs no reload: a tunnel that is neither up nor down after 25 s gets a second beside it, one that fails is replaced (three in all), and the first to prove its route carries the reads; the others are closed. Each tunnel leaves an exit that does not answer after about 17 s and tries the next. Without a proven route after 90 s the page says "Not private" with the reason the tunnel gave, sends nothing, and offers "Try again". A tunnel can also die in the middle of a scan: a read that fails, or has no answer after 30 s, has the tunnel asked for its echo; if that is not answered either, another tunnel is brought up and proven like the first, and the reads that were waiting are sent again through it (every read of the page asks and changes nothing, so a second sending is safe). Each tunnel comes to its gateway under a name of its own, so two tunnels of one page, or of two tabs, are not taken for one client. In this run 1 tunnel was started.
