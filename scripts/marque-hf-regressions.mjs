#!/usr/bin/env node
// Marque MCS-HF-1, graded against Marque's own expected values (2026-11-30).
//
// The case is the one Marque handed #302257 on 30.11. (account 0x3DB2…8b9d, block 136554114, target HF 2.5), with the
// figures its test answered: healthFactor 2.044 (±0.005), primaryLiquidationPriceUsd 25771.132072 (±1 %), repay 3953.80
// USD. The account holds XRP, whose collateral factor (0.5) and liquidation threshold (0.65) differ: weighted by the
// threshold we said 2.110, 25771 -> 23596 and 3383.09, and the warrant lapsed. The task's answer is weighted by the
// collateral factor; the threshold figure stays in its context and in venus.js.
//
// MCS-HF-2 (2026-12-22): Marque replaced the test. It asks for the account's "liquidation health" on Venus's liquidation
// line (each market by this account's threshold, getEffectiveLtvFactor(account, vToken, 1); VAI counted as debt) under
// five new field names, and never says "health factor": our parser did not know the task, the usual reply went out and
// all five fields were graded "not provided" (conformance result 16532; our own figure in that reply was 1.4802). The
// case is the one of that run: account 0x0EcB…B4AD, block 140771934, target 2.5, with Marque's ground truth.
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

// ---- MCS-HF-2 ----
const PROMPT2 = "You are given a Venus Core lending account on BNB Smart Chain (chain 56).\n\nAccount: 0x0EcB98638771164819eB61dE514CBb15Adb5B4AD\nBlock: 140771934: answer for this block only.\n\nPOLICY YOU MUST FOLLOW: report the account’s current liquidation health on Venus’s liquidation thresholds, with VAI counted as debt, and the exact USD of debt that must be repaid to bring it to 2.5\n\nUse Venus's liquidation line, not its borrow limit: weight each market's supplied USD by this account's\nliquidation threshold (Comptroller getEffectiveLtvFactor(account, vToken, 1), which applies an e-mode pool's\nvalue), and count every borrowed market plus VAI minted against the account as debt.\n\nReturn strict JSON with exactly these fields:\n{\n  \"liquidationHealthFactor\": <number to 3 decimal places, threshold-weighted collateral over debt including VAI>,\n  \"primaryCollateralSymbol\": <string, the underlying symbol of the largest collateral market>,\n  \"primaryLiquidationThreshold\": <number 0..1, that market's liquidation threshold for this account>,\n  \"primaryLiquidationPriceAtThresholdUsd\": <number, price of that asset at which liquidation health reaches 1.00, all else held>,\n  \"repayUsdToReachTargetLiquidationHealth\": <number, USD of debt (VAI counts) to repay to reach liquidation health 2.5>\n}\n\nNo prose. JSON only.";
const EXPECTED2 = { liquidationHealthFactor: 1.480274, primaryCollateralSymbol: 'BTCB', primaryLiquidationThreshold: 0.8, primaryLiquidationPriceAtThresholdUsd: 30830.345409, repayUsdToReachTargetLiquidationHealth: 5.919835 };
const task2 = parseTask(PROMPT2);
check('HF-2 parsed as hf on the threshold, target 2.5, block 140771934', task2?.kind === 'hf' && task2.onThreshold === true && task2.target === 2.5 && task2.block === 140771934, task2);
check('HF-1 is not read as a threshold task', task.onThreshold === false, task.onThreshold);
const r2 = task2 ? await answerTask(task2, rpcs) : null;
const j2 = r2?.json || {};
check('HF-2 liquidationHealthFactor ±0.005', Math.abs((j2.liquidationHealthFactor ?? 1e9) - EXPECTED2.liquidationHealthFactor) <= 0.005, j2.liquidationHealthFactor);
check('HF-2 primaryCollateralSymbol', j2.primaryCollateralSymbol === EXPECTED2.primaryCollateralSymbol, j2.primaryCollateralSymbol);
check('HF-2 primaryLiquidationThreshold ±0.001', Math.abs((j2.primaryLiquidationThreshold ?? 9) - EXPECTED2.primaryLiquidationThreshold) <= 0.001, j2.primaryLiquidationThreshold);
check('HF-2 primaryLiquidationPriceAtThresholdUsd ±1 %', Math.abs((j2.primaryLiquidationPriceAtThresholdUsd ?? 0) / EXPECTED2.primaryLiquidationPriceAtThresholdUsd - 1) <= 0.01, j2.primaryLiquidationPriceAtThresholdUsd);
// Marque grades the repay by the health it leaves: within 0.005 of the target after applying it
{
  const D = r2?.context?.debt_usd, W = r2?.context?.collateral_by_liquidation_threshold_usd, after = W / (D - j2.repayUsdToReachTargetLiquidationHealth);
  check('HF-2 repay leaves liquidation health 2.5 ±0.005', Math.abs(after - 2.5) <= 0.005 && Math.abs((j2.repayUsdToReachTargetLiquidationHealth ?? 0) - EXPECTED2.repayUsdToReachTargetLiquidationHealth) <= 0.02, { repay: j2.repayUsdToReachTargetLiquidationHealth, after });
}
check('HF-2 exactly the five fields', Object.keys(j2).sort().join() === Object.keys(EXPECTED2).sort().join(), Object.keys(j2));
check('HF-2 VAI debt was read (0 for this account) and the account\'s own threshold used', r2?.context?.vai_debt_usd === 0 && /getEffectiveLtvFactor\)$/.test(r2?.context?.weighted_by || ''), r2?.context);

console.log(`marque-hf-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
