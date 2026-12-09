#!/usr/bin/env node
// THE TOKEN CHECK THROUGH THE ESCROW (2026-12-09). Offline:
//   - the lever selectors (pause, blacklist, fee setters) are the 4-byte selectors of the signatures beside them
//   - leversIn finds a selector only as a PUSH4 operand in the bytecode
//   - a token brief on the DeFi agent's endpoint asks for token_check; a position brief, another agent or no address do not
//   - token_check needs an address, costs what the escrow costs, and its delivery answers every question of the brief
//   node scripts/token-check-regressions.mjs
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import { toFunctionSelector } from 'viem';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const SC = await imp('dashboard/scanner-chain.js');
ok('LEVER_SELS and leversIn are exported', !!SC.LEVER_SELS && typeof SC.leversIn === 'function');
const all = Object.values(SC.LEVER_SELS || {}).flat();
const wrong = all.filter(([s, sig]) => toFunctionSelector(sig).slice(2) !== s);
ok(`all ${all.length} lever selectors match their signatures`, all.length > 20 && !wrong.length, wrong.map((w) => w[1]).join(', '));
if (SC.leversIn) {
  const code = '0x6080' + '63f9f92be4' + '1461' + '638456cb59' + '00';   // blacklist(address) and pause() as PUSH4 operands
  const lv = SC.leversIn(code, null);
  ok('blacklist and pause found, no fee setter', lv.blacklist.includes('blacklist(address)') && lv.pause.includes('pause()') && lv.fee.length === 0, JSON.stringify(lv));
  ok('a selector outside a PUSH4 is not counted', SC.leversIn('0x6080f9f92be4', null).blacklist.length === 0);
  ok('the implementation code is searched too', SC.leversIn('0x6080', '0x63' + '69fe0e2d').fee.includes('setFee(uint256)'));
}

const S = await imp('worker-agent/sell.js');
ok('TOKEN_CHECK, tokenCheckAsked and tokenCheck are exported', !!S.TOKEN_CHECK && typeof S.tokenCheckAsked === 'function' && typeof S.tokenCheck === 'function');
const T = S.tokenCheckAsked || (() => false);
const BABY = '0xc748673057861a797275CD8A068AbB95A902e8de';
const brief = `Before I trade BabyDoge on BNB Chain, look at its contract ${BABY}: can the owner mint, blacklist wallets, raise fees or pause trading, can the contract be upgraded, what are the buy and sell taxes, and is the liquidity burned?`;
ok("Pokter's BabyDoge brief on /defi-agent asks for the token check", T('defi-agent', brief));
ok('a honeypot and tax check with an address', T('defi-agent', `Run a token safety check on ${BABY}, honeypot and tax`));
ok('the same brief on another agent is not taken here', !T('grid-trader', brief));
ok('no address, no token check', !T('defi-agent', 'Is FET safe to buy on BNB Chain?'));
ok('a position brief stays the position plan', !T('defi-agent', `plan my PancakeSwap V3 position 7637521 in range, is it safe ${BABY}`));
if (S.TOKEN_CHECK) {
  ok('it costs what the escrow costs now (0.05)', S.TOKEN_CHECK.price === String(S.escrowWei()) && S.TOKEN_CHECK.price === '50000000000000000');
  ok('it is not one of the six answers sold per answer', !S.SERVICES.token_check);
  ok('it needs an address', !!S.missingInput('token_check', {}) && S.missingInput('token_check', { address: BABY }) === null);
}
if (S.tokenCheck) {
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    if (!String(u).includes('/api/preflight')) throw new Error('offline');
    return new Response(JSON.stringify({ token: { address: BABY.toLowerCase(), symbol: 'BabyDoge' }, block: 138363550, measured_at: '2026-12-09T15:00:00Z', size_usd: 100, gate: 'weigh', stop: [], caution: [{ code: 'holders_concentrated' }],
      tax: { buy_pct: 0, sell_pct: 0, source: 'measured from executed trades on-chain' }, lp_burned_pct: 99.9,
      control: { owner: { address: '0x0000000000000000000000000000000000000000', kind: 'renounced' }, proxy: null, mint_selector: false, levers: { pause: [], blacklist: ['blacklist(address)'], fee: [] } },
      cannot_see: ['An owner who has not acted yet'] }), { status: 200 });
  };
  const r = await S.tokenCheck(BABY, 100);
  globalThis.fetch = real;
  const a = r.answers || {};
  ok('every question of the brief has an answer', ['owner', 'can_the_owner_mint', 'can_the_owner_pause_trading', 'can_the_owner_blacklist_wallets', 'can_the_owner_change_fees', 'upgradeable', 'buy_and_sell_tax', 'liquidity_burned'].every((k) => typeof a[k] === 'string' && a[k].length > 5), JSON.stringify(a).slice(0, 200));
  ok('renounced ownership is said', /given up/.test(a.owner));
  ok('a blacklist function is reported with its name', /blacklist\(address\)/.test(a.can_the_owner_blacklist_wallets));
  ok('the block and the verdict travel with it', r.block === 138363550 && r.verdict === 'weigh');
  ok('it never says "safe" as a verdict', !/"verdict":"safe"/i.test(JSON.stringify(r)));
}
console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
