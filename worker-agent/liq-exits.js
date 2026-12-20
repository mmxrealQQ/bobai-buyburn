// WHERE LIQUIDITY IS LEAVING — every BSC pool, the last 24 hours (2026-12-05).
//
// WHY. The operator, 5.12., the whole market falling: "what can we do that is useful for $BOBAI and the community?"
// In a crash the quiet exits come first: the people who provided a pool's liquidity take it out, and the holders of
// that token find out when their sell no longer fills. The rug watch (rug-watch.js) sees that for a token an agent
// registered; nobody shows it for the whole chain. This does: every liquidity removal on BNB Chain's main AMMs,
// valued in USD, summed per pool over 24 h, ranked — with how much of the pool that was and who took the largest one.
//
// WHAT IS COUNTED. One event per removal, read from the chain with one address-less eth_getLogs per stretch of blocks
// (bsc.api.pocket.network answers that without a key, our keyed nodes stand behind it: "THE NODES" below):
//   - V2 pairs  Burn(sender, amount0, amount1, to)                          PancakeSwap V2, Uniswap V2, Biswap
//   - V3 pools  Burn(owner, tickLower, tickUpper, amount, amount0, amount1) PancakeSwap V3, Uniswap V3
// An event is believed only from a pool whose factory() is one of those five (anyone can deploy a contract that
// emits a "Burn"), and valued only when one side is BNB or a dollar stable (WBNB at Chainlink's BNB/USD, the
// stables at $1): a V2 removal is balanced, so 2 x its quote side; a V3 removal is its quote side plus the other side
// at the pool's own price, that side counted at most as much as the quote side (a pool's price is set by whoever made
// it, the quote side is real money). Removals under $250 are left out. NOT counted: sells that drain a pool (that is trading,
// not a withdrawal), PancakeSwap Infinity, and pools with no BNB/stable side.
//
// STORED: KV `lx:state` (cursor, the 24 h buckets of every pool that lost more than $250, the pool's size now for the
// leaders) and `lx:meta` (what each pool is: dex, quote side, token, symbol, decimals — or 'x' for a pool we do not
// value). One tick per 15 minutes reads from the cursor to the head (at most 20,000 blocks, ~2.5 h) and, until the 24 h
// behind the first tick are covered, one stretch backwards too.
//
// Pure where it can be (decodeBurn, valueOf, rankExits, publicView) for scripts/liq-exits-regressions.mjs.

export const LX = {
  window_h: 24,
  min_event_usd: 250,
  default_min_usd: 5000,
  chunk: 5000,            // blocks per eth_getLogs
  per_tick: 20000,        // blocks forward per tick (and as many backwards while back-filling)
  sec_per_block: 0.45,    // since the Fermi hard fork (measured 5.12.: 10,000 blocks = 4,500 s)
  meta_cap: 8000,
  sized: 40,              // the leaders whose current size is read each tick
};
export const V2_BURN = '0xdccd412f0b1252819cb1fd330b93224ca42612892bb3f4f789976e6d81936496';
export const V3_BURN = '0x0c396cd989a39f4459b5fa1aed6a9a8dcdbc45908acfd67e028cd568da98982c';
// the adds too: a V3 market maker takes its range out and puts it back in the same transaction all day long (first
// run 5.12.: BTCB/WBNB "$6.5M removed" with the pool as full as before) — the ranking is the NET outflow
export const V2_MINT = '0x4c209b5fc8ad50758f13e2e1088ba56a560dff690a1c6fef26394f4c03821c4f';
export const V3_MINT = '0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde';
export const FACTORIES = {
  '0xca143ce32fe78f1f7019d7d551a6402fc5350c73': { dex: 'PancakeSwap V2', v: 2 },
  '0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865': { dex: 'PancakeSwap V3', v: 3 },
  '0x8909dc15e40173ff4699343b6eb8132c65e18ec6': { dex: 'Uniswap V2', v: 2 },
  '0xdb1d10011ad0ff90774d0c6bb92e5c5c8b4461f7': { dex: 'Uniswap V3', v: 3 },
  '0x858e3312ed3a876947ea49d572a7c42de08af7ee': { dex: 'Biswap', v: 2 },
};
export const WBNB = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c';
export const QUOTES = {
  [WBNB]: { sym: 'WBNB', dec: 18 },
  '0x55d398326f99059ff775485246999027b3197955': { sym: 'USDT', dec: 18 },
  '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d': { sym: 'USDC', dec: 18 },
  '0xe9e7cea3dedca5984780bafc599bd69add087d56': { sym: 'BUSD', dec: 18 },
  '0xc5f0f7b66764f6ec8c8dff7ba683102295e16409': { sym: 'FDUSD', dec: 18 },
  '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d': { sym: 'USD1', dec: 18 },
};
const CHAINLINK_BNB_USD = '0x0567f2323251f0aab15c8dfb1967e4e8a7d42aee';
const SEL = { token0: '0x0dfe1681', token1: '0xd21220a7', factory: '0xc45a0155', symbol: '0x95d89b41', decimals: '0x313ce567', getReserves: '0x0902f1ac', slot0: '0x3850c7bd', balanceOf: '0x70a08231', latestAnswer: '0x50d25bcd' };
const ORIGIN = 'https://agent.brainonbnb.com';

// ---------- pure ----------
const word = (hex, i) => BigInt('0x' + (hex.slice(2 + 64 * i, 2 + 64 * (i + 1)) || '0'));
const addrOf = (topic) => '0x' + String(topic).slice(-40).toLowerCase();

// one log -> { add, pool, v, a0, a1, to, tx, block } (to: the V2 recipient; a V3 pool names only its position manager)
export function decodeBurn(log) {
  const t0 = String(log.topics?.[0] || '').toLowerCase();
  const block = parseInt(log.blockNumber, 16);
  const base = { pool: String(log.address).toLowerCase(), tx: log.transactionHash, block };
  if (t0 === V2_BURN && log.topics.length === 3) return { ...base, add: false, v: 2, a0: word(log.data, 0), a1: word(log.data, 1), to: addrOf(log.topics[2]) };
  if (t0 === V3_BURN && log.topics.length === 4) return { ...base, add: false, v: 3, a0: word(log.data, 1), a1: word(log.data, 2), to: null };
  if (t0 === V2_MINT && log.topics.length === 2) return { ...base, add: true, v: 2, a0: word(log.data, 0), a1: word(log.data, 1), to: null };
  if (t0 === V3_MINT && log.topics.length === 4) return { ...base, add: true, v: 3, a0: word(log.data, 2), a1: word(log.data, 3), to: null };
  return null;
}

// the quote-side price of one whole token of the other side, from a V3 pool's sqrtPriceX96 (token1 per token0)
export function v3OtherInQuote(sqrtPriceX96, qi, decQ, decT) {
  const s = Number(sqrtPriceX96) / 2 ** 96;
  const p10 = s * s; // raw token1 per raw token0
  if (!(p10 > 0) || !isFinite(p10)) return 0;
  // qi = 1: quote is token1, price of token0 in quote = p10 * 10^(dec0 - dec1) with dec0 = decT
  return qi === 1 ? p10 * 10 ** (decT - decQ) : (1 / p10) * 10 ** (decT - decQ);
}

// USD of one removal. meta: { v, qi, dec }, quoteUsd: $ per whole quote token, otherInQuote: V3 only
export function valueOf(ev, meta, quoteUsd, otherInQuote = 0) {
  const q = Number(meta.qi === 0 ? ev.a0 : ev.a1) / 1e18; // every quote here has 18 decimals
  if (meta.v === 2) return 2 * q * quoteUsd;
  // the token side at the pool's own price counts at most as much as the quote side: a pool's price is whatever its
  // creator set (first run 5.12.: fake "WLD"/"HNT" pools with a few dollars of USDT read as $370M removed)
  const o = Number(meta.qi === 0 ? ev.a1 : ev.a0) / 10 ** (meta.dec ?? 18);
  return (q + Math.min(o * otherInQuote, q)) * quoteUsd;
}
// what a pool holds now, the same way: the quote side, plus the token side at most as much again
export const sizeOf = (q, o, otherInQuote, quoteUsd) => (q + Math.min(o * otherInQuote, q)) * quoteUsd;

// the ranking of state.pools over the last `hours`: [{ pool, usd, share, ... }] largest first
export function rankExits(pools, nowSec, { hours = 24, minUsd = LX.default_min_usd, limit = 50 } = {}) {
  const from = Math.floor(nowSec / 3600) - hours + 1;
  const out = [];
  for (const [pool, p] of Object.entries(pools || {})) {
    let removed = 0, n = 0, added = 0;
    for (const [h, b] of Object.entries(p.hours || {})) if (Number(h) >= from) { removed += b[0]; n += b[1]; added += b[2] || 0; }
    const usd = removed - added; // the net outflow
    if (usd < minUsd) continue;
    const share = p.nowUsd != null ? usd / (usd + p.nowUsd) : null;
    out.push({ pool, usd, removed, added, n, share, p });
  }
  return out.sort((a, b) => b.usd - a.usd).slice(0, limit);
}

// HOW MUCH OF THE WINDOW IS READ, SAID AS IT IS (2026-12-20). The node this ledger read from stopped answering on
// 19.12. 02:30 UTC (its month's quota was used up), and for 30 hours the answer was "24 hours covered" with an empty
// list: the hours of every pool had left the window, and the cover was counted from the window's start to NOW, whether
// anything had been read or not. An empty list then reads as "no liquidity left BNB Chain today", which nobody
// measured. So the cover ends where the reading ended (state.cursorTs, the time of the last block read; before that
// field, the time of the last tick), and an answer whose reading is more than STALE_MIN behind says so in words.
export const STALE_MIN = 45;
export function coverOf(state, hours, nowSec) {
  if (!state || !state.coveredFrom) return { covered: 0, behind: null };
  const readTo = state.cursorTs || (Date.parse(state.at || '') / 1000) || 0;
  const behind = readTo ? Math.max(0, Math.round((nowSec - readTo) / 60)) : null;
  // a reading up to the last quarter hour is the whole window (the tick runs every 15 minutes)
  const to = behind != null && behind <= STALE_MIN ? nowSec : readTo;
  const covered = Math.min(hours, Math.max(0, (to - Math.max(state.coveredFrom, nowSec - hours * 3600)) / 3600));
  return { covered, behind };
}
const staleOf = (behind) => (behind == null || behind <= STALE_MIN ? {} : {
  stale: true,
  stale_note: `The chain was last read ${behind >= 120 ? Math.round(behind / 60) + ' hours' : behind + ' minutes'} ago. What is listed here is what was read until then; removals since are not in it, and an empty list does not mean that no liquidity left.`,
});

export function publicView(state, { hours = 24, minUsd = LX.default_min_usd, limit = 50, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const { covered, behind } = coverOf(state, hours, nowSec);
  const rows = rankExits(state?.pools, nowSec, { hours, minUsd, limit });
  return {
    what_this_is: 'Where liquidity is leaving on BNB Chain: every removal of liquidity from a PancakeSwap V2/V3, Uniswap V2/V3 or Biswap pool with a BNB or dollar-stable side, valued in USD, netted against the liquidity added back to the same pool and ranked by that net outflow, largest first. Read from the chain with eth_getLogs, no third-party API.',
    window_hours: hours,
    hours_covered: Number(covered.toFixed(1)),
    min_usd: minUsd,
    updated: state?.at || null,
    behind_minutes: behind,
    ...staleOf(behind),
    bnb_usd: state?.bnbUsd || null,
    pools: rows.map(({ pool, usd, removed, added, n, share, p }) => ({
      pool, dex: p.dex, token: p.tok, symbol: p.sym, quote: QUOTES[p.q]?.sym || null,
      net_out_usd: Math.round(usd), removed_usd: Math.round(removed), added_usd: Math.round(added), removals: n,
      pool_now_usd: p.nowUsd != null ? Math.round(p.nowUsd) : null,
      share_removed: share != null ? Number((share * 100).toFixed(1)) : null,
      largest: p.big ? { usd: Math.round(p.big.usd), tx: p.big.tx, to: p.big.to || null, block: p.big.block } : null,
      last_block: p.last || null,
      scan: `https://brainonbnb.com/scanner?token=${p.tok || pool}`,
    })),
    how_read: 'Ranked by net_out_usd = removed_usd - added_usd over the window (a market maker that takes its range out and puts it back nets to zero). share_removed = net_out_usd / (net_out_usd + what the pool holds now). Not counted: sells that drain a pool (trading, not a withdrawal), PancakeSwap Infinity, token/token pools, removals under $250. A V2 removal is valued at twice its quote side (it is balanced); a V3 removal at its quote side plus the other side at the pool price, that side at most as much as the quote side (a pool price is set by whoever made the pool; the BNB/stable side is real money). largest.to is the V2 recipient (a router when the remover took BNB). A removal is not a rug by itself: owners rebalance and move pools too — read share_removed and the token with bsc_token_preflight.',
    source: 'BSC logs Burn (V2 0xdccd412f…, V3 0x0c396cd9…) from factory-checked pools; WBNB priced by Chainlink BNB/USD 0x0567F232…, stables at $1.',
  };
}

// ONE TOKEN (2026-12-05, for bsc_token_preflight): every pool of this token in the ledger over the window, any size,
// largest net outflow first. A pool outside the leaders has no size read (pool_now_usd null): the caller has its own.
export function tokenExits(state, token, { hours = 24, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const t = String(token || '').toLowerCase();
  const pools = Object.fromEntries(Object.entries(state?.pools || {}).filter(([pool, p]) => p.tok === t || pool === t));
  const rows = rankExits(pools, nowSec, { hours, minUsd: -Infinity, limit: 20 });
  const { covered, behind } = coverOf(state, hours, nowSec);
  return {
    token: t, window_hours: hours, hours_covered: Number(covered.toFixed(1)), updated: state?.at || null, behind_minutes: behind, ...staleOf(behind),
    net_out_usd: Math.round(rows.reduce((a, r) => a + r.usd, 0)),
    pools: rows.map(({ pool, usd, removed, added, n, share, p }) => ({
      pool, dex: p.dex, quote: QUOTES[p.q]?.sym || null, net_out_usd: Math.round(usd), removed_usd: Math.round(removed), added_usd: Math.round(added), removals: n,
      pool_now_usd: p.nowUsd != null ? Math.round(p.nowUsd) : null, share_removed: share != null ? Number((share * 100).toFixed(1)) : null,
      largest: p.big ? { usd: Math.round(p.big.usd), tx: p.big.tx, to: p.big.to || null, block: p.big.block } : null,
    })),
  };
}

// ---------- chain ----------
// THE NODES (2026-12-20). Until that day every read of this file went to ONE node, NodeReal with our key: 96 ticks a
// day, each with a megabyte of logs and about a thousand eth_calls, used up the key's month in fifteen days ("You've
// reached your monthly quota limit", HTTP 429), and the ledger stood still from 19.12. 02:30 UTC. Measured 20.12.:
//   - THE LOGS. The address-less read is answered without a key by bsc.api.pocket.network, mostly up to 5,000 blocks a
//     call (one of its backends stops at 500) and as far back as the window goes; four ranges read there and at a
//     NodeReal node gave the same logs, entry for entry (1,324 / 2,550 / 2,909 / 3,379). It keeps a budget per calling
//     address ("too many requests from this address" after a few hundred requests in half an hour). Our own
//     PublicNode token refuses the read like the open hosts ("Please specify an address"), drpc and 1rpc stop at 100
//     and 50 blocks, BNB Chain's own node says "limit exceeded", public-bsc.nownodes.io answers 500 blocks in ten
//     seconds. So: pocket, then our NodeReal key (one or two log reads a tick are a small part of what the calls
//     cost), then nownodes.
//   - THE CALLS. A batch of 60 eth_calls is answered whole by our PublicNode token (unmetered), by both open
//     publicnode hosts (which limit a busy address: 2.6 s and "Rate limit exceeded") and by pocket. The metered key
//     stands last: it is spent on calls only when nobody else answers.
export const logNodes = (env) => ['https://bsc.api.pocket.network', env?.BSC_RPC_KEYED_URL, 'https://public-bsc.nownodes.io'].filter(Boolean);
export const callNodes = (env) => [env?.BSC_RPC_KEYED_URL_2, 'https://bsc-rpc.publicnode.com', 'https://bsc.publicnode.com', 'https://bsc.api.pocket.network', env?.BSC_RPC_KEYED_URL].filter(Boolean);
const postJson = (url, body, ms) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) }).then((x) => x.json());

// each part of 60 goes to the first node that answers it whole (a node can answer 200 with an array that carries no
// result: measured 26.8. on four hosts); a call no node answered stays null, as a reverted call does
const REVERTED = /revert|invalid opcode|out of gas|invalid jump|stack/i;
export async function rpcBatch(nodes, calls) {
  if (!calls.length) return [];
  const out = new Array(calls.length).fill(null);
  for (let i = 0; i < calls.length; i += 60) {
    const part = calls.slice(i, i + 60).map((c, k) => ({ jsonrpc: '2.0', id: i + k, method: c[0], params: c[1] }));
    let best = [], whole = false;
    for (const url of [].concat(nodes)) {
      let mine = [];
      try { const r = await postJson(url, part, 20000); mine = (Array.isArray(r) ? r : []).filter((x) => x && x.id >= i && x.id < i + part.length); } catch { /* the next node */ }
      const got = mine.filter((x) => x.result !== undefined);
      // WHOLE = every call has its result or the node's word that the call itself reverted (factory() asked of a
      // contract that is no pool). Anything else ("Rate limit exceeded" for some or all of the sixty, measured 20.12.
      // at bsc.publicnode.com, 2.6 s an answer) is not an answer: the next node is asked, and this one stands last
      // for the rest of the tick, so a node that is limiting costs its wait once and not at every part.
      whole = mine.length === part.length && mine.every((x) => x.result !== undefined || REVERTED.test(String(x.error?.message || '')));
      if (got.length > best.length) best = got;
      if (whole) break;
      if (Array.isArray(nodes) && nodes.indexOf(url) >= 0 && nodes.length > 1) nodes.push(nodes.splice(nodes.indexOf(url), 1)[0]);
    }
    for (const x of best) out[x.id] = x.result; // from no node whole: the most any node gave
  }
  return out;
}
const call = (to, data) => ['eth_call', [{ to, data }, 'latest']];
export function decodeString(hex) {
  try {
    if (!hex || hex === '0x') return null;
    const bytes = (h) => Uint8Array.from(h.match(/../g) || [], (b) => parseInt(b, 16));
    // control characters out, every other letter kept (first live run 5.12.: four.meme symbols in Chinese came back empty)
    const clean = (s) => [...s.replace(/[\u0000-\u001f\u007f�]/g, '').trim()].slice(0, 24).join('') || null;
    if (hex.length === 66) return clean(new TextDecoder().decode(bytes(hex.slice(2)))); // bytes32
    const len = Number(word(hex, 1));
    return clean(new TextDecoder().decode(bytes(hex.slice(130, 130 + len * 2))));
  } catch { return null; }
}

// what each new pool is: [dex, qi, tok, sym, dec] or 'x'
// The meta cache is capped; what goes first is the oldest entry that no followed pool needs. A pool still in the
// window keeps its entry whatever its age (2026-12-14: a leader lost it and every tick threw).
export function pruneMeta(meta, pools, cap) {
  const keys = Object.keys(meta);
  let over = keys.length - cap;
  for (const k of keys) { if (over <= 0) break; if (pools && pools[k]) continue; delete meta[k]; over--; }
  return meta;
}

async function learnPools(url, pools, meta) {
  const fresh = pools.filter((p) => !(p in meta));
  if (!fresh.length) return;
  const r = await rpcBatch(url, fresh.flatMap((p) => [call(p, SEL.factory), call(p, SEL.token0), call(p, SEL.token1)]));
  const need = [];
  fresh.forEach((p, i) => {
    const f = r[3 * i] ? addrOf(r[3 * i]) : null, t0 = r[3 * i + 1] ? addrOf(r[3 * i + 1]) : null, t1 = r[3 * i + 2] ? addrOf(r[3 * i + 2]) : null;
    const F = f && FACTORIES[f];
    if (!F || !t0 || !t1) { meta[p] = 'x'; return; }
    const qi = t1 in QUOTES ? 1 : t0 in QUOTES ? 0 : -1; // the BNB/stable side; WBNB/USDT values as WBNB-quoted
    const qi2 = t0 === WBNB ? 0 : t1 === WBNB ? 1 : qi;
    if (qi2 < 0) { meta[p] = 'x'; return; }
    const tok = qi2 === 0 ? t1 : t0;
    meta[p] = [F.dex, qi2, tok, null, 18, qi2 === 0 ? t0 : t1, F.v];
    need.push(p);
  });
  const s = await rpcBatch(url, need.flatMap((p) => [call(meta[p][2], SEL.symbol), call(meta[p][2], SEL.decimals)]));
  need.forEach((p, i) => { meta[p][3] = decodeString(s[2 * i]) || null; const d = s[2 * i + 1] ? Number(BigInt(s[2 * i + 1])) : 18; meta[p][4] = d >= 0 && d <= 36 ? d : 18; });
}

// AN ANSWER THAT CANNOT BE THE WHOLE RANGE IS NOT TAKEN (2026-12-20). A free node can answer a log read with an empty
// list, or a short one, and no error (Brain Board #142). All of BNB Chain's main AMMs together write about two of these
// events every three blocks (1,324 in 2,000 blocks, measured), so in a range of 300 blocks or more an empty list is no
// answer, and in one of 1,000 or more the last event lies within 400 blocks of the end.
export function wholeAnswer(logs, a, b) {
  if (!Array.isArray(logs)) return false;
  const span = b - a + 1;
  if (span >= 300 && !logs.length) return false;
  if (span >= 1000 && b - parseInt(logs[logs.length - 1].blockNumber, 16) > 400) return false;
  return true;
}
// THE RANGE, PIECE BY PIECE, AND WHAT IS READ IS KEPT (2026-12-20, after the first ticks on live). From Cloudflare's
// addresses pocket answered twelve pieces and refused others, the node behind it needed more than 25 s for a piece, and
// the tick ended after 475 s with nothing kept, so the next one would have read the same stretch again for ever. Now:
//   - the pieces are read in order and the reader stops at the first one nobody answers: what came before it counts,
//     and the caller moves its cursor that far (readTo);
//   - each node is asked only for a size it can answer: a node that names its limit ("block range exceeds maximum
//     500") is asked for that from then on, one that fails without saying why for half the size, and nownodes starts
//     at 500 blocks (it needed ten seconds for that many, measured);
//   - a node that says "too many requests" is left alone for the rest of the tick, never asked twice as often;
//   - after `deadline` no new piece is begun.
// Returns { logs, readTo, said }: readTo is the last block read (from - 1 when nothing was), said what each node
// answered last when it did not carry a piece.
const MIN_PIECE = 50, HEAD_MARGIN = 20, READ_BUDGET_MS = 240000, FAR_BLOCKS = 8000, BACK_STEP = 4000;
const LIMITED = /too many requests|rate.?limit|budget exhausted|quota|limit exceeded$|fetch failed/i;
const HEAVY = /too heavy|too complex|too large|unusually heavy/i;
const START_CAP = { 'public-bsc.nownodes.io': 500 };
export async function readRange(nodes, from, to, via = {}, { deadline = Infinity } = {}) {
  const logs = [], said = {}, cap = {}, off = {};
  const hostOf = (url) => new URL(url).host;
  for (const url of [].concat(nodes)) cap[url] = START_CAP[hostOf(url)] || LX.chunk;
  let a = from, span = LX.chunk;
  while (a <= to && Date.now() < deadline) {
    const open = [].concat(nodes).filter((u) => !off[u] && cap[u] >= MIN_PIECE);
    if (!open.length) break;
    span = Math.max(MIN_PIECE, Math.min(span, Math.max(...open.map((u) => cap[u]))));
    const b = Math.min(to, a + span - 1), size = b - a + 1;
    let got = null;
    for (const url of open) {
      if (cap[url] < size) continue;
      const h = hostOf(url);
      let r = null, word = '';
      try { r = await postJson(url, { jsonrpc: '2.0', id: 1, method: 'eth_getLogs', params: [{ fromBlock: '0x' + a.toString(16), toBlock: '0x' + b.toString(16), topics: [[V2_BURN, V3_BURN, V2_MINT, V3_MINT]] }] }, 25000); } catch (e) { word = String(e?.message || e); }
      if (r && wholeAnswer(r.result, a, b)) { via[h] = (via[h] || 0) + 1; got = r.result; break; }
      if (r) word = Array.isArray(r.result) ? 'an answer that cannot be the whole range (' + r.result.length + ' logs for ' + size + ' blocks)' : JSON.stringify(r.error || r).slice(0, 140);
      said[h] = word.slice(0, 140);
      // "request rejected: too heavy / rate-limited" (pocket, from Cloudflare, for 5,000 blocks of a stretch with seven
      // events a block) is about the size of the piece, not about how often we ask: a smaller piece, not a pause
      if (LIMITED.test(word) && !HEAVY.test(word)) { off[url] = true; continue; }
      const named = /(?:maximum|limited to 0 -|ranges over) (\d+)/i.exec(word);
      cap[url] = Math.min(cap[url], named && Number(named[1]) < size ? Number(named[1]) : Math.floor(size / 2));
    }
    if (!got) { if (size <= MIN_PIECE && ![].concat(nodes).some((u) => !off[u] && cap[u] >= MIN_PIECE)) break; span = Math.floor(size / 2); continue; }
    // one by one, never push(...list): a busy stretch answers with more logs than a call takes arguments (the first
    // tick on live: "Maximum call stack size exceeded" after eight minutes of reading)
    for (const l of got) logs.push(l);
    a = b + 1;
    span = Math.min(LX.chunk, span * 2);
  }
  return { logs, readTo: a - 1, said };
}

// one tick: forward to the head, one stretch backwards while the window is not covered, size of the leaders
export async function liqExitsTick(env, { now = Date.now() } = {}) {
  const url = callNodes(env), logsAt = logNodes(env), via = {}, t0 = Date.now();
  if (await env.AGENT.get('lx:lock')) return { skipped: 'running' };
  await env.AGENT.put('lx:lock', '1', { expirationTtl: 300 });
  try {
    const state = (await env.AGENT.get('lx:state', 'json')) || { v: 1, pools: {} };
    const meta = (await env.AGENT.get('lx:meta', 'json')) || {};
    const [headHex, ans] = await rpcBatch(url, [['eth_blockNumber', []], call(CHAINLINK_BNB_USD, SEL.latestAnswer)]);
    // the logs come from another node than the head: twenty blocks (nine seconds) are left for it to have them too
    const head = parseInt(headHex, 16) - HEAD_MARGIN;
    // not a quiet skip: a tick that read nothing is an error the health check sees (19.12.: "skipped: no head" for 30 h)
    if (!(head > 0)) throw new Error('no node gave the block number');
    const bnbUsd = ans ? Number(BigInt(ans)) / 1e8 : state.bnbUsd;
    if (!(bnbUsd > 0)) throw new Error('no BNB price (Chainlink unread and none kept)');
    const nowSec = Math.floor(now / 1000);
    const tsOf = (block) => nowSec - Math.round((head - block) * LX.sec_per_block);
    const ranges = [];
    const windowStart = head - Math.ceil((LX.window_h * 3600) / LX.sec_per_block);
    // AFTER A STANDSTILL THE NEWEST BLOCKS COME FIRST (20.12., third version of this). Reading on from where it stood
    // meant a day of old blocks before the first new one, through nodes that carried 4,000 blocks a tick while the
    // chain made 2,000. A ledger more than FAR_BLOCKS behind starts again like a new one: the last 2,000 blocks now,
    // then backwards stretch by stretch as the nodes carry it. What it had counted is dropped (the stretches will be
    // read again, and an event must not count twice); hours_covered says how far back the reading goes.
    const jumped = !!state.cursor && head - state.cursor > FAR_BLOCKS;
    if (jumped) state.pools = {};
    const from = jumped || !state.cursor ? head - 2000 : state.cursor + 1;
    const wantTo = Math.min(head, from + LX.per_tick - 1);
    const back = jumped ? from : state.back ?? from;
    const logs = [], deadline = Date.now() + READ_BUDGET_MS;
    // FORWARD, AS FAR AS THE NODES CARRY IT: the cursor moves to the last block read, not to the block wished for; a
    // tick in which no piece was read is an error with what each node said
    let fwdTo = wantTo, newBack = back;
    if (wantTo >= from) {
      const r = await readRange(logsAt, from, wantTo, via, { deadline });
      if (r.readTo < from) throw new Error('no node gave the logs from block ' + from + ': ' + JSON.stringify(r.said).slice(0, 220));
      fwdTo = r.readTo; for (const l of r.logs) logs.push(l);
      ranges.push([from, fwdTo]);
      if (fwdTo < wantTo) Object.assign(via, { stopped_at: fwdTo, said: r.said });
    }
    // BACKWARDS in stretches of BACK_STEP blocks, each taken only whole (it must join the part already read), as many
    // as the nodes carry before the deadline and at most per_tick blocks a tick; only when the way forward is done
    for (let done = 0; fwdTo === wantTo && newBack > windowStart && done < LX.per_tick && Date.now() < deadline; done += BACK_STEP) {
      const lo = Math.max(windowStart, newBack - BACK_STEP);
      const r = await readRange(logsAt, lo, newBack - 1, via, { deadline });
      if (r.readTo !== newBack - 1) { Object.assign(via, { back_stopped_at: newBack, said: r.said }); break; }
      for (const l of r.logs) logs.push(l);
      ranges.push([lo, newBack - 1]); newBack = lo;
    }
    const evs = logs.map(decodeBurn).filter((e) => e && (e.a0 > 0n || e.a1 > 0n));
    // only pools that lost liquidity are looked up (the adds of every other pool are ten times as many and never count)
    await learnPools(url, [...new Set(evs.filter((e) => !e.add || state.pools[e.pool]).map((e) => e.pool))], meta);
    // V3 prices of the pools that removed something this tick
    const v3 = [...new Set(evs.filter((e) => e.v === 3 && Array.isArray(meta[e.pool])).map((e) => e.pool))];
    const s0 = await rpcBatch(url, v3.map((p) => call(p, SEL.slot0)));
    const px = Object.fromEntries(v3.map((p, i) => [p, s0[i] ? v3OtherInQuote(word(s0[i], 0), meta[p][1], 18, meta[p][4]) : 0]));
    let counted = 0;
    const valued = [];
    const outNow = new Set(); // pools with a removal worth counting in this tick
    for (const e of evs) {
      const m = meta[e.pool];
      if (!Array.isArray(m)) continue;
      const quoteUsd = m[5] === WBNB ? bnbUsd : 1;
      const usd = valueOf(e, { v: m[6], qi: m[1], dec: m[4] }, quoteUsd, px[e.pool] || 0);
      if (!(usd > 0) || !isFinite(usd) || usd > 5e8) continue;
      if (!e.add && usd < LX.min_event_usd) continue;
      if (!e.add) outNow.add(e.pool);
      valued.push([e, m, usd]);
    }
    for (const [e, m, usd] of valued) {
      // an add counts against a pool we follow (one that lost liquidity in this tick or in the window)
      if (e.add && !outNow.has(e.pool) && !state.pools[e.pool]) continue;
      const p = (state.pools[e.pool] ||= { dex: m[0], q: m[5], tok: m[2], sym: m[3], hours: {} });
      const h = Math.floor(tsOf(e.block) / 3600);
      const b = (p.hours[h] ||= [0, 0, 0]);
      if (e.add) { b[2] = (b[2] || 0) + usd; continue; }
      b[0] += usd; b[1] += 1;
      if (!p.big || usd > p.big.usd || p.big.h < Math.floor(nowSec / 3600) - LX.window_h) p.big = { usd, tx: e.tx, to: e.to, block: e.block, h };
      if (!p.last || e.block > p.last) p.last = e.block;
      counted++;
    }
    // forget what left the window
    const oldest = Math.floor(nowSec / 3600) - LX.window_h;
    for (const [k, p] of Object.entries(state.pools)) {
      for (const h of Object.keys(p.hours)) if (Number(h) < oldest) delete p.hours[h];
      if (!Object.keys(p.hours).length) delete state.pools[k];
    }
    // the size now of the leaders (what share of the pool left)
    const lead = rankExits(state.pools, nowSec, { minUsd: 1000, limit: LX.sized }).map((r) => r.pool);
    // a leader without a symbol is asked again (the decoder dropped non-Latin symbols until 5.12.)
    // A LEADER WHOSE META WAS PRUNED IS LEARNED AGAIN (2026-12-14): the cache dropped its oldest 8,000th entry while that
    // pool was still a leader of the window; m[6] on undefined threw in every tick from 08:30 to 11:30 UTC, the list
    // stood still at 08:15 and the health alarm went to the operator. A pool that cannot be learned is left unsized
    await learnPools(url, lead.filter((p) => !Array.isArray(meta[p])), meta);
    const noSym = lead.filter((p) => !state.pools[p].sym && Array.isArray(meta[p]));
    const sy = await rpcBatch(url, noSym.map((p) => call(meta[p][2], SEL.symbol)));
    noSym.forEach((p, i) => { const s = decodeString(sy[i]); if (s) { state.pools[p].sym = s; meta[p][3] = s; } });
    const sz = await rpcBatch(url, lead.flatMap((p) => { const P = state.pools[p], m = Array.isArray(meta[p]) ? meta[p] : []; return [call(P.q, SEL.balanceOf + p.slice(2).padStart(64, '0')), call(P.tok, SEL.balanceOf + p.slice(2).padStart(64, '0')), m[6] === 3 ? call(p, SEL.slot0) : call(p, SEL.getReserves)]; }));
    lead.forEach((p, i) => {
      const P = state.pools[p], m = meta[p], quoteUsd = P.q === WBNB ? bnbUsd : 1;
      const q = sz[3 * i] ? Number(BigInt(sz[3 * i])) / 1e18 : null;
      if (q == null || !Array.isArray(m)) return;
      if (m[6] === 2) { P.nowUsd = 2 * q * quoteUsd; }
      else { const o = sz[3 * i + 1] ? Number(BigInt(sz[3 * i + 1])) / 10 ** m[4] : 0; const pr = sz[3 * i + 2] ? v3OtherInQuote(word(sz[3 * i + 2], 0), m[1], 18, m[4]) : 0; P.nowUsd = sizeOf(q, o, pr, quoteUsd); }
      if (!P.sym && Array.isArray(m)) P.sym = m[3];
    });
    state.cursor = fwdTo >= from ? fwdTo : state.cursor || head;
    state.back = newBack;
    state.coveredFrom = tsOf(Math.max(state.back, windowStart));
    state.cursorTs = tsOf(state.cursor); // the time of the last block read: the cover ends here (coverOf)
    state.at = new Date(now).toISOString();
    state.bnbUsd = bnbUsd;
    // the meta cache keeps its newest entries, and every pool the window still follows
    pruneMeta(meta, state.pools, LX.meta_cap);
    await env.AGENT.put('lx:state', JSON.stringify(state));
    await env.AGENT.put('lx:meta', JSON.stringify(meta));
    return { ranges, logs: logs.length, counted, pools: Object.keys(state.pools).length, behind_blocks: head - state.cursor, via, seconds: Math.round((Date.now() - t0) / 1000) };
  } catch (e) {
    // what stopped it, with the nodes that had answered and the time it took (lx:last shows it)
    throw new Error(String(e?.message || e).slice(0, 120) + ' · logs via ' + JSON.stringify(via) + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s');
  } finally {
    await env.AGENT.delete('lx:lock').catch(() => {});
  }
}

export async function handleLiqExits(request, env) {
  const u = new URL(request.url);
  const hours = Math.min(24, Math.max(1, Number(u.searchParams.get('hours')) || 24));
  const minUsd = Math.max(1000, Number(u.searchParams.get('min_usd')) || LX.default_min_usd);
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get('limit')) || 50));
  const state = await env.AGENT.get('lx:state', 'json');
  const tok = String(u.searchParams.get('token') || '').trim().toLowerCase();
  if (tok) {
    if (!/^0x[0-9a-f]{40}$/.test(tok)) return new Response(JSON.stringify({ error: 'token must be a BSC address (0x + 40 hex)' }), { status: 400, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
    return new Response(JSON.stringify(tokenExits(state, tok, { hours }), null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=120' } });
  }
  const body = publicView(state, { hours, minUsd, limit });
  body.docs = `${ORIGIN}/liquidity-exits`;
  return new Response(JSON.stringify(body, null, 2), { headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=120' } });
}
