// x402 in USD1 by EIP-3009, settled by us (2026-10-04, operator's go).
//
// WHY. Marketplaces on BNB Chain pay x402 sellers with a signed
// TransferWithAuthorization in USD1 or $U — Mandate calls an agent "Priced"
// (rung 3) and lets its hire button pay per call only when the seller accepts
// that; our 402 offered USDC through Permit2 and USD1 by plain transfer, so
// to Mandate our agents were merely "Live". The facilitator we use for USDC
// (Dexter) settles no EIP-3009 on BSC, so this file does it.
//
// HOW, and what is never trusted:
//   1. every field against our terms — to = our x402 wallet, value >= price,
//      the validity window open now and long enough to settle in;
//   2. the signature recovered off-chain against USD1's own EIP-712 domain
//      ("World Liberty Financial USD", "1", 56, USD1 — equal to the token's
//      DOMAIN_SEPARATOR, checked 2026-10-04) — a forged one costs us nothing;
//   3. authorizationState(from, nonce) on the token — a used nonce is refused;
//   4. the transfer simulated as an eth_call from our sender — balance and
//      signature proven at this block before any gas is spent;
//   5. sent from the provider wallet (gas only; the money moves from the payer
//      straight to the x402 wallet, never through the sender), receipt waited.
// The resulting transaction hash then goes through the SAME check a direct
// USD1 transfer does (verifyPayment: a Transfer of >= price to our wallet in
// that receipt) and the same one-time claim, so a hash can be used once.
import { createPublicClient, createWalletClient, http, encodeFunctionData, parseSignature, recoverTypedDataAddress, getAddress } from 'viem';
import { takeLock, releaseLock, takeLockWait } from './claim-lock.js';
import { bsc } from 'viem/chains';
import { providerAccount } from './submit.js';

export const USD1 = '0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d';
// $U TOO (2026-10-22, operator's go: "x402 in $U annehmen"). Marque counted no x402 seller live that did not take $U,
// the currency of the ERC-8183 escrow it hires through (ours and every USDT one read "bad_schema"). United Stables is
// EIP-3009 (transferWithAuthorization e3ee160e in its implementation 0xbef2…3dfc behind the proxy, authorizationState
// answers) and its DOMAIN_SEPARATOR equals ("United Stables", "1", 56, the token) — checked on chain the same day.
export const U = '0xcE24439F2D9C6a2289F741120FE202248B666666';
const RPCS = ['https://bsc-dataseed1.defibit.io', 'https://bsc-dataseed.binance.org', 'https://bsc-rpc.publicnode.com'];   // the third since 24.12.2026: a receipt one node does not have is asked of the others
const DOMAIN = { name: 'World Liberty Financial USD', version: '1', chainId: 56, verifyingContract: USD1 };
// the tokens a payer may authorize, each with its own EIP-712 domain; which one was signed for is read off the
// signature (it recovers to the payer under that token's domain only), never taken from what the payer says
export const EIP3009_TOKENS = [
  { address: USD1, label: 'USD1', domain: DOMAIN },
  { address: U, label: '$U', domain: { name: 'United Stables', version: '1', chainId: 56, verifyingContract: U } },
];
const tokenOf = (asset) => EIP3009_TOKENS.find((t) => t.address.toLowerCase() === String(asset || USD1).toLowerCase()) || EIP3009_TOKENS[0];
const TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' },
  ],
};
const ABI = [
  { name: 'transferWithAuthorization', type: 'function', stateMutability: 'nonpayable', inputs: [
    { name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' },
    { name: 'v', type: 'uint8' }, { name: 'r', type: 'bytes32' }, { name: 's', type: 'bytes32' }], outputs: [] },
  { name: 'authorizationState', type: 'function', stateMutability: 'view', inputs: [{ name: 'authorizer', type: 'address' }, { name: 'nonce', type: 'bytes32' }], outputs: [{ type: 'bool' }] },
];
const MIN_WINDOW = 30; // seconds the authorization must still be valid for
const LATE = 'the authorization expires too soon to settle';

// The accepts[] entry: x402 v1 and v2 spellings both, the way Mandate and the
// reference clients read it (extra.transferMethod / assetTransferMethod).
export function eip3009Accepts({ payTo, amountAtomic, description, resource, asset = USD1 }) {
  const t = tokenOf(asset);
  return {
    scheme: 'exact', network: 'eip155:56', asset: t.address,
    amount: String(amountAtomic), maxAmountRequired: String(amountAtomic),
    payTo, resource, maxTimeoutSeconds: 300, mimeType: 'application/json', // mimeType: x402 v1 requires it (2026-10-25, Marque's bad_schema)
    description: `${description} — ${t.label} by EIP-3009 (sign TransferWithAuthorization, send it in X-PAYMENT or PAYMENT-SIGNATURE; we settle it)`,
    extra: { name: t.domain.name, version: t.domain.version, decimals: 18, ...(t.label === '$U' ? { symbol: 'U' } : {}), assetTransferMethod: 'eip3009', transferMethod: 'eip3009' },
  };
}

// Is this decoded payment payload an EIP-3009 authorization?
export const isEip3009 = (inner) => !!(inner && inner.authorization && inner.signature && inner.authorization.nonce);

// Pure checks, no network — pinned by scripts/payment-ledger-check.mjs.
export function eip3009Mismatch(inner, { payTo, price, now = Math.floor(Date.now() / 1000) }) {
  const a = inner?.authorization || {};
  if (!/^0x[0-9a-fA-F]{40}$/.test(a.from || '')) return 'authorization.from is not an address';
  if (String(a.to || '').toLowerCase() !== String(payTo).toLowerCase()) return `authorization.to must be ${payTo}`;
  let value; try { value = BigInt(a.value); } catch { return 'authorization.value is not a number'; }
  if (value < BigInt(price)) return `authorization.value ${value} is below the price ${price}`;
  // "exact" means exact: a buyer who signed more than the price by mistake is
  // refused, not charged the difference.
  if (value > BigInt(price)) return `authorization.value ${value} is above the price ${price} — sign exactly the price`;
  if (Number(a.validAfter || 0) > now) return 'the authorization is not valid yet';
  if (Number(a.validBefore || 0) < now + MIN_WINDOW) return LATE;
  if (!/^0x[0-9a-fA-F]{64}$/.test(a.nonce || '')) return 'authorization.nonce must be 32 bytes of hex';
  if (!/^0x[0-9a-fA-F]{130}$/.test(inner.signature || '')) return 'signature must be 65 bytes of hex';
  return null;
}

// Which token the authorization was signed for: the one whose EIP-712 domain the signature recovers to its `from`
// under (USD1 first, then $U). No network; pinned by scripts/x402-u-check.mjs.
export async function eip3009Token(inner) {
  const a = inner?.authorization || {};
  let message;
  try { message = { from: getAddress(a.from), to: getAddress(a.to), value: BigInt(a.value), validAfter: BigInt(a.validAfter || 0), validBefore: BigInt(a.validBefore), nonce: a.nonce }; }
  catch { return { token: null, signer: null }; }
  let signer = null;
  for (const t of EIP3009_TOKENS) {
    try { signer = await recoverTypedDataAddress({ domain: t.domain, types: TYPES, primaryType: 'TransferWithAuthorization', message, signature: inner.signature }); }
    catch { continue; }
    if (signer.toLowerCase() === message.from.toLowerCase()) return { token: t, signer };
  }
  return { token: null, signer };
}

// The checks that need no chain and change nothing (2026-12-10): our terms and the signature. The sale runs them
// before it builds an answer, so a forged or wrong payment gets no work done; settleEip3009 runs them again.
export async function precheckEip3009(inner, { payTo, price }) {
  const bad = eip3009Mismatch(inner, { payTo, price });
  if (bad) return { ok: false, stage: 'verify', reason: bad };
  const { token, signer } = await eip3009Token(inner);
  if (!token) return { ok: false, stage: 'verify', reason: signer ? `the signature is not ${inner.authorization.from}'s under USD1's or $U's domain` : 'the signature does not recover' };
  return { ok: true };
}

// A SETTLEMENT THAT WAS SENT IS NOT "FAILED" BECAUSE ONE NODE WAS SLOW (A-Z 24.12.2026, the operator's go for the branch).
// After sending, one node was asked for the receipt for 60 s; no answer was reported as "did not succeed" and the
// buyer got a 402 — while the transfer could land a moment later: charged, no answer, and the same payload sent again
// was refused ("nonce has already been used"). A $U payer had no other way to show the payment at all. The rule for
// payment code here is to leave a small gap rather than turn an honest payer away, so:
//   - no receipt from the first node: the other nodes are asked for it;
//   - a receipt that says reverted: nothing was taken, and that is said;
//   - no receipt anywhere: the token itself is asked whether the authorization is spent. Spent = the money is with
//     us (the signed authorization names our wallet and the amount, checked before sending), so the sale goes on;
//   - still unknown: the buyer is told it is on its way and to send the SAME request again. The hash we sent is kept
//     under the authorization, and a request whose authorization is spent AND was sent by us is taken up where it
//     stopped. The ledger claims a transaction once, so a payment that already bought its answer buys no second one.
// what the chain said after the send: 'settled' | 'reverted' | 'landed' (no receipt, but spent) | 'unknown'
export function settleOutcome(rc, spent) {
  if (rc) return rc.status === 'success' ? 'settled' : 'reverted';
  return spent === true ? 'landed' : 'unknown';
}
// an authorization the token calls used: ours to take up again when we sent its settlement, otherwise spent elsewhere
export const usedOutcome = (sentHash) => (/^0x[0-9a-f]{64}$/.test(String(sentHash || '')) ? 'resume' : 'used');
const sentKey = (from, nonce) => `eip3009tx:${String(from).toLowerCase()}:${String(nonce).toLowerCase()}`;

// Settle it. Returns { ok:true, tx, from, value } or { ok:false, reason }.
export async function settleEip3009(env, inner, { payTo, price }) {
  const bad = eip3009Mismatch(inner, { payTo, price });
  // an authorization too close to its end cannot be settled anew, but one we already sent and that landed still counts:
  // the buyer who was told "on its way" may come back after the window they signed (five minutes is usual)
  const late = bad === LATE;
  if (bad && !late) return { ok: false, stage: 'verify', reason: bad };
  const a = inner.authorization;
  const message = { from: getAddress(a.from), to: getAddress(a.to), value: BigInt(a.value), validAfter: BigInt(a.validAfter || 0), validBefore: BigInt(a.validBefore), nonce: a.nonce };
  const { token, signer } = await eip3009Token(inner);
  if (!token) return { ok: false, stage: 'verify', reason: signer ? `the signature is not ${message.from}'s under USD1's or $U's domain` : 'the signature does not recover' };
  const pub = createPublicClient({ chain: bsc, transport: http(RPCS[0]) });
  const used = await pub.readContract({ address: token.address, abi: ABI, functionName: 'authorizationState', args: [message.from, message.nonce] }).catch(() => null);
  if (used === null) return { ok: false, stage: 'verify', reason: 'the token could not be read; nothing was taken — try again' };
  if (used) {
    const sent = await env.AGENT?.get(sentKey(message.from, message.nonce)).catch(() => null);
    if (usedOutcome(sent) === 'resume') return { ok: true, tx: sent, from: message.from, value: message.value, asset: token.address, label: token.label, resumed: true };
    return { ok: false, stage: 'verify', reason: 'this authorization nonce has already been used' };
  }
  if (late) return { ok: false, stage: 'verify', reason: bad };
  const account = providerAccount(env);
  if (!account) return { ok: false, stage: 'settle', reason: 'this seller cannot settle EIP-3009 right now (no sender key); nothing was taken' };
  // ONE SETTLEMENT PER AUTHORIZATION, ONE SEND AT A TIME (2026-12-01): the same authorization sent N times at once went out
  // N times (N-1 reverts at the provider wallet's gas), and parallel sends took the same wallet nonce. One writer decides.
  const owner = crypto.randomUUID(), aKey = `eip3009:${message.from.toLowerCase()}:${String(message.nonce).toLowerCase()}`;
  const mine = await takeLock(env, aKey, 10 * 60e3, owner).catch(() => ({ ok: false }));
  if (!mine.ok) {
    // the same request back before its settlement has a receipt: it is told so, with the hash, not that "another request" has it
    const sent = await env.AGENT?.get(sentKey(message.from, message.nonce)).catch(() => null);
    if (usedOutcome(sent) === 'resume') return { ok: false, stage: 'settle', pending: true, tx: sent, reason: `the settlement ${sent} for this authorization was sent and is not on the chain yet. Send the same request again in a minute: once it has landed, that payment counts and you are not charged twice` };
    return { ok: false, stage: 'verify', reason: 'this authorization is being settled by another request right now; nothing was taken' };
  }
  const free = () => releaseLock(env, aKey, owner).catch(() => {});
  const { v, r, s, yParity } = parseSignature(inner.signature);
  const data = encodeFunctionData({ abi: ABI, functionName: 'transferWithAuthorization', args: [message.from, message.to, message.value, message.validAfter, message.validBefore, message.nonce, Number(v ?? (yParity + 27)), r, s] });
  try { await pub.call({ account, to: token.address, data }); }
  catch (e) { await free(); return { ok: false, stage: 'verify', reason: 'the payment would not settle: ' + String(e.shortMessage || e.message || e).split('\n')[0].slice(0, 200) }; }
  const wallet = createWalletClient({ account, chain: bsc, transport: http(RPCS[0]) });
  // the provider wallet sends one settlement at a time: a second waits up to 20 s for the first, then says so
  const sKey = `send:${account.address.toLowerCase()}`, turn = await takeLockWait(env, sKey, 90e3, owner).catch(() => ({ ok: false }));
  if (!turn.ok) { await free(); return { ok: false, stage: 'settle', reason: 'another settlement is going out right now; nothing was taken — try again in a minute' }; }
  let hash;
  try { hash = await wallet.sendTransaction({ to: token.address, data }); }
  catch (e) { await releaseLock(env, sKey, owner).catch(() => {}); await free(); return { ok: false, stage: 'settle', reason: 'sending the settlement failed: ' + String(e.shortMessage || e.message || e).slice(0, 160) + ' — nothing was taken' }; }
  // the hash goes under the authorization before anything is waited for: a request that comes back finds it
  await env.AGENT?.put(sentKey(message.from, message.nonce), hash.toLowerCase(), { expirationTtl: 7 * 86400 }).catch(() => {});
  let rc = await pub.waitForTransactionReceipt({ hash, timeout: 60_000 }).catch(() => null);
  const others = RPCS.slice(1).concat(RPCS[0]).map((u) => createPublicClient({ chain: bsc, transport: http(u) }));
  if (!rc) for (const c of others) { rc = await c.getTransactionReceipt({ hash }).catch(() => null); if (rc) break; }
  let spent = null;
  if (!rc) for (const c of others) { spent = await c.readContract({ address: token.address, abi: ABI, functionName: 'authorizationState', args: [message.from, message.nonce] }).catch(() => null); if (spent !== null) break; }
  await releaseLock(env, sKey, owner).catch(() => {}); // the authorization's own lock stays until it expires: it is spent
  const done = { ok: true, tx: hash.toLowerCase(), from: message.from, value: message.value, asset: token.address, label: token.label };
  switch (settleOutcome(rc, spent)) {
    case 'settled': return done;
    case 'landed': return { ...done, unconfirmed: true };
    case 'reverted': return { ok: false, stage: 'settle', reason: `the settlement ${hash} reverted on the chain: nothing was taken`, tx: hash };
    default: return { ok: false, stage: 'settle', pending: true, tx: hash,
      reason: `the settlement ${hash} was sent and no node has its receipt yet; it may still arrive. Send the same request again in a minute: if it has landed, that payment counts and you are not charged twice; if it has not, nothing was taken` };
  }
}
