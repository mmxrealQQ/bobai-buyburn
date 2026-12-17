#!/usr/bin/env node
// PRIVATE READ for an agent (2026-12-17). Runs one of this skill's scripts with EVERY read it makes sent through the
// Nym mixnet, so the BNB Chain RPC nodes and the two indexes see a mixnet exit and not the machine the agent runs on.
// The same rules as the switch on https://brainonbnb.com/scanner, in Node:
//
//   ONE DOOR, FAIL CLOSED   globalThis.fetch is replaced before the script is loaded. A read goes through the tunnel
//                           or it does not go. No tunnel, no proof, or the package missing: the script is not even
//                           started. There is no fallback to a direct request.
//   PROOF BEFORE THE FIRST  The same echo is asked directly and through the tunnel; only when the far side saw
//   READ                    another address does the script run. The echo is the one direct request, on purpose.
//   A TUNNEL THAT DIES      A read that fails, or has no answer for 30 s, has the tunnel asked for its echo. No
//                           answer: another tunnel is brought up and proven, and the read is sent again (every read
//                           here asks and changes nothing). An answer: the far side is slow or down, nothing changes.
//   WHAT WENT WHERE         On exit one line of JSON on stderr: the exit address, every host read with its count and
//                           median time, and every outbound connection this process opened. A connection straight to
//                           a host that was read through the tunnel is a leak: it is named and the exit code is 4.
//
// The tunnel is Nym's own package, not shipped with this skill (45 MB with its WebAssembly). Install it once:
//   npm install @nymproject/mix-fetch@3.1.2
// Node 22 or newer.
//
// Usage:  node scripts/private.mjs scan <token-or-pool-address>
//         node scripts/private.mjs preflight <token-or-pool-address> --usd 250
//         node scripts/private.mjs route <token-or-pool-address> --usd 250
//         (tiers, ranges as well; the script's own output is unchanged, on stdout)
// Options before the script's name:  --echo=<url>   another echo that answers "ip=…" on a line (default below)
// Exit codes: the script's own; 3 = not private (nothing was read); 4 = a read left directly.
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { leaksOf, hostOf, median, NYM_OWN } from './private-lib.mjs';

const SCRIPTS = ['scan', 'preflight', 'route', 'tiers', 'ranges'];
const WAIT_MS = 90000, SLOW_MS = 30000, PROBE_MS = 10000, UP_MS = 60000, TRIES = 3, MAX_SPARES = 2;
const OPTS = { iprAttemptTimeoutMs: 8000, iprMaxAttempts: 5 };   // an exit that does not answer is left after ~17 s
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), own = [];
while (args[0] && args[0].startsWith('--')) own.push(args.shift());
const ECHO = (own.find((a) => a.startsWith('--echo=')) || '').slice(7) || 'https://brainonbnb.com/cdn-cgi/trace';
const name = args.shift();
const stop = (code, msg) => { console.error(msg); process.exit(code); };
if (!SCRIPTS.includes(name)) stop(2, 'Usage: node scripts/private.mjs <' + SCRIPTS.join('|') + '> <arguments of that script>');

// ---- stdout is the script's answer and nothing else ----
// The tunnel package prints its progress with console.log ("[smolmix] starting tunnel…"), which would land in the
// JSON an agent reads. Whatever is printed from inside the tunnel's own files goes to stderr instead.
for (const k of ['log', 'info', 'debug', 'warn']) {
  const out = console[k].bind(console);
  console[k] = (...a) => (/[\\/]@nymproject[\\/]|smolmix/.test(new Error().stack || '') ? console.error(...a) : out(...a));
}

// ---- every outbound connection of this process, by host (the bypass check) ----
const sockets = [];
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  // (Node hands connect() its arguments in three shapes: an options object, port and host, or its own normalised array)
  try { let o = Array.isArray(a[0]) ? a[0][0] : a[0]; if (typeof o !== 'object' || !o) o = { port: a[0], host: a[1] }; if (o && !o.path) sockets.push(String(o.servername || o.host || 'localhost') + ':' + o.port); } catch { /* a counter never breaks a connection */ }
  return connect.apply(this, a);
};

// ---- the tunnel package, wherever the agent installed it ----
function locate(spec) {
  try { return import.meta.resolve(spec); } catch { /* not beside this skill */ }
  for (const from of [process.cwd(), process.env.NYM_MIX_FETCH_DIR].filter(Boolean)) {
    try { return pathToFileURL(createRequire(path.join(from, 'x.js')).resolve(spec)).href; } catch { /* next place */ }
  }
  return null;
}
const fetchUrl = locate('@nymproject/mix-fetch');
if (!fetchUrl) stop(3, 'NOT PRIVATE, nothing was read: the Nym tunnel is not installed. Run once:  npm install @nymproject/mix-fetch@3.1.2');
const reqUrl = new URL('./request.js', fetchUrl).href;
const tunnelUrl = pathToFileURL(createRequire(fileURLToPath(fetchUrl)).resolve('@nymproject/mix-tunnel')).href;

const direct = globalThis.fetch.bind(globalThis);
const traceOf = (t) => ({ ip: (/^ip=(.+)$/m.exec(t) || [])[1] || '', loc: (/^loc=(.+)$/m.exec(t) || [])[1] || '' });
const R = { private_read: true, echo: ECHO, exit: null, tunnels: 0, swaps: 0, setup_ms: null, hosts: {}, direct: [], refused: 0, tunnel_own: {} };
let mine = null, main = null, serial = 0, spares = 0, swapping = null;

// one tunnel, brought up and PROVEN; each is its own instance of the package (the query makes it one) under its own name
async function tunnel() {
  const n = ++serial; R.tunnels++;
  const [m, q] = await Promise.all([import(tunnelUrl + '?i=' + n), import(reqUrl)]);
  const tun = await m.getMixTunnel();
  const close = () => { try { Promise.resolve(tun.disconnectMixTunnel()).catch(() => {}); } catch { /* it never came up */ } };
  const via = (input, init) => { const signal = q.pickSignal(input, init); if (signal) signal.throwIfAborted();
    return q.withSignal((async () => { const rq = await q.toMixRequest(input, init); if (signal) signal.throwIfAborted(); return q.toResponse(await tun.mixFetch(rq.url, rq.init)); })(), signal); };
  try {
    await tun.setupMixTunnel({ ...OPTS, clientId: 'bsc-pool-depth-' + process.pid + '-' + n });
    const far = traceOf(await (await via(ECHO, { signal: AbortSignal.timeout(WAIT_MS) })).text());
    if (!far.ip || !mine.ip) throw new Error('the echo did not answer, so the route is not proven');
    if (far.ip === mine.ip) throw new Error('the far side still saw this machine\'s own address');
    let retire; const gone = new Promise((res) => { retire = () => { res(); close(); }; });
    return { fetch: via, exit: far, gone, retire, close };
  } catch (e) { close(); throw e; }
}
const within = (p, ms, what) => { let late = false; p.then((t) => { if (late && t && t.close) t.close(); }, () => {});
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => { late = true; rej(new Error(what)); }, ms))]); };
const alive = async (t) => { try { return !!traceOf(await (await t.fetch(ECHO, { signal: AbortSignal.timeout(PROBE_MS) })).text()).ip; } catch { return false; } };
function spare(dead) {
  if (main !== dead) return Promise.resolve();
  if (!swapping) swapping = (async () => {
    try {
      let t = null, last = null;
      for (let i = 0; i < 2 && !t && spares < MAX_SPARES; i++) { spares++; try { t = await within(tunnel(), UP_MS, 'no exit answered in time'); } catch (e) { last = e; } }
      if (!t) throw last || new Error('no exit answered in time');
      main = t; R.exit = t.exit; R.swaps++; dead.retire();
    } catch (e) { main = null; dead.retire(); throw e; } finally { swapping = null; }
  })();
  return swapping;
}
async function carried(href, init) {
  for (let n = 0; ; n++) {
    const t = main; let slow = null, dead = false;
    if (!t) throw new Error('private read has no tunnel: the read was not sent');
    const p = t.fetch(href, { ...(init || {}), signal: AbortSignal.timeout(WAIT_MS) }); p.catch(() => {});
    try {
      const first = await Promise.race([p.then((r) => ({ r })), t.gone.then(() => 'gone'), new Promise((res) => { slow = setTimeout(() => res('slow'), SLOW_MS); })]);
      if (first === 'gone') throw new Error('the tunnel was replaced');
      if (first !== 'slow') return first.r;
      if (await alive(t)) { const late = await Promise.race([p.then((r) => ({ r })), t.gone.then(() => 'gone')]); if (late !== 'gone') return late.r; throw new Error('the tunnel was replaced'); }
      dead = true; throw new Error('the tunnel stopped answering');
    } catch (e) {
      if (n >= 2) throw e;
      if (main === t) { if (!dead && await alive(t)) throw e; await spare(t); }
    } finally { clearTimeout(slow); }
  }
}

// ---- the door: one read at a time to each host (a second read to a busy host costs a connection of its own in the tunnel) ----
const lane = {};
const note = (host, ms, ok) => { const h = R.hosts[host] ||= { reads: 0, failed: 0, ms: [] }; if (ok) { h.reads++; h.ms.push(ms); } else h.failed++; };
globalThis.fetch = function (input, init) {
  let u; try { u = new URL(typeof input === 'string' ? input : input && input.url ? input.url : String(input)); } catch { R.refused++; return Promise.reject(new TypeError('private read: not a URL, not sent')); }
  if (!/^https?:$/.test(u.protocol)) { R.refused++; return Promise.reject(new TypeError('private read: only http(s) is carried, not sent')); }
  // THE TUNNEL'S OWN DIRECTORY goes directly: in Node the tunnel runs in this same process and asks Nym's API for the
  // network's gateways with this same fetch (in a browser it has a worker of its own). That request IS the tunnel
  // coming up, it names no token, and it cannot go through a tunnel that is not there yet. Counted and reported.
  if (NYM_OWN.test(u.host)) { R.tunnel_own[u.host] = (R.tunnel_own[u.host] || 0) + 1; return direct(input, init); }
  const turn = (lane[u.host] || Promise.resolve()).then(async () => {
    const t0 = Date.now();
    try { const r = await carried(typeof input === 'string' ? u.href : input, typeof input === 'string' ? init : undefined); note(u.host, Date.now() - t0, true); return r; }
    catch (e) { note(u.host, 0, false); throw e; }
  });
  lane[u.host] = turn.then(() => {}, () => {});
  return turn;
};

// ---- what went where, on exit ----
process.on('exit', () => {
  const routed = Object.keys(R.hosts), opened = [...new Set(sockets)];
  const leaks = leaksOf(opened, routed, new URL(ECHO).host);
  const out = { ...R, hosts: Object.fromEntries(routed.map((h) => [h, { route: 'mixnet', reads: R.hosts[h].reads, failed: R.hosts[h].failed, median_ms: median(R.hosts[h].ms) }])),
    direct: [{ host: new URL(ECHO).host, why: 'the echo, asked once directly to compare the two addresses' },
      ...Object.entries(R.tunnel_own).map(([host, n]) => ({ host, requests: n, why: 'the tunnel itself: Nym\'s directory of gateways' })),
      ...opened.filter((s) => !routed.includes(hostOf(s)) && hostOf(s) !== new URL(ECHO).host && !NYM_OWN.test(hostOf(s))).map((s) => ({ host: s, why: 'the tunnel itself: its gateway' }))],
    connections_opened: opened, leaks, run_ms: R.t1 ? Date.now() - R.t1 : null };
  delete out.tunnel_own; delete out.t1;
  console.error(JSON.stringify(out));
  if (leaks.length) { console.error('LEAK: this process connected straight to ' + leaks.join(', ')); process.exitCode = 4; }
});

// ---- come up, prove, then run the script ----
const t0 = Date.now();
try {
  mine = traceOf(await (await direct(ECHO, { signal: AbortSignal.timeout(15000) })).text());
  if (!mine.ip) throw new Error('the echo did not answer directly, so no route can be proven');
  let last = null;
  for (let i = 0; i < TRIES && !main; i++) { try { main = await within(tunnel(), UP_MS, 'no exit answered in time'); } catch (e) { last = e; } }
  if (!main) throw last || new Error('no exit answered in time');
  R.exit = main.exit; R.setup_ms = Date.now() - t0;
} catch (e) {
  R.private_read = false; R.error = String(e && e.message || e).slice(0, 200);
  stop(3, 'NOT PRIVATE, nothing was read: ' + R.error);
}
console.error(`private read: on, the far side sees ${R.exit.ip}${R.exit.loc ? ' (' + R.exit.loc + ')' : ''}, not this machine. ${R.tunnels} tunnel(s), ${(R.setup_ms / 1000).toFixed(1)} s.`);
process.argv = [process.argv[0], path.join(HERE, name + '.mjs'), ...args];
R.t1 = Date.now();                                                    // the report on exit says how long the script ran
await import(pathToFileURL(path.join(HERE, name + '.mjs')).href);
// the script has printed its answer; reads still under way end with it
const pending = () => Promise.allSettled(Object.values(lane));
await pending();
if (main) main.close();
process.exit(process.exitCode ?? 0);
