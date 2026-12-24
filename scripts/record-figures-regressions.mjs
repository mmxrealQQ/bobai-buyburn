// THREE FIGURES OF THE DEFI AGENT'S PUBLIC RECORD (A-Z 24.12.2026), each said what the code did not do:
// 1. the expected net a day stood for the record's own pick (±10%) beside a width named by hand (±20%): −0.0585 shown,
//    −0.0135 in the ±20 row, the shortfall four times too large;
// 2. "fees_to_bobai_bnb" carried the whole share a re-set pays out (the operator's third with the $BOBAI third), and
//    the collect called 66.66 % "buyback_pct";
// 3. the tax bot's two copies still said the agent "sends half of the fees it earns back here to be burned" (ended 9 Sep).
// (/buys "waiting" from the last daily run is pinned in stats-detail-regressions.mjs, beside the record's other pins.)
// Run: node scripts/record-figures-regressions.mjs
import { readFileSync } from 'node:fs';
import { expectedNet, shareParts } from '../shared/lp-agent.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 1
const record = { rows: [{ width: 10, earnings: { net_usd_per_day: -0.0585 } }, { width: 20, extrapolated: true, earnings: { net_usd_per_day: -0.0135 } }, { width: 'full', earnings: null }] };
const pick = { width: 10, earnings: { net_usd_per_day: -0.0585 } };
{ const e = expectedNet(record, pick, 20, true);
  ok('width named by hand: the figure is the row of THAT width (−0.0135, not the pick\'s −0.0585)', e.expected_net_usd_per_day === -0.0135, JSON.stringify(e));
  ok('… said as read off, not replayed, when the row is', /not replayed itself/.test(e.expected_net_basis || ''));
  ok('… and the record\'s own pick stands apart with its own figure', e.record_pick?.width_pct === 10 && e.record_pick.expected_net_usd_per_day === -0.0585); }
{ const e = expectedNet(record, pick, 10, false);
  ok('width from the record: the pick\'s figure, as before, and nothing beside it', e.expected_net_usd_per_day === -0.0585 && !('record_pick' in e) && !('expected_net_basis' in e)); }
ok('a hand-named width equal to the pick: its figure, no second one', (() => { const e = expectedNet(record, pick, 10, true); return e.expected_net_usd_per_day === -0.0585 && !('record_pick' in e); })());
ok('a hand-named width the record has no row for: no figure, never the pick\'s', expectedNet(record, pick, 25, true).expected_net_usd_per_day === null);
ok('no record, no pick: null, no throw', expectedNet(null, null, 20, true).expected_net_usd_per_day === null && expectedNet(null, null, null, false).expected_net_usd_per_day === null);

// 2
{ const p = shareParts({ forward: 648000000000000n, pct: 33.34 });   // 0.000648 BNB shared out (the live figure of 24.12.)
  ok('a re-set\'s share in its parts: whole, the operator\'s half of it, the $BOBAI half', p.fees_shared_out_bnb === 0.000648 && p.fees_to_operator_bnb === 0.000324 && p.fees_to_bobai_bnb === 0.000324, JSON.stringify(p));
  ok('"to $BOBAI" is no longer the whole share', p.fees_to_bobai_bnb < p.fees_shared_out_bnb);
  const odd = shareParts({ forward: 3n });
  ok('an odd wei goes to the $BOBAI part, as the send does (operator = half rounded down)', odd.fees_to_operator_bnb === 0 && shareParts({ forward: 3n * 10n ** 12n + 1n }).fees_shared_out_bnb === 0.000003);
  ok('no share: all three are 0', JSON.stringify(shareParts(null)) === '{"fees_shared_out_bnb":0,"fees_to_operator_bnb":0,"fees_to_bobai_bnb":0}'); }
{ const src = read('shared/lp-agent.js');
  ok('both plans write the parts, and the old single line is gone', (src.match(/\.\.\.shareParts\(share\),/g) || []).length === 2 && !/fees_to_bobai_bnb: share \? Number/.test(src));
  ok('the parts match how the share is sent (operator = half, $BOBAI = the rest)', /const toOperator = shareWei \/ 2n, toBobai = shareWei - toOperator;/.test(src));
  const lp = read('worker-lp/index.js');
  ok('the collect names its split by parts, no "buyback_pct"', /shared_out_pct: out, bobai_pct: Number\(\(out \/ 2\)\.toFixed\(2\)\), operator_pct: Number\(\(out \/ 2\)\.toFixed\(2\)\)/.test(lp) && !/buyback_pct:/.test(lp)); }   // the name still stands in the comment that tells why it went

// 3
for (const f of ['worker/index.js', 'buyback-bot.js']) {
  const s = read(f);
  ok(`${f}: the comment no longer says fees come back to be burned`, !/back here to be burned/.test(s) && /Nothing of its fees comes\s*\n\/\/ back here: since 2026-10-14 they are split in thirds/.test(s));
}
ok('the two copies of the tax bot say the same about that wallet', read('worker/index.js').match(/\/\/ The liquidity agent's wallet[\s\S]*?const LP_AGENT_WALLET[^\n]*/)[0] === read('buyback-bot.js').match(/\/\/ The liquidity agent's wallet[\s\S]*?const LP_AGENT_WALLET[^\n]*/)[0]);

// /buys text
ok('/buys and llms.txt name all three coins that are swept', /Half of each USD1, USDC or \$U payment/.test(read('worker-agent/index.js')) && /half of each USD1, USDC or \$U payment/.test(read('dashboard/llms.txt')));

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
