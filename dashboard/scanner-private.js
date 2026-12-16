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
// Every new class and id carries the prefix prd-.
const KEY = 'bobai-private-read', RETRY = 'bobai-private-read-retry', VENDOR = '/vendor/nym-3.1.2/mix-fetch.js', WAIT_MS = 90000;
const direct = window.fetch.bind(window);
const PR = window.__privateRead = { state: 'off', exit: null, flows: {}, clear: {}, blocked: 0, pending: 0, setupMs: null, error: null };
let want = false; try { want = localStorage.getItem(KEY) === '1'; } catch { /* no storage: off */ }
let ready = null, mixFetch = null, paint = () => {};

const ownFile = (u) => u.origin === location.origin && !u.pathname.startsWith('/api/');
const note = (book, host, ms, ok) => { const f = book[host] ||= { n: 0, fail: 0, ms: [] }; f.n++; if (!ok) f.fail++; else if (f.ms.push(ms) > 200) f.ms.shift(); };
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// No limit on reads travelling together: measured 2026-12-16 with none, 4 and 8 at a time, a scan took the same.
async function through(href, init, host, count = true) {
  await ready;                                                        // rejects if the tunnel is down: the read fails, it never goes direct
  const t = performance.now(); PR.pending++;
  try {
    const i = { ...(init || {}) }; i.signal = AbortSignal.timeout(WAIT_MS);   // the page's own 7-20 s limits are for direct reads
    const r = await mixFetch(href, i);
    if (count) { note(PR.flows, host, Math.round(performance.now() - t), true); paint(); }
    return r;
  } catch (e) { if (count) { note(PR.flows, host, 0, false); paint(); } throw e; }
  finally { PR.pending--; }
}
// with the switch off a read goes as it always did; only its time is kept, so the two ways can be set side by side
const timed = (host, p) => { const t = performance.now(); PR.pending++; p.then(() => { PR.pending--; note(PR.clear, host, Math.round(performance.now() - t), true); }, () => { PR.pending--; note(PR.clear, host, 0, false); }); return p; };

// LEFT OUT WHILE PRIVATE (measured 2026-12-16): two reads cost about half of a private scan and are not needed for
// its answer. They are refused here at once, never sent directly, and the row names them.
//   - the archive node: the age of each contract, one answer of 1.2 MB (67 s), its retry another 90 s
//   - /api/preflight: the quick first card; through the tunnel it arrives after 44 s, when the scan has passed it
const LEFT_OUT = [
  { name: 'the age of the contracts', test: (u) => u.host === 'bsc-mainnet.public.blastapi.io' },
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
function connect() {
  PR.state = 'connecting'; PR.error = null; PR.exit = null; paint();
  const t0 = performance.now();
  ready = (async () => {
    const m = await import(VENDOR);
    const echo = location.origin + '/cdn-cgi/trace';
    const mine = await direct(echo, { cache: 'no-store' }).then((r) => r.text()).then(traceOf);
    await m.setupMixTunnel();
    const far = await m.mixFetch(echo, { signal: AbortSignal.timeout(WAIT_MS) }).then((r) => r.text()).then(traceOf);
    mixFetch = m.mixFetch;
    if (!far.ip || !mine.ip) throw new Error('the echo did not answer, so the route is not proven');
    if (far.ip === mine.ip) throw new Error('the far side still saw your own address');
    PR.exit = { ip: far.ip, loc: far.loc };
    PR.setupMs = Math.round(performance.now() - t0);
  })();
  ready.then(() => {
    try { sessionStorage.removeItem(RETRY); } catch { /* no storage */ }
    PR.state = 'on'; paint();
    // the first read to a host costs about ten seconds (name, connection, TLS, all inside the tunnel): pay it now
    const warm = (href, init, host) => through(href, init, host, false).catch(() => {});
    warm('https://bsc.publicnode.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' }, 'bsc.publicnode.com');
    warm('https://api.gopluslabs.io/api/v1/supported_chains', undefined, 'api.gopluslabs.io');
  }, (e) => {
    // ONE MORE TRY, ON A FRESH PAGE (measured 2026-12-16: about one connection in four ends in "operation timed out",
    // the gateway or the exit the network picked did not answer). The tunnel can be set up once per page, so a second
    // try in the same page is refused by the tunnel code itself. The page loads again, once, and connects anew; the
    // switch stays on, so nothing is read directly in between. A second failure is shown as it is.
    let again = false; try { again = !sessionStorage.getItem(RETRY); if (again) sessionStorage.setItem(RETRY, String(e && e.message || e).slice(0, 80)); } catch { /* no storage: no second try */ }
    if (again) { location.reload(); return; }
    PR.state = 'failed'; PR.error = String(e && e.message || e).slice(0, 160); paint();
  });
  return ready;
}
try { PR.retried = sessionStorage.getItem(RETRY) || null; } catch { PR.retried = null; }
function turn(on) {
  if (on === want) return;
  try { sessionStorage.removeItem(RETRY); } catch { /* no storage */ }   // a hand on the switch starts the count anew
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
.prd-rep{margin-top:4px}.prd-rep summary{cursor:pointer;color:var(--muted)}
.prd-rep table{border-collapse:collapse;margin-top:6px;font-size:.68rem}.prd-rep td{padding:2px 12px 2px 0;white-space:nowrap}
.prd-rep p{margin:6px 0 0}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function mount() {
  const anchor = document.getElementById('sc-status'); if (!anchor || document.getElementById('prd-row')) return;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const row = document.createElement('div'); row.className = 'prd-row'; row.id = 'prd-row';
  row.innerHTML = '<button class="prd-sw" id="prd-sw" type="button" role="switch" aria-checked="false" aria-labelledby="prd-name"></button>'
    // WORDS AND FIGURES APART (the Arabic twin): every sentence is a text of its own that the dictionary knows whole;
    // what changes (an address, a count, a time, a host) stands in a [data-noar] piece beside it.
    + '<div class="prd-txt"><b id="prd-name">Private read</b> <span>Send this page&rsquo;s reads through the Nym mixnet, so the RPC nodes see a mixnet exit and not your address. Connecting takes up to a minute and a scan two to three minutes. Left out while it is on: the age of the contracts and the quick first card.</span>'
    + '<span class="prd-st" id="prd-st" role="status" aria-live="polite"><span id="prd-msg"></span> <span id="prd-fig"></span></span>'
    + '<details class="prd-rep" id="prd-rep" hidden><summary>What went where</summary><div id="prd-rep-b"></div></details></div>';
  anchor.parentNode.insertBefore(row, anchor.nextSibling);
  const sw = row.querySelector('#prd-sw'), stEl = row.querySelector('#prd-st'), msg = row.querySelector('#prd-msg'), fig = row.querySelector('#prd-fig'), rep = row.querySelector('#prd-rep'), repB = row.querySelector('#prd-rep-b');
  sw.addEventListener('click', () => turn(!want));
  const SAY = { off: 'Off: reads go directly, as always.', connecting: 'Connecting to the mixnet. Reads wait until the route is proven.',
    failed: 'Not private: the tunnel did not come up. Nothing was sent directly. Switch off to read directly.', on: 'On. The far side sees a mixnet exit, not you.' };
  const n = (v) => `<span data-noar>${esc(v)}</span>`;
  let t0 = 0, tick = null, shown = '';
  paint = () => {
    const s = PR.state, hosts = Object.entries(PR.flows), reads = hosts.reduce((a, [, f]) => a + f.n - f.fail, 0), all = hosts.flatMap(([, f]) => f.ms), med = median(all);
    sw.setAttribute('aria-checked', String(want));
    stEl.className = 'prd-st' + (s === 'on' ? ' prd-on' : s === 'connecting' ? ' prd-wait' : s === 'failed' ? ' prd-bad' : '');
    if (s === 'connecting') { if (!tick) { t0 = performance.now(); tick = setInterval(paint, 1000); } } else if (tick) { clearInterval(tick); tick = null; }
    if (shown !== s) { msg.textContent = SAY[s]; shown = s; if (s === 'failed') console.warn('private read:', PR.error); }
    fig.innerHTML = s === 'connecting' ? n(Math.round((performance.now() - t0) / 1000) + ' s')
      : s === 'on' ? `<span>Exit</span> ${n(PR.exit.ip + (PR.exit.loc ? ' (' + PR.exit.loc + ')' : ''))} &middot; <span>Reads</span> ${n(reads)}${med != null ? ` &middot; <span>Each</span> ${n((med / 1000).toFixed(1) + ' s')}` : ''}` : '';
    rep.hidden = s !== 'on';
    if (s === 'on' && rep.open) repB.innerHTML = '<table>' + (hosts.length ? hosts.map(([h, f]) => `<tr><td data-noar>${esc(h)}</td><td>mixnet</td><td data-noar>${f.n - f.fail}${f.fail ? ' + ' + f.fail + ' ✕' : ''}</td><td data-noar>${median(f.ms) != null ? (median(f.ms) / 1000).toFixed(1) + ' s' : ''}</td></tr>`).join('') : '<tr><td>No read yet: scan a token.</td></tr>') + '</table>'
      + '<p>Direct, on purpose: this site&rsquo;s own files and one echo request that proves the exit address differs from yours.</p>';
  };
  rep.addEventListener('toggle', () => paint());
  paint();
}
// THE RESULT SAYS WHY (2026-12-16): the scanner prints "the archive node did not answer" where an age is missing.
// While private read is on that is not what happened: the node was never asked. The line is put right as it appears.
// The watcher is set up at once, before any other script's: on /ar/ the line must be put right while it is still
// English, so the dictionary then finds the right sentence.
{
  const fix = () => { if (!want) return; const box = document.getElementById('sc-out'); if (!box) return;
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.includes('the archive node did not answer')) n.nodeValue = n.nodeValue.replace('the archive node did not answer', () => 'left out while Private read is on'); };
  new MutationObserver(fix).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
