#!/usr/bin/env node
// EVERY OWNER POWER WITH ITS HOLDER (2026-12-10, worker-agent/owner-powers.js). Our token check answered USD1 with
// "blacklist: none" (freeze(address) had no blacklist name) and stopped at its owner, a TokenGovernor with roles.
// Offline:
//   - a guard is read from the header (onlyOwner, onlyRole), from the body (hasRole(X, msg.sender), _checkOwner) and one
//     internal call deep (mint → _mint → hasRole), and an override that calls super.initialize is an initializer
//   - view functions are not powers; transfer/approve are not listed as unguarded
//   - who_can matches whole camelCase words: "mint" is not beginDefaultAdminTransfer, "pause" is not unpause
//   - the bytecode levers know freeze(address) (blacklist) and drain/reallocate (seize)
// With --live (network): USD1 on BNB Chain — the freezers, the minters behind the governor, the upgrade Safe.
//   node scripts/owner-powers-regressions.mjs [--live]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const OP = await imp('worker-agent/owner-powers.js');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const fn = (name, inputs = [], mut = 'nonpayable') => ({ type: 'function', name, stateMutability: mut, inputs: inputs.map((t) => ({ type: t })), outputs: [] });
const token = {
  abi: [fn('mint', ['uint256']), fn('freeze', ['address']), fn('transfer', ['address', 'uint256']), fn('initialize', ['address']), fn('paused', [], 'view'), fn('poke')],
  compilation: { name: 'Tok', fullyQualifiedName: 'contracts/Tok.sol:Tok' },
  sources: {
    'contracts/Base.sol': { content: 'contract Base { function initialize(address o) public virtual initializer { _o = o; } }' },
    'contracts/Tok.sol': { content: `contract Tok is Base {
      // function freeze(address a) external onlyRole(FAKE_ROLE) {}  -- a comment, not code
      function mint(uint256 a) external onlyOwner returns (bool) { _mint(msg.sender, a); return true; }
      function freeze(address a) external { _checkOwner(); frozen[a] = true; }
      function transfer(address to, uint256 v) public returns (bool) { return true; }
      function initialize(address o) public override { super.initialize(o); }
      function paused() public view returns (bool) { return p; }
      function poke() external { n++; }
    }` },
  },
};
const T = OP.analyzeSource(token), byName = (n) => T.fns.find((f) => f.name === n) || {};
ok('onlyOwner in the header', byName('mint').owner === true);
ok('_checkOwner() in the body is owner-only', byName('freeze').owner === true);
ok('a commented-out modifier is not read', !byName('freeze').roles.length, JSON.stringify(byName('freeze').roles));
ok('an override calling super.initialize is an initializer', byName('initialize').initializer === true);
ok('a view function is not a power', !T.fns.some((f) => f.name === 'paused'));
ok('an unguarded function is seen as unguarded', byName('poke').owner === false && !byName('poke').roles.length && !byName('poke').initializer);

const gov = {
  abi: [fn('mint', ['address', 'uint256']), fn('freeze', ['address']), fn('MINTER_ROLE', [], 'view')],
  compilation: { name: 'Gov', fullyQualifiedName: 'contracts/Gov.sol:Gov' },
  sources: { 'contracts/Gov.sol': { content: `contract Gov {
    function mint(address r, uint256 a) external returns (bool) { _mint(r, a); return true; }
    function _mint(address r, uint256 a) internal { if (!hasRole(MINTER_ROLE, msg.sender)) revert No(); t.mint(a); }
    function freeze(address a) external onlyRole(FREEZER_ROLE) { t.freeze(a); }
  }` } },
};
const G = OP.analyzeSource(gov);
ok('a role checked one internal call deep (mint → _mint → hasRole)', (G.fns.find((f) => f.name === 'mint') || {}).roles?.includes('MINTER_ROLE'), JSON.stringify(G.fns));
ok('onlyRole in the header', (G.fns.find((f) => f.name === 'freeze') || {}).roles?.includes('FREEZER_ROLE'));
ok('role getters are collected', G.roleGetters.includes('MINTER_ROLE'));

const k = (address, kind) => ({ address, kind });
const out = {
  proxy: { who_can_upgrade: 'the owner of the proxy admin 0xa: 0xs (Safe multisig, 3 of 5 signers)' },
  token_powers: { owner: k('0xgov', 'contract'), owner_only_functions: ['mint(uint256)', 'pause()', 'unpause()', 'freeze(address)'] },
  owner_contract_powers: { roles: [
    { role: 'DEFAULT_ADMIN_ROLE', members: [k('0xsafe', 'Safe multisig, 3 of 6 signers')], functions: ['beginDefaultAdminTransfer(address)', 'executeTokenFunction(bytes)'] },
    { role: 'MINTER_ROLE', members: [k('0xw1', 'wallet (a single key)')], functions: ['mint(address,uint256)'] },
    { role: 'PAUSER_ROLE', members: [k('0xw2', 'wallet (a single key)')], functions: ['pause()'] },
    { role: 'UNPAUSER_ROLE', members: [k('0xw3', 'wallet (a single key)')], functions: ['unpause()'] },
    { role: 'FREEZER_ROLE', members: [k('0xw4', 'wallet (a single key)')], functions: ['batchFreeze(address[])'] },
  ] },
};
const W = OP.whoCan(out);
ok('mint names the minters behind the owner', /MINTER_ROLE \[0xw1/.test(W.mint[0]), W.mint[0]);
ok('"mint" does not match beginDefaultAdminTransfer', !/beginDefaultAdminTransfer/.test(W.mint[0]), W.mint[0]);
ok('the admin\'s generic call is named on every line', /executeTokenFunction/.test(W.mint[0]) && /executeTokenFunction/.test(W.freeze_or_blacklist[0]));
ok('"pause" does not match unpause', !/UNPAUSER/.test(W.pause.find((l) => l.startsWith('pause()'))), W.pause.join(' | '));
ok('batchFreeze counts as freeze', /FREEZER_ROLE/.test(W.freeze_or_blacklist[0]), W.freeze_or_blacklist[0]);
ok('no fee function is said as such', /no owner-only function to set a fee/.test(W.change_fees[0]));
ok('the upgrader is named', /Safe multisig, 3 of 5/.test(W.upgrade[0]));

const SC = await imp('dashboard/scanner-chain.js');
ok('bytecode levers: freeze(address) is a blacklist', SC.leversIn('0x6080638d1fdf2f00', null).blacklist.includes('freeze(address)'));
ok('bytecode levers: drain and reallocate are a seize', (() => { const l = SC.leversIn('0x608063ece5313263308b8c0000', null).seize || []; return l.includes('drain(address)') && l.includes('reallocate(address,address,uint256)'); })());

if (process.argv.includes('--live')) {
  const r = await OP.ownerPowers('0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d');
  const fr = (r.owner_contract_powers?.roles || []).find((x) => x.role === 'FREEZER_ROLE');
  ok('live USD1: the freezers are listed, single wallets said as such', !!fr && fr.members.some((m) => /single key/.test(m.kind)), JSON.stringify(fr?.members));
  ok('live USD1: freeze is answered with its holders, not "none"', /FREEZER_ROLE/.test(r.who_can.freeze_or_blacklist[0]));
  ok('live USD1: the upgrade is a Safe', /Safe multisig/.test(r.who_can.upgrade[0]), r.who_can.upgrade[0]);
  ok('live USD1: no holder left unread', !/"unread"/.test(JSON.stringify(r)));
}

console.log(fails ? `${fails} FAIL` : 'all pass');
process.exit(fails ? 1 : 0);
