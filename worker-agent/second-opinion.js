// AN AGENT THAT HIRES AN AGENT (2026-10-14, operator's choice: "it has to be revolutionary"). The DeFi agent does not
// move money on its own word alone: every morning and before every re-set it pays an outside agent for a second
// opinion on its position — Mandate's Range-1 (ERC-8004 #344119, rebalancing, 0.01 $U on the ERC-8183 kernel) — from
// its Altana wallet, through the session key whose leash anyone can read in the KeyStore (four calls: the kernel,
// $U.approve, router.registerJob, router.settle; 1 $U a day; an expiry; revocable on /session). Range-1 reads the
// wallet's PancakeSwap V3 positions from the chain and says whether each is in range; "a payment buys the answer, not
// authority" (its own words). Stage 1 records the opinion beside the agent's own reading; it decides nothing yet.
//
// Rails here, before the session's own: at most 3 hires a UTC day, at most 0.05 $U each, the offer read live from
// Mandate (no offer, no hire), the wallet must hold the price, the session must not have expired. Every attempt — hired,
// refused or failed — goes into a public log (GET /second-opinion), newest first.
import { BNB, signerFromPrivateKey, hireErc8183Agent } from '@altananetwork/sdk';

export const SELLER = { id: 344119, name: 'Mandate Range-1', site: 'https://www.mandatemarkets.com' };
// PAUSED 2.12.2026 (operator: "ja mach das wir niemanden mehr bezahlen"): no second opinion is bought any more. The ask
// answers 'refused' at once, pays nothing and writes no row; the LP worker does not retry a refusal, and a re-set never
// depended on the opinion (stillDue reads the position, not the answer), so it simply goes on without the wait.
// Switch on again: PAUSED = null.
export const PAUSED = 'paused by the operator on 2 Dec 2026: no outside agent is paid any more';
export const SUBJECT = '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A'; // the DeFi agent's wallet
const U = '0xcE24439F2D9C6a2289F741120FE202248B666666';
const MAX_PRICE = 50000000000000000n, MAX_PER_DAY = 3, LOG_KEY = 'opinion:log', LOG_CAP = 60;

function sessionOf(env) {
  if (!env.ALTANA_SESSION) return null;
  const raw = JSON.parse(env.ALTANA_SESSION);
  return { ...raw, signer: signerFromPrivateKey(raw.signerPrivateKey), expiry: Number(raw.expiry),
    permissions: { ...raw.permissions, spend: (raw.permissions?.spend || []).map((s) => ({ ...s, limit: BigInt(s.limit) })) } };
}
// THE SESSION THIS WORKER HOLDS, PUBLIC PARTS ONLY (2026-11-16: a new leash was granted on chain on 15.11., the upload
// of its secret never arrived, and the 04:23 ask was refused "expired" while the health check — reading the chain —
// saw a valid key). Its expiry and the start of its public key are no secret; the private key never leaves sessionOf.
export function heldSession(env) {
  try {
    if (!env.ALTANA_SESSION) return { held: false };
    const raw = JSON.parse(env.ALTANA_SESSION), exp = Number(raw.expiry) || 0;
    return { held: true, expires_at: exp ? new Date(exp * 1000).toISOString() : null, expired: !exp || exp * 1000 < Date.now(), public_key: String(raw.publicKey || '').slice(0, 20) + '…', granted_tx: raw.transactionHash || null };
  } catch { return { held: true, unreadable: true }; }
}
async function balanceOfU(rpc, who) {
  const r = await rpc('eth_call', [{ to: U, data: '0x70a08231' + who.slice(2).toLowerCase().padStart(64, '0') }, 'latest']);
  return BigInt(r || '0x0');
}
export async function readOpinions(env) {
  // rows stored before 24.12.2026 carry the pause in the operator's own words: read back in the wording of PAUSED
  const said = (r) => (r && typeof r.reason === 'string' && /^operator 2 Dec 2026: "/.test(r.reason) ? { ...r, reason: PAUSED } : r);
  try { return JSON.parse((await env.AGENT.get(LOG_KEY)) || '[]').map(said); } catch { return []; }
}
// One attempt is one row: a row written while the attempt is under way (same `at`) is replaced by its later state.
async function log(env, row) {
  const list = await readOpinions(env);
  const i = list.findIndex((r) => r.at === row.at);
  if (i >= 0) list[i] = row; else list.unshift(row);
  await env.AGENT.put(LOG_KEY, JSON.stringify(list.slice(0, LOG_CAP)));
  return row;
}

// why: 'daily' or 'before a re-set' (with the agent's own reading beside it, so the record shows both side by side).
// 2026-10-18: the 04:23 hire (job 57021) was paid and answered but never logged — the hire took over two minutes, the
// caller gave up after 60 s and the attempt died before its row. Now the row is written before the hire goes out and
// updated after it, and anything thrown is logged as failed instead of vanishing.
export async function secondOpinion(env, { why = 'daily', own = null, rpc } = {}) {
  const at = new Date().toISOString();
  if (PAUSED) return { at, why, seller: SELLER, subject: SUBJECT, own, status: 'refused', paused: true, reason: PAUSED };
  try { return await buyOpinion(env, { at, why, own, rpc }); }
  catch (e) { return log(env, { at, why, seller: SELLER, subject: SUBJECT, own, status: 'failed', reason: String(e && (e.shortMessage || e.message) || e).slice(0, 200) }); }
}

async function buyOpinion(env, { at, why, own, rpc }) {
  const day = at.slice(0, 10);
  const base = { at, why, seller: SELLER, subject: SUBJECT, own };
  const session = sessionOf(env);
  if (!session) return log(env, { ...base, status: 'refused', reason: 'no session key on this worker' });
  if (session.expiry * 1000 < Date.now()) return log(env, { ...base, status: 'refused', reason: 'the session has expired — grant a new one' });
  const dayKey = `opinion:day:${day}`, used = Number((await env.AGENT.get(dayKey)) || 0);
  if (used >= MAX_PER_DAY) return log(env, { ...base, status: 'refused', reason: `already ${used} hires today (at most ${MAX_PER_DAY})` });

  const page = await fetch(`${SELLER.site}/agents/${SELLER.id}`, { signal: AbortSignal.timeout(20000) }).then((r) => r.text()).catch(() => '');
  const m = page.match(/\\"escrow\\":\{\\"provider\\":\\"(0x[0-9a-fA-F]{40})\\",\\"budget\\":\\"(\d+)\\",\\"tokenId\\":\\"(\d+)\\",\\"name\\":\\"([^\\]+)\\"/);
  if (!m) return log(env, { ...base, status: 'refused', reason: 'Mandate shows no escrow offer for Range-1 right now' });
  const [, provider, budgetRaw, , name] = m, budget = BigInt(budgetRaw);
  if (budget > MAX_PRICE) return log(env, { ...base, status: 'refused', reason: `the price ${Number(budget) / 1e18} $U is above the cap` });
  const have = await balanceOfU(rpc, session.walletAddress).catch(() => null);
  if (have == null || have < budget) return log(env, { ...base, status: 'refused', reason: `the Altana wallet holds ${have == null ? 'an unreadable amount of' : Number(have) / 1e18} $U, the price is ${Number(budget) / 1e18}` });

  await env.AGENT.put(dayKey, String(used + 1), { expirationTtl: 2 * 86400 }); // counted before the hire: a failed send still used a try
  const task = `via mandatemarkets.com: ${name} (ERC-8004 #${SELLER.id}) for ${SUBJECT}`;
  await log(env, { ...base, status: 'hiring', price_u: Number(budget) / 1e18, paid_by: session.walletAddress });
  let hired;
  try {
    hired = await hireErc8183Agent(session, { provider, task, budget }, { network: BNB });
  } catch (e) {
    return log(env, { ...base, status: 'failed', price_u: Number(budget) / 1e18, reason: String(e.shortMessage || e.message || e).slice(0, 200) });
  }
  const jobId = String(hired.jobId), tx = hired.transactionHash || hired.txHash || null;
  await log(env, { ...base, status: 'hired, no answer yet', job: jobId, tx, price_u: Number(budget) / 1e18, paid_by: session.walletAddress, deliverable: `${SELLER.site}/api/escrow/jobs/${jobId}/deliverable` });
  await fetch(`${SELLER.site}/api/escrow/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jobId, tx, subject: SUBJECT }), signal: AbortSignal.timeout(15000) }).catch(() => null);
  let answer = null, deliveredAt = null;
  for (let i = 0; i < 10 && !answer; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const d = await fetch(`${SELLER.site}/api/escrow/jobs/${jobId}/deliverable`, { signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d && d.answer) { answer = d.answer; deliveredAt = d.deliveredAt || null; }
  }
  const positions = answer ? (answer.positions || []).map((p) => ({ position: String(p.position), pair: p.pair, in_range: !!p.inRange, ticks_out: p.ticksOut ?? 0, tick: p.tick, range: p.range, plan: p.plan || null })) : null;
  // agrees: the outside agent read the same position the same way (in or out of range) as the agent's own look
  const mine = own && own.position != null ? positions?.find((p) => p.position === String(own.position)) : null;
  const agrees = mine && own.in_range != null ? mine.in_range === !!own.in_range : null;
  return log(env, { ...base, status: answer ? 'answered' : 'hired, no answer yet', job: jobId, tx, price_u: Number(budget) / 1e18, paid_by: session.walletAddress,
    answer: positions, delivered_at: deliveredAt, deliverable: `${SELLER.site}/api/escrow/jobs/${jobId}/deliverable`, agrees });
}
