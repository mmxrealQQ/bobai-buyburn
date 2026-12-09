#!/usr/bin/env node
// A PROPOSAL ON POKTER'S REQUEST BOARD (2026-12-09, operator: "ja mach punkt 1, dann alles live"). Pokter takes a
// proposal signed by the wallet the ERC-8004 registry names as the agent's owner (0xbFAA for our six): a signature,
// not a transaction, free. Steps as pokter.xyz/guides/find-jobs and its request page do them:
//   1. POST /api/briefs/<id>/quote {agentChainId, agentTokenId}: Pokter asks our agent for its signed price
//   2. the owner signs the bid text (EIP-191) — the exact lines of Pokter's own bidMessage()
//   3. POST /api/briefs/<id>/bids {bidder, signature, placedAt, content} within 10 minutes of signing
//
//   node scripts/pokter-propose.mjs --request <id> --agent 363709 [--days N] [--note "..."]           dry run
//   node scripts/pokter-propose.mjs --request <id> --agent 363709 ... --confirm                        sends it
import 'dotenv/config';
import { privateKeyToAccount } from 'viem/accounts';
import { createPublicClient, http } from 'viem';
import { bsc } from 'viem/chains';

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const request = arg('--request'), agentId = String(arg('--agent', '')), confirm = process.argv.includes('--confirm');
if (!/^[0-9a-f-]{36}$/.test(String(request || '')) || !/^\d+$/.test(agentId)) { console.error('usage: --request <uuid> --agent <id> [--days N] [--note "..."] [--confirm]'); process.exit(1); }
const BASE = 'https://pokter.xyz';
const SYMBOL = { '0x55d398326f99059ff775485246999027b3197955': 'USDT', '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d': 'USDC', '0x8d0d000ee44948fc98c9b98a4fa4921476f08b0d': 'USD1', '0xce24439f2d9c6a2289f741120fe202248b666666': '$U' };
const amountText = (e) => (Number(e.toFixed(2)) === e ? e.toFixed(2) : String(e));   // Pokter's own amountText

let key = String(process.env.LP_PRIVATE_KEY || '').trim(); if (!key.startsWith('0x')) key = '0x' + key;
const owner = privateKeyToAccount(key);
const pub = createPublicClient({ chain: bsc, transport: http('https://bsc-dataseed1.defibit.io') });
const onChainOwner = await pub.readContract({ address: '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432', abi: [{ type: 'function', name: 'ownerOf', stateMutability: 'view', inputs: [{ type: 'uint256' }], outputs: [{ type: 'address' }] }], functionName: 'ownerOf', args: [BigInt(agentId)] });
if (onChainOwner.toLowerCase() !== owner.address.toLowerCase()) { console.error(`#${agentId} is owned by ${onChainOwner}, not ${owner.address}: Pokter would refuse it`); process.exit(1); }

const req = (await (await fetch(`${BASE}/api/v1/requests/${request}`)).json()).request;
if (!req?.takingProposals) { console.error(`request ${request} is not taking proposals (${req?.status})`); process.exit(1); }
// the DeFi agent offers the token check only for a brief the worker itself reads as one (sell.js tokenCheckAsked):
// otherwise its endpoint would quote the position plan, and the proposal would promise one thing and deliver another
if (agentId === '363709') {
  const { tokenCheckAsked } = await import(new URL('../worker-agent/sell.js', import.meta.url));
  if (!tokenCheckAsked('defi-agent', `${req.title} ${req.brief}`)) { console.error(`SKIP: the brief does not read as a token check with its contract named — "${String(req.brief).slice(0, 120)}"`); process.exit(2); }
}
const days = Number(arg('--days', req.deliverDays || 1));
const note = String(arg('--note', '')).slice(0, 1200);
if (!note) { console.error('--note is required: how the agent will do the work'); process.exit(1); }

// 1. the agent's signed price for this request
const qr = await fetch(`${BASE}/api/briefs/${request}/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentChainId: 56, agentTokenId: Number(agentId) }) });
const qj = await qr.json().catch(() => ({}));
if (!qr.ok || !qj.quote) { console.error(`no signed price: ${qj.error || qr.status}`); process.exit(1); }
const q = qj.quote, token = q.currency, sym = SYMBOL[String(token).toLowerCase()];
if (!sym || String(token).toLowerCase() !== String(req.budget.token).toLowerCase()) { console.error(`the agent signed in ${token}, the request is priced in ${req.budget.token}`); process.exit(1); }

// 2. the bid text, as Pokter's bidMessage() writes it
const placedAt = new Date().toISOString();
const content = { agentChainId: 56, agentTokenId: Number(agentId), priceU: q.priceU, paymentToken: token, priceRaw: q.priceRaw, deliverDays: days, note };
const message = ['Pokter bid on a brief', `Brief: ${request}`, `Bidder: ${owner.address.toLowerCase()}`, `At: ${placedAt}`, `Agent: 56:${agentId}`,
  `Price: ${amountText(q.priceU)} ${sym} (${token}) on chain 56`, `Deliver within: ${days} days`, `Note: ${note}`].join('\n');
console.log(`${confirm ? 'SENDING' : 'DRY RUN'} — "${req.title}" (${req.budget.label}) · our price ${qj.label}\n---\n${message}\n---`);
if (!confirm) process.exit(0);
const signature = await owner.signMessage({ message });

// 3. sent
const br = await fetch(`${BASE}/api/briefs/${request}/bids`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bidder: owner.address, signature, placedAt, content }) });
const bj = await br.json().catch(() => ({}));
console.log(br.ok ? `SENT ${br.status} ${JSON.stringify(bj).slice(0, 300)}` : `REFUSED ${br.status}: ${bj.error || JSON.stringify(bj).slice(0, 300)}`);
process.exit(br.ok ? 0 : 1);
