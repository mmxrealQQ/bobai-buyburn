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
  mixFetch: async (url) => { const F = globalThis.__fake, h = new URL(url).host; F.via.push([n, String(url)]);
    F.busy[h] = (F.busy[h] || 0) + 1; F.peak[h] = Math.max(F.peak[h] || 0, F.busy[h]); F.all = Math.max(F.all || 0, Object.values(F.busy).reduce((a, b) => a + b, 0));
    await new Promise((r) => setTimeout(r, 15)); F.busy[h]--;
    if (String(url).includes('fail-this')) throw new Error('the far side closed');
    return 'ip=' + (plan.sameIp ? '203.0.113.9' : '198.51.100.' + n) + '\\nloc=T' + n + '\\n'; },
  disconnectMixTunnel: async () => { globalThis.__fake.closed.push(n); },
});`;
const FAKE_REQUEST = `export const pickSignal = (input, init) => init && init.signal;
export const toMixRequest = async (input, init) => ({ url: String(input && input.url ? input.url : input), init: { method: (init && init.method) || 'GET' } });
export const toResponse = (raw) => new Response(raw);
export const withSignal = (work) => work;`;
const el = () => { const kids = {}, e = { style: {}, kids, hidden: false, textContent: '', innerHTML: '', className: '', open: false, on: {},
  setAttribute() {}, getAttribute: () => null, appendChild() {}, insertBefore() {}, addEventListener(t, f) { e.on[t] = f; }, querySelector: (s) => (kids[s] ||= el()) }; e.parentNode = e; return e; };
async function race(plan, { hedge = 250, budget = 900, waitMs = 3500 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prd-race-')), g = globalThis, direct = [];
  fs.writeFileSync(path.join(dir, 'tunnel.mjs'), FAKE_TUNNEL); fs.writeFileSync(path.join(dir, 'request.mjs'), FAKE_REQUEST);
  g.__fake = { n: 0, plan, opts: [], via: [], closed: [], busy: {}, peak: {}, all: 0 };
  let reloads = 0; const row = el(), anchor = el();
  delete g.sessionStorage;
  g.window = { fetch: async (u) => { direct.push(String(u && u.url ? u.url : u)); return new Response('ip=203.0.113.9\nloc=XX\n'); } };
  g.location = { origin: 'https://site.test', href: 'https://site.test/scanner', host: 'site.test', search: '', reload() { reloads++; } };
  g.localStorage = { getItem: () => '1', setItem() {}, removeItem() {} };
  g.XMLHttpRequest = class { open() {} }; g.MutationObserver = class { observe() {} };
  g.document = { readyState: 'complete', documentElement: {}, head: el(), createElement: (t) => (t === 'div' ? row : el()), getElementById: (i) => (i === 'sc-status' ? anchor : null) };
  const copy = src.replace("TUNNEL = '/vendor/nym-3.1.2/mix-tunnel.js'", () => 'TUNNEL = ' + JSON.stringify(pathToFileURL(path.join(dir, 'tunnel.mjs')).href))
    .replace("REQUEST = '/vendor/nym-3.1.2/request.js'", () => 'REQUEST = ' + JSON.stringify(pathToFileURL(path.join(dir, 'request.mjs')).href))
    .replace('HEDGE_MS = 25000, BUDGET_MS = 90000', () => `HEDGE_MS = ${hedge}, BUDGET_MS = ${budget}`);
  const file = path.join(dir, 'module.mjs'); fs.writeFileSync(file, copy);
  const changed = copy !== src && copy.includes(`HEDGE_MS = ${hedge}, BUDGET_MS = ${budget}`) && !copy.includes('/vendor/');
  await import(pathToFileURL(file).href);
  const PR = g.window.__privateRead, f = g.window.fetch, msg = () => row.querySelector('#prd-msg').textContent;
  const settled = async () => { const t = Date.now(); while (PR.state === 'connecting' && Date.now() - t < waitMs) await new Promise((r) => setTimeout(r, 10)); return Date.now() - t; };
  const read = async () => { try { await f('https://bsc.publicnode.com', { method: 'POST', body: '{}' }); return 'tunnel ' + (g.__fake.via.filter((v) => v[1].includes('publicnode')).pop() || ['?'])[0]; } catch (e) { return 'refused: ' + String(e && e.message || e).slice(0, 50); } };
  const snap = async () => ({ state: PR.state, why: PR.why, error: PR.error, tunnels: PR.tunnels, exit: PR.exit && PR.exit.ip, msg: msg(), againHidden: row.querySelector('#prd-again').hidden, read: await read(),
    closed: [...g.__fake.closed], opts: g.__fake.opts.slice(), started: g.__fake.n, reloads, echoDirect: direct.filter((u) => u.includes('/cdn-cgi/trace')).length, leaked: direct.filter((u) => /publicnode|gopluslabs|\/api\//.test(u)).length });
  const ms = await settled(), first = await snap();
  return { changed, ms, ...first, fetch: f, fake: g.__fake, again: async () => { row.querySelector('#prd-again').on.click(); await new Promise((r) => setTimeout(r, 5)); const during = PR.state; await settled(); return { during, ...(await snap()) }; },
    later: async (wait) => { await new Promise((r) => setTimeout(r, wait)); return snap(); }, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
{ const a = await race([{ ms: 30 }]);
  is('1c one tunnel comes up and proves its route: it carries the reads, and the echo was asked directly once', a.changed && a.state === 'on' && a.tunnels === 1 && a.exit === '198.51.100.1' && a.read === 'tunnel 1' && a.echoDirect === 1 && a.leaked === 0 && a.reloads === 0, JSON.stringify(a));
  is('1d the tunnel is told to leave an exit that does not answer and try the next', a.opts[0] && a.opts[0].iprAttemptTimeoutMs === 8000 && a.opts[0].iprMaxAttempts === 5, JSON.stringify(a.opts));
  a.done();
  const b = await race([{ hang: true }, { ms: 30 }], { hedge: 60 });
  is('1e a first tunnel that is neither up nor down gets a second beside it, and the second carries the reads', b.state === 'on' && b.tunnels === 2 && b.read === 'tunnel 2' && b.exit === '198.51.100.2' && b.ms >= 55 && b.reloads === 0, JSON.stringify(b));
  b.done();
  const c = await race([{ err: 'operation timed out', ms: 20 }, { ms: 20 }], { hedge: 400 });
  is('1f a tunnel that fails is replaced at once, without waiting and without a reload', c.state === 'on' && c.tunnels === 2 && c.read === 'tunnel 2' && c.ms < 300 && c.reloads === 0, JSON.stringify(c));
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
  is('1l the module holds no page reload for a failed connection, and sets a tunnel up in one place', !/sessionStorage|bobai-private-read-retry/.test(src) && src.split('setupMixTunnel(').length === 2 && src.split('location.reload()').length === 2 && /if \(!on\) \{ want = false; if \(PR\.state !== 'off'\) \{ location\.reload\(\)/.test(src)); }
const on = await door(true), off = await door(false);
const leaked = on.sent.filter((u) => /publicnode|blastapi|gopluslabs|\/api\//.test(u));
is('1 switch on, tunnel down: a read to an RPC node and to /api/ is refused, and nothing of it is sent directly', /^refused/.test(on.rpc) && /^refused/.test(on.api) && leaked.length === 0 && on.state === 'failed', JSON.stringify({ rpc: on.rpc, api: on.api, leaked, state: on.state }));
is('1b switch off: the same reads go directly (so pin 1 can fail)', off.rpc === 'answered' && off.api === 'answered' && off.sent.some((u) => u.includes('publicnode')) && off.sent.some((u) => u.includes('/api/best-route')), JSON.stringify(off.sent));
// (the echo is asked only once the tunnel code has loaded, which it cannot here: the browser check counts it)
is('2 this site\'s own files go directly in both states, and with the switch off no echo is asked', on.own === 'answered' && off.own === 'answered' && on.sent.includes('/i18n/ar.json') && off.sent.filter((u) => u.includes('/cdn-cgi/trace')).length === 0, JSON.stringify(on.sent));
is('3 switch on: the archive node and the quick card are refused at once and counted; off: they go as always', /left out/.test(on.heavy1) && /left out/.test(on.heavy2) && Object.keys(on.leftOut).length === 2 && off.heavy1 === 'answered' && off.heavy2 === 'answered', JSON.stringify({ on: [on.heavy1, on.heavy2], off: [off.heavy1, off.heavy2] }));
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
is('8 the module carries no test aid and no CDN', !/prdmax|PR\.log|cdn\.|unpkg|jsdelivr|__fake/.test(src) && src.includes("TUNNEL = '/vendor/nym-3.1.2/mix-tunnel.js', REQUEST = '/vendor/nym-3.1.2/request.js'") && src.includes('HEDGE_MS = 25000, BUDGET_MS = 90000, MAX_TUNNELS = 3'));
{ const dict = JSON.parse(fs.readFileSync(D('i18n/ar.json'), 'utf8')).t, missing = Object.keys(AR).filter((k) => dict[k] !== AR[k]);
  const shown = Object.keys(AR).filter((k) => k !== 'left out while Private read is on' && !src.includes(k.replace(/’/g, '&rsquo;')) && !src.includes(k));
  is('9 every sentence of the row is in the Arabic dictionary, and every entry is a sentence the module shows', missing.length === 0 && shown.length === 0, 'missing: ' + missing.slice(0, 2).join(' | ') + ' · not shown: ' + shown.slice(0, 2).join(' | ')); }

// THE MIXNET CODE
{ const ig = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  is('10 three vendor files are pinned by sha256 and the folder is kept out of the repo', Object.keys(NYM_SERVED).sort().join() === 'mix-fetch.js,mix-tunnel.js,request.js' && Object.values(NYM_SERVED).every((h) => /^[0-9a-f]{64}$/.test(h)) && /^dashboard\/vendor\/nym-3\.1\.2\/$/m.test(ig)); }

console.log(`\nprivate-read-regressions: ${fail ? fail + ' FAIL' : 'all ' + pass + ' pass'}`);
process.exit(fail ? 1 : 0);
