// thanks-agent-id-regressions.mjs (2026-11-28): the first-call thank-you note (shared/thanks.js) names the Agent ID tier,
// and its numbers are the tier's real allowance (worker-agent/holder-pass.js). Offline. node scripts/thanks-agent-id-regressions.mjs
import { THANKS, withThanks } from '../shared/thanks.js';
import { AGENT_ID_PASS } from '../worker-agent/holder-pass.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

const a = THANKS.agent_id;
ok('note names the Agent ID tier', !!a && /Agent ID/.test(a.for) && /Agent ID Book/.test(a.what));
const al = AGENT_ID_PASS.allowance;
ok('answers = allowance', new RegExp(`\\b${al.answer} paid answers`).test(a?.what || ''));
ok('watch = allowance', new RegExp(`\\b${al.watch} pool watch\\b`).test(a?.what || ''));
ok('scan pass = allowance', new RegExp(`\\b${al.scanpass} pool scan day pass`).test(a?.what || ''));
ok('start is the onboarding plan', a?.start === 'https://agent.brainonbnb.com/agent-id/onboard?wallet=<address>');
ok('no promise of yield or rewards', !/(earn|reward|yield|passive|profit)/i.test(JSON.stringify(a || {})));
ok('withThanks carries it', withThanks({ x: 1 })._thanks.agent_id === a);
ok('a bare number stays bare', withThanks(5) === 5);

console.log(`thanks-agent-id-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
