// BOBAI NFT Mint Worker — Cloudflare Worker
// Cron every minute: detects BOBAI buys ≥ $100 on PancakeSwap, rolls a rarity
// per the drop matrix, and mints a BobaiBuyDrops NFT to the buyer wallet.

import { createPublicClient, createWalletClient, http, fallback, parseAbi, encodeFunctionData, keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bsc } from 'viem/chains';

// ===== Constants =====
const BOBAI_PAIR  = '0x6eadd4cb786898b34929444988380ed0cc6fd9a6';
const BOBAI_TOKEN = '0x245c386dcfed896f5c346107596141e5edcbffff';
const SWAP_TOPIC  = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822';
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const DEAD        = '0x000000000000000000000000000000000000dead';
const ZERO_ADDR   = '0x0000000000000000000000000000000000000000';

const RPC_DATASEED = [
  'https://bsc-dataseed1.binance.org',
  'https://bsc-dataseed2.binance.org',
  'https://bsc-dataseed3.binance.org',
];

const LOGS_RPC = [
  'https://bsc-rpc.publicnode.com',
  'https://bsc-pokt.nodies.app',
  'https://bsc.publicnode.com',
];
const LOGS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// USD threshold per tier — descending so first match wins
const TIER_THRESHOLDS = [
  [2500, 5, 'KRAKEN'],
  [1000, 4, 'THUNDER'],
  [ 500, 3, 'WHALE'],
  [ 250, 2, 'HUGE'],
  [ 150, 1, 'BIG'],
  [ 100, 0, 'NICE'],
];

// Per-cell caps (tier × rarity) — HARD limits. For a buy's tier, rarity is
// rolled weighted by that tier's REMAINING cell slots (cap − already minted), so:
//  · existing mints count against their cell (they are not additional to it),
//  · every cell stops dead at its cap,
//  · each tier row is strictly Common-most → Immortal-rarest (no value inversions,
//    no duplicate counts in a row — the one exception is KRAKEN M=L=3, which is
//    mathematically forced: 7 distinct positive descending values need ≥28 but
//    KRAKEN has only 25 slots),
//  · rare rarities are guaranteed a slot in the top tiers (KRAKEN keeps 1 Immortal
//    instead of statistically getting none).
// Row sums = tier caps [1000,500,250,100,50,25]; column sums = rarity targets
// [799,496,297,162,90,56,25]; grand total = 1925.
//                    C     U    R    M   L   A   I
const CELL_CAP = [
  /* 0 NICE    */ [425, 264, 154, 80, 41, 27,  9],
  /* 1 BIG     */ [212, 126,  76, 42, 23, 14,  7],
  /* 2 HUGE    */ [104,  64,  38, 21, 12,  7,  4],
  /* 3 WHALE   */ [ 34,  26,  16, 10,  7,  4,  3],
  /* 4 THUNDER */ [ 17,  11,   9,  6,  4,  2,  1],
  /* 5 KRAKEN  */ [  7,   5,   4,  3,  3,  2,  1],
];
const RARITY_NAME = ['Common','Uncommon','Rare','Mythical','Legendary','Ancient','Immortal'];

// Bot wallets that buy on behalf of the project — they should never receive NFTs
const IGNORED_WALLETS = new Set([
  '0xdefc0e900dfc83e207902cf22265ae63f94c01ce', // buyback bot
  '0x15ba17075ef5e0736292b030e3715d9100fe3d38', // dev buyback bot
]);

const NFT_ABI = parseAbi([
  'function mintTo(address to, uint8 tier, uint8 rarity) external returns (uint256)',
  'function getTiers() external view returns (uint256[6] mintedArr, uint256[6] capArr)',
  'function nextId() view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
  'function rarityOf(uint256) view returns (uint8)',
  'function tierOf(uint256) view returns (uint8)',
]);

// ===== RPC helpers =====

async function rpcCall(method, params) {
  for (const rpc of RPC_DATASEED) {
    try {
      const r = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(15000),   // a node that hangs must not hold the run (and its lock)
      });
      const d = await r.json();
      if (d.result !== undefined && d.result !== null) return d.result;
    } catch {}
  }
  return null;
}

async function tryGetLogs(rpc, fromBlock, toBlock) {
  try {
    const r = await fetch(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': LOGS_UA },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'eth_getLogs',
        params: [{ address: BOBAI_PAIR, topics: [SWAP_TOPIC], fromBlock, toBlock }],
      }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    return Array.isArray(d.result) ? d.result : null;
  } catch {
    return null;
  }
}

// Compute the live on-chain holder count by reading ownerOf(tokenId) for every
// minted token. Cached 60s in KV to bound RPC load. The collection caps at 1925
// tokens — at full cap this is ~1925 eth_calls per cache miss (~12/h). Works
// against any plain BSC dataseed (no keyed RPC required, unlike eth_getLogs).
async function getHolderState(env, contractAddr) {
  const cacheRaw = await env.KV.get('holders_cache_v1');
  if (cacheRaw) {
    try {
      const c = JSON.parse(cacheRaw);
      const nowSec = Math.floor(Date.now() / 1000);
      if (c && c.ts && c.data && (nowSec - c.ts) < 60) return c.data;
    } catch {}
  }

  const client = createPublicClient({ chain: bsc, transport: http(RPC_DATASEED[0]) });
  let nextId;
  try {
    nextId = await client.readContract({
      address: contractAddr, abi: NFT_ABI, functionName: 'nextId',
    });
  } catch (e) {
    return null;
  }
  const tokenCount = Number(nextId) - 1;
  if (tokenCount <= 0) {
    const data = { holders: 0, tokens: 0 };
    try {
      await env.KV.put('holders_cache_v1', JSON.stringify({
        ts: Math.floor(Date.now() / 1000), data,
      }), { expirationTtl: 300 });
    } catch {}
    return data;
  }

  // Bound parallelism so we don't hammer a single dataseed.
  const CONCURRENCY = 8;
  const owners = new Array(tokenCount);
  let idx = 0;
  async function worker() {
    while (true) {
      const my = idx++;
      if (my >= tokenCount) return;
      const tokenId = BigInt(my + 1);
      try {
        const o = await client.readContract({
          address: contractAddr, abi: NFT_ABI, functionName: 'ownerOf', args: [tokenId],
        });
        owners[my] = (o || '').toLowerCase();
      } catch {
        owners[my] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const ownerList = owners.filter(a => a && a !== ZERO_ADDR);
  if (ownerList.length === 0) return null;
  const data = {
    holders: new Set(ownerList).size,
    tokens: ownerList.length,
  };
  try {
    await env.KV.put('holders_cache_v1', JSON.stringify({
      ts: Math.floor(Date.now() / 1000), data,
    }), { expirationTtl: 300 });
  } catch {}
  return data;
}

// No narrow-window fallback here: since 2026-06/07 the free endpoints reject
// anything further back than ~150 blocks ("archive"), and a fallback that
// returns only the tail of the requested range makes the caller silently skip
// the untouched blocks — that's how the 13.7. $109 buy lost its mint. Callers
// scan in ≤50-block chunks instead and simply retry a failed chunk next run.
async function getSwapLogs(fromBlock, toBlock, env) {
  // URL_2 (PublicNode personal, unmetered) first, NodeReal second — see the
  // same note in worker-tg-bot. Order only, the answers are identical.
  const keyed = [env.BSC_RPC_KEYED_URL_2, env.BSC_RPC_KEYED_URL].filter(Boolean);
  for (const rpc of [...keyed, ...LOGS_RPC]) {
    const r = await tryGetLogs(rpc, fromBlock, toBlock);
    if (r !== null) return r;
  }
  return null;
}

// BNB/USD price — on-chain Chainlink oracle on BSC. No external API dependency.
// Chainlink BNB/USD: 0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE (8 decimals).
const CHAINLINK_BNB_USD = '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE';
async function getBnbUsd() {
  try {
    // latestAnswer() function selector = 0x50d25bcd
    const data = await rpcCall('eth_call', [{ to: CHAINLINK_BNB_USD, data: '0x50d25bcd' }, 'latest']);
    if (!data || data === '0x') return null;
    const raw = BigInt(data);
    const price = Number(raw) / 1e8;
    return price > 1 ? price : null;
  } catch { return null; }
}

// ===== Roll + tier =====

// Resolve the real end-holder of a buy by following BOBAI Transfer events in the
// tx and picking the address with the largest net positive BOBAI inflow.
// tx.from is unreliable: BNB buys route straight through PancakeSwap (from = user,
// fine), but USDT/aggregator buys (Binance DEX Router → 1inch settlement → user)
// submit the tx from a relayer/settlement contract, so the NFT would wrongly land
// there. The token itself always ends up at the buyer, so we trace it instead.
async function resolveBuyer(txHash) {
  const receipt = await rpcCall('eth_getTransactionReceipt', [txHash]);
  if (!receipt || !Array.isArray(receipt.logs)) return null;
  const net = new Map();
  for (const l of receipt.logs) {
    if ((l.address || '').toLowerCase() !== BOBAI_TOKEN) continue;
    if ((l.topics?.[0] || '').toLowerCase() !== TRANSFER_TOPIC) continue;
    if (l.topics.length !== 3) continue;
    const from = ('0x' + l.topics[1].slice(-40)).toLowerCase();
    const to   = ('0x' + l.topics[2].slice(-40)).toLowerCase();
    let amt;
    try { amt = BigInt(l.data); } catch { continue; }
    net.set(from, (net.get(from) || 0n) - amt);
    net.set(to,   (net.get(to)   || 0n) + amt);
  }
  // Plumbing addresses that are never the buyer (token contract = tax sink, the
  // LP pair, dead/zero). Routers net ~0 and lose to the buyer's positive delta.
  const EXCLUDE = new Set([BOBAI_TOKEN, BOBAI_PAIR, DEAD, ZERO_ADDR]);
  let best = null, bestDelta = 0n;
  for (const [addr, delta] of net) {
    if (EXCLUDE.has(addr) || IGNORED_WALLETS.has(addr)) continue;
    if (delta > bestDelta) { bestDelta = delta; best = addr; }
  }
  return best;
}

// ONE TRANSACTION, ONE BUY (2026-09-18). An aggregator splits an order into
// several swaps on this pair inside one transaction (0x531f2bfb…: two swaps of
// 0.2436 + 0.2427 WBNB, $366 together). Read log by log with the transaction
// marked done after its first log, that buy was a $184 one — alerted as half
// of itself and given the NFT of the tier below. The logs of one pair are
// folded per transaction first: WBNB in and BOBAI out summed over its buy
// swaps, in the order the transactions appeared. Sells (the opposite
// direction) carry nothing in these two fields and fold to nothing. Pure.
export function foldBuysByTx(logs) {
  const byTx = new Map();
  for (const log of logs || []) {
    const d = String(log.data || '').slice(2);
    if (d.length < 256) continue;
    const amount1In = BigInt('0x' + d.slice(64, 128));    // WBNB in
    const amount0Out = BigInt('0x' + d.slice(128, 192));  // BOBAI out
    if (!(amount1In > 0n && amount0Out > 0n)) continue;
    const tx = log.transactionHash;
    const b = byTx.get(tx) || { transactionHash: tx, blockNumber: log.blockNumber, amount1In: 0n, amount0Out: 0n, swaps: 0 };
    b.amount1In += amount1In; b.amount0Out += amount0Out; b.swaps += 1;
    byTx.set(tx, b);
  }
  return [...byTx.values()];
}

// How many runs in a row a buy's mint may fail before it is given up (a run is a minute).
// ONLY THE BUY'S OWN FAULT COUNTS TO 30 (2026-11-16, A-Z review 15.11.): every failure counted, so a relayer out of gas
// or a node down for half an hour gave the buy at the head up — and the next, and the next: an NFT lost every 30 minutes
// of an outage, the 18.9. loss again in slow motion. Now a mint the contract refuses (a recipient that cannot take an
// NFT: the estimate or the block reverts) counts to MINT_TRIES; a failure of the road (gas, nonce, a node, a timeout,
// a mint still in the mempool) counts to OUTAGE_TRIES, a day — never for ever, so one buy cannot hold up every buy after
// it. A buy given up is kept in KV mint_given_up, shown on /drops and read by the health check.
export const MINT_TRIES = 30;
export const OUTAGE_TRIES = 1440;
export function mintFault(e) {
  const m = String((e && (e.shortMessage || e.message)) || e || '');
  if (/insufficient funds|exceeds the balance|nonce|timed? ?out|timeout|fetch failed|HTTP request failed|rate limit|\bstatus:? ?(?:429|50[0-9])\b|still not mined|underpriced|network|socket|ECONN/i.test(m)) return 'road';
  if (/revert/i.test(m) || /ContractFunctionRevertedError|ContractFunctionExecutionError/.test(String(e && e.name))) return 'buy';
  return 'road';
}
// pure: one more failure on the count of a buy (old rows were a bare number = the buy's own count)
export function nextTries(prev, fault) {
  const t = typeof prev === 'number' ? { buy: prev, road: 0 } : { buy: (prev && prev.buy) || 0, road: (prev && prev.road) || 0 };
  t[fault === 'buy' ? 'buy' : 'road']++;
  const giveUp = t.buy >= MINT_TRIES ? `the mint was refused ${t.buy} runs in a row (a recipient that cannot take an NFT)` : t.road >= OUTAGE_TRIES ? `the road failed ${t.road} runs in a row (a day: relayer, gas or nodes)` : null;
  return { tries: t, giveUp };
}

function tierFromUsd(usd) {
  for (const [min, t] of TIER_THRESHOLDS) if (usd >= min) return t;
  return -1;
}

// Roll a rarity weighted by REMAINING slots. `remaining[i]` = CELL_CAP[tier][i]
// minus how many of that rarity are already minted in this tier. Rarities at 0
// can't be drawn, so each cell caps hard at its target and the collection
// converges exactly to the matrix. Returns -1 if the row is full.
function rollRarity(remaining) {
  const tot = remaining.reduce((a, b) => a + (b > 0 ? b : 0), 0);
  if (tot <= 0) return -1;
  let r = Math.random() * tot;
  for (let i = 0; i < remaining.length; i++) {
    const w = remaining[i] > 0 ? remaining[i] : 0;
    r -= w;
    if (r < 0) return i;
  }
  return remaining.findIndex(x => x > 0);
}

// Current minted-count per cell (tier × rarity), read from chain. Cached in KV
// as {counts:6×7, upTo}; each run only enumerates tierOf()/rarityOf() for tokens
// newer than the cached high-water mark, so cost stays tiny. Chain is the source
// of truth — the manual gift mint (#17) and any future out-of-band mint are
// picked up here. Throws on a partial RPC failure so the caller bails without
// minting on a wrong count (rather than under-counting and overshooting a cap).
async function getCellMinted(env, contract, publicClient) {
  let counts = Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0, 0]);
  let upTo = 0;
  const raw = await env.KV.get('cell_minted');
  if (raw) {
    try {
      const c = JSON.parse(raw);
      if (Array.isArray(c.counts) && c.counts.length === 6
          && c.counts.every(row => Array.isArray(row) && row.length === 7)
          && Number.isInteger(c.upTo)) {
        counts = c.counts.map(row => row.slice());
        upTo = c.upTo;
      }
    } catch {}
  }
  const nextId = Number(await publicClient.readContract({
    address: contract, abi: NFT_ABI, functionName: 'nextId',
  }));
  const total = nextId - 1;
  for (let id = upTo + 1; id <= total; id++) {
    const [tt, rr] = await Promise.all([
      publicClient.readContract({ address: contract, abi: NFT_ABI, functionName: 'tierOf', args: [BigInt(id)] }),
      publicClient.readContract({ address: contract, abi: NFT_ABI, functionName: 'rarityOf', args: [BigInt(id)] }),
    ]);
    const t = Number(tt), r = Number(rr);
    if (t >= 0 && t < 6 && r >= 0 && r < 7) counts[t][r]++;
  }
  await env.KV.put('cell_minted', JSON.stringify({ counts, upTo: total }));
  return counts;
}

// ===== One run at a time, one NFT per buy (2026-10-23) =====
// Operator, 23.10.: "the whale buy of 16:46 shows twice in the terminal, with two NFTs — it was one buy". It was minted
// twice: #209 and #210 for buy 0x7380aa63…, same block, three seconds apart. The cron fires every minute and a run can
// last longer (it waits up to 45 s for each mint's receipt), so two runs overlapped; both read processed_txs and
// mint_pending from KV before either wrote them, and both minted. KV is eventually consistent, so even a run that starts
// after another has finished can read the old list. Two guards in a Durable Object, which is consistent:
//   the lock    a run holds a lease (LOCK_MS) and a second run that finds it held does nothing this minute
//   the mark    every minted buy is marked with its mint transaction; a buy already marked is never minted again
// A gate that cannot be asked means no mint this minute (the next run tries again) — a late NFT, never a second one.
const LOCK_MS = 15 * 60 * 1000;          // the longest a scheduled run can live; a crashed run frees it by then
const MARK_KEEP_MS = 60 * 86400 * 1000;  // marks kept 60 days, far past any rescan of the chain
export class MintGate {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const u = new URL(request.url), now = Date.now(), s = this.state.storage;
    if (u.pathname === '/lock') {
      const until = await s.get('lock');
      if (until && until > now) return Response.json({ locked: false, until });
      const run = u.searchParams.get('run') || String(now);
      await s.put('lock', now + LOCK_MS); await s.put('lock_run', run);
      return Response.json({ locked: true, run });
    }
    if (u.pathname === '/unlock') {
      if ((await s.get('lock_run')) === u.searchParams.get('run')) { await s.delete('lock'); await s.delete('lock_run'); }
      return Response.json({ unlocked: true });
    }
    const k = u.searchParams.get('k');
    if (!k) return new Response('{"error":"no key"}', { status: 400 });
    if (u.pathname === '/minted') return Response.json({ minted: (await s.get('m:' + k)) || null, pending: (await s.get('p:' + k)) || null });
    // a mint signed and about to be sent (its hash known before the broadcast): kept until the receipt says how it went
    if (u.pathname === '/pending') { await s.put('p:' + k, { ...(await request.json()), at: now }); return Response.json({ pending: true }); }
    if (u.pathname === '/unpending') { await s.delete('p:' + k); return Response.json({ unpending: true }); }
    if (u.pathname === '/mark') {
      await s.put('m:' + k, { mintTx: u.searchParams.get('tx') || null, at: now });
      await s.delete('p:' + k);
      if (Math.random() < 0.02) {
        const all = await s.list({ prefix: 'm:' });
        const old = [...all].filter(([, v]) => now - (v?.at || 0) >= MARK_KEEP_MS).map(([key]) => key);
        if (old.length) await s.delete(old.slice(0, 128));
      }
      return Response.json({ marked: true });
    }
    return new Response('{"error":"unknown"}', { status: 404 });
  }
}
const gateOf = (env) => (env && env.MINT_GATE ? env.MINT_GATE.get(env.MINT_GATE.idFromName('mint')) : null);
// { ok, run } — ok false: another run holds the lock, or the gate could not be asked. No gate bound (a local run): ok.
export async function lockRun(env) {
  const g = gateOf(env); if (!g) return { ok: true, run: null };
  try { const run = String(Date.now()) + Math.random().toString(36).slice(2, 8); const j = await (await g.fetch(`https://gate/lock?run=${run}`)).json(); return { ok: !!j.locked, run, until: j.until }; }
  catch (e) { return { ok: false, error: String(e.message || e) }; }
}
export async function unlockRun(env, run) { const g = gateOf(env); if (!g || !run) return; try { await g.fetch(`https://gate/unlock?run=${run}`); } catch { /* the lease runs out */ } }
// the mint already made for this buy ({ mintTx, at }), null if none; throws when the gate cannot be asked
export async function mintedFor(env, buyTx) { return (await gateStateOf(env, buyTx)).minted; }
// { minted, pending }: pending = a mint signed and sent (or about to be) whose receipt has not been seen -
// { mintTx, nonce, serialized, tier, rarity, buyer, at }. Throws when the gate cannot be asked.
export async function gateStateOf(env, buyTx) { const g = gateOf(env); if (!g) return { minted: null, pending: null }; const j = await (await g.fetch(`https://gate/minted?k=${String(buyTx).toLowerCase()}`)).json(); return { minted: j.minted || null, pending: j.pending || null }; }
export async function setPending(env, buyTx, p) { const g = gateOf(env); if (!g) return; const r = await g.fetch(`https://gate/pending?k=${String(buyTx).toLowerCase()}`, { method: 'POST', body: JSON.stringify(p) }); if (!r.ok) throw new Error('gate refused the pending mint'); }
export async function clearPending(env, buyTx) { const g = gateOf(env); if (!g) return; await g.fetch(`https://gate/unpending?k=${String(buyTx).toLowerCase()}`); }
export async function markMinted(env, buyTx, mintTx) { const g = gateOf(env); if (!g) return; await g.fetch(`https://gate/mark?k=${String(buyTx).toLowerCase()}&tx=${mintTx}`); }

// ===== Main scheduled handler =====

const mintWorker = {
  // Public read-only endpoint so dashboards can fetch the drop ledger
  // without depending on RPC archive providers (publicnode now needs a token
  // for wide block ranges). Worker writes drops to KV on each mint;
  // dashboard fetches from here.
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/drops' || url.pathname === '/api/drops') {
      const raw = await env.KV.get('recent_drops');
      const drops = raw ? JSON.parse(raw) : [];
      // the buys given up without an NFT (mint_given_up, 2026-11-16): said beside the drops, read by the health check
      const given_up = JSON.parse((await env.KV.get('mint_given_up')) || '[]');
      // where the cron has read the chain to (A-Z 2026-12-13): a dead cron mints nothing and gives nothing up, so the drops
      // alone could not tell it from a quiet week; the health check compares this block with the chain's head
      const scanned_to = Number(await env.KV.get('last_block')) || null;
      return new Response(JSON.stringify({ drops, given_up, scanned_to }), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=10',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
    if (url.pathname === '/holders' || url.pathname === '/api/holders') {
      const contract = env.NFT_CONTRACT_ADDRESS;
      if (!contract) {
        return new Response(JSON.stringify({ error: 'no contract configured' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        });
      }
      const data = await getHolderState(env, contract);
      if (data === null) {
        return new Response(JSON.stringify({ error: 'all rpc failed' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        });
      }
      return new Response(JSON.stringify(data), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=30',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
    if (url.pathname === '/cells' || url.pathname === '/api/cells') {
      const contract = env.NFT_CONTRACT_ADDRESS;
      let counts = null;
      const raw = await env.KV.get('cell_minted');
      if (raw) { try { const c = JSON.parse(raw); if (Array.isArray(c.counts)) counts = c.counts; } catch {} }
      if (!counts && contract) {
        try {
          const publicClient = createPublicClient({ chain: bsc, transport: http(RPC_DATASEED[0]) });
          counts = await getCellMinted(env, contract, publicClient);
        } catch {}
      }
      if (!counts) counts = Array.from({ length: 6 }, () => [0, 0, 0, 0, 0, 0, 0]);
      return new Response(JSON.stringify({ cells: counts }), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=15',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }
    return new Response('bobai-nft-mint', { status: 200 });
  },

  async scheduled(event, env, ctx) {
    const lock = await lockRun(env);
    if (!lock.ok) { console.log(`[lock] another run holds the mint lock${lock.until ? ' until ' + new Date(lock.until).toISOString() : ''}${lock.error ? ' (gate: ' + lock.error + ')' : ''} — nothing this minute`); return; }
    try { await mintWorker.runMint(env); } finally { await unlockRun(env, lock.run); }
  },

  async runMint(env) {
    if (!env.NFT_RELAYER_PRIVATE_KEY) { console.error('FATAL: NFT_RELAYER_PRIVATE_KEY missing'); return; }
    if (!env.NFT_CONTRACT_ADDRESS)    { console.error('FATAL: NFT_CONTRACT_ADDRESS missing'); return; }

    const account = privateKeyToAccount(env.NFT_RELAYER_PRIVATE_KEY);
    // three nodes, not one (2026-11-16): a dataseed that does not answer is passed over, the signed transaction is the same
    const roads = fallback(RPC_DATASEED.map((u) => http(u, { timeout: 20000 })));
    const publicClient = createPublicClient({ chain: bsc, transport: roads });
    const wallet = createWalletClient({ account, chain: bsc, transport: roads });
    const contract = env.NFT_CONTRACT_ADDRESS;

    // ---- block range
    const latestHex = await rpcCall('eth_blockNumber', []);
    if (!latestHex) { console.error('Could not fetch latest block'); return; }
    const latest = parseInt(latestHex, 16);

    // Confirmation safety — only process blocks at least 3 behind the head.
    const safeHead = Math.max(0, latest - 3);

    // First-run: snap to current safe head, no backfill.
    let lastBlockStr = await env.KV.get('last_block');
    if (!lastBlockStr) {
      await env.KV.put('last_block', String(safeHead));
      console.log(`First run — snapped last_block to ${safeHead}`);
      return;
    }
    const lastBlock = parseInt(lastBlockStr, 10);
    if (safeHead <= lastBlock) {
      console.log(`No new safe blocks (last=${lastBlock}, safe=${safeHead})`);
      return;
    }

    // Idempotency: processed tx hashes (last 200 to bound KV size)
    const processedRaw = await env.KV.get('processed_txs');
    const processed = new Set(processedRaw ? JSON.parse(processedRaw) : []);
    const prevSize = processed.size;

    // Mints that were SENT and whose receipt had not come when the run ended:
    // buy tx -> mint tx. The next run reads that receipt before it mints again,
    // or one slow block would hand a buyer two NFTs.
    let pendingMints = {};
    try { pendingMints = JSON.parse((await env.KV.get('mint_pending')) || '{}'); } catch { pendingMints = {}; }
    const savePending = () => env.KV.put('mint_pending', JSON.stringify(Object.fromEntries(Object.entries(pendingMints).slice(-20)))).catch(() => {});

    // Read tier mint state once per run
    let mintedArr, capArr;
    try {
      const m = await publicClient.readContract({
        address: contract, abi: NFT_ABI, functionName: 'getTiers',
      });
      mintedArr = m[0].map(Number);
      capArr    = m[1].map(Number);
    } catch (e) {
      console.error('getTiers read failed:', e.message || e);
      return;
    }

    // Per-cell minted counts (chain-truth) so per-cell caps are respected.
    let cellMinted;
    try {
      cellMinted = await getCellMinted(env, contract, publicClient);
    } catch (e) {
      console.error('getCellMinted failed, bailing (no mint on unknown counts):', e.message || e);
      return;
    }

    let bnbUsd = null;
    let mintedThisRun = 0;
    const MAX_MINTS_PER_RUN = 10;

    // Chunked forward scan: free RPCs only serve ~150 blocks of lookback and
    // reject wider ranges, so we walk forward in ≤50-block chunks and advance
    // last_block ONLY past fully processed chunks. A failed chunk (RPC outage,
    // archive limit, price feed down, mint budget spent) is retried next run —
    // the worker may stall behind the head, but it can never skip a buy.
    const CHUNK = 50;
    const MAX_CHUNKS_PER_RUN = 8;
    let scannedTo = lastBlock;
    let bailed = false;

    outer:
    for (let c = 0; c < MAX_CHUNKS_PER_RUN; c++) {
      const cFrom = scannedTo + 1;
      if (cFrom > safeHead) break;
      if (mintedThisRun >= MAX_MINTS_PER_RUN) break;
      const cTo = Math.min(safeHead, cFrom + CHUNK - 1);
      const logs = await getSwapLogs('0x' + cFrom.toString(16), '0x' + cTo.toString(16), env);
      if (logs === null) {
        console.error(`[scan] getSwapLogs failed for ${cFrom}-${cTo}, retry next run`);
        bailed = true;
        break;
      }
      if (logs.length) console.log(`[scan] blocks ${cFrom}-${cTo}, ${logs.length} swap logs`);

    // One entry per transaction: a buy split into several swaps is one buy of
    // their sum, and its tier is the sum's (foldBuysByTx). A transaction's
    // logs share a block, so a chunk never holds half of one.
    for (const log of foldBuysByTx(logs)) {
      const txHash = log.transactionHash;
      if (processed.has(txHash)) continue;
      const { amount1In } = log;

      const bnbAmt = Number(amount1In) / 1e18;
      if (bnbUsd === null) bnbUsd = await getBnbUsd();
      if (!bnbUsd) {
        console.error('no bnbUsd, will retry next run (chunk NOT advanced)');
        bailed = true;
        break outer;
      }
      const usd = bnbAmt * bnbUsd;
      if (usd < 100) continue;

      const tier = tierFromUsd(usd);
      if (tier < 0) continue;

      // Tier exhausted? — refuse mint, mark processed (we won't retry)
      if (mintedArr[tier] >= capArr[tier]) {
        console.log(`[skip] tier ${tier} sold out (${mintedArr[tier]}/${capArr[tier]}), tx=${txHash}`);
        processed.add(txHash);
        continue;
      }

      // Resolve real buyer by tracing the BOBAI token to its end-holder. Falls
      // back to tx sender only if the trace fails (RPC hiccup / no receipt).
      let buyer = await resolveBuyer(txHash);
      if (!buyer) {
        const tx = await rpcCall('eth_getTransactionByHash', [txHash]);
        buyer = (tx?.from || '').toLowerCase();
      }
      // no buyer read (every node failed): tried again next run, not given up - an RPC outage is not the buyer's fault
      if (!buyer) { console.error(`[scan] buyer of ${txHash} unreadable, retry next run`); bailed = true; break outer; }
      if (IGNORED_WALLETS.has(buyer)) { processed.add(txHash); continue; }

      // Roll rarity within THIS tier, weighted by remaining cell slots.
      const remaining = CELL_CAP[tier].map((cap, i) => cap - cellMinted[tier][i]);
      const rarity = rollRarity(remaining);
      if (rarity < 0) {
        // Tier's rarity cells are all full (tier effectively at cap) — shouldn't
        // happen before the on-chain tier cap trips, but guard anyway.
        console.log(`[skip] tier ${tier} rarity cells all capped, tx=${txHash}`);
        processed.add(txHash);
        continue;
      }

      // Mint — unless the gate already holds a mint for this buy (an earlier run's, KV not yet showing it)
      let already, gatePending;
      try { ({ minted: already, pending: gatePending } = await gateStateOf(env, txHash)); }
      catch (e) { console.error(`[gate] could not ask about ${txHash}: ${e.message || e} — retry next run`); bailed = true; break outer; }
      if (already) { console.log(`[skip] buy ${txHash} was minted already (${already.mintTx}) — not again`); processed.add(txHash); continue; }
      // what is minted is what the pending mint carried, not a fresh roll (a later run picks up an earlier run's mint)
      let mTier = tier, mRarity = rarity, mBuyer = buyer;
      try {
        // THE MINT HAS TO HAVE HAPPENED (2026-09-18). The hash was taken for the
        // mint: a transaction that reverted was written into the drop ledger as
        // an NFT nobody received. The receipt is waited for; a revert is a
        // failure like any other and goes the way of the catch below. A mint
        // whose receipt did not come in time is NOT sent again: its hash is
        // kept, and the next run asks the chain about it first.
        // THE PENDING MINT LIVES IN THE GATE (2026-10-23 review): in KV alone a run reading it stale minted again. The
        // transaction is signed here, its hash stored in the gate, and only then broadcast; every run asks the gate first.
        const pend = gatePending || (pendingMints[txHash] ? { mintTx: pendingMints[txHash] } : null);
        let mintTxHash = pend ? pend.mintTx : null;
        if (pend) {
          if (pend.tier != null) { mTier = pend.tier; mRarity = pend.rarity; mBuyer = pend.buyer || buyer; }
          const rc = await publicClient.getTransactionReceipt({ hash: mintTxHash }).catch(() => null);
          if (rc && rc.status !== 'success') { await clearPending(env, txHash); delete pendingMints[txHash]; await savePending(); mintTxHash = null; mTier = tier; mRarity = rarity; mBuyer = buyer; }
          else if (!rc) {
            // not mined: still in a mempool, or never got out. A nonce the relayer has used since cannot carry it any more
            // (cleared, minted afresh); a nonce still open gets the same signed transaction again (same hash, idempotent).
            const seen = await publicClient.getTransaction({ hash: mintTxHash }).catch(() => null);
            if (!seen && pend.nonce != null) {
              const used = await publicClient.getTransactionCount({ address: account.address, blockTag: 'latest' });
              if (used > pend.nonce) { console.log(`[mint] ${mintTxHash} can never be mined (nonce ${pend.nonce} used since) - minting afresh`); await clearPending(env, txHash); delete pendingMints[txHash]; await savePending(); mintTxHash = null; mTier = tier; mRarity = rarity; mBuyer = buyer; }
              else if (pend.serialized) await publicClient.sendRawTransaction({ serializedTransaction: pend.serialized }).catch(() => {});
            }
            if (mintTxHash) throw new Error(`the mint transaction ${mintTxHash} is still not mined`);
          }
        }
        if (!mintTxHash) {
          const req = await wallet.prepareTransactionRequest({ account, to: contract, data: encodeFunctionData({ abi: NFT_ABI, functionName: 'mintTo', args: [buyer, tier, rarity] }) });
          const serialized = await wallet.signTransaction(req);
          mintTxHash = keccak256(serialized);
          // the gate holds it BEFORE it leaves: a run cut off after the broadcast cannot lead to a second mint
          await setPending(env, txHash, { mintTx: mintTxHash, nonce: req.nonce, serialized, tier, rarity, buyer });
          pendingMints[txHash] = mintTxHash;
          await savePending();
          await publicClient.sendRawTransaction({ serializedTransaction: serialized });
          const mintRc = await publicClient.waitForTransactionReceipt({ hash: mintTxHash, timeout: 45000 });
          if (mintRc.status !== 'success') {
            await clearPending(env, txHash);
            delete pendingMints[txHash];
            await savePending();
            throw new Error(`the mint transaction ${mintTxHash} reverted`);
          }
        }
        delete pendingMints[txHash];
        await savePending();
        // marked at once, before anything else can fail: this buy is never minted again. A mark that fails leaves the
        // pending entry in the gate, so the next run finds the mined mint there and marks it - never a second mint.
        await markMinted(env, txHash, mintTxHash).catch((e) => console.error(`[gate] mark failed for ${txHash}: ${e.message || e} - the pending entry stands`));
        const blockNum = parseInt(log.blockNumber, 16);
        console.log(`[MINT] $${usd.toFixed(0)} → tier=${mTier} rarity=${RARITY_NAME[mRarity]} to=${mBuyer} mintTx=${mintTxHash} buyTx=${txHash}`);
        processed.add(txHash);
        mintedArr[mTier]++;
        cellMinted[mTier][mRarity]++; // local: keep later mints this run within caps
        mintedThisRun++;
        // Persist drop for dashboard (KV-backed, avoids RPC archive limits) — what was minted, once per mint transaction
        try {
          const dropsRaw = await env.KV.get('recent_drops');
          const drops = dropsRaw ? JSON.parse(dropsRaw) : [];
          if (!drops.some((d) => String(d.mintTx).toLowerCase() === String(mintTxHash).toLowerCase())) drops.unshift({
            to: mBuyer, tier: mTier, rarity: mRarity,
            // with cents (2026-09-30, operator: the TG alert said $249.62, this log kept 250 — the Brain Terminal read a
            // HUGE BUY out of a BIG one). The same sum TG counts: WBNB in per tx x Chainlink BNB/USD
            usd: Math.round(usd * 100) / 100,
            mintTx: mintTxHash,
            buyTx: txHash,
            block: blockNum,
            ts: Math.floor(Date.now() / 1000), // unix seconds — accurate, BSC block-time independent
          });
          await env.KV.put('recent_drops', JSON.stringify(drops.slice(0, 100)));
        } catch (e) { console.error('drops KV write failed:', e.message || e); }
        if (mintedThisRun >= MAX_MINTS_PER_RUN) {
          // Budget spent mid-chunk: bail WITHOUT completing the chunk. Minted
          // txs are in `processed`, so the rescan next run skips them and
          // picks up the remaining logs of this chunk.
          bailed = true;
          break outer;
        }
      } catch (e) {
        console.error(`[MINT FAIL] buyTx=${txHash} err=${e.shortMessage || e.message || e}`);
        // A FAILED MINT IS TRIED AGAIN — and until 2026-09-18 it was not: this
        // comment said "retry next run" while the loop went on, the chunk
        // completed and last_block moved past the buy. With the relayer out of
        // gas, every buy of that time lost its NFT for good, and its Telegram
        // alert read "mint pending" for ever. Now the scan stops HERE: the chunk
        // is not completed, the next run meets this buy again (buys before it
        // are in `processed`). A buy that fails MINT_TRIES runs in a row — a
        // recipient that cannot take an NFT, not an empty relayer — is given
        // up, loudly, so one buy cannot hold up every buy after it.
        let tries = {};
        try { tries = JSON.parse((await env.KV.get('mint_tries')) || '{}'); } catch { tries = {}; }
        const fault = mintFault(e), { tries: t, giveUp } = nextTries(tries[txHash], fault);
        if (giveUp) {
          console.error(`[MINT GIVEN UP] buyTx=${txHash}: ${giveUp} — marked processed, no NFT for this buy`);
          processed.add(txHash);
          delete tries[txHash];
          if (pendingMints[txHash]) { delete pendingMints[txHash]; await savePending(); }
          try {
            const gone = JSON.parse((await env.KV.get('mint_given_up')) || '[]');
            gone.unshift({ at: new Date().toISOString(), buyTx: txHash, buyer: mBuyer, usd: Math.round(usd), why: giveUp, last_error: String(e.shortMessage || e.message || e).slice(0, 160) });
            await env.KV.put('mint_given_up', JSON.stringify(gone.slice(0, 50)));
          } catch (e2) { console.error('mint_given_up write failed:', e2.message || e2); }
        } else tries[txHash] = t;
        const keep = Object.fromEntries(Object.entries(tries).slice(-20));
        await env.KV.put('mint_tries', JSON.stringify(keep)).catch(() => {});
        if (!giveUp) { bailed = true; break outer; }
      }
    }

      scannedTo = cTo; // chunk fully processed — safe to advance past it
    }

    // Persist state
    if (processed.size > prevSize) {
      const arr = [...processed].slice(-200);
      await env.KV.put('processed_txs', JSON.stringify(arr));
    }
    // Advance only past fully processed chunks — a bailed chunk is retried.
    if (scannedTo > lastBlock) {
      await env.KV.put('last_block', String(scannedTo));
    }
    console.log(`[done] scanned to ${scannedTo} (head ${safeHead}), mints this run: ${mintedThisRun}${bailed ? ' (BAILED — remaining range retried next run)' : ''}`);
  },
};
export default mintWorker;
