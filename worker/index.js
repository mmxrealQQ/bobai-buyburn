// BOBAI Tax Distribution Bot — Cloudflare Worker
// Runs natively on a Cloudflare Cron Trigger every 10 minutes (no GitHub dependency):
// 1. Checks buyback wallet for BNB from BOBAI 3% tax
// 2. Splits BNB per active phase windows (see below)
// 3. Buys & burns $BOB and $BOBAI, adds perma-liquidity during boost phases
// Logs go to Workers KV and are served at https://logs.brainonbnb.com/logs/<file>
//
// 100% automatic, 100% transparent, 100% on-chain verifiable

import { createPublicClient, createWalletClient, http, fallback, parseAbi, formatEther, parseEther } from 'viem';
import { bsc } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import { planSplit, stillOwed, readOwed, writeOwed, OWED_KEY } from '../shared/tax-owed.js';

const BOB_TOKEN = '0x51363f073b1e4920fda7aa9e9d84ba97ede1560e';
const BOBAI_TOKEN = '0x245c386dcfed896f5c346107596141e5edcbffff';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const DEAD_ADDRESS = '0x000000000000000000000000000000000000dEaD';
const CREATOR_WALLET = '0x15Ba17075ef5E0736292b030e3715d9100fe3d38';
const PANCAKE_ROUTER_V2 = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const BOB_WBNB_PAIR = '0x3c79593e01A7f7FeD5d0735B16621e2D52A6bC58';
const BOBAI_WBNB_PAIR = '0x6eaDD4CB786898B34929444988380ed0CC6fD9A6';
const PRIZE_POOL_WALLET = '0x5E4102520A71B2AA18a1208330d4848dea4BD105';
// The liquidity agent's wallet (worker-lp): it holds the PancakeSwap V3
// CAKE/BNB position and grows it from what arrives. Nothing of its fees comes
// back here: since 2026-10-14 they are split in thirds in that wallet (capital,
// $BOBAI the agent holds, the operator). Operator's instruction 2026-09-09.
const LP_AGENT_WALLET = '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A';
const MIN_BNB = parseEther('0.001');
const GAS_RESERVE = parseEther('0.003');

// ============================================
// Phase windows (UTC). Bot auto-switches based on current time.
// ============================================
const LIQ_BOOST_START = new Date('2026-04-21T00:01:00Z').getTime();
const LIQ_BOOST_END   = new Date('2026-06-04T23:59:00Z').getTime();

const BOBAI_LIQ_BOOST_START = new Date('2026-06-01T00:00:00Z').getTime();
const BOBAI_LIQ_BOOST_END   = new Date('2026-08-01T23:59:59Z').getTime();

const BOBAI_LIQ_EXTRA_START = new Date('2026-06-15T00:00:00Z').getTime();
const BOBAI_LIQ_EXTRA_END   = new Date('2026-08-01T23:59:59Z').getTime();

const WC26_START = new Date('2026-06-11T00:01:00Z').getTime();
const WC26_END   = new Date('2026-07-19T23:59:00Z').getTime();

// BOBAI Liq Boost II: 0.8% of trade -> BOBAI/BNB perma liq + LP burn (all from the BOB burn
// share, creator untouched). Own window so the 2026 phase-1 constants above stay untouched history.
const BOBAI_LIQ_BOOST2_START = new Date('2026-08-08T00:00:00Z').getTime();
const BOBAI_LIQ_BOOST2_END   = new Date('2026-09-16T23:59:59Z').getTime();

// BOBAI Liq Boost III (operator, 2026-09-19): 0.5% of trade -> BOBAI/BNB perma liq + LP burn,
// again all from the BOB-burn share (0.8 - 0.5 = 0.3%), creator and BOBAI burn untouched.
// It began at 0.3% and was raised to 0.5% on 2026-09-20 ("fuehre einfach den liq add 3 mit
// 0.5% ab jetzt") — no window of its own: one add had run at 0.3% (Sep 19 18:11 UTC).
// Runs beside the DeFi-agent share and the Giggle pot and ends with them, Nov 20 00:01 UTC
// (< like theirs, so that second is already 1/1/1). Same add path and log as I and II.
const BOBAI_LIQ_BOOST3_START = new Date('2026-09-19T18:00:00Z').getTime();
const BOBAI_LIQ_BOOST3_END   = new Date('2026-11-20T00:01:00Z').getTime();

// LP Agent share (operator, 2026-09-09: "ab jetzt gehen direkt je 10% von
// allen 1% an das lp wallet, in bnb"): 10 bps out of EACH of the three slices
// (BOBAI burn, BOB burn, creator) -> 30 bps of trade as BNB to the liquidity
// agent's wallet. Cut from the slices as they stand: during Liq Boost II the
// BOB-burn slice is 20 bps and keeps 10. Runs with the Giggle pot to Nov 20.
const LP_SHARE_START = new Date('2026-09-09T05:30:00Z').getTime();
const LP_SHARE_END   = new Date('2026-11-20T00:01:00Z').getTime();

// Giggle Academy pot ("Sunshine", announced on X 2026-07-13): from Sep 17
// another 10 bps out of each slice -> 30 bps of trade as BNB to the old
// prize-pool wallet, collected for 64 days and donated in one piece on UN
// World Children's Day through giggleacademy.com/support-us. Window ends at
// 00:01 UTC so Nov 20 is a whole day of donation, not of collection.
const GIGGLE_START = new Date('2026-09-17T00:01:00Z').getTime();
const GIGGLE_END   = new Date('2026-11-20T00:01:00Z').getTime();

// $BOBAI liquidity for good (operator, 2026-10-28: "ab dem ersten dezember werden wir keine $BOB token mehr burnen
// und die 1% die frei kommt permanent in bobai liq add"): from Dec 1 00:01 UTC the whole BOB-burn slice goes to
// BOBAI/BNB liquidity + LP burn, with no end. Nov 20 -> Dec 1 is the plain 1/1/1, the last days of the BOB burn.
const BOBAI_LIQ_PHASE_START = new Date('2026-12-01T00:01:00Z').getTime();

function isLiqBoostActive() {
  const now = Date.now();
  return now >= LIQ_BOOST_START && now <= LIQ_BOOST_END;
}
function isBobaiLiqBoostActive() {
  const now = Date.now();
  return now >= BOBAI_LIQ_BOOST_START && now <= BOBAI_LIQ_BOOST_END;
}
function isBobaiLiqExtraActive() {
  const now = Date.now();
  return now >= BOBAI_LIQ_EXTRA_START && now <= BOBAI_LIQ_EXTRA_END;
}
function isWc26Active() {
  const now = Date.now();
  return now >= WC26_START && now <= WC26_END;
}
function isBobaiLiqBoost2Active() {
  const now = Date.now();
  return now >= BOBAI_LIQ_BOOST2_START && now <= BOBAI_LIQ_BOOST2_END;
}
function isBobaiLiqBoost3Active() {
  const now = Date.now();
  return now >= BOBAI_LIQ_BOOST3_START && now < BOBAI_LIQ_BOOST3_END;
}
function isLpShareActive() {
  const now = Date.now();
  return now >= LP_SHARE_START && now < LP_SHARE_END;
}
function isGiggleActive() {
  const now = Date.now();
  return now >= GIGGLE_START && now < GIGGLE_END;
}
function isBobaiLiqPhaseActive() {
  return Date.now() >= BOBAI_LIQ_PHASE_START;
}

// Tax allocation in basis points of trade (TAX_BPS = 300 means 3% total).
// Sum is verified before any on-chain action — bot aborts on mismatch.
const TAX_BPS = 300;

// Supabase REST helper (used to record WC26 TAX adds — inactive outside WC26 window).
async function sbInsert(env, table, row) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.log('[sb] missing credentials — skipping insert'); return; }
  try {
    const res = await fetch(`${url}/rest/v1/${table}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal,resolution=ignore-duplicates',
      },
      body: JSON.stringify(row),
    });
    if (!res.ok) console.log(`[sb] insert ${table} failed: ${res.status} ${await res.text()}`);
  } catch (e) { console.log(`[sb] insert error: ${e.message}`); }
}

// KV log helper: append one entry to a JSON-array log stored in KV.
//
// A LOG ENTRY THAT DID NOT GET WRITTEN (2026-09-19). The log is one array,
// read, extended and written back, and a failure here was printed and gone:
// the money had moved, and the burn table and the Giggle card counted too
// little for good. It runs after the last transfer, so nothing it does can
// touch money. Three tries; an entry that still cannot be written is parked
// under a key of its own (a few hundred bytes instead of the whole array) and
// the next append carries it in, oldest first. /health counts what is parked.
// Same text in worker-dev-buyback/index.js.
const UNLOGGED = 'unlogged:';
async function kvAppend(env, key, entry, pauseMs = 2000) {
  let last;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const cur = await env.LOGS.get(key);
      const arr = cur ? JSON.parse(cur) : [];
      if (!Array.isArray(arr)) throw new Error('the stored log is not an array');
      const parked = (await env.LOGS.list({ prefix: `${UNLOGGED}${key}:` })).keys.map(k => k.name).sort();
      // A put that threw may still have landed, and a parked key may have
      // outlived its entry: nothing goes in twice (time is the identity).
      const have = new Set(arr.map(e => e && e.time));
      for (const name of parked) {
        const raw = await env.LOGS.get(name);
        const e = raw ? JSON.parse(raw) : null;
        if (e && !have.has(e.time)) { arr.push(e); have.add(e.time); }
      }
      if (!have.has(entry.time)) arr.push(entry);
      if (parked.length) arr.sort((a, b) => String(a.time).localeCompare(String(b.time)));
      await env.LOGS.put(key, JSON.stringify(arr, null, 2));
      for (const name of parked) await env.LOGS.delete(name).catch(() => {});
      console.log(`Logged to KV: ${key}${parked.length ? ` (with ${parked.length} parked)` : ''}`);
      return true;
    } catch (e) {
      last = e;
      console.log(`Failed to log ${key} (try ${attempt} of 3): ${e.message}`);
      if (attempt < 3) await new Promise(r => setTimeout(r, pauseMs * attempt));
    }
  }
  try {
    await env.LOGS.put(`${UNLOGGED}${key}:${entry.time}`, JSON.stringify(entry));
    console.log(`Parked the entry for the next append: ${UNLOGGED}${key}:${entry.time}`);
  } catch (e) {
    console.log(`ENTRY LOST, could not even park it (${e.message}; log error: ${last && last.message}): ${JSON.stringify(entry)}`);
  }
  return false;
}

const WBNB_ABI = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function withdraw(uint256 wad)',
]);

const ROUTER_ABI = parseAbi([
  'function swapExactETHForTokensSupportingFeeOnTransferTokens(uint amountOutMin, address[] path, address to, uint deadline) payable',
  'function getAmountsOut(uint amountIn, address[] path) view returns (uint[] amounts)',
  'function addLiquidityETH(address token, uint amountTokenDesired, uint amountTokenMin, uint amountETHMin, address to, uint deadline) payable returns (uint amountToken, uint amountETH, uint liquidity)',
]);

const PAIR_ABI = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
  'function token0() view returns (address)',
  'function transfer(address to, uint256 amount) returns (bool)',
]);

const ERC20_ABI = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
]);

// WHAT A SENT TRANSACTION CAME TO (2026-09-18). Two things were taken on
// trust. A receipt wait that threw — a slow node, a timeout — was read as "the
// leg failed" although the transaction was out: the creator's share could
// arrive while the run stopped, and the next run split the remainder again,
// creator included. And a receipt was never looked at: a reverted swap or burn
// went on as if it had happened, a reverted burn into the log as burned. Now a
// transaction that was sent is asked about again before it is given up, and
// only status 'success' counts. Nothing is remembered between runs — the bot
// stays as stateless as it was.
// ONE NODE WAS THE WHOLE BOT (2026-09-18). Every read and every send went to
// one RPC. With that node down the bot does nothing, which is harmless — the
// tax waits and the next run splits it correctly. With that node FLAKY in the
// middle of a run, some legs go out and others do not, and the BNB of the ones
// that did not is split over all the shares again by the next run. The public
// BNB Chain nodes stand behind the first one now, asked only when it fails, in
// this order (rank:false — no racing, no reordering). A signed transaction
// sent twice is the same transaction: same nonce, same hash. `fallbacks:
// 'none'` is for a fork, where nothing may reach a real node.
const FALLBACK_RPCS = ['https://bsc-dataseed.binance.org/', 'https://bsc-dataseed1.bnbchain.org', 'https://bsc-dataseed2.bnbchain.org'];
function rpcTransport(primary, fallbacks) {
  const urls = [primary, ...(fallbacks === 'none' ? [] : FALLBACK_RPCS)].filter((u, i, all) => u && all.indexOf(u) === i);
  return urls.length > 1 ? fallback(urls.map((u) => http(u)), { rank: false }) : http(urls[0]);
}

async function waitMined(publicClient, hash) {
  try {
    return await publicClient.waitForTransactionReceipt({ hash });
  } catch (e) {
    console.log(`  receipt wait for ${hash} failed (${say(e)}) — asking again`);
  }
  for (let i = 0; i < 6; i++) {
    await sleep(5000);
    try {
      const rc = await publicClient.getTransactionReceipt({ hash });
      if (rc) return rc;
    } catch (e) { /* not there yet */ }
  }
  return null;
}
// Throws unless the transaction is in a block AND succeeded; the callers' own catch blocks do the rest.
async function mined(publicClient, hash, what) {
  const rc = await waitMined(publicClient, hash);
  if (!rc) throw new Error(`${what}: no receipt for ${hash} — it may still arrive`);
  if (rc.status !== 'success') throw new Error(`${what}: ${hash} reverted`);
  return rc;
}
// An error as it is logged: viem puts the RPC's URL into its messages, and the URL carries the key.
function say(e) {
  return String((e && e.message) || e).replace(/https?:[/][/][^ )"']+/g, '[rpc]');
}

// THE LEAST A BUY MAY BRING (2026-09-18). $BOBAI keeps 3% of every transfer,
// so of the quoted output the wallet receives 97% (measured on the bot's own
// swaps: 3,606 of 120,214 withheld). The router checks what ARRIVES against
// this minimum; 95% of the gross quote therefore left 2.06% of room, not the
// 5% the line says, and a price that moved more between quote and block
// reverted the leg — whose BNB the next run then split over all the shares
// again. The tax comes off first, then the 5%. $BOB has no transfer tax.
const TRANSFER_TAX_BPS = { [BOBAI_TOKEN.toLowerCase()]: 300n };
function minOutFor(quotedOut, tokenAddress) {
  const tax = TRANSFER_TAX_BPS[String(tokenAddress).toLowerCase()] || 0n;
  return (((quotedOut * (10000n - tax)) / 10000n) * 95n) / 100n;
}

// The wallet always holds 808.41 $BOBAI (operator, 2026-10-08): the burn and
// the liquidity add spend only what is above it. $BOB keeps nothing.
const KEEP_TOKENS = { [BOBAI_TOKEN.toLowerCase()]: parseEther('808.41') };
function spendable(balance, tokenAddress) {
  const keep = KEEP_TOKENS[String(tokenAddress).toLowerCase()] || 0n;
  return balance > keep ? balance - keep : 0n;
}

// A READ THAT FAILS DOES NOT END THE RUN (A-Z 2026-12-13, operator's go): a balance read after the creator was paid threw
// out of runBot — no owed record, no log line, and the next run split the leftover BNB as fresh tax. Each read is asked
// three times, two seconds apart; still nothing and the leg counts as failed (null), so the run goes on, settles what it
// can and writes its log as for any failed leg.
async function readTry(fn, what) {
  for (let i = 0; i < 3; i++) {
    try { return await fn(); } catch (e) { console.log(`  ${what} not read (${i + 1}/3): ${say(e)}`); if (i < 2) await sleep(2000); }
  }
  return null;
}

async function swapAndBurn(walletClient, publicClient, account, bnbAmount, tokenAddress, tokenName) {
  const path = [WBNB, tokenAddress];

  let amountsOut;
  try {
    amountsOut = await publicClient.readContract({
      address: PANCAKE_ROUTER_V2,
      abi: ROUTER_ABI,
      functionName: 'getAmountsOut',
      args: [bnbAmount, path],
    });
    console.log(`  Expected ${tokenName} output: ${formatEther(amountsOut[1])}`);
  } catch (e) {
    console.log(`  Quote failed for ${tokenName}: ${say(e)}`);
    return null;
  }

  const minOut = minOutFor(amountsOut[1], tokenAddress);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);

  // ONLY WHAT THIS SWAP BOUGHT IS BURNED (2026-11-16, Liste B, operator's go): the burn took the wallet's whole balance
  // above the 808.41 kept, so tokens a failed liquidity add had bought minutes before burned with it. The balance is read
  // before the swap; the burn takes what came in, never more than is above the kept 808.41.
  const before = await readTry(() => publicClient.readContract({ address: tokenAddress, abi: ERC20_ABI, functionName: 'balanceOf', args: [account.address] }), 'balance before the swap');
  if (before == null) return null; // nothing was spent yet

  // Swap BNB -> token
  let txHash;
  try {
    txHash = await walletClient.writeContract({
      address: PANCAKE_ROUTER_V2,
      abi: ROUTER_ABI,
      functionName: 'swapExactETHForTokensSupportingFeeOnTransferTokens',
      args: [minOut, path, account.address, deadline],
      value: bnbAmount,
      gas: 300000n,
    });
    console.log(`  Swap TX: https://bscscan.com/tx/${txHash}`);
    await mined(publicClient, txHash, 'swap');
  } catch (e) {
    console.log(`  Swap failed for ${tokenName}: ${say(e)}`);
    return null;
  }

  // Check token balance: what this swap brought, capped by what is above the kept amount
  const after = await readTry(() => publicClient.readContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  }), 'balance after the swap');
  if (after == null) return null; // the bought tokens stay; the leg counts as failed and the run goes on
  const bought = after > before ? after - before : 0n, above = spendable(after, tokenAddress);
  const tokenBalance = bought < above ? bought : above;

  if (tokenBalance === 0n) {
    console.log(`  No ${tokenName} to burn.`);
    return null;
  }

  // Burn to dead address
  let burnHash;
  try {
    burnHash = await walletClient.writeContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: 'transfer',
      args: [DEAD_ADDRESS, tokenBalance],
      gas: 500000n,
    });
    console.log(`  Burn TX: https://bscscan.com/tx/${burnHash}`);
    const receipt = await mined(publicClient, burnHash, 'burn');
    console.log(`  Burned ${formatEther(tokenBalance)} ${tokenName} in block ${receipt.blockNumber}`);
    return { txHash, burnHash, amount: formatEther(tokenBalance), block: Number(receipt.blockNumber) };
  } catch (e) {
    console.log(`  Burn failed for ${tokenName}: ${say(e)}`);
    return null;
  }
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// THE LIQUIDITY ADD, BEFORE ITS NEXT BOOST (2026-09-19). The path rests between
// boosts and had four things the swap-and-burn above had already lost:
// its chunk minimum was 95% of the GROSS quote (2.06% of real room on $BOBAI,
// which keeps 3% of every transfer) — minOutFor now; no receipt was looked at
// (a reverted add went on to 'Liquidity added!') — mined() now, and an error is
// said without its RPC URL; the router was approved for TWICE what it takes —
// exactly the balance now; and addLiquidityETH went out with both minimums 0,
// so whoever moved the price between the last chunk and the add set the ratio
// the LP was minted at. liqMins works out what the router will use from the
// reserves read just before, the way the router does, and allows 5% below it.
// The minimums are checked against the amounts BEFORE the token's transfer tax
// (the pair receives 97% of the $BOBAI; the router does not look at that).
function liqMins(tokenAmount, bnbAmount, reserveToken, reserveBnb) {
  if (reserveToken <= 0n || reserveBnb <= 0n) return null;
  const bnbOptimal = (tokenAmount * reserveBnb) / reserveToken;
  const used = bnbOptimal <= bnbAmount
    ? { token: tokenAmount, bnb: bnbOptimal }
    : { token: (bnbAmount * reserveToken) / reserveBnb, bnb: bnbAmount };
  return { tokenUsed: used.token, bnbUsed: used.bnb, tokenMin: (used.token * 95n) / 100n, bnbMin: (used.bnb * 95n) / 100n };
}

// THE BUY TAKES ONLY WHAT THE ADD LEAVES ROOM FOR (A-Z 2026-11-21): half of the BNB bought the token, but the bought token
// arrives ~3.2% short (the token's 3% tax, the pool's 0.25%), so ~1.6% of every liquidity slice stayed on this wallet and
// the next run split it a third each (from Dec 1: ~1% of the liquidity slice leaking to the creator and the burn). The buy
// is now the share the pair's reserves say, with 0.5% of room for a price that moves (the rule of
// add-liquidity-safe-bnb.js); half, as before, when the reserves cannot be read or the answer looks wrong.
async function buyShareFor(publicClient, bnbAmount, tokenAddress, pairAddress) {
  try {
    const [reserves, token0] = await Promise.all([
      publicClient.readContract({ address: pairAddress, abi: PAIR_ABI, functionName: 'getReserves' }),
      publicClient.readContract({ address: pairAddress, abi: PAIR_ABI, functionName: 'token0' }),
    ]);
    const t0 = token0.toLowerCase() === tokenAddress.toLowerCase(), rT = t0 ? reserves[0] : reserves[1], rB = t0 ? reserves[1] : reserves[0];
    if (rT <= 0n || rB <= 0n) return bnbAmount / 2n;
    const taxed = tokenAddress.toLowerCase() === BOBAI_TOKEN.toLowerCase() ? 97n : 100n;
    const out = (s) => (s * 9975n * rT) / (rB * 10000n + s * 9975n);
    const fits = (s) => { const o = out(s), got = (o * taxed) / 100n, need = (got * (rB + s)) / (rT - o); return s + (need * 10050n) / 10000n <= bnbAmount; };
    let lo = 0n, hi = bnbAmount;
    for (let i = 0; i < 128 && hi - lo > 1n; i++) { const mid = (lo + hi) / 2n; if (fits(mid)) lo = mid; else hi = mid; }
    return lo > bnbAmount / 3n && lo < (bnbAmount * 2n) / 3n ? lo : bnbAmount / 2n;
  } catch {
    return bnbAmount / 2n;
  }
}

async function addLiquidityAndBurn(walletClient, publicClient, account, bnbAmount, tokenAddress, pairAddress, tokenName) {
  const SWAP_CHUNKS = 3;
  const halfBnb = await buyShareFor(publicClient, bnbAmount, tokenAddress, pairAddress); // the share the add leaves room for (above)
  const liqBnb = bnbAmount - halfBnb;

  // Step 1: Buy token with half the BNB — chunked for MEV protection
  console.log(`  Buying ${tokenName} with ${formatEther(halfBnb)} BNB in ${SWAP_CHUNKS} chunks...`);
  const path = [WBNB, tokenAddress];
  const chunkSize = halfBnb / BigInt(SWAP_CHUNKS);

  for (let i = 0; i < SWAP_CHUNKS; i++) {
    const thisChunk = (i === SWAP_CHUNKS - 1) ? (halfBnb - chunkSize * BigInt(SWAP_CHUNKS - 1)) : chunkSize;
    console.log(`  Chunk ${i + 1}/${SWAP_CHUNKS}: ${formatEther(thisChunk)} BNB`);

    let amountsOut;
    try {
      amountsOut = await publicClient.readContract({
        address: PANCAKE_ROUTER_V2,
        abi: ROUTER_ABI,
        functionName: 'getAmountsOut',
        args: [thisChunk, path],
      });
      console.log(`    Expected ${tokenName}: ${formatEther(amountsOut[1])}`);
    } catch (e) {
      console.log(`    Quote failed: ${say(e)}`);
      return null;
    }

    const minOut = minOutFor(amountsOut[1], tokenAddress);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);

    try {
      const swapTx = await walletClient.writeContract({
        address: PANCAKE_ROUTER_V2,
        abi: ROUTER_ABI,
        functionName: 'swapExactETHForTokensSupportingFeeOnTransferTokens',
        args: [minOut, path, account.address, deadline],
        value: thisChunk,
        gas: 300000n,
      });
      console.log(`    Swap TX: https://bscscan.com/tx/${swapTx}`);
      await mined(publicClient, swapTx, `${tokenName} liquidity swap ${i + 1}`);
    } catch (e) {
      console.log(`    Swap chunk ${i + 1} failed: ${say(e)}`);
      return null;
    }

    if (i < SWAP_CHUNKS - 1) {
      console.log('    Waiting 5s for next chunk...');
      await sleep(5000);
    }
  }

  // Step 2: Check token balance
  const tokenRaw = await readTry(() => publicClient.readContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  }), 'token balance before the liquidity add');
  if (tokenRaw == null) return null;
  const tokenBalance = spendable(tokenRaw, tokenAddress);

  if (tokenBalance === 0n) {
    console.log(`  No ${tokenName} received.`);
    return null;
  }
  console.log(`  ${tokenName} received: ${formatEther(tokenBalance)}`);

  // Step 3: Approve the Router for what it will take, not more
  try {
    const approveTx = await walletClient.writeContract({
      address: tokenAddress,
      abi: parseAbi(['function approve(address spender, uint256 amount) returns (bool)']),
      functionName: 'approve',
      args: [PANCAKE_ROUTER_V2, tokenBalance],
      gas: 100000n,
    });
    await mined(publicClient, approveTx, `${tokenName} approve`);
    console.log(`  ${tokenName} approved for Router`);
  } catch (e) {
    console.log(`  Approve failed: ${say(e)}`);
    return null;
  }

  // Step 4: Add Liquidity ETH — LP to own wallet first, minimums from the reserves as they stand
  let mins;
  try {
    const [reserves, token0] = await Promise.all([
      publicClient.readContract({ address: pairAddress, abi: PAIR_ABI, functionName: 'getReserves' }),
      publicClient.readContract({ address: pairAddress, abi: PAIR_ABI, functionName: 'token0' }),
    ]);
    const tokenIs0 = token0.toLowerCase() === tokenAddress.toLowerCase();
    mins = liqMins(tokenBalance, liqBnb, tokenIs0 ? reserves[0] : reserves[1], tokenIs0 ? reserves[1] : reserves[0]);
  } catch (e) {
    console.log(`  Reserves not read: ${say(e)}`);
    return null;
  }
  if (!mins) {
    console.log('  The pair has no reserves — no add.');
    return null;
  }
  console.log(`  Router will use ${formatEther(mins.tokenUsed)} ${tokenName} + ${formatEther(mins.bnbUsed)} BNB (minimums 95%)`);

  const addDeadline = BigInt(Math.floor(Date.now() / 1000) + 300);
  let addLiqTxHash;
  try {
    addLiqTxHash = await walletClient.writeContract({
      address: PANCAKE_ROUTER_V2,
      abi: ROUTER_ABI,
      functionName: 'addLiquidityETH',
      args: [tokenAddress, tokenBalance, mins.tokenMin, mins.bnbMin, account.address, addDeadline],
      value: liqBnb,
      gas: 500000n,
    });
    console.log(`  Add Liq TX: https://bscscan.com/tx/${addLiqTxHash}`);
    await mined(publicClient, addLiqTxHash, `${tokenName} liquidity add`);
    console.log('  Liquidity added!');
  } catch (e) {
    console.log(`  Add liquidity failed: ${say(e)}`);
    return null;
  }

  // Step 5: Burn LP tokens — transfer to dead address
  const lpBalance = await readTry(() => publicClient.readContract({
    address: pairAddress,
    abi: PAIR_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  }), 'LP balance after the add');
  if (lpBalance == null) return null;

  if (lpBalance === 0n) {
    console.log('  [WARN] No LP tokens on wallet!');
    return null;
  }

  let lpBurnTxHash;
  try {
    lpBurnTxHash = await walletClient.writeContract({
      address: pairAddress,
      abi: PAIR_ABI,
      functionName: 'transfer',
      args: [DEAD_ADDRESS, lpBalance],
      gas: 100000n,
    });
    console.log(`  LP Burn TX: https://bscscan.com/tx/${lpBurnTxHash}`);
    await mined(publicClient, lpBurnTxHash, `${tokenName} LP burn`);
    console.log(`  BURNED ${formatEther(lpBalance)} LP tokens to dead address`);
  } catch (e) {
    console.log(`  LP burn failed: ${say(e)}`);
    return null;
  }

  return {
    bnb: formatEther(bnbAmount),
    tokensBought: formatEther(tokenBalance),
    lpBurned: formatEther(lpBalance),
    addLiqTx: addLiqTxHash,
    lpBurnTx: lpBurnTxHash,
  };
}

async function runBot(env) {
  const privateKey = env.BUYBACK_PRIVATE_KEY;
  if (!privateKey) {
    console.log('[ERROR] No BUYBACK_PRIVATE_KEY set');
    return;
  }

  const rpcUrl = env.BSC_RPC_URL || 'https://bsc-dataseed.binance.org/';
  const account = privateKeyToAccount(privateKey);

  // Detect active phases (date-based, UTC, auto-switching)
  const bobLiqBoost   = isLiqBoostActive();
  const bobaiLiqBoost = isBobaiLiqBoostActive();
  const bobaiLiqExtra = isBobaiLiqExtraActive();
  const wc26Active    = isWc26Active();
  const bobaiLiqBoost2 = isBobaiLiqBoost2Active();
  const bobaiLiqBoost3 = isBobaiLiqBoost3Active();
  const lpShare       = isLpShareActive();
  const giggle        = isGiggleActive();
  const bobaiLiqPhase = isBobaiLiqPhaseActive();

  // Build per-phase BPS allocation from baseline (1/1/1)
  let bobaiBurnBps = 100;
  let bobBurnBps   = 100;
  let creatorBps   = 100;
  let bobLiqBps    = 0;
  let bobaiLiqBps  = 0;
  let wc26PoolBps  = 0;
  let lpAgentBps   = 0;
  let giggleBps    = 0;

  if (bobLiqBoost)   { creatorBps -= 50; bobLiqBps   += 50; }
  if (bobaiLiqBoost) { bobBurnBps -= 50; bobaiLiqBps += 50; }
  if (bobaiLiqExtra) { creatorBps -= 25; bobaiLiqBps += 25; }
  if (wc26Active)    { creatorBps -= 26; bobBurnBps  -= 26; wc26PoolBps += 52; }
  if (bobaiLiqBoost2){ bobBurnBps -= 80; bobaiLiqBps += 80; }
  if (bobaiLiqBoost3){ bobBurnBps -= 50; bobaiLiqBps += 50; }
  // Ten from each of the three, after the programs above have had their cut.
  if (lpShare)       { bobaiBurnBps -= 10; bobBurnBps -= 10; creatorBps -= 10; lpAgentBps += 30; }
  if (giggle)        { bobaiBurnBps -= 10; bobBurnBps -= 10; creatorBps -= 10; giggleBps  += 30; }
  // Last: whatever the BOB-burn slice still holds goes to BOBAI liquidity, so it never goes negative.
  if (bobaiLiqPhase) { bobaiLiqBps += bobBurnBps; bobBurnBps = 0; }

  const bpsSum = bobaiBurnBps + bobBurnBps + creatorBps + bobLiqBps + bobaiLiqBps + wc26PoolBps + lpAgentBps + giggleBps;

  console.log('============================================');
  console.log(`[${new Date().toISOString()}] BOBAI Tax Distribution Bot (CF Worker)`);
  console.log(`Wallet: ${account.address}`);
  const phases = [];
  if (bobLiqBoost)   phases.push('BOB Liq Boost');
  if (bobaiLiqBoost) phases.push('BOBAI Liq Boost');
  if (bobaiLiqExtra) phases.push('BOBAI Liq Extra (+0.25%)');
  if (wc26Active)    phases.push('WC26 Prize Pool');
  if (bobaiLiqBoost2) phases.push('BOBAI Liq Boost II (0.8%)');
  if (bobaiLiqBoost3) phases.push('BOBAI Liq Boost III (0.5%)');
  if (lpShare)       phases.push('LP Agent share (0.3%)');
  if (giggle)        phases.push('Giggle Academy pot (0.3%)');
  if (bobaiLiqPhase) phases.push('BOBAI liq for good (the BOB-burn slice, no BOB burn)');
  console.log(`Active phases: ${phases.length ? phases.join(' + ') : 'Standard 1/1/1'}`);
  console.log(`Split (bps of trade, total=${bpsSum}):`);
  console.log(`  BOBAI burn ${bobaiBurnBps}  |  BOB burn ${bobBurnBps}  |  Creator ${creatorBps}`);
  if (bobLiqBps)   console.log(`  BOB liq    ${bobLiqBps}`);
  if (bobaiLiqBps) console.log(`  BOBAI liq  ${bobaiLiqBps}`);
  if (wc26PoolBps) console.log(`  WC26 pool  ${wc26PoolBps}`);
  if (lpAgentBps)  console.log(`  LP agent   ${lpAgentBps}`);
  if (giggleBps)   console.log(`  Giggle pot ${giggleBps}`);
  console.log('============================================');

  // SAFETY: refuse to act if shares don't sum to TAX_BPS.
  if (bpsSum !== TAX_BPS) {
    console.log(`[ABORT] BPS sum ${bpsSum} != ${TAX_BPS}. Config error — no TX sent.`);
    return;
  }
  if ([bobaiBurnBps, bobBurnBps, creatorBps, bobLiqBps, bobaiLiqBps, wc26PoolBps, lpAgentBps, giggleBps].some((b) => b < 0)) {
    console.log('[ABORT] a slice went negative — the programs cut more than there is. No TX sent.');
    return;
  }

  const publicClient = createPublicClient({
    chain: bsc,
    transport: rpcTransport(rpcUrl, env.BSC_RPC_FALLBACKS),
  });

  const walletClient = createWalletClient({
    account,
    chain: bsc,
    transport: rpcTransport(rpcUrl, env.BSC_RPC_FALLBACKS),
  });

  // Step 0: Unwrap any WBNB to native BNB
  const wbnbBalance = await publicClient.readContract({
    address: WBNB,
    abi: WBNB_ABI,
    functionName: 'balanceOf',
    args: [account.address],
  });
  if (wbnbBalance > 0n) {
    console.log(`Found ${formatEther(wbnbBalance)} WBNB — unwrapping to native BNB...`);
    try {
      const unwrapHash = await walletClient.writeContract({
        address: WBNB,
        abi: WBNB_ABI,
        functionName: 'withdraw',
        args: [wbnbBalance],
        gas: 50000n,
      });
      console.log(`  Unwrap TX: https://bscscan.com/tx/${unwrapHash}`);
      await mined(publicClient, unwrapHash, 'unwrap');
      console.log(`  Unwrapped ${formatEther(wbnbBalance)} WBNB → BNB`);
    } catch (e) {
      console.log(`  Unwrap failed: ${say(e)}`);
    }
  }

  // Step 1: Check BNB balance
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`BNB Balance: ${formatEther(balance)} BNB`);

  if (balance <= GAS_RESERVE + MIN_BNB) {
    console.log('Balance too low. Waiting for more tax fees...');
    return;
  }

  const available = balance - GAS_RESERVE;
  console.log(`Available for distribution: ${formatEther(available)} BNB\n`);

  // Step 2: Compute BNB amounts per bucket.
  // BOBAI burn = residual so all wei are accounted for (no dust left on wallet).
  // WHAT IS STILL OWED COMES FIRST (2026-11-24, Liste B 1, shared/tax-owed.js): a leg whose BNB stayed on the wallet in an
  // earlier run is paid that BNB now, to the same leg; only the rest is split by the shares. The creator is never owed.
  const owedIn = readOwed(JSON.parse((await env.LOGS.get(OWED_KEY)) || '{}'));
  const plan = planSplit(available, { creator: creatorBps, bobBurn: bobBurnBps, bobaiBurn: bobaiBurnBps, bobLiq: bobLiqBps, bobaiLiq: bobaiLiqBps, wc26: wc26PoolBps, lpAgent: lpAgentBps, giggle: giggleBps }, owedIn, TAX_BPS);
  if (plan.owedTotal > 0n) console.log(`Owed from earlier runs: ${formatEther(plan.owedTotal)} BNB (${Object.entries(plan.owed).map(([k, v]) => k + ' ' + formatEther(v)).join(', ')})`);
  if (plan.wait) { console.log('Not enough to pay what is still owed — waiting for more tax.'); return; }
  const creatorAmount     = plan.amount.creator;
  const bobBurnAmount     = plan.amount.bobBurn;
  const bobLiqAddAmount   = plan.amount.bobLiq;
  const bobaiLiqAddAmount = plan.amount.bobaiLiq;
  const wc26PoolAmount    = plan.amount.wc26;
  const lpAgentAmount     = plan.amount.lpAgent;
  const giggleAmount      = plan.amount.giggle;
  const bobaiBurnAmount   = plan.amount.bobaiBurn;

  console.log(`Creator:     ${formatEther(creatorAmount)} BNB (${creatorBps} bps)`);
  console.log(`BOB burn:    ${formatEther(bobBurnAmount)} BNB (${bobBurnBps} bps)`);
  console.log(`BOBAI burn:  ${formatEther(bobaiBurnAmount)} BNB (${bobaiBurnBps} bps + dust residual)`);
  if (bobLiqBps)   console.log(`BOB liq:     ${formatEther(bobLiqAddAmount)} BNB (${bobLiqBps} bps)`);
  if (bobaiLiqBps) console.log(`BOBAI liq:   ${formatEther(bobaiLiqAddAmount)} BNB (${bobaiLiqBps} bps)`);
  if (wc26PoolBps) console.log(`WC26 pool:   ${formatEther(wc26PoolAmount)} BNB (${wc26PoolBps} bps)`);
  if (lpAgentBps)  console.log(`LP agent:    ${formatEther(lpAgentAmount)} BNB (${lpAgentBps} bps)`);
  if (giggleBps)   console.log(`Giggle pot:  ${formatEther(giggleAmount)} BNB (${giggleBps} bps)`);

  // Step 3: Send creator share
  console.log(`\n--- Sending ${formatEther(creatorAmount)} BNB to Creator ---`);
  let creatorTxHash;
  try {
    creatorTxHash = await walletClient.sendTransaction({
      to: CREATOR_WALLET,
      value: creatorAmount,
    });
    console.log(`  TX: https://bscscan.com/tx/${creatorTxHash}`);
    await mined(publicClient, creatorTxHash, 'creator share');
    console.log('  Creator payment sent!');
  } catch (e) {
    console.log(`  Creator payment failed: ${say(e)}`);
    return;
  }

  // after each leg: owed again only when it did not do its work and its BNB is still here (stillOwed)
  const owedOut = {}, bal = () => readTry(() => publicClient.getBalance({ address: account.address }), 'wallet BNB');
  let b0 = await bal();
  // a balance that could not be read owes nothing (never a leg paid twice); the next readable balance is the new base
  const settle = async (leg, amount, done) => { const b1 = await bal(); owedOut[leg] = b0 == null || b1 == null ? 0n : stillOwed(amount, done, b0, b1); if (b0 == null || b1 == null) console.log(`  ${leg}: balance unread, nothing owed recorded`); b0 = b1; };

  // Step 3b: BOB Liq Add (only during BOB Liq Boost window)
  let bobLiqResult = null;
  const MIN_LIQ = parseEther('0.0003');
  if (bobLiqAddAmount > MIN_LIQ) {
    console.log(`\n--- Adding BOB/BNB Liquidity (${formatEther(bobLiqAddAmount)} BNB) → LP to Dead ---`);
    bobLiqResult = await addLiquidityAndBurn(walletClient, publicClient, account, bobLiqAddAmount, BOB_TOKEN, BOB_WBNB_PAIR, 'BOB');
    if (bobLiqResult) {
      console.log('  BOB Liq Add SUCCESS!');
    } else {
      console.log('  BOB Liq Add FAILED — BNB stays on wallet for next run.');
    }
  }

  await settle('bobLiq', bobLiqAddAmount, !!bobLiqResult);

  // Step 3c: BOBAI Liq Add (only during BOBAI Liq Boost window)
  let bobaiLiqResult = null;
  if (bobaiLiqAddAmount > MIN_LIQ) {
    console.log(`\n--- Adding BOBAI/BNB Liquidity (${formatEther(bobaiLiqAddAmount)} BNB) → LP to Dead ---`);
    bobaiLiqResult = await addLiquidityAndBurn(walletClient, publicClient, account, bobaiLiqAddAmount, BOBAI_TOKEN, BOBAI_WBNB_PAIR, 'BOBAI');
    if (bobaiLiqResult) {
      console.log('  BOBAI Liq Add SUCCESS!');
    } else {
      console.log('  BOBAI Liq Add FAILED — BNB stays on wallet for next run.');
    }
  }

  await settle('bobaiLiq', bobaiLiqAddAmount, !!bobaiLiqResult);

  // Step 4: Buy & burn $BOB (none from Dec 1: the slice is BOBAI liquidity then; a zero swap is not attempted)
  let bobResult = null;
  if (bobBurnAmount > 0n) {
    console.log(`\n--- Buying & Burning $BOB (${formatEther(bobBurnAmount)} BNB) ---`);
    bobResult = await swapAndBurn(walletClient, publicClient, account, bobBurnAmount, BOB_TOKEN, 'BOB');
  }

  await settle('bobBurn', bobBurnAmount, !!bobResult);

  // Step 5: Buy & burn $BOBAI
  console.log(`\n--- Buying & Burning $BOBAI (${formatEther(bobaiBurnAmount)} BNB) ---`);
  const bobaiResult = await swapAndBurn(walletClient, publicClient, account, bobaiBurnAmount, BOBAI_TOKEN, 'BOBAI');

  await settle('bobaiBurn', bobaiBurnAmount, !!bobaiResult);

  // Step 5a: the LP agent's share and the Giggle pot, plain BNB transfers.
  // A failed send is logged and the BNB stays on the wallet for the next
  // run, as with the WC26 send below; nothing is retried blind.
  let lpAgentTxHash = null;
  if (lpAgentAmount > 0n) {
    console.log(`\n--- Sending ${formatEther(lpAgentAmount)} BNB to the LP agent ---`);
    try {
      lpAgentTxHash = await walletClient.sendTransaction({ to: LP_AGENT_WALLET, value: lpAgentAmount });
      console.log(`  TX: https://bscscan.com/tx/${lpAgentTxHash}`);
      await mined(publicClient, lpAgentTxHash, 'LP agent share');
      console.log('  LP agent share sent!');
    } catch (e) {
      console.log(`  LP agent send failed: ${say(e)}`);
      lpAgentTxHash = null;
    }
  }
  await settle('lpAgent', lpAgentAmount, !!lpAgentTxHash);
  let giggleTxHash = null;
  if (giggleAmount > 0n) {
    console.log(`\n--- Sending ${formatEther(giggleAmount)} BNB to the Giggle Academy pot ---`);
    try {
      giggleTxHash = await walletClient.sendTransaction({ to: PRIZE_POOL_WALLET, value: giggleAmount });
      console.log(`  TX: https://bscscan.com/tx/${giggleTxHash}`);
      await mined(publicClient, giggleTxHash, 'Giggle pot');
      console.log('  Giggle pot funded!');
    } catch (e) {
      console.log(`  Giggle pot send failed: ${say(e)}`);
      giggleTxHash = null;
    }
  }

  await settle('giggle', giggleAmount, !!giggleTxHash);

  // Step 5b: Send WC26 Prize Pool share LAST (only during WC26 window).
  let wc26TxHash = null;
  if (wc26PoolAmount > 0n) {
    console.log(`\n--- Sending ${formatEther(wc26PoolAmount)} BNB to WC26 Prize Pool ---`);
    try {
      wc26TxHash = await walletClient.sendTransaction({
        to: PRIZE_POOL_WALLET,
        value: wc26PoolAmount,
      });
      console.log(`  TX: https://bscscan.com/tx/${wc26TxHash}`);
      await mined(publicClient, wc26TxHash, 'WC26 pool');
      console.log('  WC26 pool funded!');
      await sbInsert(env, 'wc_donations', {
        from_address: account.address.toLowerCase(),
        token: 'TAX',
        amount_in: formatEther(wc26PoolAmount),
        amount_bobai: null,
        tx_hash: wc26TxHash,
        swap_tx_hash: null,
      });
    } catch (e) {
      console.log(`  WC26 pool send failed: ${say(e)}`);
      wc26TxHash = null;
    }
  }

  await settle('wc26', wc26PoolAmount, !!wc26TxHash);
  // kept for the next run: what stayed here, per leg (a leg that went through, or whose BNB left, owes nothing)
  try { await env.LOGS.put(OWED_KEY, JSON.stringify(writeOwed(owedOut))); } catch (e) { console.log(`  Could not keep what is owed: ${say(e)}`); }
  { const left = Object.entries(owedOut).filter(([, v]) => v > 0n); if (left.length) console.log(`Owed to the next run: ${left.map(([k, v]) => k + ' ' + formatEther(v)).join(', ')}`); }

  // Step 6: Log to burns.json (KV)
  const entry = {
    time: new Date().toISOString(),
    totalBnb: formatEther(available),
    ...(plan.owedTotal > 0n ? { owedPaidBnb: formatEther(plan.owedTotal), owedPaid: writeOwed(plan.owed) } : {}),
    ...(Object.values(owedOut).some((v) => v > 0n) ? { owedNext: writeOwed(owedOut) } : {}),
    creatorBnb: formatEther(creatorAmount),
    creatorTx: creatorTxHash,
  };
  if (bobResult) {
    entry.bobBurnBnb = formatEther(bobBurnAmount);
    entry.bobBurned = bobResult.amount;
    entry.bobSwapTx = bobResult.txHash;
    entry.bobBurnTx = bobResult.burnHash;
    entry.bobBlock = bobResult.block;
  }
  if (bobaiResult) {
    entry.bobaiBurnBnb = formatEther(bobaiBurnAmount);
    entry.bobaiBurned = bobaiResult.amount;
    entry.bobaiSwapTx = bobaiResult.txHash;
    entry.bobaiBurnTx = bobaiResult.burnHash;
    entry.bobaiBlock = bobaiResult.block;
  }
  if (lpAgentTxHash) { entry.lpAgentBnb = formatEther(lpAgentAmount); entry.lpAgentTx = lpAgentTxHash; }
  if (giggleTxHash)  { entry.giggleBnb  = formatEther(giggleAmount);  entry.giggleTx  = giggleTxHash; }
  await kvAppend(env, 'burns.json', entry);

  // Step 7: Log BOB liq boost (existing log, unchanged shape)
  if (bobLiqResult) {
    await kvAppend(env, 'liq-boost-log.json', {
      time: new Date().toISOString(),
      bnb: bobLiqResult.bnb,
      bobBought: bobLiqResult.tokensBought,
      lpBurned: bobLiqResult.lpBurned,
      addLiqTx: bobLiqResult.addLiqTx,
      lpBurnTx: bobLiqResult.lpBurnTx,
    });
  }

  // Step 8: Log BOBAI liq boost (same shape)
  if (bobaiLiqResult) {
    await kvAppend(env, 'bobai-liq-log.json', {
      time: new Date().toISOString(),
      bnb: bobaiLiqResult.bnb,
      bobaiBought: bobaiLiqResult.tokensBought,
      lpBurned: bobaiLiqResult.lpBurned,
      addLiqTx: bobaiLiqResult.addLiqTx,
      lpBurnTx: bobaiLiqResult.lpBurnTx,
    });
  }

  console.log('\n============================================');
  console.log(`[${new Date().toISOString()}] DISTRIBUTION COMPLETE`);
  console.log(`Creator:    ${formatEther(creatorAmount)} BNB`);
  if (wc26TxHash)     console.log(`WC26 pool:  ${formatEther(wc26PoolAmount)} BNB`);
  if (lpAgentTxHash)  console.log(`LP agent:   ${formatEther(lpAgentAmount)} BNB`);
  if (giggleTxHash)   console.log(`Giggle pot: ${formatEther(giggleAmount)} BNB`);
  if (bobLiqResult)   console.log(`BOB liq:    ${bobLiqResult.bnb} BNB → BOB/BNB LP burned`);
  if (bobaiLiqResult) console.log(`BOBAI liq:  ${bobaiLiqResult.bnb} BNB → BOBAI/BNB LP burned`);
  if (bobResult)      console.log(`BOB burned:   ${bobResult.amount}`);
  if (bobaiResult)    console.log(`BOBAI burned: ${bobaiResult.amount}`);
  console.log('============================================');
}

// Files served via /logs/<name> — the public burn/liq history.
const SERVED_LOGS = new Set([
  'burns.json',
  'bobai-liq-log.json',
  'liq-boost-log.json',
  'dev-buyback-log.json',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
};

// Every finished run writes its heartbeat before it deletes the lock, so a
// heartbeat at or after the lock means the run that set it is over. KV loses a
// delete now and then with no error (4 of 237 ticks, 31.10.-1.11., each a run
// over within a second of setting the lock), and that lock cost the next tick.
function lockIsLeftOver(lock, heartbeat) {
  return Date.parse(heartbeat) >= Date.parse(lock);
}

export default {
  async scheduled(event, env, ctx) {
    // Overlap guard: skip this tick if the previous run is still marked as
    // active. The lock has to OUTLIVE the ten minutes between two ticks (it was
    // 480 s: a run held up past eight minutes by slow receipts would have met
    // the next tick with no lock, two runs splitting one balance). A run that
    // ends deletes it; one that is killed costs a single skipped tick.
    const lock = await env.LOGS.get('lock-buyback');
    if (lock) {
      const heartbeat = await env.LOGS.get('heartbeat-buyback');
      if (!lockIsLeftOver(lock, heartbeat)) {
        console.log(`Previous run still active (started ${lock}) — skipping this tick.`);
        return;
      }
      console.log(`Lock of ${lock} is left over: that run ended at ${heartbeat}.`);
    }
    await env.LOGS.put('lock-buyback', new Date().toISOString(), { expirationTtl: 900 });
    try {
      await runBot(env);
    } finally {
      await env.LOGS.put('heartbeat-buyback', new Date().toISOString());
      await env.LOGS.delete('lock-buyback');
    }
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    // Health/heartbeat endpoint for monitoring
    if (url.pathname === '/health') {
      // `unlogged`: entries a bot could not write into its log and parked for
      // the next append (kvAppend). Anything but an empty list is a run whose
      // money moved and whose line is not in the public log yet.
      const [hb, hbDev, parked] = await Promise.all([
        env.LOGS.get('heartbeat-buyback'),
        env.LOGS.get('heartbeat-dev'),
        env.LOGS.list({ prefix: UNLOGGED }).then(l => l.keys.map(k => k.name.slice(UNLOGGED.length)), () => null),
      ]);
      return new Response(JSON.stringify({ buyback: hb, devBuyback: hbDev, unlogged: parked }), {
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    // Serve log files from KV: /logs/<name>
    const m = url.pathname.match(/^\/logs\/([a-z0-9-]+\.json)$/);
    if (m && SERVED_LOGS.has(m[1])) {
      const body = await env.LOGS.get(m[1]);
      if (body === null) return new Response('[]', { headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
      return new Response(body, { headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
    }

    return new Response('Not found', { status: 404, headers: CORS_HEADERS });
  },
};
