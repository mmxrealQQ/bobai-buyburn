// ONE WRITER FOR EVERY CLAIM ON MONEY (2026-12-01, A-Z round 2, operator: "ja mach den geld-code fix"): KV has no atomic
// write, so two requests from two Cloudflare locations could both read "free", both write and both read their own write
// back — one payment tx used twice, one listing tx listing twice, one EIP-3009 authorization sent twice (N-1 reverts at
// the provider wallet's gas). A Durable Object answers one request at a time, so "take this key if it is free" is atomic.
//
//   take(key, ttlMs, owner)   ok when the key is free, expired or already the owner's; the holder keeps it for ttlMs
//   release(key, owner)       frees it again, only for its owner
//   incr(key, ttlMs, max)     a counter that resets after ttlMs; refuses past max (ok:false) — the holder pass's day count
//
// One instance for the whole worker (idFromName('claims')). Expired keys are swept now and then on a take.
export class ClaimLock {
  constructor(state) { this.state = state; }
  async fetch(request) {
    const { op, key, ttl, owner, max } = await request.json().catch(() => ({}));
    const J = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (typeof key !== 'string' || !key || key.length > 300) return J({ ok: false, error: 'key' });
    const s = this.state.storage, now = Date.now(), life = Math.max(1000, Math.min(Number(ttl) || 60000, 7 * 86400e3));
    if (op === 'take') {
      const cur = await s.get(key);
      if (cur && cur.until > now && cur.owner !== owner) return J({ ok: false, held: true });
      await s.put(key, { owner: String(owner || ''), until: now + life });
      if (Math.random() < 0.02) await this.sweep(now);
      return J({ ok: true });
    }
    if (op === 'release') {
      const cur = await s.get(key);
      if (cur && cur.owner === String(owner || '')) await s.delete(key);
      return J({ ok: true });
    }
    if (op === 'incr') {
      let cur = await s.get(key);
      if (!cur || cur.until <= now) cur = { n: 0, until: now + life };
      if (Number.isFinite(max) && cur.n >= max) return J({ ok: false, n: cur.n });
      cur.n += 1; await s.put(key, cur);
      return J({ ok: true, n: cur.n });
    }
    return J({ ok: false, error: 'op' });
  }
  async sweep(now) {
    const all = await this.state.storage.list({ limit: 500 });
    const gone = [...all].filter(([, v]) => v && v.until <= now).map(([k]) => k);
    if (gone.length) await this.state.storage.delete(gone);
  }
}

// the callers' side; without the binding (tests, a local run) every take succeeds, as before
async function ask(env, body) {
  if (!env || !env.CLAIMS) return { ok: true, nolock: true };
  const stub = env.CLAIMS.get(env.CLAIMS.idFromName('claims'));
  const r = await stub.fetch('https://claims/', { method: 'POST', body: JSON.stringify(body) });
  return r.json();
}
export const takeLock = (env, key, ttlMs, owner) => ask(env, { op: 'take', key, ttl: ttlMs, owner });
export const releaseLock = (env, key, owner) => ask(env, { op: 'release', key, owner });
export const incrCounter = (env, key, ttlMs, max) => ask(env, { op: 'incr', key, ttl: ttlMs, max });
// waits for a lock a little (a second settlement waits for the first instead of failing at once)
export async function takeLockWait(env, key, ttlMs, owner, waitMs = 20000) {
  const until = Date.now() + waitMs;
  for (;;) {
    const r = await takeLock(env, key, ttlMs, owner);
    if (r.ok || Date.now() > until) return r;
    await new Promise((res) => setTimeout(res, 700));
  }
}
