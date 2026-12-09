#!/usr/bin/env node
// THE BUYER'S STABLECOIN (2026-12-09): a quote is signed in the token the buyer names (Pokter's preferred_currency,
// or terms.currency) when it is $U, USDT, USDC or USD1 on BNB Chain, else in $U. Offline.
//   node scripts/quote-currency-regressions.mjs
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { privateKeyToAccount } from 'viem/accounts';
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const S = await imp('worker-agent/sell.js');
const { signedQuote } = await imp('worker-agent/standard-quote.js');
const U = '0xcE24439F2D9C6a2289F741120FE202248B666666', USDT = '0x55d398326f99059fF775485246999027B3197955';
const USDC = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', USD1 = '0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d';

ok('quoteCurrency is exported', typeof S.quoteCurrency === 'function');
const qc = S.quoteCurrency || (() => U);
ok('nothing named: $U', qc({}) === U);
ok('Pokter preferred_currency USDT (lower case): USDT, checksummed', qc({ preferred_currency: { chain_id: 56, token: USDT.toLowerCase(), symbol: 'USDT', decimals: 18 } }) === USDT);
ok('terms.currency USDC: USDC', qc({ terms: { currency: USDC } }) === USDC);
ok('USD1: USD1', qc({ preferred_currency: { chain_id: 56, token: USD1 } }) === USD1);
ok('a token the escrow does not fund: $U', qc({ preferred_currency: { chain_id: 56, token: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82' } }) === U);
ok('USDT on another chain (testnet 97): $U', qc({ preferred_currency: { chain_id: 97, token: USDT } }) === U);
ok('not an address: $U', qc({ preferred_currency: { token: 'USDT' } }) === U);

// the signed envelope names the token and stays signable
const account = privateKeyToAccount('0x' + '11'.repeat(32));
const data = { task_description: 'Check the BNB Chain token 0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82 before a buy', terms: { deliverables: 'a verdict', quality_standards: 'read from the chain' }, preferred_currency: { chain_id: 56, token: USDT } };
const q = await signedQuote({ data, service: { id: 'token_check', price: '50000000000000000' }, account, chainId: 56, verifyingContract: '0xEa4DAa3100A767e86FDed867729ae7446476EBA6', currency: qc(data) });
const cur = q.envelope?.response?.terms?.currency ?? q.envelope?.currency ?? JSON.stringify(q).match(/"currency":"(0x[0-9a-fA-F]{40})"/)?.[1];
ok('the signed quote names USDT', q.ok && String(cur).toLowerCase() === USDT.toLowerCase(), JSON.stringify(q).slice(0, 200));
const q2 = await signedQuote({ data: { ...data, terms: { ...data.terms, currency: USDT } }, service: { id: 'token_check', price: '50000000000000000' }, account, chainId: 56, verifyingContract: '0xEa4DAa3100A767e86FDed867729ae7446476EBA6', currency: qc({ ...data, terms: { ...data.terms, currency: USDT } }) });
ok('terms.currency USDT is quoted, not refused', q2.ok, JSON.stringify(q2).slice(0, 160));

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
