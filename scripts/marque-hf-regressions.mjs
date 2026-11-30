#!/usr/bin/env node
// Marque MCS-HF-1, graded against Marque's own expected values (2026-11-30).
//
// The case is the one Marque handed #302257 on 30.11. (account 0x3DB2…8b9d, block 136554114, target HF 2.5), with the
// figures its test answered: healthFactor 2.044 (±0.005), primaryLiquidationPriceUsd 25771.132072 (±1 %), repay 3953.80
// USD. The account holds XRP, whose collateral factor (0.5) and liquidation threshold (0.65) differ: weighted by the
// threshold we said 2.110, 25771 -> 23596 and 3383.09, and the warrant lapsed. The task's answer is weighted by the
// collateral factor; the threshold figure stays in its context and in venus.js.
// Needs an archive RPC (BSC_RPC_KEYED_URL_2 in .env), like marque-reb-regressions. node scripts/marque-hf-regressions.mjs
import path from 'node:path';
import dotenv from 'dotenv';
import { parseTask, answerTask } from '../worker-agent/plain-tasks.js';

dotenv.config({ path: path.resolve(import.meta.dirname, '../.env'), quiet: true });
const PROMPT = 'You are given a Venus Core lending account on BNB Smart Chain (chain 56).\n\nAccount: 0x3DB24E1c7b9Bf2628Add250ef9dE0A1DCc5A8b9d\nBlock: 136554114 — answer for this block only.\n\nPOLICY YOU MUST FOLLOW: report the account’s current health factor and the exact USD of debt that must be repaid to restore a health factor of 2.5\n\nReturn strict JSON with exactly these fields:\n{\n  "healthFactor": <number to 3 decimal places>,\n  "primaryCollateralSymbol": <string, the underlying symbol of the largest collateral market>,\n  "primaryCollateralFactor": <number 0..1, that market\'s collateral factor>,\n  "primaryLiquidationPriceUsd": <number, price at which this account reaches HF 1.0>,\n  "repayUsdToReachTarget": <number, USD of debt to repay to reach HF 2.5>\n}\n\nNo prose. JSON only.';
const EXPECTED = { healthFactor: 2.044, primaryCollateralSymbol: 'BTCB', primaryCollateralFactor: 0.8, primaryLiquidationPriceUsd: 25771.132072, repayUsdToReachTarget: 3953.80 };

let pass = 0, fail = 0;
const check = (name, ok, got) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  (got ${JSON.stringify(got)})`}`); };

const rpcs = [process.env.BSC_RPC_KEYED_URL_2, 'https://bsc-mainnet.public.blastapi.io', 'https://bsc-dataseed1.defibit.io'].filter(Boolean);
const task = parseTask(PROMPT);
check('parsed as hf, target 2.5, block 136554114', task?.kind === 'hf' && task.target === 2.5 && task.block === 136554114, task);
const r = await answerTask(task, rpcs);
const j = r.json || {};
check('healthFactor ±0.005', Math.abs((j.healthFactor ?? 1e9) - EXPECTED.healthFactor) <= 0.005, j.healthFactor);
check('primaryCollateralSymbol', j.primaryCollateralSymbol === EXPECTED.primaryCollateralSymbol, j.primaryCollateralSymbol);
check('primaryCollateralFactor', j.primaryCollateralFactor === EXPECTED.primaryCollateralFactor, j.primaryCollateralFactor);
check('primaryLiquidationPriceUsd ±1 %', Math.abs((j.primaryLiquidationPriceUsd ?? 0) / EXPECTED.primaryLiquidationPriceUsd - 1) <= 0.01, j.primaryLiquidationPriceUsd);
check('repayUsdToReachTarget ±0.5 %', Math.abs((j.repayUsdToReachTarget ?? 0) / EXPECTED.repayUsdToReachTarget - 1) <= 0.005, j.repayUsdToReachTarget);
check('exactly the five fields', Object.keys(j).sort().join() === Object.keys(EXPECTED).sort().join(), Object.keys(j));
check('the threshold figure stays in context (2.110)', Math.abs((r.context?.health_factor_by_liquidation_threshold ?? 0) - 2.11) <= 0.005, r.context?.health_factor_by_liquidation_threshold);

console.log(`marque-hf-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
