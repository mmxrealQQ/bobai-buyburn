#!/usr/bin/env node
// Funds the throwaway nonce-test wallet from the NFT relayer (operator, 1 Dec 2026: "nimm die cents vom nft wallet").
// 0.0005 BNB, one plain transfer; scripts/nonce-measure.mjs sends what is left back to the relayer at the end.
//
//   node --env-file=.env scripts/nonce-fund.mjs
//
// The relayer mints the NFT drops (worker-nft-mint); this waits until it has no transaction of its own pending, so the
// two never take the same nonce.
import { privateKeyToAccount } from 'viem/accounts';

const KEY = String(process.env.NFT_RELAYER_PRIVATE_KEY || '').trim(), TO = String(process.env.NONCE_TEST_ADDRESS || '').trim();
if (!/^0x[0-9a-fA-F]{64}$/.test(KEY)) { console.error('NFT_RELAYER_PRIVATE_KEY missing in .env'); process.exit(1); }
if (!/^0x[0-9a-fA-F]{40}$/.test(TO)) { console.error('NONCE_TEST_ADDRESS missing: run node scripts/nonce-wallet.mjs first'); process.exit(1); }
const acc = privateKeyToAccount(KEY), RPC = 'https://bsc-dataseed.bnbchain.org', AMOUNT = 500000000000000n; // 0.0005 BNB
const rpc = async (method, params) => (await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const bal = BigInt((await rpc('eth_getBalance', [acc.address, 'latest'])).result);
const toBal = BigInt((await rpc('eth_getBalance', [TO, 'latest'])).result);
if (toBal >= AMOUNT) { console.log('The test wallet already holds', Number(toBal) / 1e18, 'BNB: nothing sent.'); process.exit(0); }
let latest, pending;
for (let i = 0; i < 30; i++) {
  latest = BigInt((await rpc('eth_getTransactionCount', [acc.address, 'latest'])).result);
  pending = BigInt((await rpc('eth_getTransactionCount', [acc.address, 'pending'])).result);
  if (latest === pending) break; await sleep(2000);
}
if (latest !== pending) { console.error('The relayer has a transaction pending; try again in a minute.'); process.exit(1); }
const gp0 = BigInt((await rpc('eth_gasPrice', [])).result), gasPrice = gp0 > 100000000n ? gp0 : 100000000n;
if (bal < AMOUNT + gasPrice * 21000n) { console.error('The relayer holds too little BNB.'); process.exit(1); }
const raw = await acc.signTransaction({ type: 'legacy', chainId: 56, nonce: Number(latest), gasPrice, gas: 21000n, to: TO, value: AMOUNT });
const s = await rpc('eth_sendRawTransaction', [raw]);
if (s.error) { console.error('Refused:', s.error.message); process.exit(1); }
console.log('sent 0.0005 BNB from the NFT relayer', acc.address, 'to', TO, '\ntx', s.result);
for (let i = 0; i < 60; i++) { const r = (await rpc('eth_getTransactionReceipt', [s.result])).result; if (r) { console.log('mined in block', Number(BigInt(r.blockNumber)), r.status === '0x1' ? 'ok' : 'FAILED'); process.exit(0); } await sleep(1000); }
console.log('not mined after 60 s; look it up on BscScan');
