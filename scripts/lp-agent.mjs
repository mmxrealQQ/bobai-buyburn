#!/usr/bin/env node
// The DeFi agent by hand: the same three steps the daily worker runs
// (worker-lp/index.js), from a laptop, plan by default.
//
//   sweep     AI income (USD1 on the x402 wallet, $U on the provider wallet)
//             -> BNB -> the DeFi wallet
//   collect   the position's fees -> BNB -> part kept as capital, the rest buys
//             $BOBAI the wallet holds (until 2026-09-09: the buyback wallet)
//   increase  BNB above the reserve -> more of the same position
//
// Every function here is imported from shared/lp-agent.js, the file the
// worker runs. Nothing is reimplemented: a plan printed here is the plan the
// cron would send tonight, on today's chain.
//
// SAFETY — a bare run changes nothing.
//   Nothing happens without --confirm.
//   --self-test drives synthetic states through the same guard functions the
//   real run uses, in both directions, because a guard nobody has watched
//   fire is a guess.
//
// Usage:
//   node scripts/lp-agent.mjs                       plan all three steps
//   node scripts/lp-agent.mjs --step collect        one step
//   node scripts/lp-agent.mjs --step ladder         what the worker's ladder step would do (planned here, never sent)
//   node scripts/lp-agent.mjs --self-test           prove the guards fire
//   --width N / --centred / --one-sided              override the re-set the worker uses (worker-lp/wrangler.toml)
//   node scripts/lp-agent.mjs --confirm [--step x]  send it
import 'dotenv/config';
import fs from 'node:fs';
import { createPublicClient, createWalletClient, http, fallback } from 'viem';
import { bsc } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import {
  RPCS, INCOME_SOURCES, ADDR, liquiditySplit, SWEEP_LIQ_MIN_USD, splitForRange, amountsForRange, minsForRange, MINT_DRIFT_TICKS, tradeToRatio, TRADE_DUST_WBNB, unwindCalls, ticksAround, readBnbUsd, sender, v3SwapArgs, swapNote, swapFloor, bobaiBuyFloor, requoteOnce, POOL_SWAP_FLOOR_BPS,
  planSweep, executeSweep, planCollect, executeCollect, planIncrease, executeIncrease,
  planRebalance, planRelocate, executeRelocate, executeRebalance, ticksAdjacent, positionSide, planLadder, healLadder, readPosition, mintedIn, heldIds, HELD_IDS_CAP, shareShortfallSale, gasPriceNow, GAS_BUMP_PLAIN, GAS_BUMP_RESET, PROVIDER_HIRE_KEEP, PROVIDER_HIRE_KEEP_WHEN_ON,
} from '../shared/lp-agent.js';
import {
  refuseCollect, refuseSweep, sweepable, refuseIncrease, refuseRebalance, refuseRelocate, HOME_POOL, rebalanceWait, depositForcesReset, DEPOSIT_RESET_SHARE, RESET_AFTER_HOURS,
  GAS_RESERVE_BNB, MIN_GAS_BNB, MIN_COLLECT_BNB, MIN_SWEEP_BNB, MIN_INCREASE_BNB, MIN_REBALANCE_BNB, sweepFloorBnb, SWEEP_GAS_UNITS, SWEEP_MAX_GAS_SHARE, MIN_SWEEP_USD, SWEEP_FLOOR_WORDS,
  splitFees, FEE_SHARE_KEPT_PCT, resetForward, MIN_RESET_FORWARD_BNB, reserveCollect, RESERVE_COLLECT_MIN_BNB,
  widthUpgrade, widthClassOf, rangeLeft, RANGE_LEFT_TICKS, ONE_SIDED_GAP_TICKS, pickWidth, WIDTH_FLOOR_PCT, WIDTH_UPGRADE_ENABLED, ladderDecision, LADDER_GATE, ladderActive, ladderHeal, resumeSide, ladderActsInWatch,
} from '../shared/lp-guards.js';
import { moneyFlow, flowLines, trimHistory, withArchive, HISTORY_CAP, isReset, capSeries, SERIES_CAP, increaseIntoPosition } from '../shared/lp-flow.js';
import { resetLosses } from '../worker-agent/lp-windows.js';
import { alertsOf, nodeHiccupOnly } from '../shared/lp-alerts.js';

const CONFIRM = process.argv.includes('--confirm');
const SELF = process.argv.includes('--self-test');
const argOf = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
const stepArg = argOf('--step');
const ALL = ['sweep', 'collect', 'relocate', 'rebalance', 'ladder', 'increase'];
// The pool a relocate moves to, named by a person: `--step relocate --to 0x…`.
const TO = argOf('--to');
// Without --step, the hand script runs the four steps of a day; a relocate is
// asked for by name, with the pool it moves to.
const STEPS = stepArg ? [stepArg] : ALL.filter((x) => x !== 'relocate');
// A width named by a person for the re-set. It is printed as a hand-made
// choice and never remembered: the record's earnings test is the standing rule.
// THE HAND RE-SET MINTS AS THE WORKER MINTS (2026-10-10 review): it planned one-sided at the record's pick while the
// worker re-sets centred at ±20%. Width and mode are read from worker-lp/wrangler.toml, the one place they are set;
// --width, --centred and --one-sided override them by hand and are printed as such.
const WORKER_VARS = (() => {
  try {
    const toml = fs.readFileSync(new URL('../worker-lp/wrangler.toml', import.meta.url), 'utf8');
    const v = (k) => (toml.match(new RegExp(`^${k}\\s*=\\s*"([^"]*)"`, 'm')) || [])[1] ?? '';
    return { LP_WIDTH_PCT: v('LP_WIDTH_PCT'), LP_RESET_MODE: v('LP_RESET_MODE') };
  } catch { return { LP_WIDTH_PCT: '', LP_RESET_MODE: '' }; }
})();
const WORKER_WIDTH = Number(WORKER_VARS.LP_WIDTH_PCT) > 0 && Number(WORKER_VARS.LP_WIDTH_PCT) <= 50 ? Number(WORKER_VARS.LP_WIDTH_PCT) : null;
const WIDTH = argOf('--width') != null ? Number(argOf('--width')) : WORKER_WIDTH;
const CENTRED = process.argv.includes('--one-sided') ? false : process.argv.includes('--centred') ? true : WORKER_VARS.LP_RESET_MODE === 'centred';
const MODE_BASIS = process.argv.includes('--one-sided') || process.argv.includes('--centred') ? 'named by hand' : 'worker-lp/wrangler.toml';
// The share of a collect kept as capital. Default is the standing rule in
// lp-guards.js (the worker reads the same figure from LP_FEE_KEEP_PCT).
const KEEP = argOf('--keep') != null ? Number(argOf('--keep')) : FEE_SHARE_KEPT_PCT;
if (stepArg && !ALL.includes(stepArg)) {
  console.error(`--step must be one of ${ALL.join(', ')}, not "${stepArg}"`);
  process.exitCode = 2;
}
if (argOf('--keep') != null && !(KEEP >= 0 && KEEP <= 100)) {
  console.error(`--keep is a percent between 0 and 100, not "${argOf('--keep')}"`);
  process.exitCode = 2;
}
if (WIDTH != null && !(WIDTH > 0 && WIDTH <= 50)) {
  console.error(`--width is a percent between 0 and 50, not "${argOf('--width')}"`);
  process.exitCode = 2;
}
const WINDOWS_URL = 'https://agent.brainonbnb.com/lp/windows';
// The worker's ladder record (KV lp:ladder), as the agent's public record
// carries it: which position is the main range and which the reserve. Without
// it this script read a wallet with a reserve as "2 positions" and refused
// every step the worker was running fine (2026-09-17).
const RECORD_URL = 'https://agent.brainonbnb.com/lp/agent?format=json';

// --------------------------------------------------------------------------
// --self-test: every refusal, and the one allow, for each of the three guards
// --------------------------------------------------------------------------
if (SELF) {
  let bad = 0, total = 0;
  const check = (label, r, wantRefusal) => {
    total += 1;
    const ok = wantRefusal ? !!r : !r;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${wantRefusal ? 'refuses' : 'allows '}: ${label}${r ? ` — "${String(r).slice(0, 72)}"` : ''}`);
    if (!ok) bad += 1;
  };
  console.log('collect');
  const healthyCollect = { positions: 1, liquidity: 10n ** 18n, owedBnbEquivalent: 0.01, gasBnb: 0.01, quoteOffPct: 2 };
  for (const [state, why] of [
    [{ positions: 0 }, 'no position'],
    [{ positions: 2 }, 'two positions'],
    [{ positions: 1, liquidity: 0n }, 'position emptied'],
    [{ ...healthyCollect, owedBnbEquivalent: 0 }, 'nothing owed'],
    [{ ...healthyCollect, owedBnbEquivalent: 0.0001 }, 'dust below the gas it costs'],
    [{ ...healthyCollect, gasBnb: 0.0001 }, 'no gas'],
    [{ ...healthyCollect, quoteOffPct: 60 }, 'quote far off the pool'],
    [{ ...healthyCollect, quoteOffPct: -60 }, 'quote far off the pool, the other way'],
  ]) check(why, refuseCollect(state), true);
  check('a healthy position with real fees owed', refuseCollect(healthyCollect), false);
  check('a quote 10% off, within the 25% band', refuseCollect({ ...healthyCollect, quoteOffPct: 10 }), false);
  // The reserve the collect leaves behind must be enough for the next collect.
  check(`the reserve (${GAS_RESERVE_BNB}) covers the gas floor (${MIN_GAS_BNB})`, GAS_RESERVE_BNB >= MIN_GAS_BNB ? null : 'reserve below the floor', false);
  // A wallet holding exactly the reserve after a run must be allowed to act.
  check('a wallet holding exactly the reserve', refuseCollect({ ...healthyCollect, gasBnb: GAS_RESERVE_BNB }), false);

  console.log('fee split');
  // Both directions: the default keeps half, an explicit 0 sends it all to the
  // buyback, an explicit 100 keeps it all, and a bad value falls back to the
  // default rather than to either extreme.
  const eq = (label, got, want) => check(label, got === want ? null : `got ${got}, wanted ${want}`, false);
  const one = 10n ** 18n;
  eq(`default keeps ${FEE_SHARE_KEPT_PCT}% of 1 BNB`, splitFees(one).keep, (one * BigInt(Math.round(FEE_SHARE_KEPT_PCT * 100))) / 10000n);
  // 2026-10-14 (operator: "an alle drei gleichmässig"): the default keeps a third, and the profit share it leaves is
  // halved by profitShare — operator and $BOBAI — so each of the three gets a third, to the hundredth of a percent
  eq('the default keeps a third (33.34%)', FEE_SHARE_KEPT_PCT, 33.34);
  check('the profit share is halved between the operator (BNB) and $BOBAI, for the collect, the re-set and the move (source pin)', (() => { const src = fs.readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8'); const fn = src.slice(src.indexOf('async function profitShare'), src.indexOf('async function profitShare') + 600); return /toOperator = shareWei \/ 2n/.test(fn) && /to: OPERATOR_WALLET, value: toOperator/.test(fn) && (src.match(/await profitShare\(pub, send, account\.address/g) || []).length === 3 && !/await buyBobaiHold\(pub, send, account\.address/.test(src); })() ? null : 'wrong', false);
  eq('default sends the rest to the buyback', splitFees(one).keep + splitFees(one).buyback, one);
  eq('0% keeps nothing', splitFees(one, 0).keep, 0n);
  eq('0% forwards everything', splitFees(one, 0).buyback, one);
  eq('100% keeps everything', splitFees(one, 100).keep, one);
  eq('100% forwards nothing', splitFees(one, 100).buyback, 0n);
  eq('25% of 1 BNB is 0.25', splitFees(one, 25).keep, one / 4n);
  eq('12.5% is honoured to the hundredth', splitFees(one, 12.5).keep, (one * 125n) / 1000n);
  eq('"50" as a string works (a wrangler var is a string)', splitFees(one, '50').pct, 50);
  eq('a typo falls back to the default, not to 0', splitFees(one, 'fifty').pct, FEE_SHARE_KEPT_PCT);
  eq('150 falls back to the default, not to 100', splitFees(one, 150).pct, FEE_SHARE_KEPT_PCT);
  eq('a negative share falls back to the default', splitFees(one, -5).pct, FEE_SHARE_KEPT_PCT);
  eq('undefined (var not set) falls back to the default', splitFees(one, undefined).pct, FEE_SHARE_KEPT_PCT);
  eq('nothing produced splits to nothing', splitFees(0n).keep + splitFees(0n).buyback, 0n);
  eq('a negative amount is treated as nothing', splitFees(-1n).buyback, 0n);

  console.log('re-set fee share');
  // Both directions (the arithmetic at a kept share of 50%, the default until 2026-10-14): a share worth sending is sent, a share under the floor
  // stays as capital (and is counted as kept, so nothing goes missing), a
  // kept share of 100% sends nothing, no fees owed sends nothing.
  const mBnb = 10n ** 15n; // 0.001 BNB
  eq('half of 0.001 BNB is sent on', resetForward(mBnb, 50).forward, mBnb / 2n);
  eq('… and the other half is kept', resetForward(mBnb, 50).kept, mBnb / 2n);
  eq('the share names the percentage it kept', resetForward(mBnb).pct, FEE_SHARE_KEPT_PCT);
  check('a share worth sending has no reason not to', resetForward(mBnb).why, false);
  const dust = BigInt(Math.round(MIN_RESET_FORWARD_BNB * 1e6)) * 10n ** 12n; // exactly the floor, doubled = 0.0002 folded
  eq('a buyback share exactly at the floor is sent', resetForward(dust * 2n, 50).forward, dust);
  eq('a buyback share one wei under the floor stays', resetForward(dust * 2n - 2n, 50).forward, 0n);
  eq('… and all of it counts as kept', resetForward(dust * 2n - 2n, 50).kept, dust * 2n - 2n);
  check('the dust share says why it stayed', resetForward(dust * 2n - 2n, 50).why, true);
  eq('0% kept sends everything', resetForward(mBnb, 0).forward, mBnb);
  eq('100% kept sends nothing', resetForward(mBnb, 100).forward, 0n);
  check('100% kept says so', resetForward(mBnb, 100).why, true);
  eq('no fees owed sends nothing', resetForward(0n).forward, 0n);
  check('no fees owed says so', resetForward(0n).why, true);
  eq('a typo in the share falls back to the default', resetForward(mBnb, 'half').pct, FEE_SHARE_KEPT_PCT);
  check(`the floor (${MIN_RESET_FORWARD_BNB}) is above two transactions at 1 gwei (0.00005)`, MIN_RESET_FORWARD_BNB > 0.00005 ? null : 'floor too low', false);

  console.log('money flow');
  // The record as the worker writes it, with one run of each kind, a dry run
  // that must not count, and a collect from before the split (forwarded only).
  const rec = {
    history: [
      { at: '2026-09-02T14:20:00Z', dry: true, ok: false, acted: false, steps: { collect: { acted: true, forwarded_bnb: '9', txs: [{ gas_bnb: 1 }] } } },
      { at: '2026-09-03T05:23:00Z', ok: true, acted: true, steps: {
        sweep: [{ source: 'x402', token: 'USD1', acted: true, sold: '5', received_bnb: '0.007', txs: [{ gas_bnb: 0.00001 }, { gas_bnb: 0.00002 }] }, { source: 'provider', acted: false, why: 'nothing' }],
        collect: { acted: true, forwarded_bnb: '0.003', txs: [{ gas_bnb: 0.00001 }] },
      } },
      { at: '2026-09-04T05:23:00Z', ok: true, acted: true, steps: {
        collect: { acted: true, produced_bnb: '0.004', kept_bnb: '0.002', forwarded_bnb: '0.002', kept_pct: 50, txs: [{ gas_bnb: 0.00001 }] },
        increase: { acted: true, wbnb_used: '0.005', bnb_spent: '0.0101', txs: [{ gas_bnb: 0.00003 }] },
        rebalance: { acted: true, new_position: '7', fees_folded_bnb: 0.0006, txs: [{ gas_bnb: 0.00002 }] },
      } },
      { at: '2026-09-04T09:00:00Z', ok: false, acted: true, steps: { collect: { acted: true, error: 'reverted', txs: [{ gas_bnb: 0.00001 }] } } },
      // A re-set since 2026-09-08: it took 0.0004 of fees and sent half on.
      { at: '2026-09-08T19:50:00Z', ok: true, acted: true, steps: {
        rebalance: { acted: true, new_position: '8', fees_folded_bnb: 0.0004, fees_forwarded_bnb: 0.0002, fees_kept_pct: 50, forwarded_to: '0xdeFC', txs: [{ gas_bnb: 0.00002 }, { gas_bnb: 0.00001 }] },
      } },
      // Since 2026-09-09 the share buys BOBAI the agent holds: a collect and a
      // re-set that wrote bobai_bnb / bobai_units instead of forwarding.
      { at: '2026-09-09T12:00:00Z', ok: true, acted: true, steps: {
        collect: { acted: true, produced_bnb: 0.001, kept_bnb: 0.0005, kept_pct: 50, bobai_bnb: 0.0005, bobai_units: 2700, txs: [{ gas_bnb: 0.00001 }] },
        rebalance: { acted: true, new_position: '9', fees_folded_bnb: 0.0002, bobai_bnb: 0.0001, bobai_units: 540, fees_kept_pct: 50, txs: [{ gas_bnb: 0.00001 }] },
      } },
    ],
    last: { at: '2026-09-04T05:23:00Z', steps: {
      sweep: [{ source: 'x402', token: 'USD1', balance: 0.6, bnb_equivalent: 0.0008 }, { source: 'provider', token: '$U', balance: 0 }],
      collect: { kept_pct: 50, owed: { bnb_equivalent: 0.000016 } },
      increase: { spendable_bnb: 0.0075 },
    } },
  };
  const fl = moneyFlow(rec, { earned: { count: 3, totalUsd1: '0.70' } });
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const is = (label, ok) => check(label, ok ? null : 'wrong', false);
  is('a dry run counts for nothing', fl.in.fees.bnb < 9 && fl.gas.bnb < 1);
  is('income is summed per source', fl.in.income.length === 1 && fl.in.income[0].source === 'x402' && near(fl.in.income[0].bnb, 0.007) && fl.in.income[0].runs === 1);
  is('a sweep that did not act is not a source', !fl.in.income.some((s) => s.source === 'provider'));
  // 2026-10-14: the income buys $BOBAI held in its wallet — the flow counts it per source and the sentence names it
  is('a sweep that bought $BOBAI is counted as $BOBAI held, not as BNB', (() => { const f2 = moneyFlow({ history: [{ at: '2026-10-15T04:23:00Z', steps: { sweep: [{ source: 'x402', token: 'USD1', acted: true, sold: '1.6', bobai_bought: '6200', txs: [] }] } }] }); const s = f2.in.income.find((x) => x.source === 'x402'); return s && s.bobai === 6200 && s.bnb === 0 && /6,200 \$BOBAI held from 1\.60 USD1/.test(flowLines(f2).income || JSON.stringify(flowLines(f2))); })());
  is('the sweep buys $BOBAI into the income wallet, never BNB into the DeFi wallet (source pin)', (() => { const src = fs.readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8'); const body = src.slice(src.indexOf('export async function executeSweep'), src.indexOf('export async function executeSweep') + 2600); return /swapExactTokensForTokensSupportingFeeOnTransferTokens/.test(body) && /ADDR\.WBNB, ADDR\.BOBAI\], holder/.test(body) && !/ADDR\.LP_WALLET/.test(body); })());
  // 2026-10-14 (operator: the fees "an alle drei gleichmässig"): what a collect or a re-set paid the operator is counted
  // as paid out, and a re-set's payout is never counted as capital folded in
  is('the operator\'s third of the fees is counted out, and not as capital at a re-set', (() => { const f4 = moneyFlow({ history: [
    { at: '2026-10-16T04:23:00Z', steps: { collect: { acted: true, produced_bnb: '0.003', kept_bnb: '0.001', bobai_bnb: '0.001', to_operator_bnb: '0.001', txs: [] } } },
    { at: '2026-10-17T08:50:00Z', steps: { rebalance: { acted: true, fees_folded_bnb: 0.003, bobai_bnb: 0.001, to_operator_bnb: 0.001, txs: [] } } }] });
    return f4.out.operator_bnb === 0.002 && f4.in.fees.folded_kept_bnb === 0.001 && f4.out.kept_as_capital_bnb === 0.002; })());
  // 2026-10-14 (operator: "50 % $BOBAI, the rest in stables to c3c"): half of every sweep goes to the operator as paid
  is('a sweep counts the operator\'s half beside the $BOBAI half, and the sentence names both', (() => { const f3 = moneyFlow({ history: [{ at: '2026-10-16T04:23:00Z', steps: { sweep: [{ source: 'x402', token: 'USD1', acted: true, sold: '0.8', to_operator: '0.8', bobai_bought: '3100', txs: [] }] } }] }); const s = f3.in.income.find((x) => x.source === 'x402'); return s && s.to_operator === 0.8 && s.bobai === 3100 && /3,100 \$BOBAI held and 0\.80 USD1 to the operator from 1\.60 USD1/.test(flowLines(f3).income || JSON.stringify(flowLines(f3))); })());
  // 12.11.: /lp/agent read "1.6985007791757145 $U to the operator from 3.3970017791757146 $U"
  is('a sweep\'s operator half and its total are said in cents', (() => { const f5 = moneyFlow({ history: [{ at: '2026-11-11T04:23:00Z', steps: { sweep: [{ source: 'provider', token: '$U', acted: true, sold: '1.6985010000000001', to_operator: '1.6985007791757145', bobai_bought: '3623', txs: [] }] } }] }); const t = JSON.stringify(flowLines(f5)); return /1\.70 \$U to the operator from 3\.40 \$U/.test(t) && !/\d\.\d{5,} \$U/.test(t); })());
  // 12.11.: the hire reserve (kept) stood under "waiting" as income that "moves once it is worth more than the gas"
  is('a source\'s hire reserve is not income waiting; it stands apart as kept', (() => { const f6 = moneyFlow({ history: [], last: { at: '2026-11-12T04:23:00Z', steps: { sweep: [{ source: 'provider', token: '$U', acted: false, balance: 3.2798673873069237, kept: 3.2798673873069237, sweeping: 0 }, { source: 'x402', token: 'USD1', acted: false, balance: 0.3, kept: 0, sweeping: 0.3 }] } } }); return f6.waiting.income.length === 1 && f6.waiting.income[0].source === 'x402' && f6.waiting.kept.length === 1 && Math.abs(f6.waiting.kept[0].amount - 3.28) < 0.01; })());
  is('half of every sweep goes to the operator wallet 0x5c82…dC3C in the coin it was paid in (source pin)', (() => { const src = fs.readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8'); return /OPERATOR_WALLET = '0x5c82D2F12EE6AC09297784f94ebF9331277Bdc3C'/.test(src) && /OPERATOR_SHARE_BPS = 5000n/.test(src) && /functionName: 'transfer', args: \[OPERATOR_WALLET, toOperator\]/.test(src); })());
  is('a collect before the split counts what it forwarded as produced', near(fl.in.fees.collected_bnb, 0.008) && fl.in.fees.collects === 3);
  is('the fees three re-sets took are fees produced', near(fl.in.fees.folded_bnb, 0.0012) && fl.in.fees.resets_with_fees === 3 && near(fl.in.fees.bnb, 0.0092));
  is('a re-set before 2026-09-08 folded all of it in; the ones after sent half on', near(fl.in.fees.folded_kept_bnb, 0.0009) && near(fl.in.fees.forwarded_at_resets_bnb, 0.0003));
  is('the share: 0.003 + 0.002 to the buyback from old collects, 0.0002 from the old re-set, 0.0005 + 0.0001 into BOBAI since', near(fl.out.bobai_bnb, 0.0058));
  is('the BOBAI the agent holds is summed from collects and re-sets (2700 + 540)', near(fl.out.bobai_units, 3240));
  is('a record without bobai fields holds none', moneyFlow({ history: [rec.history[0]] }).out.bobai_units === 0);
  is('0.002 + 0.0005 kept by collects + 0.0006 + 0.0002 + 0.0001 folded by re-sets was kept as capital', near(fl.out.kept_as_capital_bnb, 0.0034));
  is('capital that arrived = income + kept', near(fl.out.capital_arrived_bnb, 0.0104));
  is('produced = the BOBAI share + what was kept', near(fl.in.fees.bnb, fl.out.bobai_bnb + fl.out.kept_as_capital_bnb));
  is('the increase counts the BNB it put in — its own gas is on the gas line, not in here too (until 2026-09-18 it was in both, and left the profit twice)', near(fl.out.into_position_bnb, 0.0101 - 0.00003) && fl.out.increases === 1);
  // Kept fees that wait in the wallet (2026-09-18): the fixture's last collect (09-09, kept 0.0005) came after its last increase.
  is('fees a collect kept after the last increase still wait: counted as waiting, capped by what the wallet has above its reserve', near(fl.waiting.kept_fees_bnb, 0.0005) && near(moneyFlow({ ...rec, last: { ...rec.last, steps: { ...rec.last.steps, increase: { spendable_bnb: 0.0002 } } } }).waiting.kept_fees_bnb, 0.0002));
  is('… and an increase after it takes them in: nothing waits', near(moneyFlow({ ...rec, history: [...rec.history, { at: '2026-09-10T05:00:00Z', ok: true, acted: true, steps: { increase: { acted: true, bnb_spent: '0.006', txs: [] } } }] }).waiting.kept_fees_bnb, 0));
  // What the operator is told at once (shared/lp-alerts.js, 2026-09-18) — and what is left to the daily card.
  {
    const quiet = { at: '2026-09-18T12:00:00Z', ok: true, steps: { rebalance: { acted: false, why: 'the price is inside the range — nothing to re-set' }, increase: { acted: true, bnb_spent: '0.04', txs: [{ hash: '0xaa' }] }, collect: { acted: true, produced_bnb: 0.006 } } };
    const stood = { at: '2026-09-16T09:00:00Z', ok: true, steps: { rebalance: { acted: false, why: 'this wallet holds 2 positions — which one to re-set is a decision for a person' }, increase: { acted: false, why: 'this wallet holds 2 positions — which one to grow is a decision for a person' } } };
    const broke = { at: '2026-09-18T12:50:00Z', ok: false, steps: { rebalance: { acted: true, error: 'mint the new range reverted — stopped before the next step', txs: [{ hash: '0xabc' }, { hash: '0xdef' }] } } };
    const up = { at: '2026-09-20T08:50:00Z', ok: true, steps: { rebalance: { acted: true, position: '7451444', new_position: '7477750', one_sided: 'below_price', new_ticks: [-58300, -56390], merged_reserve: '7461743', swap: { side: 'sell', notional_bnb: 0.0009 }, bobai_bnb: 0.001, txs: [{ hash: '0x12' }] } } };
    is('routine is not an alert: a look, a collect and a top-up say nothing', alertsOf(quiet).length === 0);
    is('the day the agent stood still is ONE message, not one per refusing step — and it names them', (() => { const m = alertsOf(stood); return m.length === 1 && /rebalance, increase wait for a person/.test(m[0].text) && m[0].quietHours >= 12; })());
    is('a failed step is told with what had already been sent', (() => { const m = alertsOf(broke); return m.length === 1 && /rebalance FAILED/.test(m[0].text) && /2 transaction\(s\) had already gone through/.test(m[0].text); })());
    // 2026-10-14 (operator's go): a run that only met a node not answering, and sent nothing, is run once more
    {
      const T = 'The request took too long to respond.';
      const hiccup = { at: '2026-10-13T20:40:33Z', ok: false, acted: false, steps: { rebalance: { acted: false, error: T }, ladder: { acted: false, error: T }, increase: { acted: false, why: 'below the floor' } } };
      is('a run that only met a node timeout and sent nothing is retried', nodeHiccupOnly(hiccup) === true);
      is('… not once it is the retry itself (one more time, never a loop)', nodeHiccupOnly({ ...hiccup, retried_after: { at: hiccup.at } }) === false);
      is('… not when any step acted, or a failed step had sent transactions', nodeHiccupOnly({ ...hiccup, acted: true }) === false && nodeHiccupOnly({ ...hiccup, steps: { rebalance: { acted: false, error: T, txs: [{ hash: '0xa' }] } } }) === false && nodeHiccupOnly(broke) === false);
      // 2026-10-25 03:00 UTC: a node behind the chain — the position read as "Invalid token ID", nothing sent
      const R = 'The contract function "positions" reverted with the following reason:\nInvalid token ID';
      const behind = { at: '2026-10-25T03:00:58Z', ok: false, acted: false, steps: { rebalance: { acted: false, error: R }, increase: { acted: false, why: 'this wallet holds no position to grow' } } };
      is('a position read that reverts "Invalid token ID" and sent nothing is retried once (told only if the retry meets it too)', nodeHiccupOnly(behind) === true && nodeHiccupOnly({ ...behind, retried_after: { at: behind.at } }) === false);
      is('… not a write that reverts that way, nor another revert reason, nor when it had sent transactions', nodeHiccupOnly({ ...behind, steps: { rebalance: { acted: false, error: R.replace('"positions"', '"decreaseLiquidity"') } } }) === false && nodeHiccupOnly({ ...behind, steps: { rebalance: { acted: false, error: R.replace('Invalid token ID', 'Not approved') } } }) === false && nodeHiccupOnly({ ...behind, steps: { rebalance: { acted: false, error: R, txs: [{ hash: '0xa' }] } } }) === false);
      is('… not when another error stands beside the timeout, nor a dry run, nor a run without an error', nodeHiccupOnly({ ...hiccup, steps: { ...hiccup.steps, collect: { acted: false, error: 'execution reverted' } } }) === false && nodeHiccupOnly({ ...hiccup, dry: true }) === false && nodeHiccupOnly({ ...hiccup, ok: true, steps: { increase: { acted: false } } }) === false);
    }
    is('… the same failure has the same key (said once while it repeats), another failure another key', alertsOf(broke)[0].key === alertsOf({ ...broke, at: '2026-09-18T13:00:00Z' })[0].key && alertsOf(broke)[0].key !== alertsOf({ ...broke, steps: { rebalance: { ...broke.steps.rebalance, error: 'another reason' } } })[0].key);
    is('a re-set is told with its direction, the merge and the trade — keyed by the position it made', (() => { const m = alertsOf(up); return m.length === 1 && /re-set UPWARD/.test(m[0].text) && /merged the reserve #7461743/.test(m[0].text) && m[0].key === 'reset:7477750'; })());
    is('a healed record, a record write that failed after a transaction and every ladder act are told', alertsOf({ at: 'x', ok: true, steps: {}, ladder_healed: { from: '1', to: '2', why: 'w' } }).length === 1 && alertsOf({ at: 'x', ok: true, steps: { ladder: { acted: true, new_reserve: '9', bnb_spent: '0.04', kv_error: 'KV put failed' } } }).length === 2);
    is('a dry run tells nobody anything, and markup in an error cannot reach the message', alertsOf({ ...broke, dry: true }).length === 0 && !/<script>/.test(alertsOf({ at: 'x', ok: false, steps: { collect: { error: '<script>x</script>' } } })[0].text));
  }
  const forcedRec = { history: [{ at: '2026-09-20T10:00:00Z', ok: true, acted: true, steps: { rebalance: { acted: true, new_position: '10', wrapped_waiting_bnb: 0.4, txs: [{ gas_bnb: 0.00005 }] } } }] };
  is('a re-set forced by a deposit wraps it into its own mint: that is capital put in, counted once', near(moneyFlow(forcedRec).out.into_position_bnb, 0.4) && near(moneyFlow({ history: [{ ...forcedRec.history[0], steps: { rebalance: { ...forcedRec.history[0].steps.rebalance, wrapped_waiting_bnb: undefined } } }] }).out.into_position_bnb, 0));
  is('three re-sets', fl.out.resets === 3);
  {
    // One definition of a re-set (2026-09-19; the page said 15, the record 14, the fee sentence 13).
    const run = (rebalance, at = '2026-09-16T08:50:00Z') => ({ at, ok: !rebalance.error, acted: true, steps: { rebalance } });
    const noId = run({ acted: true, new_position: null, ticks: [-57810, -56460], tick: -57888, one_sided: 'above_price', value_bnb: 1.35 });
    const failed = run({ acted: true, error: 'mint reverted', ticks: [-57810, -56460], tick: -57888 }, '2026-09-17T08:50:00Z');
    const resumed = run({ acted: true, resume: true, new_position: '7', ticks: null, tick: -57900 }, '2026-09-17T09:50:00Z');
    const looked = run({ acted: false, in_range: true }, '2026-09-17T10:50:00Z');
    const withFees = run({ acted: true, new_position: '8', ticks: [-57810, -56460], tick: -56400, fees_folded_bnb: 0.001, bobai_bnb: 0.0005 }, '2026-09-18T08:50:00Z');
    is('a re-set that moved the range but recorded no new id is a re-set (2026-09-16 08:50)', isReset(noId.steps.rebalance) && moneyFlow({ history: [noId] }).out.resets === 1);
    is('a run that failed half way and the run that finished it are ONE re-set; a look is none', !isReset(failed.steps.rebalance) && isReset(resumed.steps.rebalance) && !isReset(looked.steps.rebalance) && !isReset(null) && moneyFlow({ history: [failed, resumed, looked] }).out.resets === 1);
    const both = moneyFlow({ history: [noId, failed, resumed, withFees] });
    const losses = resetLosses({ history: [noId, failed, resumed, withFees] });
    is('the loss table counts the same re-sets and says how many of them it could value', losses.resets === both.out.resets && losses.resets === 3 && losses.valued === 2 && losses.rows.length === 2);
    is('the fee sentence names its basis: taken at 1 of 3 re-sets', /fees taken at 1 of 3 re-sets/.test(flowLines(both).came_in) && /taken at 1 re-set,/.test(flowLines(moneyFlow({ history: [withFees] })).came_in));
  }
  is('gas is summed over every transaction, the failed run included', fl.gas.transactions === 11 && near(fl.gas.bnb, 0.00016));
  is('a failed collect adds no fees', near(fl.in.fees.collected_bnb, 0.008));
  is('since = first run that acted, last_moved = the newest', fl.since === '2026-09-03T05:23:00Z' && fl.last_moved === '2026-09-09T12:00:00Z');
  // The value series cap keeps the point the profit is measured from
  // (2026-09-24, D1).
  {
    const pts = [{ at: 'none' }, ...Array.from({ length: 9 }, (_, i) => ({ at: `p${i}`, value_bnb: 1 + i / 10 }))];
    const c = capSeries(pts, 5);
    is('the capped series keeps the first valued point as its base', c.length === 5 && c[0].at === 'p0' && c[4].at === 'p8');
    is('a pointless run before it may go, the base may not', !c.some((p) => p.at === 'none'));
    is('a series under the cap is untouched', capSeries(pts, 20).length === 10 && SERIES_CAP === 400);
    is('without the base the old slice would have moved the basis', pts.slice(-5)[0].at !== 'p0');
  }
  // The record page prints what an increase put in the way the sums count it
  // (2026-09-24, D2): 2026-09-15 read 0.01347 (wbnb_used) for 0.32355.
  is('an increase is what left the wallet less its gas, not the WBNB leg', near(increaseIntoPosition({ bnb_spent: '0.3236', wbnb_used: '0.01347', txs: [{ gas_bnb: 0.00005 }] }), 0.32355));
  is('a record before bnb_spent falls back to the WBNB leg', near(increaseIntoPosition({ wbnb_used: '0.01347' }), 0.01347));
  // The cap and its archive (2026-09-15): what the cap pushes out is not
  // lost to the sums, and a record under the cap archives nothing.
  {
    const runs = Array.from({ length: 5 }, (_, i) => ({ at: `2026-09-0${i + 1}T05:23:00Z`, acted: true, steps: { collect: { acted: true, owed: { bnb_equivalent: 0.001 }, kept_pct: 50, kept_bnb: 0.0005, bobai_bnb: 0.0005, bobai_units: 100, txs: [{ gas_bnb: 0.00001 }] } } }));
    const t = trimHistory(runs.slice(0, 4), runs[4], 3);
    is('the cap keeps the newest runs', t.kept.length === 3 && t.kept[0].at === runs[2].at && t.kept[2].at === runs[4].at);
    is('what the cap pushed out comes back oldest first', t.dropped.length === 2 && t.dropped[0].at === runs[0].at && t.dropped[1].at === runs[1].at);
    const u = trimHistory(runs.slice(0, 2), runs[2], 3);
    is('a history under the cap drops nothing', u.kept.length === 3 && u.dropped.length === 0);
    is('the cap defaults to 200', HISTORY_CAP === 200 && trimHistory(runs, undefined).kept.length === 5);
    const whole = moneyFlow({ history: runs, last: runs[4] });
    const merged = withArchive({ history: t.kept, last: runs[4] }, { entries: t.dropped });
    const part = moneyFlow(merged);
    is('the sums over archive + history equal the sums over the whole', part.out.bobai_units === whole.out.bobai_units && near(part.in.fees.bnb, whole.in.fees.bnb) && near(part.gas.bnb, whole.gas.bnb) && merged.history_archived === 2);
    is('the sums over the capped history alone fall short', moneyFlow({ history: t.kept, last: runs[4] }).out.bobai_units < whole.out.bobai_units);
    is('no archive leaves the record as it is', withArchive({ history: t.kept }, null).history.length === 3 && withArchive({ history: t.kept }, { entries: [] }).history_archived === undefined);
  }
  is('a record whose last collect names no share takes it from the last re-set', moneyFlow({ history: rec.history, last: { at: '2026-09-08T19:50:00Z', steps: {} } }).rule.fee_share_kept_pct === 50);
  is('waiting lists only wallets holding something', fl.waiting.income.length === 1 && fl.waiting.income[0].token === 'USD1');
  // The gas bump per step (2026-09-24, D4, the operator's go): the plain
  // steps pay the node's price, a re-set and the ladder keep 1.5x; the floor
  // still lifts a price under 0.05 gwei.
  {
    const node = (g) => ({ getGasPrice: async () => g });
    const at005 = 50_000_000n, at1 = 1_000_000_000n;
    is('a collect, sweep or top-up pays the price the node names', (await gasPriceNow(node(at1), GAS_BUMP_PLAIN)) === at1 && (await gasPriceNow(node(at005), GAS_BUMP_PLAIN)) === at005);
    is('a re-set and the ladder keep the 1.5x margin', (await gasPriceNow(node(at1), GAS_BUMP_RESET)) === 1_500_000_000n);
    is('the 0.05 gwei floor still holds under a plain step', (await gasPriceNow(node(10_000_000n), GAS_BUMP_PLAIN)) === at005);
    const src = (await import('node:fs')).readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8');
    const bumpIn = (fn) => { const i = src.indexOf('export async function ' + fn + '('); const j = src.indexOf('export async function', i + 10); return (src.slice(i, j > 0 ? j : undefined).match(/sender\(pub, wallet, txs, log, (GAS_BUMP_\w+)\)/) || [])[1]; };
    is('each step names its bump (source pin): plain for collect, sweep, increase; reset for rebalance, relocate, ladder',
      ['executeCollect', 'executeSweep', 'executeIncrease'].every((f) => bumpIn(f) === 'GAS_BUMP_PLAIN') && ['executeRebalance', 'executeRelocate', 'executeLadder'].every((f) => bumpIn(f) === 'GAS_BUMP_RESET'));
  }
  // D5 (2026-09-24, the operator's go): the collect's fees are net of the gas
  // of its collect, sale and unwrap; only the $BOBAI buy's gas is still to take off.
  {
    const c = { acted: true, produced_bnb: '0.01', kept_bnb: '0.005', bobai_bnb: '0.005', kept_pct: 50, txs: [{ label: 'collect', gas_bnb: 0.0001 }, { label: 'sell the other', gas_bnb: 0.0001 }, { label: 'unwrap', gas_bnb: 0.0001 }, { label: 'buy BOBAI with the profit share and hold it', gas_bnb: 0.0001 }] };
    const g = moneyFlow({ history: [{ at: '2026-09-21T04:23:00Z', acted: true, steps: { collect: c } }], last: {} }).gas;
    is('the whole bill stays gas.bnb; the part the fees are net of is named, the rest is what a profit takes off', near(g.bnb, 0.0004) && near(g.netted_in_fees_bnb, 0.0003) && near(g.to_subtract_bnb, 0.0001) && g.transactions === 4);
    const failed = moneyFlow({ history: [{ at: '2026-09-21T04:23:00Z', acted: true, steps: { collect: { ...c, error: 'x' } } }], last: {} }).gas;
    is('a failed collect produced no fees, so none of its gas is netted', near(failed.netted_in_fees_bnb, 0) && near(failed.to_subtract_bnb, 0.0004));
  }
  // The x402 wallet is swept for both coins it is paid in (2026-09-24, the operator's go).
  {
    const x = INCOME_SOURCES.filter((s0) => s0.wallet.toLowerCase() === '0x690e950214980bc329823a2db2fd90c06bd54de4');
    is('the x402 wallet is swept for USD1, USDC and $U, with its own key, each once', x.length === 3 && x.every((s0) => s0.keyEnv === 'X402_PRIVATE_KEY') && x.map((s0) => s0.symbol).sort().join() === '$U,USD1,USDC' && new Set(INCOME_SOURCES.map((s0) => s0.key)).size === INCOME_SOURCES.length);
    // c (2026-10-22): the sweep's liquidity part — off unless switched on, and only from SWEEP_LIQ_MIN_USD of liquidity on
    // 22.10. evening: the line is the gas (at most LIQ_MAX_GAS_SHARE of the pool part), never under SWEEP_LIQ_MIN_USD
    { const E = 10n ** 18n, C = E / 100n, f = (cents, on, gas) => liquiditySplit(BigInt(cents) * C, 1, 18, on, gas);
      is('liquidity off: the whole $BOBAI half is bought and held', f(100000, false, 0.02).liq === 0n && f(100000, false, 0.02).hold === 1000n * E);
      is('the 21.10. sweep (1.70 $ to $BOBAI, gas 0.02 $): 0.85 $ into the pool, 0.85 $ held', f(170, true, 0.02).liq === 85n * C && f(170, true, 0.02).hold === 85n * C);
      is('gas 0.02 $: a pool part of 0.39 $ is held (gas would be over 5 %), 0.40 $ goes in', f(78, true, 0.02).liq === 0n && f(80, true, 0.02).liq === 40n * C);
      is('gas 1 $ (expensive day): even 10 $ of pool part is held', f(2000, true, 1).liq === 0n);
      is(`dust: under ${SWEEP_LIQ_MIN_USD} $ of pool part is held however cheap the gas`, f(48, true, 0.0001).liq === 0n);
      is('no gas price read: all held', f(100000, true, null).liq === 0n && f(100000, true, NaN).liq === 0n);
      is('liquidity on, no token price read: all held', liquiditySplit(1000n * E, null, 18, true, 0.02).liq === 0n);
      is('nothing lost in the split', f(101, true, 0.001).liq + f(101, true, 0.001).hold === 101n * C); }
  }
  is('fees owed that no step read are null, not zero (2026-09-24, D7)', moneyFlow({ history: [], last: { steps: {} } }).waiting.fees_owed_bnb === null);
  is('waiting carries the fees owed and the spendable BNB', near(fl.waiting.fees_owed_bnb, 0.000016) && near(fl.waiting.wallet_spendable_bnb, 0.0075));
  // The newest owed figure wins (2026-09-12): an hourly check's rebalance step
  // folded into the last record reads what the position owes now; the daily
  // collect's figure is up to a day old. Without one, the collect's stands.
  is('an hourly rebalance step\'s owed figure outranks the daily collect\'s', (() => { const l = rec.last; const r2 = { ...rec, last: { ...l, steps: { ...l.steps, rebalance: { ...(l.steps.rebalance || {}), fees_owed_bnb: 0.0049 } } } }; return near(moneyFlow(r2).waiting.fees_owed_bnb, 0.0049); })());
  is('the rule is what the last collect named', fl.rule.fee_share_kept_pct === 50 && fl.rule.fee_share_bobai_pct === 50);
  is('paid_for carries the service earnings', fl.paid_for.x402_answers === 3 && near(fl.paid_for.usd1, 0.7));
  is('an empty record flows nothing', moneyFlow({}).in.total_bnb === 0 && moneyFlow({}).rule === null && moneyFlow(null).gas.transactions === 0);
  const lines = flowLines(fl);
  is('the lines name the source, the fees, the re-sets\' fees and the split', /USD1/.test(lines.came_in) && /0\.00800 BNB of fees over 3 collects, 0\.00120 BNB of fees taken at 3 re-sets, 0\.00030 of it spent on BOBAI held/.test(lines.came_in) && /0\.00580 BNB spent on BOBAI held in the wallet/.test(lines.went_out) && /0\.00340 BNB kept/.test(lines.went_out));
  is('re-sets that forwarded nothing read as all folded in', /0\.00060 BNB of fees taken at 1 re-set, all of it folded into the capital/.test(flowLines(moneyFlow({ history: rec.history.slice(0, 4) })).came_in));
  is('an empty record reads as nothing yet', /no income swept yet/.test(flowLines(moneyFlow({})).came_in) && /nothing has left/.test(flowLines(moneyFlow({})).went_out));

  console.log('sweep');
  const healthySweep = { symbol: 'USD1', balance: 5, bnbEquivalent: 0.007, gasBnb: 0.002, bnbUsd: 700, feedAgeS: 30, impliedUsd: 1.0 };
  for (const [state, why] of [
    [{ ...healthySweep, balance: 0, bnbEquivalent: 0 }, 'nothing arrived'],
    [{ ...healthySweep, gasBnb: 0.0001 }, 'no gas on the income wallet'],
    [{ ...healthySweep, feedAgeS: 7200 }, 'stale Chainlink feed'],
    [{ ...healthySweep, bnbUsd: 12 }, 'implausible BNB price'],
    [{ ...healthySweep, balance: 0.5, bnbEquivalent: 0.0007 }, 'income under the floor'],
    [{ ...healthySweep, impliedUsd: 0.5 }, 'route pays half a dollar'],
    [{ ...healthySweep, impliedUsd: 1.5 }, 'route pays a dollar and a half'],
  ]) check(why, refuseSweep(state), true);
  check('five dollars of USD1 on a wallet with gas', refuseSweep(healthySweep), false);
  check('the same in $U', refuseSweep({ ...healthySweep, symbol: '$U' }), false);
  check('a plan stage with no quote yet', refuseSweep({ ...healthySweep, impliedUsd: null }), false);
  // THE FLOOR FOLLOWS THE GAS (A-Z 24.12.2026): what a sweep's gas costs at 0.05 gwei and at 1 gwei
  const gasAt = (gwei) => SWEEP_GAS_UNITS * gwei * 1e-9, low = gasAt(0.05), high = gasAt(1);
  is('gas of a sweep at 0.05 gwei is about two hundred-thousandths of a BNB', near(low, 0.0000225, 1e-9));
  is('at 0.05 gwei and 700 $/BNB the floor is the half dollar (0.000714 BNB), not the gas', near(sweepFloorBnb({ gasCostBnb: low, bnbUsd: 700 }), 0.5 / 700, 1e-9));
  is('at 1 gwei the floor is twenty times the gas (0.009 BNB): dearer gas, higher floor', near(sweepFloorBnb({ gasCostBnb: high, bnbUsd: 700 }), high / SWEEP_MAX_GAS_SHARE, 1e-12) && sweepFloorBnb({ gasCostBnb: high, bnbUsd: 700 }) > MIN_SWEEP_BNB);
  is('the gas price not read: the old fixed floor stands', sweepFloorBnb({ bnbUsd: 700 }) === MIN_SWEEP_BNB && sweepFloorBnb({ gasCostBnb: null, bnbUsd: 700 }) === MIN_SWEEP_BNB && sweepFloorBnb({ gasCostBnb: 0, bnbUsd: 700 }) === MIN_SWEEP_BNB && sweepFloorBnb() === MIN_SWEEP_BNB);
  is('no BNB price: the fixed floor too', sweepFloorBnb({ gasCostBnb: low, bnbUsd: 0 }) === MIN_SWEEP_BNB);
  // the three balances that waited on 24.12.: 1.2 USD1, 1.7 $U, 0.1 USDC at about 700 $/BNB
  const cheap = { ...healthySweep, gasCostBnb: low };
  check('1.2 USD1 at 0.05 gwei is swept (it waited under 0.004 BNB since 21 Oct)', refuseSweep({ ...cheap, balance: 1.2, bnbEquivalent: 1.2 / 700 }), false);
  check('1.7 $U at 0.05 gwei is swept', refuseSweep({ ...cheap, symbol: '$U', balance: 1.7, bnbEquivalent: 1.7 / 700 }), false);
  check('0.1 USDC stays: under the half dollar', refuseSweep({ ...cheap, symbol: 'USDC', balance: 0.1, bnbEquivalent: 0.1 / 700 }), true);
  check('0.49 USD1 stays, 0.51 goes', refuseSweep({ ...cheap, balance: 0.49, bnbEquivalent: 0.49 / 700 }), true);
  check('… 0.51 goes', refuseSweep({ ...cheap, balance: 0.51, bnbEquivalent: 0.51 / 700 }), false);
  check('the same 1.2 USD1 with no gas price read stays, as before the change', refuseSweep({ ...healthySweep, balance: 1.2, bnbEquivalent: 1.2 / 700 }), true);
  check('at 1 gwei five dollars stay (gas would be over 5 % of it)', refuseSweep({ ...healthySweep, gasCostBnb: high, balance: 5, bnbEquivalent: 5 / 700 }), true);
  check('at 1 gwei seven dollars go', refuseSweep({ ...healthySweep, gasCostBnb: high, balance: 7, bnbEquivalent: 7 / 700 }), false);
  is('gas is never more than 5 % of a sweep the floor lets through', [0.05, 0.1, 0.3, 1, 3].every((g) => gasAt(g) / sweepFloorBnb({ gasCostBnb: gasAt(g), bnbUsd: 700 }) <= SWEEP_MAX_GAS_SHARE + 1e-12));
  is('the refusal names the floor of the day and why', /below the 0\.000714 BNB floor \(20 times the gas of a sweep today, and never under \$0\.50\)/.test(refuseSweep({ ...cheap, balance: 0.1, bnbEquivalent: 0.1 / 700 })) && /the fixed floor: the gas price was not read/.test(refuseSweep({ ...healthySweep, balance: 0.5, bnbEquivalent: 0.0007 })));
  is('the other refusals still come first (no gas on the wallet, a stale feed, a route off a dollar)', /not enough gas/.test(refuseSweep({ ...cheap, gasBnb: 0.0001 })) && /min old/.test(refuseSweep({ ...cheap, feedAgeS: 7200 })) && /outside 0\.90/.test(refuseSweep({ ...cheap, impliedUsd: 0.5 })));
  is('the rule in words says twenty times and the half dollar', SWEEP_FLOOR_WORDS === 'worth at least 20 times the gas of the split and at least $0.50' && MIN_SWEEP_USD === 0.5);
  // the reserve a source keeps for its own hires (11.11.: the sweep took 0x7380's hire money, Bound refused)
  const e18 = 10n ** 18n;
  is('a balance under the reserve sweeps nothing', sweepable(33n * e18 / 10n, 4n * e18, 50n * e18) === 0n);
  is('a balance above the reserve sweeps only the rest', sweepable(10n * e18, 4n * e18, 50n * e18) === 6n * e18);
  is('the rest above the reserve still stops at the cap', sweepable(100n * e18, 4n * e18, 50n * e18) === 50n * e18);
  is('a source without a reserve sweeps all of it', sweepable(33n * e18 / 10n, 0n, 50n * e18) === 33n * e18 / 10n);
  check('nothing above the reserve', refuseSweep({ ...healthySweep, balance: 0, bnbEquivalent: 0, kept: 3.3 }), true);
  is('the refusal names the reserve', /keeps for its own hires/.test(refuseSweep({ ...healthySweep, balance: 0, kept: 3.3 })));
  // 12.11.: the log read "the 3.2798673873069237 $U the wallet keeps" — the reserve is said in cents
  is('the reserve is said in cents, not 16 digits', /the 3\.28 \$U the wallet keeps/.test(refuseSweep({ ...healthySweep, symbol: '$U', balance: 0, kept: 3.2798673873069237 })));
  // since 24.12.2026 the reserve follows the hire: 0 while it is paused, 4 when it runs (scripts/provider-keep-regressions.mjs holds it against agent-hires.js)
  is('the provider source keeps what the hire needs: nothing while it is paused, 4 $U when it runs', INCOME_SOURCES.find((s) => s.key === 'provider')?.keep === PROVIDER_HIRE_KEEP && [0, PROVIDER_HIRE_KEEP_WHEN_ON].includes(PROVIDER_HIRE_KEEP) && PROVIDER_HIRE_KEEP_WHEN_ON === 4);

  console.log('increase');
  const healthyIncrease = { positions: 1, spendableBnb: 0.02, inRange: true };
  for (const [state, why] of [
    [{ ...healthyIncrease, positions: 0 }, 'no position'],
    [{ ...healthyIncrease, positions: 2 }, 'two positions'],
    [{ ...healthyIncrease, spendableBnb: MIN_INCREASE_BNB / 2 }, 'capital under the floor'],
    [{ ...healthyIncrease, spendableBnb: 0 }, 'nothing above the reserve'],
    [{ ...healthyIncrease, inRange: false }, 'price outside the range'],
  ]) check(why, refuseIncrease(state), true);
  check('capital above the floor and a price in range', refuseIncrease(healthyIncrease), false);
  check('out of range but the range is all WBNB below the price: BNB joins it, no trade (2026-09-16)', refuseIncrease({ ...healthyIncrease, inRange: false, wbnbOnly: true }), false);
  check('out of range and the range is all of the other side above the price: refuses, names the ladder', /ladder/.test(refuseIncrease({ ...healthyIncrease, inRange: false, wbnbOnly: false }) || '') ? null : 'no ladder named', false);
  check(`exactly the floor (${MIN_INCREASE_BNB})`, refuseIncrease({ ...healthyIncrease, spendableBnb: MIN_INCREASE_BNB }), false);

  console.log('rebalance');
  const healthyRebalance = { positions: 1, inRange: false, width: 1, hoursOfPrices: 30, valueBnb: 0.07 };
  for (const [state, why] of [
    [{ ...healthyRebalance, positions: 0 }, 'no position'],
    [{ ...healthyRebalance, positions: 2 }, 'two positions'],
    [{ ...healthyRebalance, inRange: true }, 'price still inside the range'],
    [{ ...healthyRebalance, width: null, hoursOfPrices: 6 }, 'no width has earned its re-sets yet'],
    [{ ...healthyRebalance, valueBnb: 0.005 }, 'position too small to pay for a re-set'],
  ]) check(why, refuseRebalance(state), true);
  check('out of range, a day-tested width, enough capital', refuseRebalance(healthyRebalance), false);
  check('at the edge (outside, within the slack): not left, refuses', refuseRebalance({ ...healthyRebalance, atEdge: true, side: 'below', ticksAway: 30 }), true);
  check('… and names the slack', /at the edge/.test(refuseRebalance({ ...healthyRebalance, atEdge: true, side: 'below', ticksAway: 30 })) && new RegExp(String(RANGE_LEFT_TICKS)).test(refuseRebalance({ ...healthyRebalance, atEdge: true, side: 'below', ticksAway: 30 })) ? null : 'no slack named', false);
  check(`exactly the floor (${MIN_REBALANCE_BNB})`, refuseRebalance({ ...healthyRebalance, valueBnb: MIN_REBALANCE_BNB }), false);
  console.log('rebalance resumed from the wallet (the 2026-09-05 12:50 stop before the mint)');
  const resume = { positions: 0, resume: true, inRange: false, width: 1, hoursOfPrices: 30, valueBnb: 0.08 };
  check('no position, the two sides in the wallet, a width, enough capital: mints', refuseRebalance(resume), false);
  for (const [state, why] of [
    [{ ...resume, resume: false }, 'no position and no pool named: nothing to resume'],
    [{ ...resume, valueBnb: 0.005 }, 'the two sides are worth less than the floor'],
    [{ ...resume, width: null, hoursOfPrices: 6 }, 'no width has earned its re-sets yet'],
    [{ ...resume, positions: 1 }, 'a position exists — that is a re-set, and its in-range check applies'],
  ]) check(why, refuseRebalance(state), state.positions === 1 ? false : true);
  console.log('width upgrade (in range, the record names a better width)');
  // 380 ticks is ±1.9%: the record's 2%. 190 ticks: 1%. 40 ticks: 0.25%.
  check('380 ticks read as the 2% class', widthClassOf([-57990, -57610]) === 2 ? null : `got ${widthClassOf([-57990, -57610])}`, false);
  check('190 ticks read as the 1% class', widthClassOf([-57800, -57610]) === 1 ? null : `got ${widthClassOf([-57800, -57610])}`, false);
  check('no ticks: no class', widthClassOf(null) === null ? null : 'got a class', false);
  const rows = [
    { width: 1, earnings: { net_usd_per_day: 0.6983 }, earnings_24h: { net_usd_per_day: 0.71 } },
    { width: 2, earnings: { net_usd_per_day: 0.6111 }, earnings_24h: { net_usd_per_day: 0.60 } },
    { width: 'full', earnings: null, earnings_24h: null },
  ];
  // RETIRED 2026-09-16: a position in range is never touched; the width
  // changes at the next one-sided re-set. The live case of 2026-09-10 ($154
  // at 2%, the record picking 1%) that used to go through is now refused,
  // and so is everything else — the function says why, in one sentence.
  const up = { daily: true, inRange: true, ticks: [-57990, -57610], tick: -57800, pick: rows[0], rows, hoursOfPrices: 182, valueBnb: 0.2127, bnbUsd: 723.6, resetCostUsd: 0.1 };
  const u = widthUpgrade(up);
  check('the upgrade is retired: even the case that used to pay back in a day is refused', u.upgrade ? 'upgraded' : null, false);
  check('… and says the width changes at the next re-set', /next re-set/.test(u.why) ? null : u.why, false);
  check('the flag says so too', WIDTH_UPGRADE_ENABLED === false ? null : 'enabled', false);
  for (const [state, why] of [
    [{ ...up, daily: false }, 'the hourly check never upgrades'],
    [{ ...up, inRange: false }, 'outside the range it is a re-set, not an upgrade'],
    [{ ...up, pick: null }, 'no pick, nothing to upgrade to'],
  ]) check(why, (() => { const r = widthUpgrade(state); return r.upgrade ? null : r.why; })(), true);

  console.log('the one-sided range (2026-09-16)');
  // Below its range the position is all token0 (CAKE here); the new range
  // sits above the price, starts the gap beyond it on the pool's grid and
  // spans what a centred ±width range spans. Above: the mirror image.
  const tickNow = -57807, sp = 10;
  const aboveP = ticksAdjacent(tickNow, 7, sp, 'below');
  const centred7 = ticksAround(tickNow, 7, sp);
  is('price below the old range: the new range is above the price', aboveP.side === 'above_price' && aboveP.tickLower > tickNow);
  is(`… starting at least ${ONE_SIDED_GAP_TICKS} ticks beyond it, on the grid`, aboveP.tickLower - tickNow >= ONE_SIDED_GAP_TICKS && aboveP.tickLower - tickNow < ONE_SIDED_GAP_TICKS + sp && aboveP.tickLower % sp === 0 && aboveP.tickUpper % sp === 0);
  is('… spanning what the centred range of that width spans (within a grid step)', Math.abs((aboveP.tickUpper - aboveP.tickLower) - (centred7.tickUpper - centred7.tickLower)) <= sp);
  const belowP = ticksAdjacent(tickNow, 3, sp, 'above');
  is('price above the old range: the new range is below the price, the gap away', belowP.side === 'below_price' && belowP.tickUpper < tickNow && tickNow - belowP.tickUpper >= ONE_SIDED_GAP_TICKS && belowP.tickUpper % sp === 0);
  // A one-sided range needs only the token the old range ended in: the
  // ratio trade has nothing to do.
  const sqA = Math.pow(1.0001, tickNow / 2), spA = splitForRange(sqA, aboveP.tickLower, aboveP.tickUpper);
  is('a range above the price takes only token0 — all CAKE, no WBNB', spA.perL0 > 0 && spA.perL1 === 0);
  is('… so a wallet holding only CAKE trades nothing for it', tradeToRatio({ wbnb: 0n, other: 10n ** 20n, perLWbnb: spA.perL1, perLOther: spA.perL0, otherPerWbnb: 1 / (sqA ** 2), wbnbPerOther: sqA ** 2 }).side === null);
  is('… and a deposit of WBNB beside it is all spent on CAKE (the fallen side, bought low)', (() => { const t = tradeToRatio({ wbnb: 10n ** 17n, other: 10n ** 20n, perLWbnb: spA.perL1, perLOther: spA.perL0, otherPerWbnb: 1 / (sqA ** 2), wbnbPerOther: sqA ** 2 }); return t.side === 'buy' && t.amount === 10n ** 17n; })());
  // rangeLeft: inside, at an edge, gone — both ways.
  const lo7 = -57530, hi7 = -56940;
  is('inside the range: not outside, not left', (() => { const r = rangeLeft(-57200, lo7, hi7); return !r.outside && !r.left && r.side === null; })());
  is(`${RANGE_LEFT_TICKS} ticks below the lower edge: outside, at the edge, not left`, (() => { const r = rangeLeft(lo7 - RANGE_LEFT_TICKS, lo7, hi7); return r.outside && r.side === 'below' && !r.left && r.ticks_away === RANGE_LEFT_TICKS; })());
  is('one tick further: left', rangeLeft(lo7 - RANGE_LEFT_TICKS - 1, lo7, hi7).left === true);
  is('the live tick of 2026-09-16 05:05 (277 ticks under): left, below', (() => { const r = rangeLeft(-57807, lo7, hi7); return r.left && r.side === 'below' && r.ticks_away === 277; })());
  is('at the upper tick itself: outside (the pool counts the upper tick as out), at the edge', (() => { const r = rangeLeft(hi7, lo7, hi7); return r.outside && r.side === 'above' && !r.left; })());
  is('far above: left, above', rangeLeft(hi7 + 200, lo7, hi7).left === true && rangeLeft(hi7 + 200, lo7, hi7).side === 'above');
  is('no ticks: nothing', rangeLeft(-57807, null, null).outside === false);
  // pickWidth: the width that ended the most ahead against holding over
  // the week, fees in; the width in use is kept under the bar.
  // the comparison itself, pinned without the floor (2026-10-07); the floor has its own pins below
  const pw = (rows, o = {}) => pickWidth(rows, { floor: 0, ...o });
  const wk = (w, fees, vs, share = 0.9, hours = 168) => ({ width: w, earnings: { net_usd_per_day: 0.1 }, earnings_7d: { hours, hours_in_range: hours * share, fees_usd: fees, vs_holding_usd: vs } });
  // The live week of 2026-09-16: narrow earned the most fees and lost the most to the trend.
  const week = [wk(0.25, 2.88, -5.42), wk(1, 2.53, -4.21), wk(3, 1.41, -1.91), wk(4, 1.14, -1.37), wk(5, 0.93, -0.99), wk(7, 0.72, -0.45), wk(10, 0.54, -0.05), { width: 'full', earnings_7d: null }];
  const pk = pw(week);
  is('the pick is the width with the most money against holding, fees in (±10%: $0.49, not ±4%: −$0.23)', pk && pk.width === 10 && pk.score_usd === 0.49 && pk.kept_current === false);
  is('… and the basis names the week', /ended the most ahead/.test(pk.basis) && /±10% \+\$0\.49/.test(pk.basis) && /±4% −\$0\.23/.test(pk.basis));
  is('the width in use is replaced when the lead is over the bar (±4% in use, ±10% $0.72 ahead)', (() => { const r = pw(week, { current: 4 }); return r.width === 10 && r.kept_current === false && /over the bar/.test(r.basis); })());
  is('… and kept when the lead is under it (±7% in use at $0.27, ±10% at $0.29: the bar is $0.30)', (() => { const r = pw([wk(7, 0.72, -0.45), wk(10, 0.54, -0.25)], { current: 7 }); return r.width === 7 && r.kept_current === true && /stays/.test(r.basis) && r.best_width === 10; })());
  is('… the bar is a tenth of the score in use, at least two cents (a score of $0.05 in use needs $0.07)', (() => { const rows = [wk(2, 0.05, 0), wk(5, 0.069, 0), wk(7, 0.071, 0)]; return pw(rows, { current: 2 }).width === 7 && pw(rows.slice(0, 2), { current: 2 }).width === 2; })());
  is('a width in use that is the best stays and says so', (() => { const r = pw(week, { current: 10 }); return r.width === 10 && r.kept_current === true && /the width in use/.test(r.basis); })());
  is('a ranging week (no loss to the trend) picks the narrowest, which earns the most', pw([wk(1, 2.5, 0), wk(3, 1.4, 0), wk(10, 0.5, 0)]).width === 1);
  is('a tie goes to the wider width', pw([wk(3, 1, -0.3), wk(5, 0.7, 0)]).width === 5);
  // BOTH WINDOWS (2026-09-27): a change must lead on the week AND on the whole record. The live rows of 27.9.:
  // ±3% led the week by three cents, and ended $0.49 behind ±10% over the full 403 h.
  const both = (w, f7, v7, f, v, resets = 0) => ({ width: w, earnings: { hours: 403.83, fees_usd: f, vs_holding_usd: v, resets, reset_cost_usd: 0.0023 }, earnings_7d: { hours: 168.82, hours_in_range: 160, fees_usd: f7, vs_holding_usd: v7 } });
  const live27 = [both(3, 2.1076, -3.7349, 4.0661, -6.2, 40), both(10, 0.7195, -2.5799, 1.4351, -3.3444, 15)];
  is('±10% in use stays when ±3% leads the week but trails the whole record (27.9.)', (() => { const r = pw(live27, { current: 10 }); return r.width === 10 && r.kept_current === true && /lead on both/.test(r.basis) && r.best_width === 3; })());
  is('… and the change goes through when the challenger leads the whole record too', (() => { const r = pw([both(3, 2.1076, -3.7349, 4.0661, -2.0, 40), live27[1]], { current: 10 }); return r.width === 3 && r.kept_current === false; })());
  is('… rows without a full record: the week decides alone, as before', pw(week, { current: 4 }).width === 10);
  is('… no width in use: the week picks, the full record is not asked', pw(live27).width === 3);
  is('full range, rows without a week and rows without the holding line are never picked', pw([{ width: 'full', earnings_7d: { hours: 168, hours_in_range: 168, fees_usd: 1, vs_holding_usd: 0 } }, { width: 2, earnings_7d: null }, { width: 3, earnings_7d: { hours: 168, hours_in_range: 100, fees_usd: 1 } }]) === null);
  is('a row with no hours does not count', pw([{ width: 2, earnings_7d: { hours: 0, hours_in_range: 0, fees_usd: 0, vs_holding_usd: 0 } }]) === null);
  is('the pick carries fees, the holding line, the share of hours in range and the week', pk.fees_usd === 0.54 && pk.vs_holding_usd === -0.05 && pk.in_range_share === 0.9 && pk.hours === 168 && pk.best_width === 10);
  // THE FLOOR (2026-10-07, operator's go): the live morning of 7.10. moved ±10% to ±0.25%; under the floor no width is a candidate
  is('the floor: the live week of 16.9. with ±0.25% in use moves to ±10%, never to a narrower width', (() => { const r = pickWidth(week, { current: 0.25 }); return r.width === 10 && r.kept_current === false; })());
  is('… a ranging week where ±1% earns the most still picks ±10% (narrower is not a candidate)', pickWidth([wk(1, 2.5, 0), wk(3, 1.4, 0), wk(10, 0.5, 0)]).width === 10);
  is('… a record with no width at or above the floor picks among what it has, as before', pickWidth([wk(1, 2.5, 0), wk(3, 1.4, 0)]).width === 1);
  is('… the floor is ±10%', WIDTH_FLOOR_PCT === 10);
  console.log('relocate');
  const relOk = { positions: 1, hasTarget: true, targetHasWbnb: true, samePool: false, toPool: HOME_POOL.pool, width: 1, valueBnb: 0.3, move: { move: true, why: 'x' } };
  check('a move to any pool but home: refuses by the operator\'s decision', /stays in CAKE\/BNB 0\.05%/.test(refuseRelocate({ ...relOk, toPool: '0x172fcd41e0913e95784454622d1c3724f546f849' }) || ''), true);
  check('a move with no pool named: refuses by the same decision', /stays in CAKE\/BNB 0\.05%/.test(refuseRelocate({ ...relOk, toPool: null }) || ''), true);
  check('home, spelled in capitals, is still home', refuseRelocate({ ...relOk, toPool: HOME_POOL.pool.toUpperCase().replace('0X', '0x') }), false);
  check('no position: refuses', refuseRelocate({ ...relOk, positions: 0 }), true);
  check('two positions: refuses', refuseRelocate({ ...relOk, positions: 2 }), true);
  check('the switch rule says stay: refuses with its reason', /switch rule says stay/.test(refuseRelocate({ ...relOk, move: { move: false, why: 'lead under 25%' } }) || ''), true);
  check('no pool named: refuses', refuseRelocate({ ...relOk, hasTarget: false }), true);
  check('a pool without WBNB: refuses', refuseRelocate({ ...relOk, targetHasWbnb: false }), true);
  check('the pool the position is in: refuses', refuseRelocate({ ...relOk, samePool: true }), true);
  check('no width: refuses', refuseRelocate({ ...relOk, width: null }), true);
  check('under the floor: refuses', refuseRelocate({ ...relOk, valueBnb: 0.01 }), true);
  check('a move the rule allows: goes', refuseRelocate(relOk), false);
  check('a person naming the pool passes no rule and goes', refuseRelocate({ ...relOk, move: null }), false);

  console.log('the ladder (2026-09-16): BNB beside a sell ladder opens a buy ladder');
  const L = (over) => ({ positions: 1, reserve: false, mainSide: 'other', reserveSide: null, spendableBnb: 0.03, reserveLeft: false, ...over });
  is(`main all of the other side above the price, ${LADDER_GATE} aside, BNB over the floor: mint the reserve`, ladderDecision(L({})).act === 'mint_reserve');
  is('… under the floor: nothing, and it says the ladder opens with the next deposit', (() => { const d = ladderDecision(L({ spendableBnb: MIN_INCREASE_BNB / 2 })); return d.act === null && /next deposit/.test(d.why); })());
  is('main all WBNB below the price: no ladder, the increase takes the BNB', (() => { const d = ladderDecision(L({ mainSide: 'wbnb' })); return d.act === null && /increase step/.test(d.why); })());
  is('main in range: no ladder, the increase takes the BNB', ladderDecision(L({ mainSide: 'both' })).act === null);
  is('no position: nothing', ladderDecision(L({ positions: 0 })).act === null);
  is('two positions the record does not name: a decision for a person', /person/.test(ladderDecision(L({ positions: 2, reserve: false })).why));
  is('three positions: a decision for a person', /person/.test(ladderDecision(L({ positions: 3, reserve: true })).why));
  const coreSrc0 = (await import('node:fs')).readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8');
  const R = (over) => L({ positions: 2, reserve: true, reserveSide: 'wbnb', ...over });
  is('reserve stands (WBNB below), main above, BNB over the floor: grow the reserve', ladderDecision(R({})).act === 'increase_reserve');
  is('… under the floor: the ladder stands, nothing to do', (() => { const d = ladderDecision(R({ spendableBnb: 0.001 })); return d.act === null && /stands/.test(d.why); })());
  is('both hold only the other side (the price fell through the reserve): merge', ladderDecision(R({ reserveSide: 'other' })).act === 'merge');
  is('both hold only WBNB (the price rose through the main range): merge', ladderDecision(R({ mainSide: 'wbnb', reserveSide: 'wbnb' })).act === 'merge');
  is('the merge outranks a left reserve and waiting BNB', ladderDecision(R({ reserveSide: 'other', reserveLeft: true, spendableBnb: 1 })).act === 'merge');
  is('the reserve left below the price by more than the slack, main still above: re-set the reserve beside the price', ladderDecision(R({ reserveLeft: true })).act === 'reset_reserve');
  // The reserve does not chase a price the main range is in (2026-09-17: eight re-sets in a day, 0.96% of the reserve, fees of dust).
  is('the reserve left, but the main range is in range: it waits where it is, no re-set', (() => { const d = ladderDecision(R({ reserveLeft: true, mainSide: 'both', spendableBnb: 0.001 })); return d.act === null && /waits where it is/.test(d.why) && /buys on the way down/.test(d.why); })());
  is('… and with BNB over the floor the increase still takes it, not a re-set', (() => { const d = ladderDecision(R({ reserveLeft: true, mainSide: 'both' })); return d.act === null && /increase step/.test(d.why); })());
  is('the reserve left and the main range unread: no re-set', ladderDecision(R({ reserveLeft: true, mainSide: null, spendableBnb: 0.001 })).act === null);
  is('main in range, reserve below it, BNB waits: the increase takes it, not the ladder', (() => { const d = ladderDecision(R({ mainSide: 'both' })); return d.act === null && /increase step/.test(d.why); })());
  is('a standing ladder says where the main range is: in range, not "above the price"', /main in range/.test(ladderDecision(R({ mainSide: 'both', spendableBnb: 0.001 })).why) && /main above the price/.test(ladderDecision(R({ spendableBnb: 0.001 })).why));
  is('the gate is a worker variable named LP_LADDER', LADDER_GATE === 'LP_LADDER');
  is('the hand re-set mints as the worker does (2026-10-10): mode and width from worker-lp/wrangler.toml, passed to planRebalance', (() => {
    const toml = fs.readFileSync(new URL('../worker-lp/wrangler.toml', import.meta.url), 'utf8'), me = fs.readFileSync(new URL(import.meta.url), 'utf8');
    const tomlMode = /^LP_RESET_MODE\s*=\s*"centred"/m.test(toml), tomlWidth = Number((toml.match(/^LP_WIDTH_PCT\s*=\s*"(\d+)"/m) || [])[1]) || null;
    return CENTRED === (tomlMode && !process.argv.includes('--one-sided')) && (argOf('--width') != null || WIDTH === tomlWidth)
      && /planRebalance\(pub, lp\.address, \{[^}]*centred: CENTRED/.test(me);
  })());
  is('centred re-sets shut the ladder whatever LP_LADDER says (2026-10-09); one-sided keeps it on the gate', ladderActive({ LP_LADDER: '1', LP_RESET_MODE: 'centred' }) === false && ladderActive({ LP_LADDER: '1' }) === true && ladderActive({ LP_LADDER: '0' }) === false && ladderActive({}) === false);
  // The reserve does not chase (2026-09-18): not on the ten-minute watch, not under the re-set floor.
  is('the watch opens and grows the reserve, it never re-sets or merges one', ladderActsInWatch('mint_reserve') && ladderActsInWatch('increase_reserve') && !ladderActsInWatch('reset_reserve') && !ladderActsInWatch('merge') && !ladderActsInWatch(null));
  is('… and the worker asks that rule before the watch may act on the ladder (source pin)', /if \(watch && !ladderActsInWatch\(plan\.act\)\) return/.test((await import('node:fs')).readFileSync(new URL('../worker-lp/index.js', import.meta.url), 'utf8')));
  is('a reserve under the re-set floor is not re-set: it waits where it is', ladderDecision(R({ reserveLeft: true, reserveBnb: MIN_REBALANCE_BNB - 0.001 })).act === null && /below the 0\.02 BNB floor/.test(ladderDecision(R({ reserveLeft: true, reserveBnb: 0.005 })).why));
  is('… at the floor and above it is, and a caller that names no value is not held to one', ladderDecision(R({ reserveLeft: true, reserveBnb: MIN_REBALANCE_BNB })).act === 'reset_reserve' && ladderDecision(R({ reserveLeft: true, reserveBnb: 0.041 })).act === 'reset_reserve' && ladderDecision(R({ reserveLeft: true })).act === 'reset_reserve');
  // The profit share of a re-set downward is sold out of the token the fees came in.
  is('the share\'s shortfall is sold out of the other side: that many WBNB at the quoted rate, half a percent over', (() => { const a = shareShortfallSale({ short: 4n * 10n ** 14n, wbnbPerOtherX18: 3280000000000000n, haveOther: 10n ** 20n }); const got = (a * 3280000000000000n) / 10n ** 18n; return got >= 4n * 10n ** 14n && got < (4n * 10n ** 14n * 1006n) / 1000n; })());
  is('… never more than the wallet holds, and nothing when nothing is short, quoted or held', shareShortfallSale({ short: 10n ** 18n, wbnbPerOtherX18: 3280000000000000n, haveOther: 10n ** 18n }) === 10n ** 18n && shareShortfallSale({ short: 0n, wbnbPerOtherX18: 1n, haveOther: 1n }) === 0n && shareShortfallSale({ short: 1n, wbnbPerOtherX18: 0n, haveOther: 1n }) === 0n && shareShortfallSale({ short: 1n, wbnbPerOtherX18: 1n, haveOther: 0n }) === 0n);
  is('… and the re-set sells it before it decides the share "stays as capital" (source pin)', (() => { const src = (s0) => s0.slice(s0.indexOf('export async function executeRebalance'), s0.indexOf('export async function executeRelocate')); const reb = src(coreSrc0); return reb.indexOf('shareShortfallSale(') > 0 && reb.indexOf('shareShortfallSale(') < reb.indexOf('it stays as capital'); })());
  // The ladder record follows the chain (2026-09-17, the day the agent stood still).
  const HL = (over) => ({ main: '7450561', reserve: '7450613', held: ['7450613', '7451444'], samePool: true, ...over });
  is('the record names a burnt main range, the reserve stands beside one other position in its pool: that one is the main range', (() => { const h = ladderHeal(HL({})); return h && h.main === '7451444' && /7450561/.test(h.why); })());
  is('… the ids may come as numbers or bigints', ladderHeal(HL({ main: 7450561, reserve: 7450613n, held: [7450613n, 7451444n] }))?.main === '7451444');
  is('the main range is still held: nothing to heal', ladderHeal(HL({ held: ['7450613', '7450561'] })) === null);
  is('the reserve is gone: nothing to heal, the guards decide', ladderHeal(HL({ held: ['7451444', '7451500'] })) === null);
  is('a third position: nothing to heal', ladderHeal(HL({ held: ['7450613', '7451444', '7451500'] })) === null);
  // The reserve alone (2026-09-18): the main range was burned by a re-set whose mint failed.
  is('the reserve is the only position left: it is the main range now and the ladder is closed', (() => { const h = ladderHeal(HL({ held: ['7450613'] })); return h && h.main === '7450613' && h.reserve === null && h.closed === true && /closed/.test(h.why); })());
  is('one position that is not the reserve: nothing to heal, the guards decide', ladderHeal(HL({ held: ['7451444'] })) === null);
  is('... and the main range alone, still held: nothing to heal', ladderHeal(HL({ held: ['7450561'] })) === null);
  is('the other position is in another pool: nothing to heal', ladderHeal(HL({ samePool: false })) === null);
  is('no reserve in the record, or no main: nothing to heal', ladderHeal(HL({ reserve: null })) === null && ladderHeal(HL({ main: null })) === null);
  // The same class on the reserve's side (2026-09-18): a reserve minted, its id never written.
  is('the main range is held beside one position the record does not name: that one is the reserve', (() => { const h = ladderHeal(HL({ main: '7451444', reserve: null, held: ['7451444', '7461743'] })); return h && h.main === '7451444' && h.reserve === '7461743' && h.adopted === true && /no reserve/.test(h.why); })());
  is('… also when the record still names a reserve burnt at its re-set', (() => { const h = ladderHeal(HL({ main: '7451444', reserve: '7450613', held: ['7461743', '7451444'] })); return h && h.reserve === '7461743' && h.adopted === true && /7450613/.test(h.why); })());
  is('… never across pools, never with a third position, never when the record is right', ladderHeal(HL({ main: '7451444', reserve: null, held: ['7451444', '7461743'], samePool: false })) === null && ladderHeal(HL({ main: '7451444', reserve: null, held: ['7451444', '7461743', '7461800'] })) === null && ladderHeal(HL({ main: '7451444', reserve: '7461743', held: ['7451444', '7461743'] })) === null);
  // A mint from the wallet finishes the re-set it belongs to (2026-09-18).
  is('a wallet left holding the other side alone is minted one-sided above the price, no trade', resumeSide(1) === 'below' && resumeSide(0.97) === 'below' && ticksAdjacent(-57200, 7, 10, resumeSide(1)).side === 'above_price');
  is('… all WBNB: one-sided below the price', resumeSide(0) === 'above' && resumeSide(0.04) === 'above' && ticksAdjacent(-57200, 7, 10, resumeSide(0)).side === 'below_price');
  is('… a mixed wallet is centred as before, and a wallet with nothing in it decides nothing', resumeSide(0.5) === null && resumeSide(0.9) === null && resumeSide(0.1) === null && resumeSide(null) === null && resumeSide(NaN) === null);
  is('planRebalance asks resumeSide when it mints from the wallet (source pin)', /if \(resume && valueBnb > 0\) oneSided = resumeSide\(/.test((await import('node:fs')).readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8')));
  // THE MAIN RANGE IS GONE, THE RESERVE STANDS (2026-09-18): a re-set burnt the
  // main range beside the reserve and its mint failed. Driven through the real
  // plan functions over a chain that answers from a table — no RPC.
  {
    const CAKE = '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', POOL = '0xafb2da14056725e3ba3a30dd846b6bbbd7886c56', FACT = '0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865', ME = ADDR.LP_WALLET;
    let tickNow = -57900;   // fell out of the old main range (-57860 …), inside the reserve (-59000 … -57090)
    const chain = ({ cake, wbnb = 0n, ids = [7461743n] }) => ({
      getBalance: async () => 6n * 10n ** 15n,
      simulateContract: async () => ({ result: [0n, 0n] }),
      getGasPrice: async () => 100000000n,
      waitForTransactionReceipt: async () => ({ status: 'success', gasUsed: 300000n, effectiveGasPrice: 100000000n, logs: [{ address: ADDR.V3_POSITION_MANAGER, topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', '0x' + '0'.repeat(64), '0x' + ME.slice(2).toLowerCase().padStart(64, '0'), '0x' + (7470001n).toString(16).padStart(64, '0')] }] }),
      readContract: async ({ address, functionName, args }) => {
        const to = String(address).toLowerCase();
        if (functionName === 'balanceOf') return to === ADDR.V3_POSITION_MANAGER ? BigInt(ids.length) : to === CAKE ? cake : to === ADDR.WBNB ? wbnb : 0n;
        if (functionName === 'tokenOfOwnerByIndex') return ids[Number(args[1])];
        if (functionName === 'ownerOf') { if (ids.includes(BigInt(args[0]))) return ME; throw new Error('ERC721: owner query for nonexistent token'); }
        if (functionName === 'positions') return [0n, '0x0000000000000000000000000000000000000000', CAKE, ADDR.WBNB, 500, -59000, -57090, 10n ** 19n, 0n, 0n, 0n, 0n];
        if (functionName === 'factory') return FACT;
        if (functionName === 'getPool') return POOL;
        if (functionName === 'slot0') return [BigInt(Math.floor(Math.pow(1.0001, tickNow / 2) * 2 ** 96)), tickNow, 0, 0, 0, 0, true];
        if (functionName === 'tickSpacing') return 10;
        if (functionName === 'token0') return CAKE;
        if (functionName === 'token1') return ADDR.WBNB;
        if (functionName === 'fee') return 500;
        if (functionName === 'allowance') return (1n << 256n) - 1n;
        if (functionName === 'quoteExactInputSingle') return [args[0].amountIn / 300n, 0n, 0, 0n];
        throw new Error(`the table has no answer for ${functionName}`);
      },
    });
    const LAD = { main: '7451444', reserve: '7461743' };
    const REC = { hours_of_prices: 300, rows: [], earnings_pick: { width: 7, earnings: { net_usd_per_day: 0.1, resets: 1, reset_cost_usd: 0 } } };
    const loose = chain({ cake: 450n * 10n ** 18n });   // ~1.37 BNB of CAKE the burnt main range left in the wallet
    const rp = await readPosition(loose, ME, LAD);
    is('only the reserve held beside a main range the record names: the wallet holds NO main range, the reserve rides along', rp.positions === 0 && rp.pos === null && String(rp.reserve?.tokenId) === '7461743' && rp.main_missing === '7451444');
    is('… the same wallet without the record, or once the ladder is closed, reads the one position as the position', (await readPosition(loose, ME, null)).positions === 1 && (await readPosition(loose, ME, { main: '7461743', reserve: null })).positions === 1);
    is('… and nothing grows the reserve with the loose capital: increase, ladder and collect all stand', /no position to grow/.test((await planIncrease(loose, ME, null, LAD)).no || '') && (await planLadder(loose, ME, { record: REC, ladder: LAD })).act === null && /no position/.test((await planCollect(loose, ME, LAD).catch((e) => ({ no: `no position (${e.message})` }))).no || ''));
    const rs = await planRebalance(loose, ME, { record: REC, pool: POOL, ladder: LAD });
    is('the re-set is finished from the wallet beside the reserve: one-sided above the price, all of the other side, no trade', rs.resume === true && rs.no === null && rs.oneSided === 'below' && rs.ticks.side === 'above_price' && rs.ticks.tickLower > tickNow && rs.trade === null && rs.summary.reserve?.position === '7461743' && rs.summary.main_missing === '7451444' && rs.summary.value_with_reserve_bnb > rs.summary.value_bnb);
    is('ladderHeal leaves that wallet alone — the capital is there to mint', (await healLadder(loose, ME, { ...LAD })) === null && ladderHeal(HL({ held: ['7450613'], looseBnb: 1.37 })) === null && ladderHeal(HL({ held: ['7450613'], looseBnb: MIN_REBALANCE_BNB })) === null);
    const dust = chain({ cake: 10n ** 18n });   // ~0.003 BNB: nothing to mint a main range from
    is('… and closes the ladder when nothing worth minting lies beside the reserve', (await healLadder(dust, ME, { ...LAD }))?.closed === true && ladderHeal(HL({ held: ['7450613'], looseBnb: MIN_REBALANCE_BNB - 0.001 }))?.closed === true);
    is('… where the mint would be refused too (one floor for both, so the wallet never waits between them)', /below the 0.02 BNB floor/.test((await planRebalance(dust, ME, { record: REC, pool: POOL, ladder: LAD })).no || ''));
    // BY THE RECORD'S IDS, NOT BY THE COUNT (2026-09-18): a stranger's dust NFT.
    const stuffed = chain({ cake: 0n, ids: [7451444n, 999001n, 7461743n, 999002n] });
    const sp = await readPosition(stuffed, ME, LAD);
    is('two strangers\' NFTs in the wallet change nothing: the main range and the reserve are read by the ids the record names', sp.positions === 1 && String(sp.tokenId) === '7451444' && String(sp.reserve?.tokenId) === '7461743' && sp.positions_held === 2);
    is('… where the count alone read "4 positions" and every step refused', (await readPosition(stuffed, ME, null)).positions === 4 && /no position|positions/.test((await planIncrease(stuffed, ME, null, null)).no || '') && (await planIncrease(stuffed, ME, null, LAD)).state.positions === 1);
    is('… a record without a reserve reads the main range alone, a stranger beside it or not', (await readPosition(chain({ cake: 0n, ids: [999001n, 7451444n] }), ME, { main: '7451444', reserve: null })).positions === 1);
    is('… and with neither of its ids held the count decides as before', (await readPosition(chain({ cake: 0n, ids: [999001n, 999002n] }), ME, LAD)).positions === 2);
    is('a wallet stuffed with NFTs is never enumerated past the cap', (await heldIds(chain({ cake: 0n, ids: Array.from({ length: 500 }, (_, i) => BigInt(i + 1)) }), ME)).length === HELD_IDS_CAP);
    // The whole resume, sent to a wallet that writes nothing down but the requests — and the price
    // moves INTO the planned range between the plan and the mint (C16).
    {
      const sent = [];
      const w = { account: { address: ME }, writeContract: async (req) => { sent.push(req); return `0x${sent.length}`; }, sendTransaction: async (req) => { sent.push(req); return `0x${sent.length}`; } };
      const planned = await planRebalance(loose, ME, { record: REC, pool: POOL, ladder: LAD });
      tickNow = planned.ticks.tickLower + 40;   // the price climbed past the planned lower tick
      const done = await executeRebalance(loose, w, { address: ME }, planned, () => {}, { txs: [] });
      const mint = sent.find((r) => r.functionName === 'mint');
      is('the resume beside the reserve runs through: one mint, all of the other side, no swap, the id off the receipt', sent.length === 1 && !!mint && mint.args[0].amount0Desired === 450n * 10n ** 18n && mint.args[0].amount1Desired === 0n && done.swap === null && done.new_position === '7470001' && done.one_sided === 'above_price');
      is('… placed beside the price as it is at the mint, not as the plan read it: the planned range the price had entered is not minted', mint.args[0].tickLower > tickNow && mint.args[0].tickLower !== planned.ticks.tickLower && mint.args[0].tickLower - tickNow >= 20 && mint.args[0].tickLower - tickNow < 30 && done.new_ticks[0] === mint.args[0].tickLower && mint.args[0].amount0Min > (450n * 10n ** 18n * 969n) / 1000n && mint.args[0].amount0Min <= (450n * 10n ** 18n * 97n) / 100n && mint.args[0].amount1Min === 0n);
      tickNow = -57900;
    }
    is('a wallet that cannot be sure of paying a re-set through does not start one', /waits for BNB/.test(refuseRebalance({ positions: 1, inRange: false, atEdge: false, width: 7, valueBnb: 1.5, walletBnb: MIN_GAS_BNB - 0.0001 }) || '') && refuseRebalance({ positions: 1, inRange: false, atEdge: false, width: 7, valueBnb: 1.5, walletBnb: MIN_GAS_BNB }) === null && refuseRebalance({ positions: 1, inRange: false, atEdge: false, width: 7, valueBnb: 1.5 }) === null);
    is('… nor a ladder step: the plan refuses below the gas floor and runs above it', await (async () => { tickNow = -59100; /* below the range: the main range is all of the other side */ const poor = { ...chain({ cake: 0n, wbnb: 5n * 10n ** 16n, ids: [7451444n] }), getBalance: async () => 10n ** 15n }; /* 0.05 WBNB waits wrapped, 0.001 BNB to pay with */ const rich = { ...chain({ cake: 0n, ids: [7451444n] }), getBalance: async () => 5n * 10n ** 16n }; const a = await planLadder(poor, ME, { record: REC, ladder: { main: '7451444', reserve: null } }); const b = await planLadder(rich, ME, { record: REC, ladder: { main: '7451444', reserve: null } }); tickNow = -57900; return a.act === 'mint_reserve' && /below the 0\.0015 BNB/.test(a.no || '') && b.act === 'mint_reserve' && b.no === null; })());
    const T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad = (h) => '0x' + h.replace(/^0x/, '').padStart(64, '0');
    const receipt = { logs: [
      { address: CAKE, topics: [T, pad(ME), pad(POOL)], data: '0x' },
      { address: ADDR.V3_POSITION_MANAGER, topics: [T, pad('0x0'), pad('0x1111111111111111111111111111111111111111'), pad((999003n).toString(16))] },
      { address: ADDR.V3_POSITION_MANAGER, topics: [T, pad('0x0'), pad(ME), pad((7470001n).toString(16))] },
    ] };
    is('the id of a mint is read off its own receipt: the manager\'s transfer from zero to this wallet, no other', mintedIn(receipt, ME) === '7470001' && mintedIn({ logs: receipt.logs.slice(0, 2) }, ME) === null && mintedIn(null, ME) === null);
  }
  // The re-set beside a reserve: it reads its old range by id and names its new one by the mint (source pins; the chain half cannot run here).
  const coreSrc = (await import('node:fs')).readFileSync(new URL('../shared/lp-agent.js', import.meta.url), 'utf8');
  const rebSrc = coreSrc.slice(coreSrc.indexOf('export async function executeRebalance'), coreSrc.indexOf('export async function', coreSrc.indexOf('export async function executeRebalance') + 10));
  is('executeRebalance never asks for "the position of the wallet" — beside a reserve that read names none', rebSrc.length > 500 && !/readPosition\(/.test(rebSrc));
  is('… it reads the old range by the id the plan names, and the new one as the id the mint added', /readOne\(pub, account\.address, plan\.tokenId\)/.test(rebSrc) && /mintedSince\(pub, account\.address, idsBeforeMint\)/.test(rebSrc));
  // The reserve grows through the increase itself (2026-09-17): with the price inside it, WBNB alone is liquidity zero and the manager reverts (simulated on chain).
  const ladSrc = coreSrc.slice(coreSrc.indexOf('export async function executeLadder'));
  const incResSrc = ladSrc.slice(ladSrc.indexOf("plan.act === 'increase_reserve'"), ladSrc.indexOf("plan.act === 'reset_reserve'"));
  is('increase_reserve plans and runs the increase on the reserve range, read at the price now', incResSrc.length > 200 && /planIncrease\(pub, account\.address, \{ positions: 1, tokenId: plan\.reserve\.tokenId, pos: plan\.reserve\.pos/.test(incResSrc) && /executeIncrease\(pub, wallet, account, inc/.test(incResSrc));
  is('… and never sends a WBNB-only increaseLiquidity of its own', !/increaseLiquidity/.test(incResSrc) && !/amount0Desired/.test(incResSrc));
  is('what amountsForRange says of WBNB alone: into a range the price is in, nothing; into a range below the price, all of it', (() => {
    const inside = amountsForRange(Math.pow(1.0001, -57143 / 2), -59000, -57090, 0n, 10n ** 16n);
    const below = amountsForRange(Math.pow(1.0001, -57000 / 2), -59000, -57090, 0n, 10n ** 16n);
    return inside.L === 0 && inside.amount1 === 0n && below.amount1 > 99n * 10n ** 14n;
  })());
  // positionSide: which token a range holds at a price.
  const psPos = [0n, '0x0', '0xcake', '0xwbnb', 500, -57780, -57000, 10n ** 20n];   // CAKE/BNB: WBNB is token1
  is('a range above the price holds only the other side', positionSide(psPos, Math.pow(1.0001, -57807 / 2), false).side === 'other');
  is('a range below the price holds only WBNB', positionSide(psPos, Math.pow(1.0001, -56900 / 2), false).side === 'wbnb');
  is('a range around the price holds both', positionSide(psPos, Math.pow(1.0001, -57400 / 2), false).side === 'both');
  is('a range with no liquidity holds nothing', positionSide([...psPos.slice(0, 7), 0n], Math.pow(1.0001, -57400 / 2), false).side === null);
  is('… and its value in BNB is the two sides at the price', (() => { const v = positionSide(psPos, Math.pow(1.0001, -57400 / 2), false); return v.valueBnb > 0 && Math.abs(v.valueBnb - (v.wbnb + v.other * Math.pow(1.0001, -57400)) / 1e18) < 1e-12; })());

  console.log('deposit forces a re-set');
  check('in range: no', depositForcesReset({ inRange: true, spendableBnb: 1, valueBnb: 0.3 }), false);
  check('a deposit under the increase floor: no', depositForcesReset({ inRange: false, spendableBnb: 0.004, valueBnb: 0.01 }), false);
  check(`a deposit under ${DEPOSIT_RESET_SHARE * 100}% of the position: no`, depositForcesReset({ inRange: false, spendableBnb: 0.05, valueBnb: 0.3 }), false);
  check(`a deposit of exactly ${DEPOSIT_RESET_SHARE * 100}%: yes`, depositForcesReset({ inRange: false, spendableBnb: 0.075, valueBnb: 0.3 }), true);
  check('the 2026-09-10 case, 0.3056 beside 0.29: yes, and it says the share', /105%/.test(depositForcesReset({ inRange: false, spendableBnb: 0.3056, valueBnb: 0.29 }) || ''), true);
  check('no position value: no', depositForcesReset({ inRange: false, spendableBnb: 0.3, valueBnb: 0 }), false);

  console.log('rebalance wait');
  const H = 36e5, now = Date.parse('2026-09-04T06:50:00Z');
  check('first hour outside: waits', rebalanceWait(null, now), true);
  check('one hour outside: still waits', rebalanceWait(now - 1 * H, now), true);
  // The hourly cron has seconds of jitter: the check two slots after the price
  // left must count as two hours, and the check one slot after must not.
  check('ten minutes under the delay: still waits', rebalanceWait(now - (RESET_AFTER_HOURS * H - 10 * 60e3), now), true);
  check('one minute under the delay (cron jitter): due', rebalanceWait(now - (RESET_AFTER_HOURS * H - 60e3), now), false);
  check('52 ms under the delay (the 2026-09-08 19:50 check): due', rebalanceWait(now - (RESET_AFTER_HOURS * H - 52), now), false);
  check(`exactly ${RESET_AFTER_HOURS} h outside: due`, rebalanceWait(now - RESET_AFTER_HOURS * H, now), false);
  // A measured wait of 0 h (2026-09-09): due the hour the price is first
  // seen outside, and due a minute later too; a wait passed explicitly is
  // the one used, not the set one.
  check('a measured wait of 0 h: due at once, first sighting', rebalanceWait(null, now, 0), false);
  check('a measured wait of 0 h: due a minute after the first sighting', rebalanceWait(now - 60e3, now, 0), false);
  check('a measured wait of 3 h: still waits at 2 h', rebalanceWait(now - 2 * H, now, 3), true);
  check('a measured wait of 1 h: due at 1 h', rebalanceWait(now - 1 * H, now, 1), false);
  check('an hour and a few seconds outside: still waits', rebalanceWait(now - (1 * H + 5e3), now), true);
  check('a day outside: due', rebalanceWait(now - 24 * H, now), false);
  console.log('unwind in one transaction');
  // The V3 re-centring swap (2026-09-09): the router's struct, every field
  // pinned, and the note the record keeps — fee from the pool's tier, the
  // notional in WBNB. The addresses are the ones verified on chain that day
  // (factory() = the V3 factory, WETH9() = WBNB), written here a second time
  // so a slip in either copy shows.
  const v3 = v3SwapArgs(ADDR.WBNB, '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', 500, '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A', 20000000000000000n, 6400000000000000000n, 1800000000n);
  check('the V3 swap sells exactly the amount asked, no more', v3.amountIn === 20000000000000000n, true);
  check('… into the position\'s fee tier', v3.fee === 500, true);
  check('… to the wallet, not the router', v3.recipient === '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A', true);
  check('… with the minimum out as the only guard (no price limit)', v3.amountOutMinimum === 6400000000000000000n && v3.sqrtPriceLimitX96 === 0n, true);
  check('… and a deadline', v3.deadline === 1800000000n, true);
  check('the V3 router is the verified one', ADDR.V3_SWAP_ROUTER === '0x1b81d678ffb9c0263b24a97847620c99d213eb14', true);
  check('the V3 quoter is the verified one', ADDR.V3_QUOTER === '0xb048bbc1ee6b733fffcfb9e9cef7375518e25997', true);
  const note = swapNote('buy', 40000000000000000n, 500);
  check('a 0.04 WBNB buy through 0.05% notes a 0.00002 BNB fee', note.fee_bnb === 0.00002 && note.notional_bnb === 0.04 && note.fee_pct === 0.05, true);
  check('… a fifth of what the 0.25% pool took', swapNote('buy', 40000000000000000n, 2500).fee_bnb === 0.0001, true);
  // The reserve range's fees (2026-09-19): taken along by the collect when
  // they are worth a transaction of their own, left to wait when not.
  check('a reserve owed 0.000085 BNB (the chain, 2026-09-19) is left alone, and the plan says why', !reserveCollect(0.000085).collect && /0\.000085 BNB.*wait/.test(reserveCollect(0.000085).why), true);
  check('at 0.0002 BNB it is collected with the main range — its share then clears the re-set floor', reserveCollect(0.0002).collect === true && reserveCollect(0.0002).why === null && RESERVE_COLLECT_MIN_BNB === 2 * MIN_RESET_FORWARD_BNB, true);
  check('a reserve owed nothing, or a number that is none, is never asked', !reserveCollect(0).collect && !reserveCollect(NaN).collect && !reserveCollect(undefined).collect, true);
  {
    // The fee sum counts what a reserve unwind folded in, once it names its worth; the eight before 2026-09-19 carry none and stay out.
    const mk = (ladder) => ({ at: '2026-09-19T10:00:00.000Z', steps: { ladder } });
    const flowOf = (h) => moneyFlow({ history: h, last: h[h.length - 1] });
    const with1 = flowOf([mk({ acted: true, reserve_fees_folded: { wbnb: '0.0001', other: '0.01', bnb_equivalent: 0.00013 } })]);
    const old = flowOf([mk({ acted: true, reserve_fees_folded: { wbnb: '0.0001', other: '0.01' } })]);
    const failedRun = flowOf([mk({ acted: true, error: 'x', reserve_fees_folded: { bnb_equivalent: 0.00013 } })]);
    const folded = (f) => f.in.fees.folded_bnb;
    check('a reserve unwind that names what its fees were worth counts them as fees folded in', folded(with1) === 0.00013, true);
    check('… one that does not (before 2026-09-19), or whose step failed, adds nothing', folded(old) === 0 && folded(failedRun) === 0, true);
  }
  // The floor under a swap (2026-09-19): 0.3% under a pool quote, and the
  // $BOBAI buy with the 3% the token keeps taken off first, then 5%.
  check('a pool swap accepts 0.3% under its quote, not 1%', swapFloor(1000000n) === 997000n && POOL_SWAP_FLOOR_BPS === 30n, true);
  check('the $BOBAI buy takes the 3% off the quote first, then 5% — as the tax bot does', bobaiBuyFloor(1000000n) === 921500n, true);
  check('… which the eleven buys on chain (each exactly 97% of the quote) clear by 5%, where 15% flat left 12%', bobaiBuyFloor(1000000n) < 970000n && 970000n * 95n / 100n === bobaiBuyFloor(1000000n) && 850000n < bobaiBuyFloor(1000000n), true);
  {
    // A swap the node refuses before it is sent is asked once more at a fresh
    // quote; one that was broadcast is never repeated; a second refusal stands.
    const calls = [];
    const refusedOnce = await requoteOnce(async (again) => { calls.push(again); if (!again) { const e = new Error('Too little received'); e.sent = false; throw e; } return 'second'; });
    check('a swap refused before it was sent is asked again, once, at a fresh quote', refusedOnce === 'second' && calls.join() === 'false,true', true);
    let broadcast = 0, twice = 0, plain = 0;
    const b = await requoteOnce(async () => { broadcast++; const e = new Error('reverted'); e.sent = true; throw e; }).catch((e) => e.message);
    check('one that was broadcast and reverted is not sent again', b === 'reverted' && broadcast === 1, true);
    const t = await requoteOnce(async () => { twice++; const e = new Error('Too little received'); e.sent = false; throw e; }).catch((e) => e.message);
    check('and a second refusal stands — no third try', t === 'Too little received' && twice === 2, true);
    const p = await requoteOnce(async () => { plain++; throw new Error('a read failed'); }).catch((e) => e.message);
    check('an error that does not say whether anything was sent is never retried', p === 'a read failed' && plain === 1, true);
    // The sender marks the error: nothing sent when the wallet refuses, sent once a hash exists.
    const refuse = sender({ waitForTransactionReceipt: async () => ({ status: 'reverted' }), getGasPrice: async () => 100000000n }, { account: { address: '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A' }, writeContract: async () => { throw new Error('execution reverted: Too little received'); } }, []);
    const went = sender({ waitForTransactionReceipt: async () => ({ status: 'reverted' }), getGasPrice: async () => 100000000n }, { account: { address: '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A' }, writeContract: async () => '0x' + 'ab'.repeat(32) }, []);
    const e1 = await refuse('swap', { address: ADDR.V3_SWAP_ROUTER }).catch((e) => e), e2 = await went('swap', { address: ADDR.V3_SWAP_ROUTER }).catch((e) => e);
    check('the sender says which it was: refused in the estimate = not sent, reverted in a block = sent', e1.sent === false && e2.sent === true, true);
  }
  const calls = unwindCalls(7309536n, 72166992217730319120n, 1n, 2n, '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A', 1800000000n);
  check('three calls: decreaseLiquidity, collect, burn — in that order', calls.length === 3 && calls[0].startsWith('0x0c49ccbe') && calls[1].startsWith('0xfc6f7865') && calls[2].startsWith('0x42966c68') ? null : calls.map((c) => c.slice(0, 10)).join(','), false);
  check('the token id is in every call', calls.every((c) => c.includes(BigInt(7309536).toString(16).padStart(64, '0'))) ? null : 'a call lacks the token id', false);
  const t = ticksAround(-59407, 1, 10);
  check('a re-set range sits on the pool\'s grid around the tick', t.tickLower % 10 === 0 && t.tickUpper % 10 === 0 && t.tickLower < -59407 && t.tickUpper > -59407 ? null : `${t.tickLower}…${t.tickUpper}`, false);
  check('and is never wider than the width asked for', (t.tickUpper - t.tickLower) <= 2 * Math.log(1.01) / Math.log(1.0001) ? null : 'wider', false);

  console.log('split');
  // Below the range a position is all token0, above it all token1, inside it both.
  const lo = -59340, hi = -59250;
  const mid = Math.pow(1.0001, (lo + hi) / 4), below = Math.pow(1.0001, (lo - 100) / 2), above = Math.pow(1.0001, (hi + 100) / 2);
  const sMid = splitForRange(mid, lo, hi), sBelow = splitForRange(below, lo, hi), sAbove = splitForRange(above, lo, hi);
  check('inside the range holds both tokens', sMid.perL0 > 0 && sMid.perL1 > 0 ? null : 'one side is zero', false);
  check('below the range holds only token0', sBelow.perL0 > 0 && sBelow.perL1 === 0 ? null : 'token1 is not zero', false);
  check('above the range holds only token1', sAbove.perL1 > 0 && sAbove.perL0 === 0 ? null : 'token0 is not zero', false);
  // Ten times the capital is ten times the liquidity: the split is linear in L.
  check('the split is linear in liquidity', Math.abs(splitForRange(mid, lo, hi).perL0 - sMid.perL0) < 1e-18 ? null : 'not linear', false);

  console.log('what the range takes (the 2026-09-05 revert)');
  // Balances in the range's own ratio are taken whole; an excess on one side
  // is left, and the minimum follows what is taken, not what is held. The
  // failed run held 2.038 CAKE beside 0.0025 WBNB and asked for 90% of both.
  const L0 = 1e15, have0 = BigInt(Math.floor(L0 * sMid.perL0)), have1 = BigInt(Math.floor(L0 * sMid.perL1));
  const whole = amountsForRange(mid, lo, hi, have0, have1);
  check('balances in the ratio are taken whole', whole.amount0 <= have0 && whole.amount1 <= have1 && whole.amount0 > (have0 * 999n) / 1000n && whole.amount1 > (have1 * 999n) / 1000n ? null : 'amount0 ' + whole.amount0 + ' of ' + have0 + ', amount1 ' + whole.amount1 + ' of ' + have1, false);
  const excess = amountsForRange(mid, lo, hi, have0 * 8n, have1);
  check('an excess of token0 is left, token1 is the short side', excess.amount1 === whole.amount1 && excess.amount0 <= whole.amount0 + 1n ? null : 'amount0 ' + excess.amount0 + ' amount1 ' + excess.amount1, false);
  const mins = minsForRange(mid, lo, hi, have0 * 8n, have1, 0);   // no drift here: this pins the ratio rule alone
  check('the minimum for token0 follows what is taken, not the balance', mins.amount0Min < (have0 * 8n * 90n) / 100n && mins.amount0Min > (excess.amount0 * 96n) / 100n && mins.amount0Min <= excess.amount0 ? null : String(mins.amount0Min), false);
  check('below the range only token0 is taken, token1 not at all', amountsForRange(below, lo, hi, have0, have1).amount1 === 0n && amountsForRange(below, lo, hi, have0, have1).amount0 > 0n ? null : 'token1 taken', false);
  check('nothing held means nothing taken and a zero minimum', minsForRange(mid, lo, hi, 0n, have1).amount0Min === 0n && minsForRange(mid, lo, hi, 0n, have1).amount1Min === 0n ? null : 'not zero', false);

  console.log(`minimums with ${MINT_DRIFT_TICKS} ticks of drift (the 2026-09-05 12:50 revert)`);
  // The failed mint: ±1% (190 ticks), balances in the ratio at the tick, the
  // pool a few ticks away by the time the block came. With the drift in the
  // minimums a mint at any price inside the tolerance passes; at zero drift
  // the old behaviour is back, and a move of a handful of ticks fails it.
  const sqrtAt = (t) => Math.pow(1.0001, t / 2);
  const n1 = ticksAround(-58441, 1, 10);
  const s1 = sqrtAt(-58441), r0 = BigInt(Math.floor(1e15 * splitForRange(s1, n1.tickLower, n1.tickUpper).perL0)), r1 = BigInt(Math.floor(1e15 * splitForRange(s1, n1.tickLower, n1.tickUpper).perL1));
  const tol = minsForRange(s1, n1.tickLower, n1.tickUpper, r0, r1);
  const none = minsForRange(s1, n1.tickLower, n1.tickUpper, r0, r1, 0);
  const passes = (m, t) => { const a = amountsForRange(sqrtAt(t), n1.tickLower, n1.tickUpper, r0, r1); return a.amount0 >= m.amount0Min && a.amount1 >= m.amount1Min; };
  check('at the read price both minimums pass', passes(tol, -58441) ? null : 'fails at the read price', false);
  check(`${MINT_DRIFT_TICKS} ticks up still passes`, passes(tol, -58441 + MINT_DRIFT_TICKS) ? null : 'fails', false);
  check(`${MINT_DRIFT_TICKS} ticks down still passes`, passes(tol, -58441 - MINT_DRIFT_TICKS) ? null : 'fails', false);
  check(`${MINT_DRIFT_TICKS * 2} ticks up is outside the tolerance and fails`, passes(tol, -58441 + MINT_DRIFT_TICKS * 2) ? 'passes' : null, false);
  check('with zero drift a move of 6 ticks fails — the 12:50 revert', passes(none, -58441 + 6) ? 'passes' : null, false);
  check('the drift lowers the minimums, it never raises them', tol.amount0Min <= none.amount0Min && tol.amount1Min <= none.amount1Min && (tol.amount0Min < none.amount0Min || tol.amount1Min < none.amount1Min) ? null : 'not lower', false);

  console.log('the trade into the range\'s ratio (the 2026-09-14 leftover)');
  // A wallet that came out of its old range all in WBNB (the price rose
  // through the top) must buy exactly the other side a centred ±3% range
  // takes — no 99% headroom, no 2% over-buy — so that the mint takes both
  // sides whole. Leftover = the share of the value neither side of the mint
  // uses. The old rule (99% of L, 102% of the buy) left 1.6% on 2026-09-14.
  const t3 = ticksAround(-57235, 3, 10), sq3 = sqrtAt(-57235);
  const sp3 = splitForRange(sq3, t3.tickLower, t3.tickUpper);
  const pxW = sq3 ** 2;                       // token1 per token0; WBNB is token1 here (CAKE/BNB)
  const pW = sp3.perL1, pO = sp3.perL0, rB = 1 / pxW, rS = pxW;   // rB: other per WBNB, rS: WBNB per other
  const leftover = (W, C, tr) => {
    let w = W, c = C;
    if (tr.side === 'buy') { w -= Number(tr.amount); c += Number(tr.amount) * rB; }
    if (tr.side === 'sell') { c -= Number(tr.amount); w += Number(tr.amount) * rS; }
    const L = Math.min(w / pW, c / pO);
    const used = L * pW + L * pO * rS, value = w + c * rS;
    return (value - used) / value;
  };
  const oldRule = (W, C) => {
    const value = W + C * rS, Ln = (value * 0.99) / (pW + pO * rS), target = Ln * pO;
    return C > target ? { side: 'sell', amount: BigInt(Math.floor(C - target)) } : { side: 'buy', amount: BigInt(Math.floor((target - C) * rS * 1.02)) };
  };
  const Wall = 1.026e18;
  const tBuy = tradeToRatio({ wbnb: BigInt(Wall), other: 0n, perLWbnb: pW, perLOther: pO, otherPerWbnb: rB, wbnbPerOther: rS });
  is('all WBNB: it buys the other side', tBuy.side === 'buy' && tBuy.amount > 0n && tBuy.amount < BigInt(Wall));
  is('all WBNB: after the buy the mint takes everything (leftover < 0.01%)', leftover(Wall, 0, tBuy) < 1e-4);
  is('the old rule left about 1% even at a still price (1.6% on 2026-09-14 with the fee and the drift)', leftover(Wall, 0, oldRule(Wall, 0)) > 0.009);
  const Call = Wall / rS;
  const tSell = tradeToRatio({ wbnb: 0n, other: BigInt(Math.floor(Call)), perLWbnb: pW, perLOther: pO, otherPerWbnb: rB, wbnbPerOther: rS });
  is('all other side: it sells, and the mint takes everything', tSell.side === 'sell' && leftover(0, Call, tSell) < 1e-4);
  const Lx = 1e15, inRatio = tradeToRatio({ wbnb: BigInt(Math.floor(Lx * pW)), other: BigInt(Math.floor(Lx * pO)), perLWbnb: pW, perLOther: pO, otherPerWbnb: rB, wbnbPerOther: rS });
  is('a wallet already in the ratio trades nothing', inRatio.side === null || inRatio.amount < 1000n);
  const feeRate = 0.9995;   // a 0.05% pool: the quoter's rate carries the fee
  const buyFee = tradeToRatio({ wbnb: BigInt(Wall), other: 0n, perLWbnb: pW, perLOther: pO, otherPerWbnb: rB * feeRate, wbnbPerOther: rS * feeRate });
  is('with the pool fee in the rate it buys a little more WBNB-worth, still no leftover', buyFee.amount > tBuy.amount && (() => { let w = Wall - Number(buyFee.amount), c = Number(buyFee.amount) * rB * feeRate; const L = Math.min(w / pW, c / pO); return (w + c * rS - L * pW - L * pO * rS) / (w + c * rS) < 1e-4; })());
  const rangeAbove = splitForRange(sqrtAt(t3.tickUpper + 50), t3.tickLower, t3.tickUpper);   // price above the range: only token1 (WBNB) is held
  const edgeW = tradeToRatio({ wbnb: 0n, other: BigInt(Math.floor(Call)), perLWbnb: rangeAbove.perL1, perLOther: rangeAbove.perL0, otherPerWbnb: rB, wbnbPerOther: rS });
  is('above the range everything on the other side is sold', edgeW.side === 'sell' && edgeW.amount === BigInt(Math.floor(Call)));
  const rangeBelow = splitForRange(sqrtAt(t3.tickLower - 50), t3.tickLower, t3.tickUpper);
  const edgeC = tradeToRatio({ wbnb: BigInt(Wall), other: 0n, perLWbnb: rangeBelow.perL1, perLOther: rangeBelow.perL0, otherPerWbnb: rB, wbnbPerOther: rS });
  is('below the range all WBNB is spent on the other side', edgeC.side === 'buy' && edgeC.amount === BigInt(Wall));
  // A balance no double can hold: Number() of each of these rounds UP, and the
  // swap that asked for the rounded figure reverted for want of a few hundred wei.
  const odd = [31234567890123458700n, 9007199254740993n * 1001n, 1561000000000000123n + 2n ** 60n];
  is('"all of one side" never asks for more than the wallet holds, whatever the balance (sell)', odd.every((c) => { const t = tradeToRatio({ wbnb: 0n, other: c, perLWbnb: rangeAbove.perL1, perLOther: rangeAbove.perL0, otherPerWbnb: rB, wbnbPerOther: rS }); return t.side === 'sell' && t.amount <= c && c - t.amount < 10n ** 6n; }));
  is('… nor on the buying side', odd.every((w) => { const t = tradeToRatio({ wbnb: w, other: 0n, perLWbnb: rangeBelow.perL1, perLOther: rangeBelow.perL0, otherPerWbnb: rB, wbnbPerOther: rS }); return t.side === 'buy' && t.amount <= w && w - t.amount < 10n ** 6n; }));
  is('… and the fixture is one the old rule failed: the nearest double lies above at least one of these balances', odd.some((c) => BigInt(Number(c)) > c));
  is('no liquidity on either side: nothing to trade', tradeToRatio({ wbnb: BigInt(Wall), other: 0n, perLWbnb: 0, perLOther: 0, otherPerWbnb: rB, wbnbPerOther: rS }).side === null);
  is('the dust floor is a ten-thousandth of a BNB', TRADE_DUST_WBNB === 10n ** 14n);

  console.log('sender: a failed run still names what it sent');
  // Two transactions go through, the third reverts on the chain; the error
  // must carry all three (the reverted one paid gas too). A simulation that
  // refuses before sending carries only what went before it.
  await (async () => {
    const fakePub = { getGasPrice: async () => 100000000n, waitForTransactionReceipt: async ({ hash }) => ({ status: hash === '0x3' ? 'reverted' : 'success', gasUsed: 21000n, effectiveGasPrice: 100000000n }) };
    let nth = 0;
    const fakeWallet = { writeContract: async () => `0x${++nth}`, sendTransaction: async () => `0x${++nth}` };
    const txs = [];
    const send = sender(fakePub, fakeWallet, txs);
    let err = null;
    try { await send('one', {}); await send('two', {}); await send('three', {}); } catch (e) { err = e; }
    check('a reverted third transaction throws', err ? null : 'no error', false);
    check('the error carries the three transactions sent', err && Array.isArray(err.txs) && err.txs.length === 3 && err.txs === txs ? null : `carried ${err && err.txs ? err.txs.length : 'none'}`, false);
    check('the reverted transaction has its gas measured', err && err.txs && err.txs[2].gas_bnb > 0 ? null : 'no gas on the reverted tx', false);
    const txs2 = [];
    const refusing = { writeContract: async () => { throw new Error('simulation reverted'); } };
    let err2 = null;
    try { await sender(fakePub, refusing, txs2)('mint', {}); } catch (e) { err2 = e; }
    check('a simulation that refuses before sending carries an empty list, not none', err2 && Array.isArray(err2.txs) && err2.txs.length === 0 ? null : 'not carried', false);
    // The allowance check asks the sender whom it acts for. The collect of
    // 2026-09-14 04:23 forgot to say and asked for "undefined": the sender
    // now knows its wallet's owner on its own.
    const owned = sender(fakePub, { ...fakeWallet, account: { address: '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A' } }, []);
    check("a sender knows its wallet's owner without being told", owned.owner === '0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A', true);
    check('… and a wallet without an account leaves it unset, not a guess', sender(fakePub, fakeWallet, []).owner === undefined, true);
    // Until 2026-09-14 each execute step made its own transaction list and it
    // came back only on a throw out of `send`. A step that sent and then failed
    // on a READ reported nothing sent: the collect of that morning recorded an
    // empty list against a collect that had run on chain. The list belongs to
    // the caller now, so it survives whatever throws.
    const mine = [];
    await sender(fakePub, { writeContract: async () => '0xaa' }, mine)('collect', {});
    let readErr = null;
    try { await Promise.reject(new Error('a read failed after the send')); } catch (e) { readErr = e; }
    check('the caller keeps the transactions when the failure comes from a read', mine.length === 1 && mine[0].hash === '0xaa', true);
    check("… which the error itself never carried, so only the caller's list can say it", readErr.txs === undefined, true);
  })();

  console.log(`\n${total - bad}/${total} checks behave in both directions (floors: collect ${MIN_COLLECT_BNB}, sweep ${MIN_SWEEP_BNB}, increase ${MIN_INCREASE_BNB} BNB)`);
  process.exitCode = bad ? 1 : 0;
}

// --------------------------------------------------------------------------
// The live path
// --------------------------------------------------------------------------
const transport = () => process.env.BSC_RPC_URL
  ? http(process.env.BSC_RPC_URL)
  : fallback(RPCS.map((u) => http(u, { timeout: 15000 })));
const acct = (key) => privateKeyToAccount(key.startsWith('0x') ? key : `0x${key}`);
const f = (n, d = 6) => Number(n).toFixed(d);

async function main() {
  const pub = createPublicClient({ chain: bsc, transport: transport() });
  const log = (s) => console.log(s);
  let acted = 0;

  if (STEPS.includes('sweep')) {
    console.log('SWEEP — AI income -> BNB -> DeFi wallet');
    const feed = await readBnbUsd(pub);
    console.log(`  BNB ${f(feed.bnbUsd, 2)} $ (Chainlink, ${feed.feedAgeS} s old)`);
    for (const src of INCOME_SOURCES) {
      const key = process.env[src.keyEnv];
      if (!key) { console.log(`  ${src.name}: no ${src.keyEnv} in .env — skipped`); continue; }
      const a = acct(key);
      if (a.address.toLowerCase() !== src.wallet.toLowerCase()) { console.log(`  ${src.name}: ${src.keyEnv} does not open ${src.wallet} — skipped`); continue; }
      const plan = await planSweep(pub, src, feed);
      const s = plan.summary;
      console.log(`  ${src.name} ${src.wallet}: ${f(s.balance, 4)} ${src.symbol} (${src.earns}), worth ${f(s.bnb_equivalent)} BNB${s.implied_usd != null ? `, route pays $${s.implied_usd}` : ''}, its wallet holds ${f(s.wallet_bnb ?? s.gas_bnb)} BNB for gas`);
      if (plan.no) { console.log(`    nothing to do: ${plan.no}`); continue; }
      console.log(`    would sell ${f(s.sweeping, 4)} ${src.symbol}${s.capped ? ' (capped for this run)' : ''} for ~${f(s.bnb_equivalent)} BNB, paid straight to ${ADDR.LP_WALLET}`);
      if (!CONFIRM) continue;
      const wallet = createWalletClient({ account: a, chain: bsc, transport: transport() });
      const out = await executeSweep(pub, wallet, a, plan, log);
      console.log(`    sold ${out.sold} ${src.symbol}, the DeFi wallet received ${out.received_bnb} BNB`);
      acted += 1;
    }
  }

  const lpKey = process.env.LP_PRIVATE_KEY;
  if (!lpKey) {
    console.error('No LP_PRIVATE_KEY in .env. Create the wallet first: node scripts/create-lp-wallet.mjs');
    process.exitCode = 2;
    return;
  }
  const lp = acct(lpKey);
  const lpWallet = () => createWalletClient({ account: lp, chain: bsc, transport: transport() });

  // The wallet as the worker sees it: through the ladder record, healed in
  // hand the way the worker heals it (ladderHeal) — this script writes no KV.
  let ladder = null;
  try {
    const rec = await fetch(RECORD_URL, { signal: AbortSignal.timeout(20000) }).then((r) => r.json());
    const l = rec && rec.ladder && typeof rec.ladder === 'object' ? rec.ladder : null;
    ladder = l ? { main: l.main ?? null, reserve: l.reserve ?? null, since: l.since ?? null } : null;
    if (ladder) {
      const healed = await healLadder(pub, lp.address, ladder);
      if (healed) { console.log(`\nLADDER RECORD — ${healed.why} (read so here; the worker writes it on its next run)`); ladder.main = healed.main; if (healed.closed) ladder.reserve = null; if (healed.adopted) ladder.reserve = healed.reserve; }
    }
    if (ladder && ladder.reserve != null) {
      console.log(`\nLADDER RECORD — main range #${ladder.main}, reserve range #${ladder.reserve}: the two read as one position with a reserve attached`);
    }
  } catch (e) { console.log(`\nLADDER RECORD unreadable (${e.message}) — a wallet that holds a reserve range will read as two positions`); }

  if (STEPS.includes('collect')) {
    console.log(`\nCOLLECT — fees of the position held by ${lp.address} -> BNB -> kept as capital / $BOBAI held`);
    const plan = await planCollect(pub, lp.address, ladder);
    const s = plan.summary;
    if (plan.pos) {
      console.log(`  position #${s.position}  ticks ${s.ticks[0]} … ${s.ticks[1]}  ${s.in_range ? 'in range' : 'OUT OF RANGE'}  liquidity ${s.liquidity}`);
      console.log(`  owed      ${s.owed.wbnb} WBNB and ${s.owed.other} of ${s.owed.other_token}`);
      if (s.leftovers) console.log(`  leftovers ${s.leftovers.wbnb} WBNB and ${s.leftovers.other} of the other token, from an interrupted run`);
      console.log(`  worth     ${f(s.owed.bnb_equivalent)} BNB together${s.quote_off_pct != null ? `, quote ${s.quote_off_pct}% off the pool's price${s.sells_via ? ` (sells via ${s.sells_via})` : ''}` : ''}`);
    }
    console.log(`  wallet    ${f(s.wallet_bnb ?? s.gas_bnb)} BNB (reserve kept: ${GAS_RESERVE_BNB})`);
    if (plan.no) console.log(`  nothing to do: ${plan.no}`);
    else {
      console.log(`  would collect, sell the other side, unwrap, keep ${KEEP}% of what this run produced as capital and buy $BOBAI with the rest, held in this wallet`);
      if (CONFIRM) {
        const out = await executeCollect(pub, lpWallet(), lp, plan, log, { keptPct: KEEP });
        console.log(`  produced ${out.produced_bnb || '0'} BNB: kept ${out.kept_bnb} BNB as capital, ${out.bobai_bnb} BNB bought ${out.bobai_units || '0'} BOBAI held in the wallet${out.why ? ` — ${out.why}` : ''}`);
        acted += 1;
      }
    }
  }

  if (STEPS.includes('rebalance')) {
    console.log('\nREBALANCE — a range the price has left is re-set around today\'s price');
    // The window record as the cron built it, with the verdict computed by
    // the same function the worker uses — one record, one rule.
    let record = null, pool = null;
    try {
      const w = await fetch(WINDOWS_URL, { signal: AbortSignal.timeout(20000) }).then((r) => r.json());
      record = w.verdict || null;
      pool = w.pool || null;
      if (record) console.log(`  record: ${record.windows} windows, ${record.hours_of_prices} h of prices, earnings pick ${record.earnings_pick ? `±${record.earnings_pick.width}% ($${record.earnings_pick.earnings.net_usd_per_day}/day on $50)` : 'none yet'}, day-pick ${record.day_pick ? `±${record.day_pick.width}%` : 'none yet'}${w.last_error ? `, last cron error ${w.last_error.at.slice(0, 16)}: ${w.last_error.error}` : ''}`);
    } catch (e) { console.log(`  record unreadable (${e.message}) — only a --width named by hand can re-set today`); }
    console.log(`  mode: ${CENTRED ? 'centred (around the price, one trade back to the mix)' : 'one-sided (beside the price, no trade)'} — ${MODE_BASIS}; width ${WIDTH != null ? `±${WIDTH}% — ${argOf('--width') != null ? 'named by hand' : 'worker-lp/wrangler.toml'}` : "the record's pick"}`);
    const plan = await planRebalance(pub, lp.address, { record, widthOverride: WIDTH, pool, keptPct: KEEP, ladder, centred: CENTRED });
    const s = plan.summary;
    if (plan.resume) console.log(`  no position — the wallet holds ${s.held?.other} of the other side and ${s.held?.wbnb} WBNB (worth ${f(s.value_bnb)} BNB), tick now ${s.tick}: a re-set that stopped before its mint`);
    else if (plan.pos) console.log(`  position #${s.position} ticks ${s.ticks[0]} … ${s.ticks[1]}, tick now ${s.tick}, ${s.in_range ? 'in range' : 'OUT OF RANGE'}, worth ${f(s.value_bnb)} BNB${s.reserve ? `; reserve #${s.reserve.position} ticks ${s.reserve.ticks[0]} … ${s.reserve.ticks[1]}, worth ${f(s.reserve.value_bnb)} BNB` : ''}`);
    if (plan.no) console.log(`  nothing to do: ${plan.no}`);
    else {
      console.log(`  width ±${s.width_pct}% (${s.width_basis}) -> new ticks ${s.new_ticks[0]} … ${s.new_ticks[1]}`);
      console.log(plan.resume ? `  would ${s.trade}, and mint the range from what the wallet then holds` : `  would withdraw and burn #${s.position}, ${s.trade}, and mint the new range from what the wallet then holds`);
      if (!plan.resume) console.log(`  the old range owes ${f(s.fees_owed_bnb)} BNB of fees: ${s.fees_to_bobai_bnb > 0 ? `${f(s.fees_to_bobai_bnb)} BNB would buy BOBAI (held in the wallet) before the mint, the rest into the new capital` : 'all of it would be minted into the new capital'} (kept share ${s.fees_kept_pct ?? KEEP}%)`);
      if (CONFIRM) {
        const out = await executeRebalance(pub, lpWallet(), lp, plan, log, { keptPct: KEEP });
        console.log(`  new position #${out.new_position} at ${out.new_ticks[0]} … ${out.new_ticks[1]}, liquidity ${out.liquidity_after}`);
        if (ladder && ladder.reserve != null) { ladder.main = out.new_position; console.log('  the ladder record on KV still names the old main range; the worker heals it on its next run (ladderHeal)'); }
        if (out.fees_folded_bnb != null) console.log(`  old range's fees ${f(out.fees_folded_bnb)} BNB: ${out.bobai_bnb > 0 ? `${f(out.bobai_bnb)} BNB bought ${out.bobai_units} BOBAI, held in ${out.bobai_held_in}` : out.fees_forward_why}`);
        acted += 1;
      }
    }
  }

  if (STEPS.includes('relocate')) {
    console.log('\nRELOCATE — the whole position -> another pool of the universe');
    if (!TO) console.log('  name the pool with --to 0x… (the pool record at https://agent.brainonbnb.com/lp/pools says which one is worth it)');
    const plan = await planRelocate(pub, lp.address, { toPool: TO, widthOverride: WIDTH, keptPct: KEEP });
    const s = plan.summary;
    if (plan.pos) console.log(`  position #${s.position} in ${s.from_pool}, ticks ${s.from_ticks[0]} … ${s.from_ticks[1]}, ${s.in_range ? 'in range' : 'OUT OF RANGE'}, worth ${f(s.value_bnb)} BNB`);
    if (plan.to) console.log(`  to ${s.to_pool} (fee ${s.to_fee_pct}%), tick there ${s.to_tick}`);
    if (plan.no) console.log(`  nothing to do: ${plan.no}`);
    else {
      console.log(`  width ±${s.width_pct}% (${s.width_basis}) -> new ticks ${s.new_ticks[0]} … ${s.new_ticks[1]}`);
      console.log(`  would withdraw and burn #${s.position}, ${(s.trades || ['trade nothing']).join(', ')}, and mint the range in the new pool from what the wallet then holds`);
      console.log(`  the old range owes ${f(s.fees_owed_bnb)} BNB of fees: ${s.fees_to_bobai_bnb > 0 ? `${f(s.fees_to_bobai_bnb)} BNB would buy BOBAI (held in the wallet) before the mint, the rest into the new capital` : 'all of it would be minted into the new capital'} (kept share ${s.fees_kept_pct ?? KEEP}%)`);
      if (CONFIRM) {
        const out = await executeRelocate(pub, lpWallet(), lp, plan, log, { keptPct: KEEP });
        console.log(`  new position #${out.new_position} in ${out.new_pool} at ${out.new_ticks[0]} … ${out.new_ticks[1]}, liquidity ${out.liquidity_after}; gas ${f(out.gas_bnb)} BNB, swap fees ${f(out.swap_fee_bnb)} BNB`);
        console.log(`  old range's fees ${f(out.fees_folded_bnb)} BNB: ${out.bobai_bnb > 0 ? `${f(out.bobai_bnb)} BNB bought ${out.bobai_units} BOBAI, held in ${out.bobai_held_in}` : out.fees_forward_why}`);
        acted += 1;
      }
    }
  }

  if (STEPS.includes('ladder')) {
    console.log('\nLADDER — BNB beside a main range that is all of the other side -> a reserve range below the price');
    if (CENTRED) console.log(`  re-sets are centred (${MODE_BASIS}), so the worker's ladder is shut (ladderActive) — what follows is the plan only`);
    let record = null;
    try { record = (await fetch(WINDOWS_URL, { signal: AbortSignal.timeout(20000) }).then((r) => r.json())).verdict || null; } catch { record = null; }
    const plan = await planLadder(pub, lp.address, { record, ladder });
    const s = plan.summary;
    if (s.position) console.log(`  main #${s.position} ${s.main_ticks ? `ticks ${s.main_ticks[0]} … ${s.main_ticks[1]}` : ''} holds ${s.main_side === 'both' ? 'both sides (in range)' : s.main_side === 'wbnb' ? 'only WBNB' : 'only the other side'}${s.reserve ? `; reserve #${s.reserve.position} ticks ${s.reserve.ticks[0]} … ${s.reserve.ticks[1]}, ${f(s.reserve.value_bnb)} BNB${s.reserve.left ? ', left by the price' : ''}` : '; no reserve'}; ${f(s.spendable_bnb)} BNB waits`);
    console.log(plan.act ? `  the worker would: ${plan.act} — ${plan.why}${plan.no ? ` — ${plan.no}` : ''}` : `  nothing to do: ${plan.why}${plan.no ? ` — ${plan.no}` : ''}`);
    // Planned here, run by the worker alone: a reserve minted or re-set by
    // hand would be a position the KV record does not name, and the worker
    // would refuse every step until a person wrote the record.
    if (plan.act && CONFIRM) console.log('  not sent from here: the ladder is the worker\'s step, because it must write the ladder record with it');
  }

  if (STEPS.includes('increase')) {
    console.log('\nINCREASE — BNB above the reserve -> the same position');
    const plan = await planIncrease(pub, lp.address, null, ladder);
    const s = plan.summary;
    console.log(`  wallet holds ${f(s.wallet_bnb)} BNB, ${f(s.spendable_bnb)} above the reserve and gas budget${s.tick != null ? `, tick ${s.tick} ${s.in_range ? 'in range' : 'OUT OF RANGE'}` : ''}`);
    if (plan.no) console.log(`  nothing to do: ${plan.no}`);
    else {
      if (s.capital) console.log(`  capital beside the position: ${f(s.capital.bnb_above_reserve)} BNB above the reserve, ${f(s.capital.wbnb_held)} WBNB held, ${s.capital.other_held} of the other side held (~${f(s.capital.other_held_in_bnb)} BNB)`);
      console.log(`  would ${plan.nativeRaw > 0n ? `wrap ${f(Number(plan.nativeRaw) / 1e18)} BNB, ` : ''}${s.would_add.buying_other ? `buy ${s.would_add.buying_other} of ${s.would_add.other_token} for ~${s.would_add.buying_other_costs_bnb} BNB` : s.would_add.selling_other ? `sell ${s.would_add.selling_other} of ${s.would_add.other_token} for WBNB` : 'trade nothing'}, and add ${s.would_add.wbnb} WBNB + ${s.would_add.other} of the other side to #${plan.tokenId}`);
      if (CONFIRM) {
        const out = await executeIncrease(pub, lpWallet(), lp, plan, log);
        console.log(`  added ${out.other_used} of the other token and ${out.wbnb_used} WBNB; liquidity now ${out.liquidity_after}`);
        acted += 1;
      }
    }
  }

  if (!CONFIRM) console.log('\nPLAN ONLY — nothing was sent. Add --confirm to send it.');
  else console.log(`\nDone: ${acted} step(s) acted.`);
}

// NO process.exit HERE. Calling it immediately after a viem HTTP read trips a
// libuv assertion on Windows and the process ends with code 127 after a run
// that did what it was asked. Every path returns, failures set
// process.exitCode, and the process closes its own sockets.
if (!SELF && process.exitCode !== 2) await main().catch((e) => { console.error(`\nFailed: ${e.shortMessage || e.message}`); process.exitCode = 1; });
