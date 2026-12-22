#!/usr/bin/env node
// VAI minted against a Venus account is debt (2026-12-22, operator: "vai-schulden in venus.js auch mitzaehlen").
//
// venus.js summed only the borrowed markets. Account 0x2ff8…8c58 at block 140773749 holds 19.06 USD of weighted
// collateral and owes 17.25 USD of VAI (12.52 minted plus accrued interest, the VAI controller's getVAIRepayAmount):
// we said "nothing borrowed", health factor null, headroom 19.06, where Venus's getAccountLiquidity says 1.81.
// 0x65ea…4e89 read a health factor of 2,462 and is in shortfall. An account without VAI must read exactly as before.
// Needs an archive RPC (BSC_RPC_KEYED_URL_2 in .env). node scripts/venus-vai-regressions.mjs
import path from 'node:path';
import dotenv from 'dotenv';
import { healthFactor } from '../worker-agent/venus.js';

dotenv.config({ path: path.resolve(import.meta.dirname, '../.env'), quiet: true });
const rpcs = [process.env.BSC_RPC_KEYED_URL_2, 'https://bsc-mainnet.public.blastapi.io'].filter(Boolean);
const BLOCK = 140773749;
let pass = 0, fail = 0;
const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (got ${JSON.stringify(got)})`}`); };
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

const a = await healthFactor('0x2ff887e89c43487c748e9dab4120ba6ae4948c58', { block: BLOCK, rpcs });
check('VAI-only debt: the repay amount is the debt (17.25, not 12.52 minted, not 0)', near(a.vai_debt_usd, 17.2498, 0.01) && near(a.vai_minted_usd, 12.5201, 0.01) && near(a.borrowed_usd, 17.2498, 0.01) && near(a.borrowed_markets_usd, 0, 0.001), { vai: a.vai_debt_usd, minted: a.vai_minted_usd, borrowed: a.borrowed_usd });
check('VAI-only debt: a health factor, not "nothing borrowed"', near(a.health_factor, 1.105, 0.002) && !/nothing borrowed/i.test(a.verdict), { hf: a.health_factor, verdict: a.verdict });
check('VAI-only debt: headroom is Venus\'s own 1.81 and the cross-check agrees', near(a.headroom_usd, 1.8108, 0.01) && a.cross_check.agrees === true && near(a.cross_check.difference_usd, 0, 0.001), a.cross_check);

const b = await healthFactor('0x65eabcf839cfd4c6c0ce8d95d3e934bd80464e89', { block: BLOCK, rpcs });
check('VAI beside dust collateral: liquidatable, not a health factor in the thousands', b.health_factor < 0.05 && b.liquidatable === true && b.cross_check.agrees === true, { hf: b.health_factor, cc: b.cross_check });

const c = await healthFactor('0x0EcB98638771164819eB61dE514CBb15Adb5B4AD', { block: 140771934, rpcs });
check('no VAI: unchanged (1.4802, debt = borrowed markets, cross-check agrees)', near(c.health_factor, 1.4802, 0.0002) && c.vai_debt_usd === 0 && c.borrowed_usd === c.borrowed_markets_usd && c.cross_check.agrees === true, { hf: c.health_factor, vai: c.vai_debt_usd });

console.log(`venus-vai-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
