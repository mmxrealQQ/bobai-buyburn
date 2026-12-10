// EVERY OWNER POWER, WITH WHO HOLDS IT TODAY (2026-12-10).
//
// Pokter request 47f059d6: "List every privileged power in the USD1 contract: who can mint, pause, freeze or
// blacklist an address, upgrade the contract, or change fees. Name the address that holds each power today." Our
// token check answered USD1 with "blacklist: none" (its freeze(address) has no blacklist name) and stopped at the
// owner — a TokenGovernor that hands mint, freeze and pause on by role to a 3-of-6 Safe and four single wallets.
//
// This reads, for one token:
//   - the verified source (Sourcify) of the token (its implementation when it is a proxy) and of its owner when that
//     is a contract: every state-changing function and what guards it — onlyOwner, onlyRole(X), another only… modifier,
//     or a role checked inside the body (hasRole / _checkRole, one internal call deep, as TokenGovernor._mint does)
//   - from the chain, at one block: owner(), the EIP-1967 admin and its owner, the members of every role, the
//     default-admin rules (holder, delay), and for every holder what it is: a wallet, a Safe (m of n) or a contract
//   - a BscScan link for every address
// Without verified source the answer says so and falls back to the function names found in the bytecode.
import { createPublicClient, http, fallback, keccak256, toBytes, parseAbi } from 'viem';
import { bsc } from 'viem/chains';

const RPCS = ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org', 'https://bsc-dataseed1.defibit.io'];
const client = () => createPublicClient({ chain: bsc, transport: fallback(RPCS.map((u) => http(u, { timeout: 15000 }))) });
const ZERO = '0x0000000000000000000000000000000000000000';
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
const ABI = parseAbi([
  'function owner() view returns (address)', 'function getOwner() view returns (address)', 'function pendingOwner() view returns (address)', 'function paused() view returns (bool)',
  'function getThreshold() view returns (uint256)', 'function getOwners() view returns (address[])',
  'function getRoleMembers(bytes32) view returns (address[])', 'function getRoleMemberCount(bytes32) view returns (uint256)', 'function getRoleMember(bytes32,uint256) view returns (address)',
  'function defaultAdmin() view returns (address)', 'function defaultAdminDelay() view returns (uint48)',
]);
const ROLE_ABI = (name) => parseAbi([`function ${name}() view returns (bytes32)`]);
export const scan = (a) => `https://bscscan.com/address/${a}`;
// what a holder of these functions can do to a buyer, said plainly
const USER_FUNCS = new Set(['transfer', 'transferFrom', 'approve', 'increaseAllowance', 'decreaseAllowance', 'permit', 'transferWithAuthorization', 'receiveWithAuthorization', 'cancelAuthorization', 'batchCancelAuthorization', 'renounceRole', 'multicall']);

// --- the source: functions and their guards -------------------------------------------------------------------------
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
function decls(sources, target) {
  const out = [];
  for (const [file, src] of Object.entries(sources || {})) {
    const c = stripComments(src.content || '');
    const re = /function\s+(\w+)\s*\(/g;
    let m;
    while ((m = re.exec(c))) {
      let i = m.index + m[0].length, depth = 1;
      while (i < c.length && depth) { if (c[i] === '(') depth++; else if (c[i] === ')') depth--; i++; }
      const params = c.slice(m.index + m[0].length, i - 1).trim();
      const nparams = params ? params.split(',').length : 0;
      const end = c.slice(i).search(/[{;]/);
      if (end < 0) continue;
      const header = c.slice(i, i + end);
      let body = '';
      if (c[i + end] === '{') { let j = i + end + 1, d = 1; while (j < c.length && d) { if (c[j] === '{') d++; else if (c[j] === '}') d--; j++; } body = c.slice(i + end + 1, j - 1); }
      out.push({ name: m[1], nparams, header, body, file, main: file === target });
    }
  }
  return out;
}
const SENDER = '(?:msg\\.sender|_msgSender\\(\\))';
function guardsIn(d, all, depth = 0) {
  const g = { roles: new Set(), owner: false, other: new Set(), initializer: false };
  const h = d.header, b = d.body;
  for (const m of h.matchAll(/onlyRole\(\s*(\w+)\s*\)/g)) g.roles.add(m[1]);
  if (/\bonlyOwner\b/.test(h)) g.owner = true;
  for (const m of h.matchAll(/\b(only(?!Role\b|Owner\b|Initializing\b)\w+)\b/g)) g.other.add(m[1]);
  if (/\b(initializer|reinitializer|onlyInitializing)\b/.test(h)) g.initializer = true;
  for (const m of b.matchAll(new RegExp(`hasRole\\(\\s*(\\w+)\\s*,\\s*${SENDER}`, 'g'))) g.roles.add(m[1]);
  for (const m of b.matchAll(/_checkRole\(\s*(\w+)\s*\)/g)) g.roles.add(m[1]);
  if (/pendingOwner\(\)\s*!=/.test(b)) g.other.add('the pending owner only');
  if (/_checkOwner\(\)/.test(b) || new RegExp(`require\\(\\s*${SENDER}\\s*==\\s*owner\\(\\)`).test(b)) g.owner = true;
  if (depth < 1) {
    // an internal helper (_mint → hasRole) or the parent's version (super.initialize → initializer)
    for (const m of b.matchAll(/\b(super\.)?(_\w+|\w+)\s*\(/g)) {
      if (!m[1] && !m[2].startsWith('_')) continue;
      for (const inner of all.filter((x) => x.name === m[2] && x !== d && (x.body || m[1]))) {
        const gi = guardsIn(inner, all, depth + 1);
        gi.roles.forEach((r) => g.roles.add(r)); if (gi.owner) g.owner = true; gi.other.forEach((o) => g.other.add(o));
        if (m[1] && gi.initializer) g.initializer = true;
      }
    }
  }
  return g;
}
export async function readSource(address) {
  const r = await fetch(`https://sourcify.dev/server/v2/contract/56/${address}?fields=abi,sources,compilation`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!r || !r.ok) return null;
  const j = await r.json().catch(() => null);
  return j && Array.isArray(j.abi) ? analyzeSource(j) : null;
}
// Pure: Sourcify's { abi, sources, compilation } → the state-changing functions and their guards (pinned offline)
export function analyzeSource(j) {
  const target = j.compilation?.fullyQualifiedName ? j.compilation.fullyQualifiedName.split(':')[0] : null;
  const all = decls(j.sources, target);
  const fns = j.abi.filter((f) => f.type === 'function' && !['view', 'pure'].includes(f.stateMutability)).map((f) => {
    const sig = `${f.name}(${f.inputs.map((i) => i.type).join(',')})`;
    const cands = all.filter((d) => d.name === f.name && d.nparams === f.inputs.length && d.body !== undefined);
    const withBody = cands.filter((d) => d.body);
    const pick = withBody.filter((d) => d.main).length ? withBody.filter((d) => d.main) : withBody.length ? withBody : cands;
    const g = { roles: new Set(), owner: false, other: new Set(), initializer: false };
    for (const d of pick) { const x = guardsIn(d, all); x.roles.forEach((r) => g.roles.add(r)); if (x.owner) g.owner = true; x.other.forEach((o) => g.other.add(o)); if (x.initializer) g.initializer = true; }
    return { name: f.name, sig, roles: [...g.roles], owner: g.owner, other: [...g.other], initializer: g.initializer };
  });
  const roleGetters = j.abi.filter((f) => f.type === 'function' && /_ROLE$/.test(f.name) && f.inputs.length === 0).map((f) => f.name);
  return { name: j.compilation?.name || null, fns, roleGetters };
}

// --- the chain ------------------------------------------------------------------------------------------------------
export async function kindOf(pub, a, cache = new Map()) {
  if (!a || a === ZERO) return { address: ZERO, kind: 'none' };
  const k = a.toLowerCase();
  if (cache.has(k)) return cache.get(k);
  // viem answers an address without code with undefined; a failed read is null here
  const get = () => pub.getCode({ address: a }).then((c) => c ?? '0x', () => null);
  let code = await get();
  if (code == null) { await new Promise((r) => setTimeout(r, 800)); code = await get(); }
  let v;
  if (code == null) v = { address: a, kind: 'unread', link: scan(a) };
  else if (code === '0x') v = { address: a, kind: 'wallet (a single key)', link: scan(a) };
  else {
    const t = await pub.readContract({ address: a, abi: ABI, functionName: 'getThreshold' }).catch(() => null);
    const o = t != null ? await pub.readContract({ address: a, abi: ABI, functionName: 'getOwners' }).catch(() => null) : null;
    v = t != null && o ? { address: a, kind: `Safe multisig, ${t} of ${o.length} signers`, signers: o, link: scan(a) } : { address: a, kind: 'contract', link: scan(a) };
  }
  cache.set(k, v);
  return v;
}
async function roleMembers(pub, contract, name) {
  let role = '0x' + '0'.repeat(64);
  if (name !== 'DEFAULT_ADMIN_ROLE') role = await pub.readContract({ address: contract, abi: ROLE_ABI(name), functionName: name }).catch(() => keccak256(toBytes(name)));
  const direct = await pub.readContract({ address: contract, abi: ABI, functionName: 'getRoleMembers', args: [role] }).catch(() => null);
  if (direct) return direct;
  const n = await pub.readContract({ address: contract, abi: ABI, functionName: 'getRoleMemberCount', args: [role] }).catch(() => null);
  if (n == null) return null;
  const out = [];
  for (let i = 0n; i < n && i < 50n; i++) out.push(await pub.readContract({ address: contract, abi: ABI, functionName: 'getRoleMember', args: [role, i] }));
  return out;
}
// a holder in a list: its address, what it is and its link; a Safe's signers are listed once, under safes
const brief = (k) => { const { signers, ...rest } = k || {}; return rest; };
const short = (k) => `${k.address} (${k.kind})`;
const addrOf = (w) => (w && w !== '0x' && w.length >= 66 ? '0x' + w.slice(-40) : null);
const nonZero = (a) => (a && !/^0x0{40}$/i.test(a) ? a : null);

// One contract's powers: its guarded functions grouped by who may call them, with the holders read now.
async function powersOf(pub, at, src, cache) {
  const owner = nonZero(await pub.readContract({ address: at, abi: ABI, functionName: 'owner' }).catch(() => null))
    || nonZero(await pub.readContract({ address: at, abi: ABI, functionName: 'getOwner' }).catch(() => null)); // BEP-20 (Binance-Peg) names it getOwner
  const pendingOwner = nonZero(await pub.readContract({ address: at, abi: ABI, functionName: 'pendingOwner' }).catch(() => null));
  const roleNames = new Set(src.fns.flatMap((f) => f.roles));
  if (src.roleGetters.includes('DEFAULT_ADMIN_ROLE') || roleNames.size) roleNames.add('DEFAULT_ADMIN_ROLE');
  const roles = [];
  for (const name of roleNames) {
    const members = await roleMembers(pub, at, name);
    const kinds = [];
    for (const m of members || []) kinds.push(await kindOf(pub, m, cache)); // one at a time: a burst made public nodes drop reads
    roles.push({ role: name, members: members ? kinds.map(brief) : null,
      ...(members ? {} : { note: 'the members of this role cannot be listed from the chain (not enumerable); read hasRole for an address' }),
      functions: src.fns.filter((f) => f.roles.includes(name)).map((f) => f.sig) });
  }
  const defaultAdmin = nonZero(await pub.readContract({ address: at, abi: ABI, functionName: 'defaultAdmin' }).catch(() => null));
  const delay = defaultAdmin ? await pub.readContract({ address: at, abi: ABI, functionName: 'defaultAdminDelay' }).catch(() => null) : null;
  const ownerFns = src.fns.filter((f) => f.owner && !f.roles.length).map((f) => f.sig);
  const other = src.fns.filter((f) => f.other.length && !f.owner && !f.roles.length).map((f) => ({ function: f.sig, guarded_by: f.other.join(', '), note: f.other.includes('the pending owner only') ? `the address named by pendingOwner(): ${pendingOwner || 'none at this block'}` : 'a custom check: who passes it is not read here' }));
  const inits = src.fns.filter((f) => f.initializer && !f.owner && !f.roles.length).map((f) => f.sig);
  const open = src.fns.filter((f) => !f.owner && !f.roles.length && !f.other.length && !f.initializer && !USER_FUNCS.has(f.name)).map((f) => f.sig);
  return {
    contract: { address: at, name: src.name, link: scan(at) + '#code' },
    ...(owner ? { owner: brief(await kindOf(pub, owner, cache)) } : {}),
    ...(pendingOwner ? { pending_owner: brief(await kindOf(pub, pendingOwner, cache)) } : {}),
    ...(ownerFns.length ? { owner_only_functions: ownerFns } : {}),
    ...(roles.length ? { roles } : {}),
    ...(defaultAdmin ? { default_admin: { ...brief(await kindOf(pub, defaultAdmin, cache)), transfer_delay_hours: delay != null ? Number(delay) / 3600 : null } } : {}),
    ...(other.length ? { other_guards: other } : {}),
    ...(inits.length ? { initializers: inits, initializers_note: 'set-up functions guarded by initializer / reinitializer: each runs once, at deployment or an upgrade' } : {}),
    ...(open.length ? { no_guard_in_source: open, no_guard_note: 'state-changing functions with no access check found in their source (an initializer, a self-service call or one open to anyone): read the source before relying on this line' } : {}),
  };
}

// The questions a buyer asks, answered in one line each: which token function, who calls it today, and — when the
// owner is a contract with roles — which role members reach it through that contract.
const KINDS = [['mint', /mint/i], ['burn', /burn/i], ['pause', /pause/i], ['freeze_or_blacklist', /freeze|blacklist|blocklist|block|bots/i],
  ['seize_funds', /drain|reallocate|wipe|destroy|seize|forceTransfer/i], ['change_fees', /fee|tax/i], ['ownership', /ownership/i], ['recover_tokens', /recover|rescue/i]];
export function whoCan(out) {
  const tp = out.token_powers || {}, oc = out.owner_contract_powers, res = {};
  const holders = (members) => (members ? members.map(short).join(', ') : 'members not enumerable');
  const throughOwner = (fnName) => {
    if (!oc || !oc.roles) return '';
    // whole camelCase words: drainFrozenAccount and batchFreeze match, beginDefaultAdminTransfer is not "mint", unpause is not "pause"
    const base = fnName.toLowerCase(), words = (s) => s.split('(')[0].split(/(?=[A-Z])/).map((w) => w.toLowerCase());
    const via = oc.roles.map((r) => ({ r, fns: r.functions.filter((s) => words(s).includes(base) || /^execute/i.test(s)) })).filter((x) => x.fns.length);
    return via.length ? ` — through it: ${via.map(({ r, fns }) => `${r.role} [${holders(r.members)}] via ${fns.join(', ')}`).join('; ')}` : '';
  };
  const lines = (fn) => {
    const name = fn.split('(')[0];
    if ((tp.owner_only_functions || []).includes(fn)) return `${fn}: the owner ${tp.owner ? short(tp.owner) : '(unread)'}${throughOwner(name)}`;
    const roles = (tp.roles || []).filter((r) => r.functions.includes(fn));
    if (roles.length) return `${fn}: ${roles.map((r) => `${r.role} [${holders(r.members)}]`).join('; ')}`;
    return null;
  };
  const fns = [...(tp.owner_only_functions || []), ...(tp.roles || []).flatMap((r) => r.functions)];
  for (const [k, re] of KINDS) {
    const hit = [...new Set(fns.filter((s) => re.test(s.split('(')[0])))].map(lines).filter(Boolean);
    res[k] = hit.length ? hit : [k === 'change_fees' ? 'no owner-only function to set a fee or tax in the verified source' : `no owner-only ${k.replace(/_/g, ' ')} function in the verified source`];
  }
  res.upgrade = [out.proxy ? out.proxy.who_can_upgrade : 'not an EIP-1967 proxy: the code cannot be replaced'];
  return res;
}

export async function ownerPowers(token) {
  const pub = client(), cache = new Map();
  const block = await pub.getBlockNumber();
  const implW = await pub.getStorageAt({ address: token, slot: IMPL_SLOT, blockNumber: block }).catch(() => null);
  const adminW = await pub.getStorageAt({ address: token, slot: ADMIN_SLOT, blockNumber: block }).catch(() => null);
  const impl = nonZero(addrOf(implW)), admin = nonZero(addrOf(adminW));
  const out = { token, read_at_block: Number(block), token_link: scan(token) };
  if (impl) {
    const adminOwner = admin ? nonZero(await pub.readContract({ address: admin, abi: ABI, functionName: 'owner' }).catch(() => null)) : null;
    const ak = admin ? await kindOf(pub, admin, cache) : null, aok = adminOwner ? await kindOf(pub, adminOwner, cache) : null;
    out.proxy = { standard: 'EIP-1967', implementation: impl, implementation_link: scan(impl) + '#code',
      admin: ak ? brief(ak) : null, ...(aok ? { admin_owner: brief(aok) } : {}),
      who_can_upgrade: aok ? `the owner of the proxy admin ${admin}: ${short(aok)}` : ak ? `the proxy admin ${short(ak)}` : 'not read' };
  } else out.proxy = null;
  const src = await readSource(impl || token);
  if (!src) { out.source = 'not verified on Sourcify: the guards of each function cannot be read; the bytecode names are in control.levers'; return out; }
  out.token_powers = await powersOf(pub, token, src, cache);
  const own = out.token_powers.owner;
  if (own && own.kind === 'contract') {
    const osrc = await readSource(own.address);
    if (osrc) { out.owner_contract_powers = await powersOf(pub, own.address, osrc, cache); out.owner_note = `The token's owner is a contract (${osrc.name || 'verified'}): every owner-only function of the token is called through it, by the roles below.`; }
    else out.owner_note = 'The token\'s owner is a contract without verified source: who acts through it is not read.';
  }
  out.who_can = whoCan(out);
  const safes = [...cache.values()].filter((k) => k.signers);
  if (safes.length) out.safes = safes.map((k) => ({ address: k.address, kind: k.kind, signers: k.signers, link: k.link }));
  out.method = 'Functions and their guards from the verified source on Sourcify (onlyOwner, onlyRole, other only… modifiers, and hasRole/_checkRole in the body, one internal call deep); every holder, role member, Safe threshold and proxy slot read from BNB Chain at the block above. A role with no listed members is said so, never guessed.';
  return out;
}
