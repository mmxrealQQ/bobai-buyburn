#!/usr/bin/env node
// THE NONCE ERRORS OF BNB CHAIN, MEASURED (1 Dec 2026, for a library entry on the Brain Board): the A-Z review found that
// "nonce too low", "replacement transaction underpriced", "already known" and their kin are the commonest errors of an
// agent sending on BSC, and the library had nothing on them. This provokes each one with 0-BNB self-transfers from a
// throwaway wallet (scripts/nonce-wallet.mjs), on several public BSC nodes, and writes what each node answered, with the
// transactions as proof, to data/nonce-measure/<date>.json.
//
//   node --env-file=.env scripts/nonce-measure.mjs
//
// Every transaction is a 0-value transfer to the wallet itself, 21,000 gas. Nothing is left hanging: the gap made for
// "nonce too high" is filled at the end and the script checks that the pending nonce equals the mined one.
import fs from 'node:fs';
import path from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';

const KEY = String(process.env.NONCE_TEST_PRIVATE_KEY || '').trim();
if (!/^0x[0-9a-fA-F]{64}$/.test(KEY)) { console.error('NONCE_TEST_PRIVATE_KEY missing: run node scripts/nonce-wallet.mjs first, then node --env-file=.env scripts/nonce-measure.mjs'); process.exit(1); }
const acc = privateKeyToAccount(KEY), ME = acc.address;
const RPCS = { binance: 'https://bsc-dataseed.bnbchain.org', publicnode: 'https://bsc-rpc.publicnode.com', defibit: 'https://bsc-dataseed1.defibit.io' };
const MAIN = RPCS.binance;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GWEI = 1000000000n;

async function rpc(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json().catch(() => ({ error: { message: 'HTTP ' + r.status + ', no JSON' } }));
  return j;
}
const num = (h) => BigInt(h);
const hex = (n) => '0x' + BigInt(n).toString(16);
async function sign({ nonce, gasPrice, value = 0n, data = '0x' }) {
  return acc.signTransaction({ type: 'legacy', chainId: 56, nonce: Number(nonce), gasPrice, gas: 21000n, to: ME, value, data });
}
// send one raw tx to one node: the hash, or the node's error exactly as it said it
async function send(url, raw) {
  const j = await rpc(url, 'eth_sendRawTransaction', [raw]);
  return j.error ? { error: j.error.message, code: j.error.code ?? null } : { hash: j.result };
}
async function receipt(hash, tries = 60) {
  for (let i = 0; i < tries; i++) { const j = await rpc(MAIN, 'eth_getTransactionReceipt', [hash]); if (j.result) return { block: Number(num(j.result.blockNumber)), status: j.result.status }; await sleep(1000); }
  return null;
}
const nonceOf = async (tag) => num((await rpc(MAIN, 'eth_getTransactionCount', [ME, tag])).result);

const out = { what: 'BNB Chain (BSC) nonce and replacement errors, provoked on purpose with 0-BNB self-transfers', wallet: ME, at: new Date().toISOString(), nodes: RPCS, steps: [] };
const step = (name, o) => { out.steps.push({ step: name, ...o }); console.log('\n## ' + name + '\n' + JSON.stringify(o, null, 1)); };

const bal = num((await rpc(MAIN, 'eth_getBalance', [ME, 'latest'])).result);
const gp0 = num((await rpc(MAIN, 'eth_gasPrice', [])).result);
const gasPrice = gp0 > GWEI / 10n ? gp0 : GWEI / 10n; // 0.1 gwei or what the node asks, whichever is more
const n0 = await nonceOf('latest');
step('start', { balance_bnb: Number(bal) / 1e18, node_gas_price_gwei: Number(gp0) / 1e9, used_gas_price_gwei: Number(gasPrice) / 1e9, nonce: Number(n0) });
if (bal < gasPrice * 21000n * 8n) { console.error('The wallet holds too little BNB for the run (needs about ' + Number(gasPrice * 21000n * 8n) / 1e18 + ' BNB).'); process.exit(1); }

// 1 a normal transfer: the baseline, and a nonce that is then used
const raw1 = await sign({ nonce: n0, gasPrice });
const s1 = await send(MAIN, raw1); const r1 = s1.hash ? await receipt(s1.hash) : null;
step('1 baseline: nonce ' + n0 + ', mined', { ...s1, receipt: r1 });

// 2 nonce too low: the same nonce again, a different tx (one more wei of gas price), on every node
const low = await sign({ nonce: n0, gasPrice: gasPrice + 1n });
const s2 = {}; for (const [k, u] of Object.entries(RPCS)) s2[k] = await send(u, low);
step('2 nonce too low: nonce ' + n0 + ' again after it was mined', s2);

// 3 already known: the mined tx itself, sent again
const s3 = {}; for (const [k, u] of Object.entries(RPCS)) s3[k] = await send(u, raw1);
step('3 the same mined transaction sent again', s3);

// 4 nonce too high: a gap (n0+2 while n0+1 is free) — accepted, then waits
const n1 = n0 + 1n, n2 = n0 + 2n;
const gapRaw = await sign({ nonce: n2, gasPrice });
const s4 = await send(MAIN, gapRaw);
await sleep(8000);
const g4 = s4.hash ? (await rpc(MAIN, 'eth_getTransactionByHash', [s4.hash])).result : null;
step('4 nonce too high: nonce ' + n2 + ' while ' + n1 + ' is free', { ...s4, after_8_s: g4 ? { known_to_node: true, blockNumber: g4.blockNumber } : { known_to_node: false }, pending_nonce: Number(await nonceOf('pending')), mined_nonce: Number(await nonceOf('latest')) });

// 5 already known: the waiting tx, sent again to the same node
step('5 the same waiting transaction sent again', { binance: await send(MAIN, gapRaw) });

// 6 replacement underpriced: another tx at the waiting nonce, +0% and +5% gas price; +10% replaces it
const rep0 = await sign({ nonce: n2, gasPrice, value: 1n });
const rep5 = await sign({ nonce: n2, gasPrice: gasPrice * 105n / 100n, value: 1n });
const rep10 = await sign({ nonce: n2, gasPrice: gasPrice * 110n / 100n, value: 1n });
const s6 = { same_price: await send(MAIN, rep0), plus_5_pct: await send(MAIN, rep5), plus_10_pct: await send(MAIN, rep10) };
step('6 replacing the waiting tx (nonce ' + n2 + ')', s6);

// 7 gas price under the node's floor
const cheap = await sign({ nonce: n1, gasPrice: GWEI / 100n }); // 0.01 gwei
const s7 = {}; for (const [k, u] of Object.entries(RPCS)) s7[k] = await send(u, cheap);
step('7 gas price 0.01 gwei', s7);

// 8 more value than the wallet holds
const rich = await sign({ nonce: n1, gasPrice, value: bal + 1n });
const s8 = {}; for (const [k, u] of Object.entries(RPCS)) s8[k] = await send(u, rich);
step('8 value larger than the balance', s8);

// 9 the gap filled: n0+1, then the waiting n0+2 (now the +10% one) is mined by itself
const fill = await sign({ nonce: n1, gasPrice });
const s9 = await send(MAIN, fill); const r9 = s9.hash ? await receipt(s9.hash) : null;
await sleep(4000);
const n9 = await nonceOf('latest'), p9 = await nonceOf('pending');
const rGap = s6.plus_10_pct.hash ? await receipt(s6.plus_10_pct.hash, 20) : null;
step('9 the gap filled', { fill: { ...s9, receipt: r9 }, waiting_tx_mined: s6.plus_10_pct.hash ? { hash: s6.plus_10_pct.hash, receipt: rGap } : null, mined_nonce: Number(n9), pending_nonce: Number(p9), nothing_left_waiting: n9 === p9 && n9 === n0 + 3n });

// 10 what is left goes back to the NFT relayer that funded the test (scripts/nonce-fund.mjs)
const BACK = String(process.env.NFT_RELAYER_ADDRESS || '').trim();
if (/^0x[0-9a-fA-F]{40}$/.test(BACK)) {
  const left = num((await rpc(MAIN, 'eth_getBalance', [ME, 'latest'])).result), fee = gasPrice * 21000n, nb = await nonceOf('latest');
  if (left > fee) {
    const back = await acc.signTransaction({ type: 'legacy', chainId: 56, nonce: Number(nb), gasPrice, gas: 21000n, to: BACK, value: left - fee });
    const s10 = await send(MAIN, back); const r10 = s10.hash ? await receipt(s10.hash) : null;
    step('10 the rest back to the NFT relayer', { to: BACK, bnb: Number(left - fee) / 1e18, ...s10, receipt: r10 });
  }
}

const dir = path.resolve(import.meta.dirname, '..', 'data', 'nonce-measure');
fs.mkdirSync(dir, { recursive: true });
const f = path.join(dir, out.at.slice(0, 10) + '.json');
fs.writeFileSync(f, JSON.stringify(out, null, 1) + '\n');
console.log('\nwritten to ' + f);
