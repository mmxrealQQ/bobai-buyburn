// agent-id-onboard-regressions.mjs (2026-11-28): pins for GET /agent-id/onboard (worker-agent/agent-id.js). 2 strangers
// built the sign transaction, 0 sent it; 1 in 4 new Agent ID wallets lack the gas. The plan now reads the wallet's BNB,
// says the one next step (stage + next), blocks step 2 without gas, and tags the response for the funnel counter.
// Fake chain, no network. node scripts/agent-id-onboard-regressions.mjs
import { handleAgentId, ONBOARD_SCRIPT, GAS_NEEDED_WEI, onboardStage } from '../worker-agent/agent-id.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

const W = '0x' + 'c1'.repeat(20);
const word = (n) => '0x' + BigInt(n).toString(16).padStart(64, '0');
function fakeChain({ holds = true, place = 0, wei = 10n ** 15n, balanceFails = false }) {
  globalThis.fetch = async (_u, init) => {
    const b = JSON.parse(init.body);
    let result;
    if (b.method === 'eth_getBalance') { if (balanceFails) throw new Error('down'); result = '0x' + wei.toString(16); }
    else if (b.method === 'eth_call') {
      const sel = b.params[0].data.slice(0, 10);
      if (sel === '0x58bb388a') result = word(place) + '0'.repeat(64 * 3) + '0'.repeat(64); // entryOf: place, ..., empty note
      else if (b.params[0].to.toLowerCase() === '0x60b9262456de011f7d15a54cdd8c48baaa8b022f') result = word(holds ? 1 : 0);
      else result = word(0);
    }
    return { json: async () => ({ jsonrpc: '2.0', id: 1, result }) };
  };
}
const env = { AGENT: { get: async () => null, put: async () => {} } };
async function plan(opts) {
  fakeChain(opts);
  const u = new URL(`https://agent.brainonbnb.com/agent-id/onboard?wallet=${W}`);
  const r = await handleAgentId(new Request(u), env, '/agent-id/onboard', u);
  return { body: await r.json(), stage: r.headers.get('x-aid-stage') };
}

{
  const { body, stage } = await plan({ wei: 0n });
  ok('no gas: stage no-gas', body.stage === 'no-gas' && stage === 'no-gas');
  ok('no gas: step 2 blocked, says how much', /0\.0001 BNB/.test(body.steps[1].blocked || '') && body.steps[1].gas?.enough === false);
  ok('no gas: next names the wallet', (body.next || '').includes(W));
  ok('no gas: wallet balance shown', body.gas?.wallet_bnb === 0);
}
{
  const { body, stage } = await plan({ wei: GAS_NEEDED_WEI });
  ok('exactly enough: ready', body.stage === 'ready' && stage === 'ready' && !body.steps[1].blocked && body.steps[1].tx?.data);
  ok('ready: gas enough true', body.steps[1].gas?.enough === true);
}
{
  const { body } = await plan({ wei: GAS_NEEDED_WEI - 1n });
  ok('one wei short: no-gas', body.stage === 'no-gas');
}
{
  const { body, stage } = await plan({ holds: false, wei: 0n });
  ok('no Agent ID wins over no gas', body.stage === 'no-agent-id' && stage === 'no-agent-id' && /Binance App/.test(body.next));
}
{
  const { body, stage } = await plan({ place: 7, wei: 0n });
  ok('signed: stage signed even without gas', body.stage === 'signed' && stage === 'signed' && body.steps[1].place === 7 && !body.steps[1].blocked);
}
{
  const { body } = await plan({ balanceFails: true });
  ok('balance unreadable: not blocked, ready, enough null', body.stage === 'ready' && body.gas.enough === null && !body.steps[1].blocked);
}
{
  const { body } = await plan({ wei: 92791371171584n }); // 0x92c7… on 28.11.: enough for a real sign, refused by the first line
  ok('0.0000928 BNB is enough (real sign ~0.00005)', body.stage === 'ready');
}
ok('line no higher than 0.00008 BNB', GAS_NEEDED_WEI <= 80000000000000n);
ok('stage fn: order', onboardStage({ holds: true, place: 0, wei: null }) === 'ready');
ok('script stops on no-gas before the preview', ONBOARD_SCRIPT.indexOf("plan.stage === 'no-gas'") > 0 && ONBOARD_SCRIPT.indexOf("plan.stage === 'no-gas'") < ONBOARD_SCRIPT.indexOf('contract-call'));
// the script must still be valid JavaScript
try { new Function('return async () => {' + ONBOARD_SCRIPT.replace(/^import .*$/m, '') + '}'); ok('script parses', true); } catch (e) { ok('script parses: ' + e.message, false); }

console.log(`agent-id-onboard-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
