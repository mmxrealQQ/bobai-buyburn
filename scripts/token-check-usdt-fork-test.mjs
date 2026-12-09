#!/usr/bin/env node
// A TOKEN CHECK BOUGHT IN USDT, DELIVERED AND PAID — ON A FORK (2026-12-09, operator: "ja mach punkt 1, dann alles
// live"). Every escrow job we ever delivered was paid in $U; Pokter's buyers fund in USDT through the same escrow
// (createJobWithToken; jobs 57097/57098 were USDT). Before a stranger pays, the whole path runs here:
//   a buyer creates a job in USDT naming the provider, registers it with the router, sets the budget, funds it
//   -> our deliverJob (worker-agent/sell.js) reads it, sees "service token_check", runs the token check, submits
//   -> the dispute window passes, settle() on the router -> the provider holds the USDT.
// The provider is a throwaway key made here: no key of ours is used, and every JSON-RPC call our code makes (reads,
// the signed submit) is sent to the local fork, never to a public node. The token check itself reads
// brainonbnb.com/api/preflight live (a read). Needs anvil (~/.foundry/bin) and BSC_RPC_KEYED_URL_2 in .env.
//   node scripts/token-check-usdt-fork-test.mjs
import 'dotenv/config';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { createPublicClient, createTestClient, createWalletClient, http, parseAbi, encodeFunctionData, decodeFunctionResult } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { bsc } from 'viem/chains';

const PORT = 8557, LOCAL = `http://127.0.0.1:${PORT}`;
const FORK_URL = process.env.BSC_RPC_KEYED_URL_2 || process.env.BSC_RPC_KEYED_URL_1;
const ANVIL = process.env.ANVIL || path.join(os.homedir(), '.foundry', 'bin', process.platform === 'win32' ? 'anvil.exe' : 'anvil');
let failed = 0;
const ok = (label, pass, detail = '') => { if (!pass) failed++; console.log(`  ${pass ? 'ok  ' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!FORK_URL) { console.log('no BSC_RPC_KEYED_URL_2 in .env'); process.exit(1); }

const COMMERCE = '0xEa4DAa3100A767e86FDed867729ae7446476EBA6', ROUTER = '0x51895229E12F9876011789B04f8698af06cCD6DA', POLICY = '0x9C01845705b3078Aa2e8cfF7520a6376FD766dE5';
const USDT = '0x55d398326f99059fF775485246999027B3197955', WHALE = '0xF977814e90dA44bFA03b6295A0616a897441aceC';
const BABY = '0xc748673057861a797275CD8A068AbB95A902e8de';
const commerceAbi = parseAbi([
  'function createJobWithToken(address provider, address evaluator, uint256 expiredAt, string description, address hook, address token) returns (uint256)',
  'function setBudget(uint256 jobId, uint256 amount, bytes optParams)',
  'function fund(uint256 jobId, uint256 expectedBudget, bytes optParams)',
  'function jobPaymentToken(uint256 jobId) view returns (address)',
  'function isPaymentTokenSupported(address token) view returns (bool)',
]);
const routerAbi = parseAbi(['function registerJob(uint256 jobId, address policy)']);
const erc20 = parseAbi(['function transfer(address,uint256) returns (bool)', 'function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)']);

// every JSON-RPC request from our worker code goes to the fork; anything else (the preflight read) passes through
const realFetch = globalThis.fetch;
let rerouted = 0;
globalThis.fetch = async (u, init = {}) => {
  const body = typeof init.body === 'string' ? init.body : '';
  if (/"jsonrpc"\s*:/.test(body) && !String(u?.url || u).startsWith(LOCAL)) { rerouted++; return realFetch(LOCAL, init); }
  return realFetch(u, init);
};

const anvil = spawn(ANVIL, ['--fork-url', FORK_URL, '--port', String(PORT), '--chain-id', '56', '--silent'], { stdio: 'ignore' });
try {
  const pub = createPublicClient({ chain: bsc, transport: http(LOCAL) });
  for (let i = 0; i < 60; i++) { try { await pub.getBlockNumber(); break; } catch { await sleep(1000); } }
  const test = createTestClient({ chain: bsc, mode: 'anvil', transport: http(LOCAL) });
  const providerKey = generatePrivateKey(), provider = privateKeyToAccount(providerKey);
  const buyer = privateKeyToAccount(generatePrivateKey());
  for (const a of [buyer.address, provider.address]) await test.setBalance({ address: a, value: 10n ** 18n });
  // the buyer gets 1 USDT from a big holder
  await test.impersonateAccount({ address: WHALE });
  await test.setBalance({ address: WHALE, value: 10n ** 18n });
  const whale = createWalletClient({ account: WHALE, chain: bsc, transport: http(LOCAL) });
  await pub.waitForTransactionReceipt({ hash: await whale.writeContract({ address: USDT, abi: erc20, functionName: 'transfer', args: [buyer.address, 10n ** 18n] }) });
  const w = createWalletClient({ account: buyer, chain: bsc, transport: http(LOCAL) });
  ok('USDT is a token this escrow funds', await pub.readContract({ address: COMMERCE, abi: commerceAbi, functionName: 'isPaymentTokenSupported', args: [USDT] }));

  // the job as a Pokter hire writes it: the signed terms name the service
  const S = await import('../worker-agent/sell.js');
  const description = JSON.stringify({ version: 1, negotiated_at: Math.floor(Date.now() / 1000), task: `Before I trade BabyDoge on BNB Chain, look at its contract ${BABY}: can the owner mint, blacklist wallets, raise fees or pause trading, can the contract be upgraded, what are the buy and sell taxes, and is the liquidity burned?`, terms: { deliverables: 'service token_check — A token safety report', quality_standards: 'read from the chain' }, price: '50000000000000000', currency: USDT, chain_id: 56, verifying_contract: COMMERCE });
  const expiredAt = BigInt(Math.floor(Date.now() / 1000) + 9 * 86400);
  const createArgs = [provider.address, ROUTER, expiredAt, description, ROUTER, USDT];
  const sim = await pub.simulateContract({ account: buyer, address: COMMERCE, abi: commerceAbi, functionName: 'createJobWithToken', args: createArgs });
  const jobId = sim.result;
  await pub.waitForTransactionReceipt({ hash: await w.writeContract(sim.request) });
  await pub.waitForTransactionReceipt({ hash: await w.writeContract({ address: ROUTER, abi: routerAbi, functionName: 'registerJob', args: [jobId, POLICY] }) });
  const price = 50000000000000000n;
  await pub.waitForTransactionReceipt({ hash: await w.writeContract({ address: COMMERCE, abi: commerceAbi, functionName: 'setBudget', args: [jobId, price, '0x'] }) });
  await pub.waitForTransactionReceipt({ hash: await w.writeContract({ address: USDT, abi: erc20, functionName: 'approve', args: [COMMERCE, price] }) });
  await pub.waitForTransactionReceipt({ hash: await w.writeContract({ address: COMMERCE, abi: commerceAbi, functionName: 'fund', args: [jobId, price, '0x'] }) });
  const job = await S.readJob(String(jobId));
  ok(`job ${jobId} is funded in USDT for the provider`, job?.status === 'FUNDED' && (await pub.readContract({ address: COMMERCE, abi: commerceAbi, functionName: 'jobPaymentToken', args: [jobId] })).toLowerCase() === USDT.toLowerCase() && job.provider.toLowerCase() === provider.address.toLowerCase(), JSON.stringify({ status: job?.status, provider: job?.provider }));

  // our delivery, as notify_funded runs it
  const kv = new Map();
  const env = { AGENT_PROVIDER_PRIVATE_KEY: providerKey, AGENT_PROVIDER_WALLET: provider.address, AGENT: { get: async (k, t) => (kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [], list_complete: true }) } };
  const before = await pub.readContract({ address: USDT, abi: erc20, functionName: 'balanceOf', args: [provider.address] });
  const r = await S.deliverJob(String(jobId), env, { text: '', data: {} });
  ok('our delivery answers delivered', r?.result?.delivered === true, JSON.stringify(r).slice(0, 300));
  const after = await S.readJob(String(jobId));
  ok('the job is SUBMITTED on chain with a deliverable', after?.status === 'SUBMITTED' && /^0x[0-9a-f]{64}$/.test(after.deliverable) && !/^0x0+$/.test(after.deliverable), JSON.stringify({ status: after?.status, d: after?.deliverable }));
  const stored = kv.get(`job:${jobId}`) ? JSON.parse(kv.get(`job:${jobId}`)) : null;
  const doc = stored ? JSON.parse(stored.document) : null;
  ok('the stored document is the token check, every question answered', doc?.service === 'token_check' && ['can_the_owner_mint', 'can_the_owner_pause_trading', 'can_the_owner_blacklist_wallets', 'can_the_owner_change_fees', 'upgradeable', 'buy_and_sell_tax', 'liquidity_burned'].every((k) => typeof doc?.result?.answers?.[k] === 'string'), JSON.stringify(doc?.result?.answers || doc).slice(0, 300));
  ok('every chain call of ours went to the fork', rerouted > 0, `${rerouted} rerouted`);

  // the review window passes; anyone settles; the provider holds the USDT
  await test.increaseTime({ seconds: 8 * 86400 });
  await test.mine({ blocks: 1 });
  const settleData = '0x39c2ebb9' + jobId.toString(16).padStart(64, '0') + (64).toString(16).padStart(64, '0') + '0'.padStart(64, '0');
  await pub.waitForTransactionReceipt({ hash: await w.sendTransaction({ to: ROUTER, data: settleData }) });
  const paid = await pub.readContract({ address: USDT, abi: erc20, functionName: 'balanceOf', args: [provider.address] });
  const done = await S.readJob(String(jobId));
  ok('after the window, settle pays the provider 0.05 USDT and completes the job', paid - before === price && done?.status === 'COMPLETED', `${Number(paid - before) / 1e18} USDT, ${done?.status}`);
} catch (e) {
  ok('the fork run finished', false, String(e.shortMessage || e.message || e).slice(0, 300));
} finally {
  anvil.kill();
  globalThis.fetch = realFetch;
}
console.log(failed ? `${failed} FAIL` : 'all pass');
process.exit(failed ? 1 : 0);
