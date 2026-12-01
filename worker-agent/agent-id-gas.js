// GAS FOR THE FIRST PLACE, GIVEN (2026-11-30, operator "ja, mach 2"): 1 in 4 of the newest Agent ID wallets hold less
// than the 0.00008 BNB that signing the Agent ID Book costs, and the onboarding plan could only tell them to go and get
// some. Now a wallet that asks for its plan (GET /agent-id/onboard) while it holds an Agent ID, has no place in the book
// and lacks the gas is put on a short list, and the 15-minute tick sends it 0.0001 BNB once.
//
// Why this cannot be farmed for more than its cap: an Agent ID is one per Binance user (KYC) and non-transferable, a
// wallet is given once ever, and the whole thing stops at MAX_GIFTS and MAX_A_DAY. The key is a wallet of its own
// (GAS_GIFT_PRIVATE_KEY) that holds only what it gives, so the most it can lose is what is in it. Every check is made
// again on the chain right before a send, and a wallet is marked before the transaction goes out, so a send that dies
// half way is never repeated.
//
//   GET /agent-id/gas     the wallet, what it holds, every gift with its transaction, how many are left
import { createWalletClient, createPublicClient, http, fallback, formatEther, keccak256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bsc } from 'viem/chains';

export const GIFT_WEI = 100000000000000n;   // 0.0001 BNB: signing takes ~0.00007, the rest is room
export const MAX_GIFTS = 40;                // the Agent ID target is 30 addresses; 40 with room, then it stops
export const MAX_A_DAY = 10;
const GAS = 21000n, GAS_PRICE = 100000000n; // 0.1 gwei, BSC's floor is 0.05
const RPCS = ['https://bsc-dataseed.binance.org', 'https://bsc-dataseed1.defibit.io', 'https://bsc-rpc.publicnode.com'];
const QUEUE = 'aid:gasq:', SENT = 'aid:gas:sent:', LOG = 'aid:gas:log', LOCK = 'aid:gas:lock';

export const giftOn = (env) => env?.AID_GAS_GIFT !== 'off' && !!String(env?.GAS_GIFT_PRIVATE_KEY || '').trim();

// the one rule, without a chain or a store: may this wallet be given gas now
export function giftDecision({ holds, place, wei, sentBefore, total, today }) {
  if (!holds) return { give: false, why: 'no Agent ID' };
  if (place > 0) return { give: false, why: 'already in the book' };
  if (wei == null) return { give: false, why: 'balance unread' };             // unread is never taken as 0
  if (wei >= 80000000000000n) return { give: false, why: 'has the gas' };    // = GAS_NEEDED_WEI in agent-id.js
  if (sentBefore) return { give: false, why: 'given once already' };
  if (total >= MAX_GIFTS) return { give: false, why: 'all gifts given' };
  if (today >= MAX_A_DAY) return { give: false, why: 'day full' };
  return { give: true };
}

const readLog = async (env) => JSON.parse((await env.AGENT.get(LOG)) || '[]');
const dayOf = (d) => d.toISOString().slice(0, 10);

// what the onboarding plan says about the gift for a wallet without gas, and the wallet put on the list
export async function offerGift(env, wallet, { now = new Date() } = {}) {
  if (!giftOn(env)) return null;
  const a = wallet.toLowerCase();
  const [sent, log] = await Promise.all([env.AGENT.get(SENT + a), readLog(env)]);
  if (sent) return { given: true, tx: sent.startsWith('0x') ? sent : null, note: 'This wallet was given gas once already; it is not given again.' };
  if (log.length >= MAX_GIFTS) return { given: false, note: 'The gas gifts are all given. Send about 0.0001 BNB yourself.' };
  await env.AGENT.put(QUEUE + a, now.toISOString(), { expirationTtl: 2 * 86400 });
  return { queued: true, amount_bnb: Number(formatEther(GIFT_WEI)), arrives: 'within 15 minutes', left: MAX_GIFTS - log.length, note: 'BOBAI sends this wallet 0.0001 BNB for the gas, once, because it holds an Agent ID. When it has arrived, run step 2 (the script waits for it).' };
}

// the 15-minute tick: each listed wallet checked on the chain again, then given
export async function giftTick(env, { read, now = new Date(), rpcUrl = null } = {}) {
  if (!giftOn(env)) return { ok: true, off: true };
  const listed = (await env.AGENT.list({ prefix: QUEUE })).keys.map((k) => k.name.slice(QUEUE.length));
  if (!listed.length) return { ok: true, listed: 0 };
  if (await env.AGENT.get(LOCK)) return { ok: false, error: 'a gift run is under way' };
  await env.AGENT.put(LOCK, '1', { expirationTtl: 300 });
  const done = [];
  try {
    let k = String(env.GAS_GIFT_PRIVATE_KEY).trim(); if (!k.startsWith('0x')) k = '0x' + k;
    const account = privateKeyToAccount(k);
    const transport = rpcUrl ? http(rpcUrl, { timeout: 30000 }) : fallback(RPCS.map((u) => http(u, { timeout: 15000 })));
    const pub = createPublicClient({ chain: bsc, transport }), wal = createWalletClient({ account, chain: bsc, transport });
    const log = await readLog(env);
    await resolvePending(env, pub, account, log, now);
    // A-Z round 2 (1 Dec): a full day or a spent total ends the run before any chain read, and one run looks at 20 wallets
    // at most — a long list was read in full every 15 minutes and could pass the worker's 1,000-subrequest limit
    for (const a of listed.slice(0, 20)) {
      const today = log.filter((g) => g.at.slice(0, 10) === dayOf(now)).length;
      if (today >= MAX_A_DAY || log.length >= MAX_GIFTS) { done.push({ wallet: a, skipped: log.length >= MAX_GIFTS ? 'all gifts given' : 'day full' }); break; }
      const [chain, sentBefore] = await Promise.all([read(a), env.AGENT.get(SENT + a)]);
      const d = chain ? giftDecision({ ...chain, sentBefore: !!sentBefore, total: log.length, today }) : { give: false, why: 'balance unread' };
      if (!d.give) { if (d.why !== 'balance unread' && d.why !== 'day full') await env.AGENT.delete(QUEUE + a); done.push({ wallet: a, skipped: d.why }); continue; }
      const bal = await pub.getBalance({ address: account.address });
      if (bal < GIFT_WEI + GAS * GAS_PRICE) { done.push({ wallet: a, skipped: `gift wallet ${account.address} holds ${formatEther(bal)} BNB` }); break; }
      // SIGNED HERE, ITS HASH KEPT BEFORE IT GOES OUT (2026-12-01): a node that broadcast the gift and then timed out used
      // to make this delete the mark, and the next run sent a second gift with a new nonce. Now the signed transaction and
      // its hash are written first; an error leaves them, and the next run reads the chain (resolvePending) before it
      // frees the wallet: mined -> logged; nonce taken by something else, or not seen for an hour after the nonce moved -> free.
      let tx, raw, nonce;
      try {
        nonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
        raw = await wal.signTransaction({ to: a, value: GIFT_WEI, gas: GAS, gasPrice: GAS_PRICE, nonce, chain: bsc, type: 'legacy' });
        tx = keccak256(raw);
      } catch (e) {
        await env.AGENT.delete(SENT + a).catch(() => {});               // nothing was signed: it may be tried again
        done.push({ wallet: a, error: String(e?.shortMessage || e?.message || e).slice(0, 120) });
        continue;
      }
      await env.AGENT.put(SENT + a, JSON.stringify({ pending: true, tx, raw, nonce, at: now.toISOString() }));
      try { await pub.sendRawTransaction({ serializedTransaction: raw }); }
      catch (e) {
        done.push({ wallet: a, tx, pending: String(e?.shortMessage || e?.message || e).slice(0, 120) + ' — left pending, the next run reads the chain' });
        break;                                                          // one gift in doubt: nothing else goes out this run
      }
      await env.AGENT.put(SENT + a, tx);
      await env.AGENT.delete(QUEUE + a);
      log.unshift({ wallet: a, bnb: Number(formatEther(GIFT_WEI)), tx, at: now.toISOString() });
      await env.AGENT.put(LOG, JSON.stringify(log));
      done.push({ wallet: a, tx });
    }
    return { ok: true, listed: listed.length, done };
  } finally {
    await env.AGENT.delete(LOCK).catch(() => {});
  }
}

// what a run left pending (signed, broadcast or not, no receipt yet): read from the chain, never guessed
async function resolvePending(env, pub, account, log, now) {
  const keys = (await env.AGENT.list({ prefix: SENT })).keys.map((k) => k.name);
  for (const key of keys.slice(0, 40)) {
    const v = await env.AGENT.get(key); if (!v || !v.startsWith('{')) continue;   // a tx hash: given and logged
    let p; try { p = JSON.parse(v); } catch { continue; }
    if (!p.pending || !/^0x[0-9a-f]{64}$/i.test(p.tx || '')) continue;
    const a = key.slice(SENT.length);
    let rc = null; try { rc = await pub.getTransactionReceipt({ hash: p.tx }); } catch (e) { if (!/NotFound/.test(e?.name || '')) continue; } // an RPC error is unread, not 'not mined'
    if (rc && rc.status === 'success') {
      await env.AGENT.put(key, p.tx); await env.AGENT.delete(QUEUE + a);
      if (!log.some((g) => g.tx === p.tx)) { log.unshift({ wallet: a, bnb: Number(formatEther(GIFT_WEI)), tx: p.tx, at: p.at || now.toISOString() }); await env.AGENT.put(LOG, JSON.stringify(log)); }
      continue;
    }
    if (rc) { await env.AGENT.delete(key); continue; }                       // mined and reverted: nothing was given
    const mined = await pub.getTransactionCount({ address: account.address, blockTag: 'latest' }).catch(() => null);
    if (mined == null) continue;                                            // unread is never taken as "not sent"
    const age = now - Date.parse(p.at || 0);
    if (mined > Number(p.nonce)) { const seen = await pub.getTransaction({ hash: p.tx }).then(() => true, (e) => (/NotFound/.test(e?.name || '') ? false : null)); if (seen === false && age > 120e3) await env.AGENT.delete(key); continue; }  // its nonce went to another tx: this one can never land
    if (p.raw) await pub.sendRawTransaction({ serializedTransaction: p.raw }).catch(() => {});  // still possible: send the same tx again
  }
}

export async function giftStatus(env) {
  const log = await readLog(env);
  let wallet = null, holds = null;
  try {
    let k = String(env.GAS_GIFT_PRIVATE_KEY || '').trim();
    if (k) { if (!k.startsWith('0x')) k = '0x' + k; wallet = privateKeyToAccount(k).address; }
  } catch { /* no key */ }
  if (wallet) {
    try { holds = Number(formatEther(await createPublicClient({ chain: bsc, transport: fallback(RPCS.map((u) => http(u, { timeout: 10000 }))) }).getBalance({ address: wallet }))); } catch { /* unread */ }
  }
  return {
    what_this_is: 'Gas for Agent ID holders who want to sign the Agent ID Book but hold too little BNB: 0.0001 BNB, once per wallet, sent within 15 minutes of asking for the onboarding plan.',
    on: giftOn(env), wallet, wallet_bnb: holds,
    rule: 'holds an Agent ID (one per Binance user, non-transferable), no place in the book yet, less than 0.00008 BNB, never given before',
    each_bnb: Number(formatEther(GIFT_WEI)), cap: MAX_GIFTS, a_day: MAX_A_DAY, given: log.length, left: Math.max(0, MAX_GIFTS - log.length),
    ask: 'GET https://agent.brainonbnb.com/agent-id/onboard?wallet=<your address>',
    gifts: log,
  };
}
