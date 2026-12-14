// WHERE LIQUIDITY IS LEAVING — every BSC pool, the last 24 hours (2026-12-05).
//
// WHY. The operator, 5.12., the whole market falling: "what can we do that is useful for $BOBAI and the community?"
// In a crash the quiet exits come first: the people who provided a pool's liquidity take it out, and the holders of
// that token find out when their sell no longer fills. The rug watch (rug-watch.js) sees that for a token an agent
// registered; nobody shows it for the whole chain. This does: every liquidity removal on BNB Chain's main AMMs,
// valued in USD, summed per pool over 24 h, ranked — with how much of the pool that was and who took the largest one.
//
// WHAT IS COUNTED. One event per removal, read from the chain with one address-less eth_getLogs per stretch of blocks
// (only NodeReal, BSC_RPC_KEYED_URL, answers that; the public nodes refuse it):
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

export function publicView(state, { hours = 24, minUsd = LX.default_min_usd, limit = 50, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const covered = state && state.coveredFrom ? Math.min(hours, Math.max(0, (nowSec - state.coveredFrom) / 3600)) : 0;
  const rows = rankExits(state?.pools, nowSec, { hours, minUsd, limit });
  return {
    what_this_is: 'Where liquidity is leaving on BNB Chain: every removal of liquidity from a PancakeSwap V2/V3, Uniswap V2/V3 or Biswap pool with a BNB or dollar-stable side, valued in USD, netted against the liquidity added back to the same pool and ranked by that net outflow, largest first. Read from the chain by our own node (eth_getLogs), no third-party API.',
    window_hours: hours,
    hours_covered: Number(covered.toFixed(1)),
    min_usd: minUsd,
    updated: state?.at || null,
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
  const covered = state && state.coveredFrom ? Math.min(hours, Math.max(0, (nowSec - state.coveredFrom) / 3600)) : 0;
  return {
    token: t, window_hours: hours, hours_covered: Number(covered.toFixed(1)), updated: state?.at || null,
    net_out_usd: Math.round(rows.reduce((a, r) => a + r.usd, 0)),
    pools: rows.map(({ pool, usd, removed, added, n, share, p }) => ({
      pool, dex: p.dex, quote: QUOTES[p.q]?.sym || null, net_out_usd: Math.round(usd), removed_usd: Math.round(removed), added_usd: Math.round(added), removals: n,
      pool_now_usd: p.nowUsd != null ? Math.round(p.nowUsd) : null, share_removed: share != null ? Number((share * 100).toFixed(1)) : null,
      largest: p.big ? { usd: Math.round(p.big.usd), tx: p.big.tx, to: p.big.to || null, block: p.big.block } : null,
    })),
  };
}

// ---------- chain ----------
async function rpcBatch(url, calls) {
  if (!calls.length) return [];
  const out = new Array(calls.length).fill(null);
  for (let i = 0; i < calls.length; i += 60) {
    const part = calls.slice(i, i + 60).map((c, k) => ({ jsonrpc: '2.0', id: i + k, method: c[0], params: c[1] }));
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(part), signal: AbortSignal.timeout(20000) }).then((x) => x.json());
      for (const x of Array.isArray(r) ? r : []) if (x && x.result !== undefined) out[x.id] = x.result;
    } catch {}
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

async function readRange(url, from, to) {
  const logs = [];
  for (let a = from; a <= to; a += LX.chunk) {
    const b = Math.min(to, a + LX.chunk - 1);
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getLogs', params: [{ fromBlock: '0x' + a.toString(16), toBlock: '0x' + b.toString(16), topics: [[V2_BURN, V3_BURN, V2_MINT, V3_MINT]] }] }), signal: AbortSignal.timeout(25000) }).then((x) => x.json());
    if (!Array.isArray(r.result)) throw new Error('getLogs ' + a + '-' + b + ': ' + JSON.stringify(r.error || r).slice(0, 120));
    logs.push(...r.result);
  }
  return logs;
}

// one tick: forward to the head, one stretch backwards while the window is not covered, size of the leaders
export async function liqExitsTick(env, { now = Date.now() } = {}) {
  const url = env.BSC_RPC_KEYED_URL;
  if (!url) return { skipped: 'no keyed node' };
  if (await env.AGENT.get('lx:lock')) return { skipped: 'running' };
  await env.AGENT.put('lx:lock', '1', { expirationTtl: 300 });
  try {
    const state = (await env.AGENT.get('lx:state', 'json')) || { v: 1, pools: {} };
    const meta = (await env.AGENT.get('lx:meta', 'json')) || {};
    const [headHex, ans] = await rpcBatch(url, [['eth_blockNumber', []], call(CHAINLINK_BNB_USD, SEL.latestAnswer)]);
    const head = parseInt(headHex, 16);
    if (!(head > 0)) return { skipped: 'no head' };
    const bnbUsd = ans ? Number(BigInt(ans)) / 1e8 : state.bnbUsd;
    if (!(bnbUsd > 0)) return { skipped: 'no BNB price' };
    const nowSec = Math.floor(now / 1000);
    const tsOf = (block) => nowSec - Math.round((head - block) * LX.sec_per_block);
    const ranges = [];
    const from = state.cursor ? state.cursor + 1 : head - 2000;
    const fwdTo = Math.min(head, from + LX.per_tick - 1);
    if (fwdTo >= from) ranges.push([from, fwdTo]);
    const windowStart = head - Math.ceil((LX.window_h * 3600) / LX.sec_per_block);
    const back = state.back ?? from;
    if (back > windowStart) ranges.push([Math.max(windowStart, back - LX.per_tick), back - 1]);
    const logs = [];
    for (const [a, b] of ranges) logs.push(...(await readRange(url, a, b)));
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
    state.back = ranges[1] ? ranges[1][0] : back;
    state.coveredFrom = tsOf(Math.max(state.back, windowStart));
    state.at = new Date(now).toISOString();
    state.bnbUsd = bnbUsd;
    // the meta cache keeps its newest entries, and every pool the window still follows
    pruneMeta(meta, state.pools, LX.meta_cap);
    await env.AGENT.put('lx:state', JSON.stringify(state));
    await env.AGENT.put('lx:meta', JSON.stringify(meta));
    return { ranges, logs: logs.length, counted, pools: Object.keys(state.pools).length };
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
