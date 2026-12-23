// PRIVATE READ (2026-12-16). A switch on the scanner: while it is on, every read this page makes
// (the BNB Chain RPC nodes, the two outside APIs, our own /api/*) leaves through the Nym mixnet, so the far side sees a
// mixnet exit and not the visitor's address. Off is the page as it always was.
//
// How it holds:
//   - ONE DOOR. window.fetch is wrapped before scanner.js runs. With the switch on, a read either goes through the
//     tunnel or does not go at all: while the tunnel connects the read waits, and if the tunnel fails the read fails.
//     There is no fallback to a direct request (fail closed).
//   - PROOF, not a promise. After connecting, the page asks the same echo (/cdn-cgi/trace, our own host) directly and
//     through the tunnel. Only if the two addresses differ is the switch shown as on.
//   - THE EXCEPTIONS ARE NAMED. Files of this site itself (scripts, styles, pictures, /i18n) load directly: the host
//     that served the page has seen the visitor already. The echo above is asked directly once, on purpose.
//   - The tunnel code (18 MB, WebAssembly) loads only when the switch is turned on, never with the page.
//   - MORE THAN ONE TUNNEL, NO RELOAD (2026-12-17). A tunnel is one worker with its own WebAssembly, and a page can
//     hold several: each import of the tunnel module under another query is another instance. So a tunnel that does
//     not come up no longer costs a page reload. One starts at once; if it is neither up nor down after HEDGE_MS a
//     second starts beside it; one that fails is replaced, up to MAX_TUNNELS in all. The first to PROVE its route is
//     the one the page reads through, the others are closed. After BUDGET_MS without a proven route the page says so,
//     with the reason the tunnel gave, and offers one button to try again. Measured that day: six of six connections
//     failed, every one at the exit ("connecting to IPR … timed out"), and the page then waited 2 x 130 s to say so.
// Every new class and id carries the prefix prd-.
const KEY = 'bobai-private-read', TUNNEL = '/vendor/nym-3.1.2/mix-tunnel.js', REQUEST = '/vendor/nym-3.1.2/request.js', WAIT_MS = 90000;
const HEDGE_MS = 25000, BUDGET_MS = 90000, EXTRA_MS = 60000, MAX_TUNNELS = 3;
// ONE MORE MINUTE FOR A TUNNEL THAT IS STILL UNDER WAY (2026-12-20). Measured in Firefox on a two-core laptop: the
// tunnel reads the mixnet's list of nodes (886 KB) and works on it for anything between 0.7 s and a minute, then the
// exit answers after 4 to 16 s; four bare tunnels on 19.12. came up after 41, 50, 98 and 107 s. Two of them the page
// would have called "Not private" at 90 s although they were seconds from done. So when the set time ends and a
// tunnel has neither come up nor failed, the page waits EXTRA_MS more, once, and says so; a tunnel that has failed
// gets nothing extra. Nothing else changes: no read leaves before a route is proven.
// FIREFOX WAITS LONGER FOR A SECOND TUNNEL (2026-12-23). Measured on the live page in Firefox on a two-core laptop,
// three pairs of runs: with a second tunnel at HEDGE_MS beside the first, "On" after 75 s, never (151 s) and 108 s;
// with none beside it, 79, 30 and 74 s. A tunnel alone was up in about 30 s, or had failed by itself after about
// 46 s and was replaced. Three pairs are a hint and no proof, so the change is small: in Firefox a second tunnel
// beside one that is still working starts after a minute instead of 25 s. A tunnel that fails is replaced at once
// there as everywhere, and no other browser is touched.
const HEDGE_FIREFOX_MS = 60000, FIREFOX = /\bFirefox\/\d/.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');
// an exit that does not answer is left after 8 s per protocol version (about 17 s), and the tunnel tries the next
const TUNNEL_OPTS = { iprAttemptTimeoutMs: 8000, iprMaxAttempts: 5 };
// the three RPC nodes a scan reads (scanner-chain.js: RPCS[0], RPCS[1], LOGS_RPCS[0]); their connections are opened at connect
// (BNB Chain's own node, which a scan asks once at its end for the second witness, is NOT opened here: 19.12., with
// its connection opened at connect, the read a minute and a half later was canceled in three scans of three.)
const WARM_RPC = ['bsc.publicnode.com', 'bsc-rpc.publicnode.com', 'bsc.api.pocket.network', 'bsc-mainnet.public.blastapi.io'];
const direct = window.fetch.bind(window);
const PR = window.__privateRead = { state: 'off', exit: null, flows: {}, clear: {}, blocked: 0, pending: 0, setupMs: null, error: null, why: null, tunnels: 0 };
let want = false; try { want = localStorage.getItem(KEY) === '1'; } catch { /* no storage: off */ }
let ready = null, main = null, mineAddr = null, paint = () => {};
// a read with no answer after SLOW_MS has the tunnel asked whether it lives (PROBE_MS for the echo); at most
// MAX_SPARES tunnels are brought up in place of one that died, in the life of a page
const SLOW_MS = 30000, PROBE_MS = 10000, MAX_SPARES = 3;

const ownFile = (u) => u.origin === location.origin && !u.pathname.startsWith('/api/');
const note = (book, host, ms, ok) => { const f = book[host] ||= { n: 0, fail: 0, ms: [] }; f.n++; if (!ok) f.fail++; else if (f.ms.push(ms) > 200) f.ms.shift(); };
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// ONE READ AT A TIME TO EACH HOST (measured 2026-12-17, twelve reads to one RPC node through one tunnel): one after
// another they take about 0.6 s each on the connection that is open; four sent at once take 0.6 s, 2.5 s, 2.1 s and
// 3.7 s, eight at once 4 to 11 s each. The tunnel gives every read that finds the connection busy a connection of
// its own, with its own handshake through the mixnet, and does not keep it. So reads to the same host wait their
// turn here; reads to different hosts still travel side by side. A scan made the same reads faster this way than
// sent together. (Leaving out the mixnet's own delays and cover traffic was measured too: 0.53 s, 0.66 s and 0.61 s
// a read, no gain, so both stay on.)
const lane = {};
// A TUNNEL THAT STOPS ANSWERING IN THE MIDDLE OF A SCAN (seen 2026-12-17: after 26 reads every read ran into its 90 s
// limit, "IO error: connect attempt timed out", and the scan never ended). A read that fails, or has no answer after
// SLOW_MS, first asks the tunnel the one thing it has answered before: the echo. An answer means the tunnel lives and
// the far side is slow or down, and nothing changes: the read waits on, or fails as it would have. No answer means
// the tunnel is gone: another one is brought up and PROVEN like the first (spare, below), and the read is sent again
// through it. Every read of this page asks and changes nothing, so sending one twice is safe. Never directly.
async function alive(t) {
  try { return !!traceOf(await (await t.fetch(location.origin + '/cdn-cgi/trace', { signal: AbortSignal.timeout(PROBE_MS) })).text()).ip; } catch { return false; }
}
async function carried(href, init) {
  for (let n = 0; ; n++) {
    await ready;                                                      // a new connection ("Try again") is waited for; a failed one refuses the read
    const t = main; let slow = null, gone = false;
    if (!t) throw new Error('private read has no tunnel');
    const p = t.fetch(href, { ...(init || {}), signal: AbortSignal.timeout(WAIT_MS) });   // the page's own 7-20 s limits are for direct reads; the wait for a turn is not counted
    p.catch(() => {});                                                // it may lose the race below; that is no unhandled error
    try {
      const first = await Promise.race([p.then((r) => ({ r })), t.gone.then(() => 'gone'), new Promise((res) => { slow = setTimeout(() => res('slow'), SLOW_MS); })]);
      if (first === 'gone') throw new Error('the tunnel was replaced');
      if (first !== 'slow') return first.r;
      if (await alive(t)) { const late = await Promise.race([p.then((r) => ({ r })), t.gone.then(() => 'gone')]); if (late !== 'gone') return late.r; throw new Error('the tunnel was replaced'); }
      gone = true; throw new Error('the tunnel stopped answering');
    } catch (e) {
      if (n >= 2) throw e;                                            // two other tunnels have not carried it either
      if (main === t) { if (!gone && await alive(t)) throw e; await spare(t); }   // spare() rejects when no other tunnel comes up
    } finally { clearTimeout(slow); }
  }
}
// THE SPARE: one for all the reads that are waiting, never one each. It is brought up with the same proof as the
// first tunnel, takes over, and the dead one is closed. At most MAX_SPARES in the life of a page; when none comes up
// the switch shows "Not private" as after a failed connection, and the reads fail. They are never sent directly.
let swapping = null, spares = 0;
function spare(dead) {
  if (main !== dead) return Promise.resolve();                        // another read has brought one up already
  if (!swapping) swapping = (async () => {
    PR.swapping = true; paint();
    try {
      let t = null, last = null;
      for (let i = 0; i < 2 && !t && spares < MAX_SPARES; i++) {
        spares++; PR.tunnels++; paint();
        let late = false; const up = tunnel(location.origin + '/cdn-cgi/trace', mineAddr);
        up.then((x) => { if (late) x.close(); }, () => {});          // one that comes up after its time is closed, not kept
        try { t = await Promise.race([up, new Promise((_, rej) => setTimeout(() => rej(new Error('no exit answered in time')), BUDGET_MS))]); } catch (e) { late = true; last = e; }
      }
      if (!t) throw last || new Error('no exit answered in time');
      main = t; PR.exit = { ip: t.exit.ip, loc: t.exit.loc }; PR.swaps = (PR.swaps || 0) + 1;
      dead.retire(); warmAll();
    } catch (e) {
      PR.state = 'failed'; PR.error = String(e && e.message || e).slice(0, 160); PR.why = whyOf(PR.error);
      ready = Promise.reject(e); ready.catch(() => {}); dead.retire();
      throw e;
    } finally { PR.swapping = false; swapping = null; paint(); }
  })();
  return swapping;
}
async function through(href, init, host, count = true) {
  await ready;                                                        // rejects if the tunnel is down: the read fails, it never goes direct
  PR.pending++;
  const turn = (lane[host] || Promise.resolve()).then(async () => {
    await ready;                                                      // "Try again" may have brought another tunnel in the meantime
    const t = performance.now();
    try {
      const r = await carried(href, init);
      if (count) { note(PR.flows, host, Math.round(performance.now() - t), true); paint(); }
      return r;
    } catch (e) { if (count) { note(PR.flows, host, 0, false); paint(); } throw e; }
  });
  lane[host] = turn.then(() => {}, () => {});                         // the next read goes on whether this one was answered or not
  try { return await turn; } finally { PR.pending--; }
}
// with the switch off a read goes as it always did; only its time is kept, so the two ways can be set side by side
const timed = (host, p) => { const t = performance.now(); PR.pending++; p.then(() => { PR.pending--; note(PR.clear, host, Math.round(performance.now() - t), true); }, () => { PR.pending--; note(PR.clear, host, 0, false); }); return p; };

// LEFT OUT WHILE PRIVATE: ONE READ, and it is no part of the scan's answer. It is refused here at once, never sent
// directly, and the row names it.
//   - /api/preflight: the quick first card, a preview the scan itself replaces. Through the tunnel it arrived after
//     44 s (16.12.) and 36 s (17.12.), when the scan had passed it.
// Until 17.12. the age of the contracts was left out too: the archive node answered 1.2 MB (67 s, its retry another
// 90 s). The chain layer asks that in two words a block now (scanner-chain.js, codeAtCall): three reads, 28 KB and
// 8.5 s through the tunnel, measured that day, beside the scan's other reads. So it is read like everything else.
const LEFT_OUT = [
  { name: 'the quick first card', test: (u) => u.origin === location.origin && u.pathname === '/api/preflight' },
];
PR.leftOut = {};
window.fetch = function (input, init) {
  let u; try { u = new URL(typeof input === 'string' ? input : input && input.url ? input.url : String(input), location.href); } catch { return direct(input, init); }
  if (!/^https?:$/.test(u.protocol) || ownFile(u)) return direct(input, init);
  if (!want) return timed(u.host, direct(input, init));
  const out = LEFT_OUT.find((x) => x.test(u));
  if (out) { PR.leftOut[out.name] = (PR.leftOut[out.name] || 0) + 1; return Promise.reject(new TypeError('left out while private read is on: ' + out.name)); }
  if (typeof input !== 'string' && input && input.url) return through(input, undefined, u.host);
  return through(u.href, init, u.host);
};
// the page uses fetch only; an XMLHttpRequest to another host while the switch is on would be a way round, so it stops
const xopen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (m, url, ...rest) {
  let u = null; try { u = new URL(url, location.href); } catch { /* let the browser refuse it */ }
  if (want && u && !ownFile(u)) { PR.blocked++; throw new Error('private read is on: this request would leave directly'); }
  return xopen.call(this, m, url, ...rest);
};

const traceOf = (t) => ({ ip: (/^ip=(.+)$/m.exec(t) || [])[1] || '', loc: (/^loc=(.+)$/m.exec(t) || [])[1] || '' });
// ONE TUNNEL, brought up and PROVEN: its own instance of the tunnel module (the query makes it one), the echo asked
// through it, and only an address that differs from the visitor's counts. Resolves to the tunnel's fetch.
let serial = 0;
// the lowest free number of twelve; where the browser has no Web Locks, the tunnel's count in this page (then two
// tabs can still meet at the gateway, as they did before)
const SEATS = 12, held = new Set();
async function takeSeat() {
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  for (let no = 1; no <= SEATS; no++) {
    if (held.has(no)) continue;
    if (!locks) { held.add(no); return { no, free: () => held.delete(no) }; }
    const free = await new Promise((res) => {
      locks.request('bobai-private-read-' + no, { ifAvailable: true }, (lock) => {
        if (!lock) { res(null); return undefined; }
        return new Promise((release) => res(release));                 // the lock is held until release() is called
      }).catch(() => res(null));
    });
    if (free) { held.add(no); return { no, free: () => { held.delete(no); free(); } }; }
  }
  throw new Error('too many private-read tunnels are open in this browser');
}
async function tunnel(echo, mine) {
  // the query is a plain count, 1, 2, 3 … from each page load on: another instance in this page, and the SAME address
  // on the next visit, so the browser keeps the 18 MB it has loaded. (Until 17.12. evening it carried the time, and
  // every turn of the switch loaded the tunnel code again.)
  const [m, q] = await Promise.all([import(TUNNEL + '?i=' + (++serial)), import(REQUEST)]);
  const tun = await m.getMixTunnel();
  // A NAME OF ITS OWN AT THE GATEWAY (17.12. late: "gateway returned an error response: There is already an open
  // connection to this client", with three tunnels of one page under way). Without a clientId every tunnel of this
  // site, in this page and in any other tab, comes to the gateway with the same stored keys, and the gateway takes
  // one of them. Each tunnel takes the lowest number no other tunnel in this browser holds (a Web Lock, kept until the
  // tunnel is closed or its tab is), and that number is its client: at most a dozen sets of keys are ever stored.
  const seat = await takeSeat();
  const close = () => { seat.free(); try { Promise.resolve(tun.disconnectMixTunnel()).catch(() => {}); } catch { /* it never came up */ } };
  // fetch() as the tunnel package itself builds it (mix-fetch.js), on this instance instead of the shared one
  const fetchVia = (input, init) => { const signal = q.pickSignal(input, init); if (signal) signal.throwIfAborted();
    return q.withSignal((async () => { const rq = await q.toMixRequest(input, init); if (signal) signal.throwIfAborted(); return q.toResponse(await tun.mixFetch(rq.url, rq.init)); })(), signal); };
  try {
    await tun.setupMixTunnel({ ...TUNNEL_OPTS, clientId: 'bobai-private-read-' + seat.no });
    const far = await fetchVia(echo, { signal: AbortSignal.timeout(WAIT_MS) }).then((r) => r.text()).then(traceOf);
    if (!far.ip || !mine.ip) throw new Error('the echo did not answer, so the route is not proven');
    if (far.ip === mine.ip) throw new Error('the far side still saw your own address');
    // `gone` settles when this tunnel is retired: a read still waiting on it then stops waiting and is sent again
    let retire; const gone = new Promise((res) => { retire = () => { res(); close(); }; });
    return { fetch: fetchVia, exit: far, close, gone, retire };
  } catch (e) { close(); throw e; }
}
// why it did not come up, in the three cases the page can tell apart
const whyOf = (msg) => /insufficient to route/i.test(msg) ? 'noroute' : /timed out|no exit/i.test(msg) ? 'noexit' : 'other';
let round = 0;
// the hosts a scan reads, opened on the tunnel that carries the reads (at connect, and again on a spare)
function warmAll() {
  // the first read to a host costs about ten seconds (name, connection, TLS, all inside the tunnel): pay it now
  const warm = (href, init, host) => through(href, init, host, false).catch(() => {});
  // EVERY HOST A SCAN READS, not two of them (measured 2026-12-17 in a scan's own timeline: the first read to the log
  // node took 6.9 s, to the second RPC node 23 s, to the pool index 6.5 s, each in the middle of the scan). The
  // reads name no token: a block number, a list of chains, an index page of the zero address.
  const head = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' };
  for (const h of WARM_RPC) warm('https://' + h, head, h);
  warm('https://api.gopluslabs.io/api/v1/supported_chains', undefined, 'api.gopluslabs.io');
  warm('https://api.dexscreener.com/latest/dex/tokens/0x0000000000000000000000000000000000000000', undefined, 'api.dexscreener.com');
}
function connect() {
  PR.state = 'connecting'; PR.error = null; PR.why = null; PR.exit = null; PR.tunnels = 0; PR.swaps = 0; PR.swapping = false; PR.slow = false; spares = 0;
  if (main) { main.retire(); main = null; } paint();
  const t0 = performance.now(), mine_ = ++round;
  ready = (async () => {
    const echo = location.origin + '/cdn-cgi/trace';
    const mine = mineAddr = await direct(echo, { cache: 'no-store' }).then((r) => r.text()).then(traceOf);
    return new Promise((resolve, reject) => {
      let live = 0, over = false, last = '';
      const end = (fn, v) => { if (over) return; over = true; clearTimeout(hedge); clearTimeout(budget); PR.slow = false; fn(v); };
      const start = () => {
        if (over || PR.tunnels >= MAX_TUNNELS) return;
        PR.tunnels++; live++; paint();
        tunnel(echo, mine).then((t) => { if (over) t.close(); else end(resolve, t); },   // a tunnel that comes up after the race is closed, not kept
          (e) => { live--; last = String(e && e.message || e); if (over) return; if (PR.tunnels < MAX_TUNNELS) start(); else if (live === 0) end(reject, new Error(last)); });
      };
      const hedge = setTimeout(start, FIREFOX ? HEDGE_FIREFOX_MS : HEDGE_MS);
      const giveUp = () => end(reject, new Error(last || 'no exit answered in time'));
      let budget = setTimeout(() => { if (over) return; if (live > 0) { PR.slow = true; paint(); budget = setTimeout(giveUp, EXTRA_MS); } else giveUp(); }, BUDGET_MS);
      start();
    });
  })();
  ready.then((t) => {
    if (mine_ !== round) { t.close(); return; }                         // a later try has taken over
    main = t; PR.exit = { ip: t.exit.ip, loc: t.exit.loc }; PR.setupMs = Math.round(performance.now() - t0);
    PR.state = 'on'; paint();
    warmAll();
  }, (e) => {
    if (mine_ !== round) return;
    // shown as it is: nothing was sent directly, and nothing is tried behind the visitor's back. "Try again" starts
    // fresh tunnels in this same page.
    PR.state = 'failed'; PR.error = String(e && e.message || e).slice(0, 160); PR.why = whyOf(PR.error); paint();
  });
  return ready;
}
function turn(on) {
  if (on === want) return;
  try { on ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch { /* the choice lasts for this visit only */ }
  // off needs a fresh page: reads already waiting belong to the tunnel, and the tunnel is one per page
  if (!on) { want = false; if (PR.state !== 'off') { location.reload(); return; } paint(); return; }
  want = true; connect();
}
if (want) connect();

// ---- the row under the scan box: a name, one sentence, one live figure, one switch ----
const CSS = `.prd-row{display:flex;align-items:flex-start;gap:10px;margin:14px auto 0;max-width:560px;text-align:left;font-size:.72rem;line-height:1.5;color:var(--muted)}
.prd-sw{flex:none;position:relative;width:38px;height:22px;margin-top:1px;border-radius:11px;border:1px solid var(--border);background:rgba(255,255,255,.06);cursor:pointer;padding:0;transition:background .2s,border-color .2s}
.prd-sw::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--muted);transition:transform .2s,background .2s}
.prd-sw[aria-checked="true"]{background:rgba(240,185,11,.22);border-color:var(--gold)}
.prd-sw[aria-checked="true"]::after{transform:translateX(16px);background:var(--gold)}
.prd-sw:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.prd-txt{min-width:0}.prd-txt b{color:var(--text);font-weight:600}
.prd-st{display:block;margin-top:2px;min-height:1.5em}
.prd-st.prd-on{color:#3fe09a}.prd-st.prd-wait{color:var(--gold)}.prd-st.prd-bad{color:#ff8f6b}
.prd-again{margin:0 0 0 4px;padding:1px 9px;border-radius:8px;border:1px solid var(--gold);background:none;color:var(--gold);font:inherit;font-weight:600;cursor:pointer}.prd-again[hidden]{display:none}
.prd-again:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.prd-rep{margin-top:4px}.prd-rep summary{cursor:pointer;color:var(--muted)}
.prd-rep table{border-collapse:collapse;margin-top:6px;font-size:.68rem}.prd-rep td{padding:2px 12px 2px 0;white-space:nowrap}
.prd-rep table.prd-kv td:first-child{white-space:normal}.prd-rep p{margin:6px 0 0}.prd-rep a{color:var(--gold)}.prd-rep .prd-warn{color:#ff8f6b}
.prd-rep table.prd-hosts{width:100%}.prd-rep table.prd-hosts td{padding-right:8px}.prd-rep table.prd-hosts td:first-child{white-space:normal;word-break:break-all}
.prd-days{margin-left:6px}.prd-days i{display:inline-block;width:8px;height:8px;margin:0 2px 0 0;border-radius:2px;background:#3fe09a}.prd-days i.prd-no{background:#ff8f6b}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function mount() {
  const anchor = document.getElementById('sc-status'); if (!anchor || document.getElementById('prd-row')) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const row = document.createElement('div'); row.className = 'prd-row'; row.id = 'prd-row';
  row.innerHTML = '<button class="prd-sw" id="prd-sw" type="button" role="switch" aria-checked="false" aria-labelledby="prd-name"></button>'
    // WORDS AND FIGURES APART (the Arabic twin): every sentence is a text of its own that the dictionary knows whole;
    // what changes (an address, a count, a time, a host) stands in a [data-noar] piece beside it.
    + '<div class="prd-txt"><b id="prd-name">Private read</b> <span>Send this page&rsquo;s reads through the Nym mixnet, so the RPC nodes see a mixnet exit and not your address. Connecting takes up to two and a half minutes and a scan two to three minutes. Left out while it is on: the quick first card.</span>'
    + '<span class="prd-st" id="prd-st" role="status" aria-live="polite"><span id="prd-msg"></span> <span id="prd-fig"></span> <button class="prd-again" id="prd-again" type="button" hidden>Try again</button></span>'
    + '<details class="prd-rep" id="prd-rep" hidden><summary>What went where</summary><div id="prd-rep-b"></div></details>'
    // MEASURED EVERY DAY (2026-12-17): one real run of this page through the mixnet a day, watched from outside the page
    // (scripts/private-read-daily.mjs writes /api-private-read.json). Shown with the switch off too: it is the proof a
    // reader can look at before turning anything on. Loaded when it is opened, from this site's own file.
    + '<details class="prd-rep" id="prd-day"><summary>Measured every day</summary><div id="prd-day-b"></div></details></div>';
  anchor.parentNode.insertBefore(row, anchor.nextSibling);
  const sw = row.querySelector('#prd-sw'), stEl = row.querySelector('#prd-st'), msg = row.querySelector('#prd-msg'), fig = row.querySelector('#prd-fig'), rep = row.querySelector('#prd-rep'), repB = row.querySelector('#prd-rep-b');
  const again = row.querySelector('#prd-again');
  sw.addEventListener('click', () => turn(!want));
  again.addEventListener('click', () => { if (want && PR.state === 'failed') connect(); });
  // the failed line names the reason the tunnel gave, in the three cases the page can tell apart
  const SAY = { off: 'Off: reads go directly, as always.', connecting: 'Connecting to the mixnet. Reads wait until the route is proven.',
    failed: 'Not private: the tunnel did not come up. Nothing was sent directly. Switch off to read directly.',
    'failed-noexit': 'Not private: no exit of the mixnet answered in time. Nothing was sent directly. Switch off to read directly.',
    'failed-noroute': 'Not private: the mixnet reports it cannot route right now. Nothing was sent directly. Switch off to read directly.',
    // the set time is over and a tunnel is still under way: one more minute (EXTRA_MS)
    slow: 'Still connecting: the tunnel is taking longer than usual. Reads wait until the route is proven.',
    // a tunnel that died in the middle of a scan is being replaced (spare): the reads wait for the new one
    swapping: 'The tunnel stopped answering. Connecting another one; reads wait until its route is proven.',
    on: 'On. The far side sees a mixnet exit, not you.' };
  const n = (v) => `<span data-noar>${esc(v)}</span>`;
  let t0 = 0, tick = null, shown = '';
  paint = () => {
    const s = PR.state, hosts = Object.entries(PR.flows), reads = hosts.reduce((a, [, f]) => a + f.n - f.fail, 0), all = hosts.flatMap(([, f]) => f.ms), med = median(all);
    const line = s === 'failed' && SAY['failed-' + PR.why] ? 'failed-' + PR.why : s === 'on' && PR.swapping ? 'swapping' : s === 'connecting' && PR.slow ? 'slow' : s;
    sw.setAttribute('aria-checked', String(want));
    stEl.className = 'prd-st' + (line === 'swapping' ? ' prd-wait' : s === 'on' ? ' prd-on' : s === 'connecting' ? ' prd-wait' : s === 'failed' ? ' prd-bad' : '');
    if (s === 'connecting') { if (!tick) { t0 = performance.now(); tick = setInterval(paint, 1000); } } else if (tick) { clearInterval(tick); tick = null; }
    if (shown !== line) { msg.textContent = SAY[line]; shown = line; if (s === 'failed') console.warn('private read:', PR.error); }
    again.hidden = s !== 'failed';
    fig.innerHTML = s === 'connecting' ? n(Math.round((performance.now() - t0) / 1000) + ' s') + (PR.tunnels > 1 ? ` &middot; <span>Tunnels</span> ${n(PR.tunnels)}` : '')
      : s === 'on' ? `<span>Exit</span> ${n(PR.exit.ip + (PR.exit.loc ? ' (' + PR.exit.loc + ')' : ''))} &middot; <span>Reads</span> ${n(reads)}${med != null ? ` &middot; <span>Each</span> ${n((med / 1000).toFixed(1) + ' s')}` : ''}${PR.swaps ? ` &middot; <span>Tunnels</span> ${n(1 + PR.swaps)}` : ''}` : '';
    rep.hidden = s !== 'on';
    if (s === 'on' && rep.open) repB.innerHTML = '<table class="prd-hosts">' + (hosts.length ? hosts.map(([h, f]) => `<tr><td data-noar>${esc(h)}</td><td>mixnet</td><td data-noar>${f.n - f.fail}${f.fail ? ' + ' + f.fail + ' ✕' : ''}</td><td data-noar>${median(f.ms) != null ? (median(f.ms) / 1000).toFixed(1) + ' s' : ''}</td></tr>`).join('') : '<tr><td>No read yet: scan a token.</td></tr>') + '</table>'
      + '<p>Direct, on purpose: this site&rsquo;s own files and one echo request that proves the exit address differs from yours.</p>';
  };
  rep.addEventListener('toggle', () => paint());
  // the daily report: every sentence a text of its own for the dictionary, every figure in a [data-noar] piece
  const day = row.querySelector('#prd-day'), dayB = row.querySelector('#prd-day-b'); let asked = false;
  const when = (iso) => String(iso || '').slice(0, 10) + ' ' + String(iso || '').slice(11, 16) + ' UTC';
  // a date keeps its own direction inside an Arabic sentence (17.12.: "2026-12-17 17:11 UTC" read "UTC 17:11 17-12-2026" on /ar/)
  const nl = (v) => `<span data-noar dir="ltr">${esc(v)}</span>`;
  const line = (label, value) => `<tr><td>${label}</td><td data-noar>${esc(value)}</td></tr>`;
  const daily = (d) => {
    const l = d && d.latest, g = d && d.last_good, hist = (d && d.history) || [];
    if (!l) return '<p>No run has been measured yet.</p>';
    let h = '';
    if (!l.connected) h += `<p class="prd-warn"><span>The last run found no route through the mixnet. The page said so and sent nothing directly.</span> ${nl(when(l.measured_at))}</p>`;
    else if (!l.ok) h += `<p class="prd-warn"><span>The last run connected, but one of its checks did not pass.</span> ${nl(when(l.measured_at))}</p>`;
    if (g) {
      const b = g.bypass_test || {};
      h += `<p><span>One whole scan of this page through the mixnet, watched from outside the page:</span> ${nl(when(g.measured_at))}</p><table class="prd-kv">`
        + line('Connected in', g.connect_s + ' s') + line('The scan, through the mixnet', g.private_scan_s + ' s') + line('The same scan, direct', g.direct_scan_s + ' s')
        + line('Reads through the mixnet', g.reads + (g.failed ? ' + ' + g.failed + ' ✕' : ''))
        + line('Requests that left directly to a node or an API', g.direct_requests_to_routed_hosts)
        + line('A direct request tried on purpose: stopped by the page', b.xhr_to_rpc_node === 'stopped' ? '✓' : '✕')
        + line('A request sent around the guard on purpose: seen by the detector', b.beacon_around_the_guard_seen_by_detector === 1 ? '✓' : '✕')
        // the second witness of that run's private scan (2026-12-19; runs before that day carry none, and show no line)
        + (g.second_witness && g.second_witness.mixnet ? line('The same reads on BNB Chain&rsquo;s own node at the same block: the same answer', g.second_witness.mixnet.state === 'same' ? '✓' : g.second_witness.mixnet.state === 'differ' ? '✕' : '–') : '')
        + '</table><table class="prd-hosts"><tr><td>Host</td><td>Reads</td><td>mixnet</td><td>Direct</td></tr>'
        + (g.hosts || []).map((x) => `<tr><td data-noar>${esc(x.host)}</td><td data-noar>${esc(x.reads)}${x.failed ? ' + ' + esc(x.failed) + ' ✕' : ''}</td><td data-noar>${x.median_ms != null ? (x.median_ms / 1000).toFixed(1) + ' s' : ''}</td><td data-noar>${x.direct_median_ms != null ? (x.direct_median_ms / 1000).toFixed(2) + ' s' : ''}</td></tr>`).join('') + '</table>';
    }
    if (hist.length) h += `<p><span>Days on which every check passed:</span> ${n(hist.filter((x) => x.ok).length + ' / ' + hist.length)} <span class="prd-days" data-noar>${hist.map((x) => `<i class="${x.ok ? '' : 'prd-no'}" title="${esc(x.day)}"></i>`).join('')}</span></p>`;
    return h + '<p><a href="/api-private-read.json">The figures as data</a></p>';
  };
  day.addEventListener('toggle', () => {
    if (!day.open || asked) return; asked = true;
    direct('/api-private-read.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { dayB.innerHTML = daily(d); }, () => { dayB.innerHTML = daily(null); });
  });
  paint();
}
// (Until 17.12. a watcher put the result's line "the archive node did not answer" right while private read was on:
// the node had not been asked. It is asked now, so when that line appears it is what happened.)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
