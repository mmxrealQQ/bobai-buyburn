// NO HIRE, NO RESERVE (A-Z 24.12.2026). The provider wallet 0x7380 is an income wallet (ERC-8183 escrow releases) and the
// wallet the DeFi agent's daily hire of Bound pays from. Since 11.11. the sweep left 4 $U there for that hire; the hire
// has been paused since 2 Dec, and the reserve went on holding the wallet's income back from its split. The reserve
// (shared/lp-agent.js PROVIDER_HIRE_KEEP) and the hire (worker-agent/agent-hires.js HIRES, by 363709) must say the same:
// paused = 0, running = 4. This turns red when one is changed without the other.
// Run: node scripts/provider-keep-regressions.mjs
import { INCOME_SOURCES, PROVIDER_HIRE_KEEP, PROVIDER_HIRE_KEEP_WHEN_ON } from '../shared/lp-agent.js';
import { sweepable, refuseSweep } from '../shared/lp-guards.js';
import { HIRES } from '../worker-agent/agent-hires.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

// what the reserve must be for a list of hires: the DeFi agent's hires are the ones this wallet pays
const keepFor = (hires) => (hires.some((h) => h.by === 363709 && !h.paused) ? PROVIDER_HIRE_KEEP_WHEN_ON : 0);
ok('rule: every hire of the DeFi agent paused -> nothing is kept', keepFor([{ by: 363709, paused: 'x' }, { by: 302257 }]) === 0);
ok('rule: one hire of the DeFi agent running -> 4 $U are kept', keepFor([{ by: 363709 }, { by: 302257, paused: 'x' }]) === 4);
ok('rule: another agent\'s hire does not pay from this wallet', keepFor([{ by: 302257 }, { by: 304493 }]) === 0);

const provider = INCOME_SOURCES.find((s) => s.key === 'provider');
const mine = HIRES.filter((h) => h.by === 363709);
ok('the provider source and the DeFi agent\'s hire are both there', !!provider && provider.wallet === '0x73809F69916FcF7Ddc5BB1315fBdf96A569a5963' && mine.length >= 1, `${mine.length} hire(s)`);
ok(`the reserve matches the hire as it stands (${mine.every((h) => h.paused) ? 'paused' : 'running'} -> ${keepFor(HIRES)} $U)`, PROVIDER_HIRE_KEEP === keepFor(HIRES) && provider.keep === PROVIDER_HIRE_KEEP, `PROVIDER_HIRE_KEEP ${PROVIDER_HIRE_KEEP}, the source keeps ${provider?.keep}`);
ok('no other income source keeps anything', INCOME_SOURCES.filter((s) => s.key !== 'provider').every((s) => !s.keep));

// what it means for the 0.44 $U that waited on 24.12. (floor that day about 0.001085 BNB at 460.89 $/BNB and 0.05 gwei)
const e18 = 10n ** 18n, bal = 44n * e18 / 100n, cap = 50n * e18;
ok('with 4 $U kept, 0.44 $U never moves', sweepable(bal, 4n * e18, cap) === 0n);
ok('with nothing kept, the whole 0.44 $U is what a sweep looks at', sweepable(bal, 0n, cap) === bal);
const state = (units) => ({ symbol: '$U', balance: units, kept: 0, bnbEquivalent: units / 460.89, gasBnb: 0.0037, bnbUsd: 460.89, feedAgeS: 30, impliedUsd: 1, gasCostBnb: 450000 * 0.05e-9 });
ok('… and it still waits for the half dollar: 0.44 $U stays, 0.60 $U is split', /below the .* floor/.test(String(refuseSweep(state(0.44)))) && refuseSweep(state(0.6)) === null, String(refuseSweep(state(0.44))));
ok('the refusal no longer speaks of a reserve for hires', !/own hires/.test(String(refuseSweep(state(0.44)))));

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
