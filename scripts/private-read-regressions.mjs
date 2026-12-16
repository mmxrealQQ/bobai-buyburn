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
// ONE MORE TRY ON A FRESH PAGE (2026-12-16, found on live: a second setupMixTunnel in the same page is refused by the
// tunnel code, "can only be called once per WASM module instance"): the first failure reloads the page once and sends
// nothing directly; a failure on the reloaded page is shown as failed, with no further reload.
{ const first = await door(true, {}), second = await door(true, { 'bobai-private-read-retry': 'operation timed out' });
  const leak = (r) => r.sent.filter((u) => /publicnode|blastapi|gopluslabs|\/api\//.test(u)).length;
  is('1c the first failed connection reloads the page once, the second is shown as failed; neither sends a read directly', first.reloads === 1 && first.state === 'connecting' && second.reloads === 0 && second.state === 'failed' && leak(first) === 0 && leak(second) === 0, JSON.stringify({ first: [first.reloads, first.state], second: [second.reloads, second.state] }));
  is('1d the tunnel is set up once per page: the module calls setupMixTunnel in one place', src.split('setupMixTunnel(').length === 2); }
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
is('8 the module carries no test aid and no CDN', !/prdmax|PR\.log|cdn\.|unpkg|jsdelivr/.test(src) && src.includes("VENDOR = '/vendor/nym-3.1.2/mix-fetch.js'"));
{ const dict = JSON.parse(fs.readFileSync(D('i18n/ar.json'), 'utf8')).t, missing = Object.keys(AR).filter((k) => dict[k] !== AR[k]);
  const shown = Object.keys(AR).filter((k) => k !== 'left out while Private read is on' && !src.includes(k.replace(/’/g, '&rsquo;')) && !src.includes(k));
  is('9 every sentence of the row is in the Arabic dictionary, and every entry is a sentence the module shows', missing.length === 0 && shown.length === 0, 'missing: ' + missing.slice(0, 2).join(' | ') + ' · not shown: ' + shown.slice(0, 2).join(' | ')); }

// THE MIXNET CODE
{ const ig = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  is('10 three vendor files are pinned by sha256 and the folder is kept out of the repo', Object.keys(NYM_SERVED).sort().join() === 'mix-fetch.js,mix-tunnel.js,request.js' && Object.values(NYM_SERVED).every((h) => /^[0-9a-f]{64}$/.test(h)) && /^dashboard\/vendor\/nym-3\.1\.2\/$/m.test(ig)); }

console.log(`\nprivate-read-regressions: ${fail ? fail + ' FAIL' : 'all ' + pass + ' pass'}`);
process.exit(fail ? 1 : 0);
