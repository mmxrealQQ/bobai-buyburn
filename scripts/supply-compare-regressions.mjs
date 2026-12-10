#!/usr/bin/env node
// THREE LENDERS IN ONE ANSWER (2026-12-10, Pokter e76b60fa). The yield agent must read a brief that asks for the supply
// APY on Venus, Aave v3 and Lista as that comparison, and deliver every rate with base and reward apart, utilisation,
// source and the block it was read at. Without --live only the reading is checked; --live runs the delivery on mainnet.
//   node scripts/supply-compare-regressions.mjs [--live]
import { understand } from '../worker-agent/understand.js';
import { SERVICES, doWork } from '../worker-agent/sell.js';

let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const BRIEF = "Compare today's USDT supply rates on Venus, Aave and Lista on BNB Chain. Give the USDT supply APY on Venus Core Pool, Aave v3 on BNB Chain and Lista Lending, each with its source and the time it was read. Show the base rate and any reward rate separately, and each market's utilisation.";
const y = SERVICES.yield_plan;
ok(understand(y, BRIEF).compare === 'USDT', 'the Pokter brief is read as a USDT comparison across lenders');
ok(understand(y, 'Compare USDC supply APY on Venus and Aave').compare === 'USDC', 'the asset named is the one compared');
ok(!understand(y, 'My 250 USDT is earning 2%. Over 90 days, is there a Venus Core market that beats it by at least 0.5 points?').compare, 'a Venus-only yield question is not turned into a comparison');
ok(!understand(SERVICES.health_factor, BRIEF).compare, 'only the yield agent compares lenders');

if (process.argv.includes('--live')) {
  const r = await doWork('yield_plan', { ...understand(y, BRIEF) });
  const rows = r.comparison?.protocols || [];
  ok(['Venus Core Pool', 'Aave v3', 'Lista Lending'].every((p) => rows.some((x) => x.protocol === p && !x.error)), `all three lenders read (${rows.map((x) => x.protocol + (x.error ? ' ERR ' + x.error : '')).join('; ')})`);
  for (const x of rows) {
    ok(Number.isFinite(x.base_apy_pct) && x.base_apy_pct >= 0 && x.base_apy_pct < 50, `${x.protocol}: base APY ${x.base_apy_pct}%`);
    ok(x.reward_apy_pct === null || (Number.isFinite(x.reward_apy_pct) && x.reward_apy_pct >= 0), `${x.protocol}: reward stated apart (${x.reward_apy_pct})`);
    ok(Number.isFinite(x.utilisation_pct) && x.utilisation_pct >= 0 && x.utilisation_pct <= 100, `${x.protocol}: utilisation ${x.utilisation_pct}%`);
    ok(/BNB Chain/.test(x.source || '') && x.read_at_block > 0 && x.read_at, `${x.protocol}: source, block ${x.read_at_block} and time`);
  }
  const lista = rows.find((x) => x.protocol === 'Lista Lending');
  ok(lista?.vaults?.length > 0 && lista.vaults.every((v) => v.error || /chain|Lista API/.test(v.base_from || '')), 'each Lista vault says where its base rate comes from');
  ok(r.plan?.ranked?.length > 0, 'the Venus ranking stays beside it as evidence');
  ok(typeof r.answer === 'string' && /Venus Core Pool/.test(r.answer) && /Aave v3/.test(r.answer) && /Lista Lending/.test(r.answer), 'the answer sentence names all three');
  console.log('\n' + r.answer);
}
console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
