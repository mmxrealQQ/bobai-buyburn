// claim-lock-regressions.mjs (2026-12-01): pins for worker-agent/claim-lock.js, the one writer for every claim on money
// (payment tx, listing tx, EIP-3009 authorization, the provider wallet's sends, the holder pass's day count).
// A fake Durable Object storage, requests sent one after another as the real object serves them. No network.
// node scripts/claim-lock-regressions.mjs
import { ClaimLock, takeLock, releaseLock, incrCounter } from '../worker-agent/claim-lock.js';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

function storage() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { for (const x of [].concat(k)) m.delete(x); }, list: async () => new Map(m) };
}
// one object, its requests served in order (a Durable Object's guarantee)
function binding() {
  const obj = new ClaimLock({ storage: storage() });
  let chain = Promise.resolve();
  const stub = { fetch: (_u, init) => { const p = chain.then(() => obj.fetch(new Request('https://claims/', init))); chain = p.catch(() => {}); return p; } };
  return { obj, CLAIMS: { idFromName: () => 'id', get: () => stub } };
}

{ // take: one owner wins, the other is refused until release or expiry
  const env = binding();
  const [a, b] = await Promise.all([takeLock(env, 'pay:0xabc', 60000, 'A'), takeLock(env, 'pay:0xabc', 60000, 'B')]);
  ok('two takes at once: exactly one wins', [a.ok, b.ok].filter(Boolean).length === 1);
  const winner = a.ok ? 'A' : 'B', loser = a.ok ? 'B' : 'A';
  ok('the owner may take its own key again', (await takeLock(env, 'pay:0xabc', 60000, winner)).ok);
  ok('release by someone else does nothing', ((await releaseLock(env, 'pay:0xabc', loser)), !(await takeLock(env, 'pay:0xabc', 60000, loser)).ok));
  await releaseLock(env, 'pay:0xabc', winner);
  ok('after the owner releases, another may take it', (await takeLock(env, 'pay:0xabc', 60000, loser)).ok);
}
{ // expiry: a key past its time is free
  const env = binding();
  await takeLock(env, 'k', 1000, 'A');
  const v = env.obj.state.storage.m.get('k'); v.until = Date.now() - 1;
  ok('an expired key is free for another owner', (await takeLock(env, 'k', 1000, 'B')).ok);
}
{ // ten parallel claims of one payment: one
  const env = binding();
  const r = await Promise.all(Array.from({ length: 10 }, (_, i) => takeLock(env, 'eip3009:0xf:0x1', 600000, 'o' + i)));
  ok('ten settlements of one authorization at once: one goes ahead', r.filter((x) => x.ok).length === 1);
}
{ // the counter: max per window, parallel safe
  const env = binding();
  const r = await Promise.all(Array.from({ length: 30 }, () => incrCounter(env, 'holderpass:w:d:answer', 86400e3, 20)));
  ok('30 holder-pass uses at once with 20 a day: 20 accepted', r.filter((x) => x.ok).length === 20);
  ok('the counts run 1..20 without a repeat', new Set(r.filter((x) => x.ok).map((x) => x.n)).size === 20);
}
{ // without the binding (a local run, the tests of the callers): every take succeeds, marked nolock
  const r = await takeLock({}, 'x', 1000, 'A');
  ok('no binding: ok, nolock', r.ok === true && r.nolock === true);
}
{ // a bad key is refused
  const env = binding();
  ok('an empty key is refused', (await takeLock(env, '', 1000, 'A')).ok === false);
}

console.log(`claim-lock-regressions: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
