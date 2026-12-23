#!/usr/bin/env node
// PRIVATE READ, held offline (2026-12-16). The scanner's switch sends the page's reads through the Nym mixnet
// (dashboard/scanner-private.js). What must never slip:
//   1-3  the door fails closed: with the switch on and the tunnel down, a read to an RPC node or /api/ is refused and
//        NOT sent directly; with the switch off the same read goes directly (the pin can fail); own files always go
//        directly; the two heavy reads are refused at once
//   4-6  the scanner alone carries the wider policy, and it is the site policy put through scannerCsp()
//   7-9  the page loads the door before the scanner; no test aid in the module; the Arabic sentences are in the dictionary
//   10   the mixnet code is pinned by hash and kept out of the repo
// The browser side (a real tunnel, a real scan, Chrome's own network log): scripts/private-read-check.mjs.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { scannerCsp, cspLineOf } from './lib/private-read-csp.mjs';
import { AR } from './lib/private-read-ar.mjs';
import { NYM_SERVED } from './fetch-nym-vendor.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), D = (f) => path.join(ROOT, 'dashboard', f);
let pass = 0, fail = 0; const is = (what, ok, more = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (more && !ok ? ' — ' + more : '')); ok ? pass++ : fail++; };
const src = fs.readFileSync(D('scanner-private.js'), 'utf8');

// THE DOOR, run for real against a stand-in page. The tunnel cannot come up here (there is no /vendor to import), which
// is exactly the case that matters: what does a read do when the switch is on and the tunnel is down?
async function door(on, session) {
  const sent = [];
  const g = globalThis; let reloads = 0;
  if (session) g.sessionStorage = { getItem: (k) => session[k] ?? null, setItem: (k, v) => { session[k] = v; }, removeItem: (k) => { delete session[k]; } }; else delete g.sessionStorage;
  g.window = { fetch: async (u) => { sent.push(String(u && u.url ? u.url : u)); return new Response('ip=203.0.113.9\nloc=XX\n'); } };
  g.location = { origin: 'https://site.test', href: 'https://site.test/scanner', host: 'site.test', search: '', reload() { reloads++; } };
  g.localStorage = { getItem: () => (on ? '1' : null), setItem() {}, removeItem() {} };
  g.XMLHttpRequest = class { open() { return 'opened'; } };
  g.MutationObserver = class { observe() {} };
  g.document = { readyState: 'complete', documentElement: {}, getElementById: () => null };
  const copy = path.join(os.tmpdir(), `prd-door-${process.pid}-${on ? 'on' : 'off'}-${session ? Object.keys(session).length : 'n'}-${Math.random().toString(36).slice(2, 8)}.mjs`);
  fs.writeFileSync(copy, src);
  try { await import(pathToFileURL(copy).href); } finally { fs.rmSync(copy, { force: true }); }
  const f = g.window.fetch, settle = async (p) => { try { await p; return 'answered'; } catch (e) { return 'refused: ' + String(e && e.message || e).slice(0, 60); } };
  const rpc = await settle(f('https://bsc.publicnode.com', { method: 'POST', body: '{}' }));
  const api = await settle(f('/api/best-route?address=0x1'));
  const own = await settle(f('/i18n/ar.json'));
  const heavy1 = await settle(f('https://bsc-mainnet.public.blastapi.io', { method: 'POST', body: '{}' }));
  const heavy2 = await settle(f('/api/preflight?address=0x1'));
  let xhr = 'opened'; try { new g.XMLHttpRequest().open('GET', 'https://api.gopluslabs.io/x'); } catch { xhr = 'stopped'; }
  return { rpc, api, own, heavy1, heavy2, xhr, sent, reloads, state: g.window.__privateRead.state, leftOut: g.window.__privateRead.leftOut };
}
// MORE THAN ONE TUNNEL, NO RELOAD (2026-12-17: six of six connections failed that day, each at the exit, and the page
// waited 2 x 130 s through a reload to say so). The module is run against stand-in tunnels that come up, fail or hang
// as a plan says; the two waits are shortened in the copy. What must hold: the first tunnel to PROVE its route carries
// the reads; a slow one gets a second beside it; a failed one is replaced; never more than three; a tunnel that comes
// up after the race is closed; without a proven route the page says why, sends nothing directly and never reloads;
// "Try again" starts fresh tunnels in the same page.
const FAKE_TUNNEL = `const n = (globalThis.__fake.n += 1), plan = globalThis.__fake.plan[n - 1] || { hang: true };
export const getMixTunnel = async () => ({
  setupMixTunnel: (opts) => new Promise((res, rej) => { globalThis.__fake.opts.push(opts); if (plan.hang) return; setTimeout(() => (plan.err ? rej(new Error(plan.err)) : res()), plan.ms || 10); }),
  mixFetch: async (url) => { const F = globalThis.__fake, h = new URL(url).host;
    // a tunnel the test has declared dead refuses everything, the echo too; one declared hung answers nothing at all
    if (F.state[n] === 'dead') { await new Promise((r) => setTimeout(r, 5)); throw new Error('IO error: connect attempt timed out'); }
    if (F.state[n] === 'hung') return new Promise(() => {});
    F.via.push([n, String(url)]);
    F.busy[h] = (F.busy[h] || 0) + 1; F.peak[h] = Math.max(F.peak[h] || 0, F.busy[h]); F.all = Math.max(F.all || 0, Object.values(F.busy).reduce((a, b) => a + b, 0));
    await new Promise((r) => setTimeout(r, String(url).includes('slow-this') ? 260 : 15)); F.busy[h]--;
    if (String(url).includes('fail-this')) throw new Error('the far side closed');
    return 'ip=' + (plan.sameIp ? '203.0.113.9' : '198.51.100.' + n) + '\\nloc=T' + n + '\\n'; },
  disconnectMixTunnel: async () => { globalThis.__fake.closed.push(n); },
});`;
const FAKE_REQUEST = `export const pickSignal = (input, init) => init && init.signal;
export const toMixRequest = async (input, init) => ({ url: String(input && input.url ? input.url : input), init: { method: (init && init.method) || 'GET' } });
export const toResponse = (raw) => new Response(raw);
export const withSignal = (work, signal) => (signal ? Promise.race([work, new Promise((_, rej) => { if (signal.aborted) rej(signal.reason); else signal.addEventListener('abort', () => rej(signal.reason)); })]) : work);`;
const el = () => { const kids = {}, e = { style: {}, kids, hidden: false, textContent: '', innerHTML: '', className: '', open: false, on: {},
  setAttribute() {}, getAttribute: () => null, appendChild() {}, insertBefore() {}, addEventListener(t, f) { e.on[t] = f; }, querySelector: (s) => (kids[s] ||= el()) }; e.parentNode = e; return e; };
// (the waits are generous: on the 4 GB laptop a stand-in tunnel that should be up in 40 ms has taken 280)
// (extra = the one more wait for a tunnel still under way when the set time ends, 2026-12-20; 0 here unless a pin is
// about it, so the older pins keep their times. peekAt = read the row's line that many ms into the connecting.)
// (ua = the browser's name as the page reads it; hedgeFx = Firefox's own wait for a second tunnel, 2026-12-23.)
async function race(plan, { hedge = 2000, budget = 6000, waitMs = 9000, slow = 120, probe = 60, extra = 0, peekAt = 0, ua = '', hedgeFx = 60000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prd-race-')), g = globalThis, direct = [];
  fs.writeFileSync(path.join(dir, 'tunnel.mjs'), FAKE_TUNNEL); fs.writeFileSync(path.join(dir, 'request.mjs'), FAKE_REQUEST);
  g.__fake = { n: 0, plan, opts: [], via: [], closed: [], busy: {}, peak: {}, all: 0, state: {} };
  let reloads = 0; const row = el(), anchor = el();
  delete g.sessionStorage;
  // Web Locks as a browser gives them, one set per stand-in page (Node's own are process-wide and would be shared by every page here)
  const taken = new Set();
  Object.defineProperty(g, 'navigator', { configurable: true, value: { userAgent: ua, locks: { request: async (name, opts, cb) => { if (taken.has(name)) return cb(null); taken.add(name); try { return await cb({ name }); } finally { taken.delete(name); } } } } });
  g.__fake_seats = taken;
  g.window = { fetch: async (u) => { direct.push(String(u && u.url ? u.url : u)); return new Response('ip=203.0.113.9\nloc=XX\n'); } };
  g.location = { origin: 'https://site.test', href: 'https://site.test/scanner', host: 'site.test', search: '', reload() { reloads++; } };
  g.localStorage = { getItem: () => '1', setItem() {}, removeItem() {} };
  g.XMLHttpRequest = class { open() {} }; g.MutationObserver = class { observe() {} };
  g.document = { readyState: 'complete', documentElement: {}, head: el(), createElement: (t) => (t === 'div' ? row : el()), getElementById: (i) => (i === 'sc-status' ? anchor : null) };
  const copy = src.replace("TUNNEL = '/vendor/nym-3.1.2/mix-tunnel.js'", () => 'TUNNEL = ' + JSON.stringify(pathToFileURL(path.join(dir, 'tunnel.mjs')).href))
    .replace("REQUEST = '/vendor/nym-3.1.2/request.js'", () => 'REQUEST = ' + JSON.stringify(pathToFileURL(path.join(dir, 'request.mjs')).href))
    .replace('HEDGE_MS = 25000, BUDGET_MS = 90000, EXTRA_MS = 60000', () => `HEDGE_MS = ${hedge}, BUDGET_MS = ${budget}, EXTRA_MS = ${extra}`)
    .replace('SLOW_MS = 30000, PROBE_MS = 10000', () => `SLOW_MS = ${slow}, PROBE_MS = ${probe}`)
    .replace('HEDGE_FIREFOX_MS = 60000', () => `HEDGE_FIREFOX_MS = ${hedgeFx}`);
  const file = path.join(dir, 'module.mjs'); fs.writeFileSync(file, copy);
  const changed = copy !== src && copy.includes(`HEDGE_MS = ${hedge}, BUDGET_MS = ${budget}, EXTRA_MS = ${extra}`) && copy.includes(`SLOW_MS = ${slow}, PROBE_MS = ${probe}`) && !copy.includes('/vendor/');
  await import(pathToFileURL(file).href);
  const PR = g.window.__privateRead, f = g.window.fetch, msg = () => row.querySelector('#prd-msg').textContent;
  const settled = async () => { const t = Date.now(); while (PR.state === 'connecting' && Date.now() - t < waitMs) await new Promise((r) => setTimeout(r, 10)); return Date.now() - t; };
  const read = async () => { try { await f('https://bsc.publicnode.com', { method: 'POST', body: '{}' }); return 'tunnel ' + (g.__fake.via.filter((v) => v[1].includes('publicnode')).pop() || ['?'])[0]; } catch (e) { return 'refused: ' + String(e && e.message || e).slice(0, 50); } };
  const snap = async () => ({ state: PR.state, why: PR.why, error: PR.error, tunnels: PR.tunnels, exit: PR.exit && PR.exit.ip, msg: msg(), againHidden: row.querySelector('#prd-again').hidden, read: await read(),
    closed: [...g.__fake.closed], opts: g.__fake.opts.slice(), started: g.__fake.n, reloads, echoDirect: direct.filter((u) => u.includes('/cdn-cgi/trace')).length, leaked: direct.filter((u) => /publicnode|gopluslabs|\/api\//.test(u)).length });
  let peek = null; if (peekAt) setTimeout(() => { peek = { line: msg(), state: PR.state, slow: PR.slow }; }, peekAt);
  const ms = await settled(), first = await snap();
  return { changed, ms, peek, slowAfter: PR.slow, ...first, fetch: f, fake: g.__fake, seats: taken, PR, line: msg, fig: () => row.querySelector('#prd-fig').innerHTML, direct, again: async () => { row.querySelector('#prd-again').on.click(); await new Promise((r) => setTimeout(r, 5)); const during = PR.state; await settled(); return { during, ...(await snap()) }; },
    later: async (wait) => { await new Promise((r) => setTimeout(r, wait)); return snap(); }, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
{ const a = await race([{ ms: 30 }]);
  is('1c one tunnel comes up and proves its route: it carries the reads, and the echo was asked directly once', a.changed && a.state === 'on' && a.tunnels === 1 && a.exit === '198.51.100.1' && a.read === 'tunnel 1' && a.echoDirect === 1 && a.leaked === 0 && a.reloads === 0, JSON.stringify(a));
  is('1d the tunnel is told to leave an exit that does not answer and try the next', a.opts[0] && a.opts[0].iprAttemptTimeoutMs === 8000 && a.opts[0].iprMaxAttempts === 5, JSON.stringify(a.opts));
  a.done();
  const b = await race([{ hang: true }, { ms: 30 }], { hedge: 60 });
  is('1e a first tunnel that is neither up nor down gets a second beside it, and the second carries the reads', b.state === 'on' && b.tunnels === 2 && b.read === 'tunnel 2' && b.exit === '198.51.100.2' && b.ms >= 55 && b.reloads === 0, JSON.stringify(b));
  b.done();
  const c = await race([{ err: 'operation timed out', ms: 20 }, { ms: 20 }], { hedge: 4000 });   // far below the wait for a second tunnel: it was the failure that brought the next one
  is('1f a tunnel that fails is replaced at once, without waiting and without a reload', c.state === 'on' && c.tunnels === 2 && c.read === 'tunnel 2' && c.ms < 3000 && c.reloads === 0, JSON.stringify(c));
  c.done();
  const d = await race([{ ms: 250 }, { ms: 20 }], { hedge: 50 });
  const dl = await d.later(350);
  is('1g a tunnel that comes up after the race is closed, and the reads stay on the winner', d.state === 'on' && d.read === 'tunnel 2' && dl.closed.includes(1) && dl.read === 'tunnel 2' && dl.exit === '198.51.100.2', JSON.stringify(dl));
  d.done();
  const topo = 'tunnel error: client start error: the current network topology seem to be insufficient to route any packets through';
  const e = await race([{ err: topo, ms: 15 }, { err: topo, ms: 15 }, { err: topo, ms: 15 }, { ms: 15 }]);
  is('1h three tunnels failed: the page says the mixnet cannot route, sends nothing directly, never reloads, and starts no fourth by itself', e.state === 'failed' && e.why === 'noroute' && /cannot route right now/.test(e.msg) && e.tunnels === 3 && e.started === 3 && /^refused/.test(e.read) && e.leaked === 0 && e.reloads === 0 && e.againHidden === false, JSON.stringify(e));
  const e2 = await e.again();
  is('1i "Try again" starts a fresh tunnel in the same page, and it carries the reads', e2.during === 'connecting' && e2.state === 'on' && e2.read === 'tunnel 4' && e2.started === 4 && e2.reloads === 0 && e2.againHidden === true && e2.echoDirect === 2 && e2.leaked === 0, JSON.stringify(e2));
  e.done();
  const h = await race([{ hang: true }, { hang: true }, { hang: true }], { hedge: 40, budget: 200 });
  is('1j no tunnel answers: after the set time the page says no exit answered, and a read is refused', h.state === 'failed' && h.why === 'noexit' && /no exit of the mixnet answered in time/.test(h.msg) && h.tunnels === 2 && h.ms >= 180 && h.ms < 900 && /^refused/.test(h.read) && h.leaked === 0, JSON.stringify(h));
  h.done();
  // ONE MORE WAIT FOR A TUNNEL STILL UNDER WAY (2026-12-20; Firefox on a two-core laptop: bare tunnels up after 98 and
  // 107 s, which the page called "Not private" at 90 s). A tunnel that has neither come up nor failed when the set
  // time ends gets EXTRA_MS more, once, and the row says so; one that failed gets nothing; nothing leaves directly.
  const m = await race([{ ms: 700 }], { hedge: 5000, budget: 250, extra: 1500, peekAt: 450 });
  is('1m a tunnel still under way when the set time ends gets one more wait, comes up, and carries the reads', m.changed && m.state === 'on' && m.read === 'tunnel 1' && m.ms >= 600 && m.tunnels === 1 && m.leaked === 0 && m.reloads === 0 && m.slowAfter === false, JSON.stringify({ ...m, fetch: 0, fake: 0, PR: 0 }));
  is('1n and while it waits the row says so: still connecting, longer than usual', m.peek && m.peek.state === 'connecting' && m.peek.slow === true && /^Still connecting: the tunnel is taking longer than usual\. Reads wait until the route is proven\.$/.test(m.peek.line), JSON.stringify(m.peek));
  m.done();
  const o = await race([{ hang: true }, { hang: true }, { hang: true }], { hedge: 40, budget: 200, extra: 400 });
  is('1o the one more wait is one: tunnels that never answer end as "no exit answered" after the set time and the extra, and a read is refused', o.state === 'failed' && o.why === 'noexit' && o.ms >= 560 && o.ms < 1600 && /^refused/.test(o.read) && o.leaked === 0 && o.againHidden === false, JSON.stringify({ ms: o.ms, state: o.state, why: o.why, read: o.read }));
  o.done();
  const topo2 = 'tunnel error: client start error: the current network topology seem to be insufficient to route any packets through';
  const q = await race([{ err: topo2, ms: 15 }, { err: topo2, ms: 15 }, { err: topo2, ms: 15 }], { budget: 300, extra: 6000 });
  is('1p tunnels that have failed get no extra wait: the page says so at once', q.state === 'failed' && q.why === 'noroute' && q.ms < 2500, JSON.stringify({ ms: q.ms, state: q.state, why: q.why }));
  q.done();
  is('1q the page waits one minute more, not more', /HEDGE_MS = 25000, BUDGET_MS = 90000, EXTRA_MS = 60000, MAX_TUNNELS = 3;/.test(src) && src.split('setTimeout(giveUp, EXTRA_MS)').length === 2 && /Connecting takes up to two and a half minutes/.test(src), 'the three waits as set');
  // FIREFOX WAITS LONGER FOR A SECOND TUNNEL (2026-12-23). Measured that day on the live page in Firefox on a two-core
  // laptop, three pairs: with a second tunnel at 25 s beside the first, On after 75 s, never (151 s) and 108 s; with
  // none beside it, 79, 30 and 74 s. A tunnel alone was up in about 30 s or had failed by itself after about 46 s. So
  // in Firefox a second tunnel beside a working first comes only after a minute; a failed one is replaced at once as
  // everywhere, and every other browser keeps its 25 s.
  const FX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0', CR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  const fa = await race([{ ms: 400 }, { ms: 20 }], { hedge: 50, hedgeFx: 5000, ua: FX });
  is('1w in Firefox a first tunnel that is still working gets no second beside it at the usual time, and carries the reads itself', fa.changed && fa.state === 'on' && fa.tunnels === 1 && fa.started === 1 && fa.read === 'tunnel 1' && fa.leaked === 0, JSON.stringify({ state: fa.state, tunnels: fa.tunnels, started: fa.started, read: fa.read }));
  fa.done();
  const fb = await race([{ ms: 400 }, { ms: 20 }], { hedge: 50, hedgeFx: 5000, ua: CR });
  is('1x in another browser the same slow first tunnel still gets its second at the usual time', fb.state === 'on' && fb.tunnels === 2 && fb.read === 'tunnel 2', JSON.stringify({ state: fb.state, tunnels: fb.tunnels, read: fb.read }));
  fb.done();
  const fc = await race([{ err: 'operation timed out', ms: 20 }, { ms: 20 }], { hedge: 50, hedgeFx: 5000, ua: FX });
  is('1y in Firefox a tunnel that fails is replaced at once all the same', fc.state === 'on' && fc.tunnels === 2 && fc.read === 'tunnel 2' && fc.ms < 3000 && fc.leaked === 0, JSON.stringify({ state: fc.state, tunnels: fc.tunnels, ms: fc.ms }));
  fc.done();
  const fd = await race([{ hang: true }, { ms: 30 }], { hedge: 50, hedgeFx: 600, ua: FX });
  is('1z in Firefox a first tunnel that is neither up nor down after its longer wait gets a second, and the second carries the reads', fd.state === 'on' && fd.tunnels === 2 && fd.read === 'tunnel 2' && fd.ms >= 580 && fd.leaked === 0, JSON.stringify({ state: fd.state, tunnels: fd.tunnels, ms: fd.ms }));
  fd.done();
  is('2a Firefox is told by its name alone, and its wait is one minute', /HEDGE_FIREFOX_MS = 60000, FIREFOX = \/\\bFirefox\\\/\\d\/\.test\(/.test(src) && src.includes('setTimeout(start, FIREFOX ? HEDGE_FIREFOX_MS : HEDGE_MS)'), 'the wait as set');
  const s = await race([{ sameIp: true, ms: 10 }, { sameIp: true, ms: 10 }, { sameIp: true, ms: 10 }]);
  is('1k a tunnel whose far side still sees the visitor\'s own address never counts as up, and is closed', s.state === 'failed' && s.why === 'other' && /the tunnel did not come up/.test(s.msg) && s.closed.length === 3 && /^refused/.test(s.read), JSON.stringify(s));
  s.done();
  // ONE READ AT A TIME TO EACH HOST (17.12.: four reads sent at once to one node took 0.6, 2.5, 2.1 and 3.7 s through
  // the tunnel, one after another 0.6 s each): reads to one host wait their turn, reads to different hosts travel
  // together, and a read that fails does not hold up the ones behind it.
  { const q = await race([{ ms: 10 }]);
    await new Promise((r) => setTimeout(r, 120));                     // the warm-up reads are through
    const F = q.fake; F.peak = {}; F.all = 0; const post = { method: 'POST', body: '{}' }, t = Date.now();
    const got = await Promise.allSettled([q.fetch('https://bsc.publicnode.com', post), q.fetch('https://bsc.publicnode.com', post), q.fetch('https://bsc.publicnode.com/fail-this', post), q.fetch('https://bsc.publicnode.com', post),
      q.fetch('https://bsc.api.pocket.network', post), q.fetch('https://api.gopluslabs.io/x')]);
    const took = Date.now() - t;
    is('1m four reads to one node go one after another, two other hosts beside them, and a failed read does not stop the next', F.peak['bsc.publicnode.com'] === 1 && F.all >= 2 && took >= 55 && took < 400 && got.map((x) => x.status[0]).join('') === 'ffrfff', JSON.stringify({ peak: F.peak, all: F.all, took, got: got.map((x) => x.status) }));
    const warmed = [...new Set(F.via.map((v) => new URL(v[1]).host))];
    is('1n at connect the page opens every host a scan reads: three RPC nodes and the two indexes, with reads that name no token', ['bsc.publicnode.com', 'bsc-rpc.publicnode.com', 'bsc.api.pocket.network', 'api.gopluslabs.io', 'api.dexscreener.com'].every((h) => warmed.includes(h)) && !F.via.some((v) => /0x(?!0{40})[0-9a-f]{40}/i.test(v[1])), warmed.join(', '));
    q.done(); }
  // A TUNNEL THAT DIES IN THE MIDDLE OF A SCAN (17.12.: after 26 reads every read ran into its 90 s limit and the scan
  // never ended). The stand-in tunnel is declared dead or hung after the page is "on". What must hold: the read is
  // answered through another tunnel that proved its route; one spare for all the reads that wait; a far side that is
  // down, or merely slow, brings up no spare; and when no spare comes up the page says "Not private" and sends nothing.
  { const post = { method: 'POST', body: '{}' }, quiet = () => new Promise((r) => setTimeout(r, 150)), leaks = (x) => x.direct.filter((u) => /publicnode|pocket|gopluslabs|\/api\//.test(u)).length;
    const via = (x, part) => (x.fake.via.filter((v) => v[1].includes(part)).pop() || ['?'])[0];
    const o = await race([{ ms: 10 }, { ms: 10 }]); await quiet();
    o.fake.state[1] = 'dead';
    const r1 = await o.fetch('https://bsc.publicnode.com/after-death', post).then(() => 'answered', (e) => 'refused: ' + e.message);
    is('1o the tunnel dies: the read is sent again through a second tunnel that proved its route, and the dead one is closed', r1 === 'answered' && via(o, 'after-death') === 2 && o.PR.state === 'on' && o.PR.swaps === 1 && o.PR.exit.ip === '198.51.100.2' && o.fake.closed.includes(1) && o.fake.n === 2 && leaks(o) === 0 && /Tunnels/.test(o.fig()) && /^On\./.test(o.line()), JSON.stringify({ r1, via: via(o, 'after-death'), state: o.PR.state, swaps: o.PR.swaps, exit: o.PR.exit, closed: o.fake.closed, n: o.fake.n, msg: o.line() }));
    await quiet();
    is('1o2 the spare has the scan\'s hosts opened again', ['bsc.publicnode.com', 'bsc-rpc.publicnode.com', 'bsc.api.pocket.network', 'api.gopluslabs.io', 'api.dexscreener.com'].every((h) => o.fake.via.some((v) => v[0] === 2 && v[1].includes(h))));
    o.done();
    const p = await race([{ ms: 10 }, { ms: 10 }]); await quiet();
    p.fake.state[1] = 'hung'; const t = Date.now(); let seen = '';
    const rp = p.fetch('https://bsc.publicnode.com/after-hang', post).then(() => 'answered', (e) => 'refused: ' + e.message);
    for (let i = 0; i < 40 && !seen; i++) { await new Promise((r) => setTimeout(r, 10)); if (p.PR.swapping) seen = p.line(); }
    const r2 = await rp, took = Date.now() - t;
    is('1p the tunnel answers nothing at all: after the wait the echo is asked, gets no answer, and the read goes through a second tunnel', r2 === 'answered' && via(p, 'after-hang') === 2 && p.PR.swaps === 1 && took >= 170 && took < 2500 && leaks(p) === 0, JSON.stringify({ r2, took, swaps: p.PR.swaps }));
    is('1p2 while the spare connects the row says so', /The tunnel stopped answering\. Connecting another one/.test(seen), seen);
    p.done();
    const q = await race([{ ms: 10 }, { ms: 10 }]); await quiet();
    const r3 = await q.fetch('https://bsc.publicnode.com/fail-this', post).then(() => 'answered', (e) => 'refused: ' + e.message);
    const r4 = await q.fetch('https://bsc.publicnode.com/slow-this', post).then(() => 'answered', (e) => 'refused: ' + e.message);
    is('1q the far side is down but the tunnel answers its echo: the read fails as it would have, and no spare is brought up', r3 === 'refused: the far side closed' && q.fake.n === 1 && !q.PR.swaps && q.PR.state === 'on', JSON.stringify({ r3, n: q.fake.n, swaps: q.PR.swaps }));
    is('1t a read that is only slow is waited for on the same tunnel: no spare, no second sending', r4 === 'answered' && via(q, 'slow-this') === 1 && q.fake.via.filter((v) => v[1].includes('slow-this')).length === 1 && q.fake.n === 1 && !q.PR.swaps, JSON.stringify({ r4, n: q.fake.n, swaps: q.PR.swaps }));
    q.done();
    const s = await race([{ ms: 10 }, { ms: 10 }]); await quiet();
    s.fake.state[1] = 'dead';
    const many = await Promise.allSettled([s.fetch('https://bsc.publicnode.com/m1', post), s.fetch('https://bsc.publicnode.com/m2', post), s.fetch('https://bsc.api.pocket.network/m3', post), s.fetch('https://api.gopluslabs.io/m4'), s.fetch('https://bsc-rpc.publicnode.com/m5', post)]);
    is('1s five reads were waiting when it died: ONE spare for all of them, every read answered through it', many.every((x) => x.status === 'fulfilled') && s.fake.n === 2 && s.PR.swaps === 1 && ['m1', 'm2', 'm3', 'm4', 'm5'].every((m) => via(s, '/' + m) === 2) && leaks(s) === 0, JSON.stringify({ st: many.map((x) => x.status), n: s.fake.n, swaps: s.PR.swaps }));
    s.done();
    const topo = 'tunnel error: client start error: the current network topology seem to be insufficient to route any packets through';
    const u = await race([{ ms: 10 }, { err: topo, ms: 10 }, { err: topo, ms: 10 }, { ms: 10 }]); await quiet();
    u.fake.state[1] = 'dead';
    const r5 = await u.fetch('https://bsc.publicnode.com/no-spare', post).then(() => 'answered', (e) => 'refused');
    const r6 = await u.fetch('https://bsc.publicnode.com/after-fail', post).then(() => 'answered', (e) => 'refused');
    is('1r no spare comes up: the page says "Not private" with the reason, the reads are refused, nothing goes directly', r5 === 'refused' && r6 === 'refused' && u.PR.state === 'failed' && u.PR.why === 'noroute' && /cannot route right now/.test(u.line()) && u.fake.n === 3 && leaks(u) === 0 && u.reloads === 0, JSON.stringify({ r5, r6, state: u.PR.state, why: u.PR.why, n: u.fake.n, msg: u.line() }));
    const u2 = await u.again();
    is('1r2 … and "Try again" connects anew in the same page', u2.state === 'on' && u2.read === 'tunnel 4' && u2.leaked === 0, JSON.stringify({ state: u2.state, read: u2.read }));
    is('1r3 the tunnel that connects anew takes the lowest name no other tunnel holds: the dead ones gave theirs back', u.fake.opts[3] && u.fake.opts[3].clientId === 'bobai-private-read-1' && [...u.seats].join() === 'bobai-private-read-1', JSON.stringify({ ids: u.fake.opts.map((x) => x.clientId), held: [...u.seats] }));
    u.done();
    // A NAME OF ITS OWN AT THE GATEWAY (17.12. late: "There is already an open connection to this client")
    const v = await race([{ hang: true }, { ms: 30 }], { hedge: 60 });
    is('1u two tunnels of one page come to the gateway under two names, and the name is a seat held while the tunnel is open', v.state === 'on' && v.fake.opts[0].clientId === 'bobai-private-read-1' && v.fake.opts[1].clientId === 'bobai-private-read-2' && v.seats.has('bobai-private-read-1') && v.seats.has('bobai-private-read-2'), JSON.stringify({ ids: v.fake.opts.map((x) => x.clientId), held: [...v.seats] }));
    v.done();
    const w2 = await race([{ err: 'operation timed out', ms: 10 }, { ms: 10 }], { hedge: 4000 });
    is('1v a tunnel that fails gives its name back, and the next one takes it', w2.state === 'on' && w2.fake.opts[1].clientId === 'bobai-private-read-1' && [...w2.seats].join() === 'bobai-private-read-1', JSON.stringify({ ids: w2.fake.opts.map((x) => x.clientId), held: [...w2.seats] }));
    w2.done(); }
  is('1l the module holds no page reload for a failed connection, and sets a tunnel up in one place', !/sessionStorage|bobai-private-read-retry/.test(src) && src.split('setupMixTunnel(').length === 2 && src.split('location.reload()').length === 2 && /if \(!on\) \{ want = false; if \(PR\.state !== 'off'\) \{ location\.reload\(\)/.test(src)); }
const on = await door(true), off = await door(false);
const leaked = on.sent.filter((u) => /publicnode|blastapi|gopluslabs|\/api\//.test(u));
is('1 switch on, tunnel down: a read to an RPC node and to /api/ is refused, and nothing of it is sent directly', /^refused/.test(on.rpc) && /^refused/.test(on.api) && leaked.length === 0 && on.state === 'failed', JSON.stringify({ rpc: on.rpc, api: on.api, leaked, state: on.state }));
is('1b switch off: the same reads go directly (so pin 1 can fail)', off.rpc === 'answered' && off.api === 'answered' && off.sent.some((u) => u.includes('publicnode')) && off.sent.some((u) => u.includes('/api/best-route')), JSON.stringify(off.sent));
// (the echo is asked only once the tunnel code has loaded, which it cannot here: the browser check counts it)
is('2 this site\'s own files go directly in both states, and with the switch off no echo is asked', on.own === 'answered' && off.own === 'answered' && on.sent.includes('/i18n/ar.json') && off.sent.filter((u) => u.includes('/cdn-cgi/trace')).length === 0, JSON.stringify(on.sent));
// (until 17.12. the archive node was left out too; its read is two words a block now and goes through the tunnel like
// any other: with the tunnel down it is refused as a read, not as "left out")
is('3 switch on: the quick card alone is left out, refused at once and counted; the archive node is a read like any other; off: both go as always', /left out/.test(on.heavy2) && Object.keys(on.leftOut).join() === 'the quick first card' && /^refused/.test(on.heavy1) && !/left out/.test(on.heavy1) && !on.sent.some((u) => u.includes('blastapi')) && off.heavy1 === 'answered' && off.heavy2 === 'answered', JSON.stringify({ on: [on.heavy1, on.heavy2], leftOut: on.leftOut, off: [off.heavy1, off.heavy2] }));
is('3c the module watches the result for no line any more, and the row names one read', !/MutationObserver|createTreeWalker/.test(src) && src.includes('Left out while it is on: the quick first card.') && !src.includes('the age of the contracts and'));
is('3b switch on: an XMLHttpRequest to another host stops; off: it opens', on.xhr === 'stopped' && off.xhr === 'opened', on.xhr + ' / ' + off.xhr);

// THE POLICY
const headers = fs.readFileSync(D('_headers'), 'utf8'), site = cspLineOf(headers, '/*');
is('4 /scanner and /scanner.html carry the site policy put through scannerCsp(), nothing else', !!site && cspLineOf(headers, '/scanner') === scannerCsp(site) && cspLineOf(headers, '/scanner.html') === scannerCsp(site));
is('4b the policy block takes the site policy off first ("! Content-Security-Policy"), or the browser would enforce both', (headers.match(/^\/scanner(\.html)?\n  ! Content-Security-Policy\n  Content-Security-Policy: /gm) || []).length === 2);
{ const wide = headers.replace(/\r/g, '').split('\n').filter((l) => /wss:|wasm-unsafe-eval|worker-src/.test(l) && !l.trim().startsWith('#'));
  is('5 no other path is allowed WebAssembly, blob workers or wss:', wide.length === 2 && !/wss:|wasm-unsafe-eval/.test(site), wide.length + ' lines'); }
{ let threw = false; try { scannerCsp("default-src 'self'; img-src 'self'"); } catch { threw = true; }
  is('6 scannerCsp() refuses a policy it cannot widen instead of returning it unchanged', threw && scannerCsp(site).includes("'wasm-unsafe-eval'") && scannerCsp(site).includes('wss: https://validator.nymtech.net') && scannerCsp(site).endsWith("worker-src 'self' blob:")); }

// THE PAGE AND THE MODULE
const html = fs.readFileSync(D('scanner.html'), 'utf8'), a = html.indexOf('scanner-private.js?v='), b = html.search(/<script src="scanner\.js\?v=/);
is('7 scanner.html loads the door before the scanner', a > 0 && b > 0 && a < b);
is('8 the module carries no test aid and no CDN', !/prdmax|PR\.log|cdn\.|unpkg|jsdelivr|__fake/.test(src) && src.includes("TUNNEL = '/vendor/nym-3.1.2/mix-tunnel.js', REQUEST = '/vendor/nym-3.1.2/request.js'") && src.includes('HEDGE_MS = 25000, BUDGET_MS = 90000, EXTRA_MS = 60000, MAX_TUNNELS = 3'));
{ const dict = JSON.parse(fs.readFileSync(D('i18n/ar.json'), 'utf8')).t, missing = Object.keys(AR).filter((k) => dict[k] !== AR[k]);
  const shown = Object.keys(AR).filter((k) => !src.includes(k.replace(/’/g, '&rsquo;')) && !src.includes(k));
  is('9 every sentence of the row is in the Arabic dictionary, and every entry is a sentence the module shows', missing.length === 0 && shown.length === 0, 'missing: ' + missing.slice(0, 2).join(' | ') + ' · not shown: ' + shown.slice(0, 2).join(' | ')); }

// THE MIXNET CODE
{ const ig = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  is('10 three vendor files are pinned by sha256 and the folder is kept out of the repo', Object.keys(NYM_SERVED).sort().join() === 'mix-fetch.js,mix-tunnel.js,request.js' && Object.values(NYM_SERVED).every((h) => /^[0-9a-f]{64}$/.test(h)) && /^dashboard\/vendor\/nym-3\.1\.2\/$/m.test(ig)); }

console.log(`\nprivate-read-regressions: ${fail ? fail + ' FAIL' : 'all ' + pass + ' pass'}`);
process.exit(fail ? 1 : 0);
