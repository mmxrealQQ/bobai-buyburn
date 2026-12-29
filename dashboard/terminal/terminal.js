// BOBAI BRAIN TERMINAL — the popup behind the yellow "Brain Terminal" button.
// Loaded on the first click only (see the loader in index.html); nothing here runs with the page.
// Every figure is read live: the chain (same calls as app.js chain()), the bots' logs, the agent
// record, the NFT state and the pool's swaps. Nothing is invented; decoration is only motion.
import * as THREE from './vendor/build/three.module.min.js';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';

// where this file lives (/terminal/ on the site) — the figure's poses sit next to it
const BASE = new URL('./', import.meta.url).pathname;

// ================= constants (same addresses and calls as the homepage, app.js chain()) =================
const LOCAL = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
// data comes from the live site: same origin there, absolute from a local preview or the test copy (bobai-lab.pages.dev)
// same origin everywhere (2026-09-27): the live site answers /logs and /api itself, the lab's worker hands them on, and a
// fixed https://brainonbnb.com broke every host that is not brainonbnb.com under the site's own CSP (connect-src 'self')
const SITE = '', AG = 'https://agent.brainonbnb.com', SITE_URL = 'https://brainonbnb.com';
// the community Xmas theme hears what BOBAI acts on (the XMAS block at the end; nothing when no theme is on)
const XM_EMIT = m => { try { window.__btXm?.emit(m); } catch {} };
const RPCS = ['https://bsc-dataseed.binance.org/', 'https://bsc.publicnode.com'];
const LOGS_RPC = 'https://bsc.publicnode.com'; // dataseed refuses eth_getLogs ranges
// the same node under its second address: asked when the first one turns a request away (2026-09-27)
const LOGS_RPCS = [LOGS_RPC, 'https://bsc-rpc.publicnode.com'];
// a swap paid out to one of these is BOBAI acting (buyback, tax swap), not a trader
const BOTS = ['0xdefc0e900dfc83e207902cf22265ae63f94c01ce', '0x15ba17075ef5e0736292b030e3715d9100fe3d38', '0xbfaa69233741924ed5b9d5daa9b4bf7b84567f0a'];
const whoTraded = x => x.who === 'tax' ? 'the token contract, swapping its collected tax, ' : x.who === BOTS[2] ? "BOBAI's DeFi agent " : x.who === BOTS[1] ? 'the dev wallet ' : 'buyback bot 1ce ';
// d38 (the dev buyback bot) too: the Telegram bot ignores its buys (IGNORED_WALLETS), so no scene here either (2026-09-29)
const OURS = ['0xdefc0e900dfc83e207902cf22265ae63f94c01ce', '0x15ba17075ef5e0736292b030e3715d9100fe3d38', '0x245c386dcfed896f5c346107596141e5edcbffff', '0xbfaa69233741924ed5b9d5daa9b4bf7b84567f0a', '0x000000000000000000000000000000000000dead'];
const BOBAI = '0x245c386dcfed896f5c346107596141e5edcbffff', BW = '0xdeFC0e900Dfc83e207902cF22265Ae63f94c01ce';
const BOB = '0x51363f073b1e4920fda7aa9e9d84ba97ede1560e', WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const P = '0x6eadd4cb786898b34929444988380ed0cc6fd9a6', BOBP = '0x3c79593e01A7f7FeD5d0735B16621e2D52A6bC58'.toLowerCase();
const BNBFEED = '0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE';
const EXACT = {}; // the exact dollars of NFT buys, asked once per tx (exactBuyUsd; declared up here: logs() starts it)
const SWAP = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822';
const SYNC = '0x1c411e9a96e071241c2f21f7726b17ae89e3cab4c78be50e062b03a9fffbbad1'; // the pair's reserves after every swap (the live price)
const DEAD_BAL = '0x70a08231000000000000000000000000000000000000000000000000000000000000dEaD';
const balOf = a => '0x70a08231000000000000000000000000' + a.slice(2);
const TX = 'https://bscscan.com/tx/';
const BUYC = '#35e07a', SELLC = '#ff4d6d';
// a sell's tax light (2026-09-30, operator: "a buy sends a green dot of tax into the brain — a red one for a sell"): it
// was there, but red glows far weaker than green under the bloom — a deeper red, 40% bigger, so it reads as clearly
const SELL_DOT = '#ff2448', dotOf = buy => buy ? [BUYC, 1] : [SELL_DOT, 1.4];
// The terminal is opened on purpose, to watch BOBAI live — its motion IS the content. A system-wide 'reduce
// motion' (Windows turns it on with 'Animation effects' off) froze the figure and broke REPLAY for anyone who
// has it (2026-09-25, the operator's own PC). So it no longer stills the scene; a visitor who needs calm opens
// /?calm#brain, which keeps everything still exactly as before.
const REDUCED = /[?&]calm\b/.test(location.search);

// The split in force now (homepage "Tax Allocation Schedule", Sep 20 06:00 UTC → Nov 20, 2026).
// PREVIEW ONLY: before this ships it must read the phase from the one source the site uses.
const GIGGLE_DAY = Date.parse('2026-11-20T00:01:00Z');
// THE SANDBOX PAGE SHOWS 1 DECEMBER (operator, 17.11.: "why does our theme have 6? it is only burn BOBAI, liq BOBAI and
// creator"): on xmas.bobai-dashboard.pages.dev the stations are the split in force from 1 Dec 2026 (three plus the
// trades), so a theme is built for the terminal it will live on; everywhere else the split of today
const XM_SANDBOX_DEC = (/^xmas\./i.test(location.hostname) || (/^(127\.0\.0\.1|localhost)$/i.test(location.hostname) && /[?&]xmas-dev=/.test(location.search))) && Date.now() < Date.UTC(2026, 11, 1, 0, 1); // + the kit's dev page
const livePhase = () => {
  if (typeof window.__bobaiPhase !== 'function') return null;
  if (!XM_SANDBOX_DEC || typeof window.__bobaiNow !== 'function') return window.__bobaiPhase() || null;
  const real = window.__bobaiNow; window.__bobaiNow = () => Date.UTC(2026, 11, 1, 0, 2);
  try { return window.__bobaiPhase() || null; } finally { window.__bobaiNow = real; }
};
const DEST = [
  { k: 'burnA',   name: 'BURN $BOBAI',    pct: 0.8, c: '#ff8a1f' },
  { k: 'burnB',   name: 'BURN $BOB',      pct: 0.3, c: '#ffc247' },
  { k: 'liq',     name: 'LIQ BOOST III',  pct: 0.5, c: '#2ee6c8' },
  { k: 'defi',    name: 'DEFI AGENT',     pct: 0.3, c: '#60a5fa' },
  { k: 'giggle',  name: 'GIGGLE POT',     pct: 0.3, c: '#f472b6' },
  { k: 'creator', name: 'CREATOR',  pct: 0.8, c: '#c9b8a8' },
];
const D = Object.fromEntries(DEST.map(d => [d.k, d]));
// WHO IS SEEN, NOT WHO IS PAID (2026-11-19, operator before the 20 Nov switch to 1/1/1: "in the rot keep all six — the game
// needs them — and only strike the text and the % of the ones not active; in the standard they can go"): a station with
// a share is shown everywhere; one without a share stays on the brainrot stage (its picture and its place in the game; its
// label is hidden, operator: "just take the label away") and leaves the standard terminal. Money (streams, the ring, the split, his lines) still follows d.pct > 0 alone.
const shown = d => d.pct > 0 || win.classList.contains('br-on');
const TIERS =['NICE BUY', 'BIG BUY', 'HUGE BUY', 'WHALE BUY', 'THUNDER BUY', 'KRAKEN BUY'];

// ================= helpers =================
const $ = id => document.getElementById(id === 'bt' ? 'bt' : 'bt-' + id);
const NF = {}; const nf = (n, d = 0) => (NF[d] || (NF[d] = new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }))).format(Number(n)); // one formatter per decimal count, kept: toLocaleString built a new one on every call (35x slower, 2026-10-06), same output
const cmp = n => Number(n).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });
// the homepage cards print their BNB totals with four decimals
const bnb4R = n => (+n || 0).toFixed(4) + ' BNB';
const bnbR = n => `${nf(n, Number(n) < 0.1 ? 4 : 3)} BNB`;
// EVERY TOKEN AMOUNT WITH ITS DOLLARS (2026-10-10, operator: "when he talks about $BOBAI, $BNB, $BOB, give the USD
// value — in the windows too"): BNB, BOB and BOBAI amounts carry "(≈$x)" at today's price; the R forms are for a spot
// that already shows the dollars beside them. No price read yet: no dollars, never "$0".
const usdT = u => u > 0 && isFinite(u) ? ` (≈${u < 0.01 ? '<$0.01' : '$' + nf(u, u < 10 ? 2 : 0)})` : '';
const usdS = (n, p) => usdT((+n || 0) * (p || 0));
const bnb4 = n => bnb4R(n) + usdS(n, S.bnbP);
const bnbF = n => bnbR(n) + usdS(n, S.bnbP);
const bobAmt = n => `${cmp(+n || 0)} BOB` + usdS(n, S.bobP);
const short = h => h ? `${h.slice(0, 6)}…${h.slice(-4)}` : '';
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const u18 = h => (h && h !== '0x') ? Number(BigInt(h)) / 1e18 : 0;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
// ASKED, NOT RELOADED (2026-10-06): 'no-cache' asks the server every time, as fresh as before, but a file that has not
// changed answers 304 with no body (logs/*.json carry an ETag) — 'no-store' fetched the whole of it every 45 s
async function getJSON(u, ms = 15000) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(u, { cache: 'no-cache', signal: ctl.signal }); if (!r.ok) { if (r.status >= 400 && r.status < 500) { const j = await r.json().catch(() => null); if (j && j.error) return j; } throw new Error(r.status); } return await r.json(); } // A-Z round 2: a 422 refusal is an answer
  finally { clearTimeout(tm); }
}
async function rpc(calls, url) {
  const body = JSON.stringify(calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c[0], params: c[1] })));
  const urls = Array.isArray(url) ? url : url ? [url] : RPCS;
  for (const [k, u] of urls.entries()) {
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000);
      const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ctl.signal });
      clearTimeout(t);
      const j = await r.json();
      /* a node that answers with a rate limit inside the batch hands over to the next one (2026-10-07); a plain revert does not (handing those over too sent the second node enough to answer 403); the last one's answer stands */
      if (Array.isArray(j) && j.length === calls.length) { const o = []; for (const x of j) o[x.id] = x.result ?? null; if (k < urls.length - 1 && j.some(x => x && x.error && (x.error.code === -32005 || /limit|rate|exceed|capacity|busy|timeout/i.test(x.error.message || '')))) continue; return o; }
    } catch {}
  }
  throw new Error('rpc');
}
const call = (to, data) => ['eth_call', [{ to, data }, 'latest']];

// ================= three.js scene =================
const win = $('win'), canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x0b090a, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(0, 0, 12);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.4, 0.45);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// world anchors (set in layout)
const A = { fig: new THREE.Vector3(), head: new THREE.Vector3(), core: new THREE.Vector3(), src: new THREE.Vector3(), figH: 6.2 };
let viewW = 13, viewH = 8.7, portrait = false;
// THE WINDOW'S AND THE FIGURE'S BOX, READ ONCE PER FRAME (2026-10-06): toScreen ran for every ghost, label and piece,
// and each read after a style write forced the page to lay itself out again — on a phone the Halloween ghosts alone
// did it six times a frame. A frame reads each box once; a resize or a new layout reads it afresh.
let FRAME_N = 0; const RC = { n: -1, r: null }, RF = { n: -1, r: null };
addEventListener('resize', () => { RC.n = RF.n = -1; });

// ---------- the brain: a neural cloud that fires ----------
const MAXP = 8;
const pulseU = { value: Array.from({ length: MAXP }, () => new THREE.Vector4(0, 0, 0, -99)) };
const pulseC = { value: Array.from({ length: MAXP }, () => new THREE.Color(1, 1, 1)) };
let pulseIdx = 0;
const common = {
  uTime: { value: 0 }, uIntro: { value: 0 }, uPulse: pulseU, uPulseC: pulseC, uPx: { value: renderer.getPixelRatio() },
};
const PULSE_GLSL = `
  uniform float uTime; uniform float uIntro; uniform vec4 uPulse[${MAXP}]; uniform vec3 uPulseC[${MAXP}];
  vec3 firing(vec3 p, out float amt){
    vec3 col = vec3(0.0); amt = 0.0;
    for(int i=0;i<${MAXP};i++){
      float age = uTime - uPulse[i].w;
      if(age < 0.0 || age > 3.2) continue;
      float d = distance(p, uPulse[i].xyz);
      float front = age * 2.6;
      float w = exp(-pow((d - front) * 2.2, 2.0)) * (1.0 - age / 3.2);
      amt += w; col += uPulseC[i] * w;
    }
    return col;
  }`;
function brainPoints(n, R) {
  const pos = new Float32Array(n * 3), start = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    let x = s * Math.cos(th), y = u, z = s * Math.sin(th);
    const hemi = Math.sign(x) || 1;
    // cortex folds: ridges along the surface, a fissure between hemispheres
    const fold = 1 + 0.07 * Math.sin(9 * th + 4 * u) * Math.cos(7 * u + 2 * th) + 0.035 * Math.sin(23 * th + 17 * u);
    const shell = Math.random() < 0.78 ? 1 : Math.cbrt(Math.random()) * 0.92;
    // the fissure only a hint (2026-09-28): standing free beside him, a 9 % gap read as a brain cut in half
    x = x * 1.22 * R * fold * shell + hemi * 0.025 * R; y = y * 0.98 * R * fold * shell; z = z * 1.08 * R * fold * shell;
    if (y < -0.55 * R) y = -0.55 * R + (y + 0.55 * R) * 0.3; // flatter base
    pos.set([x, y, z], i * 3);
    const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), rr = rnd(9, 16);
    start.set([rr * Math.sin(b) * Math.cos(a), rr * Math.cos(b), rr * Math.sin(b) * Math.sin(a) - 4], i * 3);
    seed[i] = Math.random();
  }
  return { pos, start, seed };
}
const brain = new THREE.Group(); scene.add(brain);
const NB = 5200;
const bp = brainPoints(NB, 1);
const bGeo = new THREE.BufferGeometry();
bGeo.setAttribute('position', new THREE.BufferAttribute(bp.pos, 3));
bGeo.setAttribute('aStart', new THREE.BufferAttribute(bp.start, 3));
bGeo.setAttribute('aSeed', new THREE.BufferAttribute(bp.seed, 1));
const bMat = new THREE.ShaderMaterial({
  uniforms: { ...common, uScale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `${PULSE_GLSL}
    uniform float uPx; uniform float uScale; attribute vec3 aStart; attribute float aSeed; varying vec3 vCol; varying float vA;
    void main(){
      float k = smoothstep(0.0, 1.0, clamp(uIntro * 1.25 - aSeed * 0.25, 0.0, 1.0));
      vec3 p = mix(aStart, position * uScale, k);
      vec4 wp = modelMatrix * vec4(p, 1.0);
      float amt; vec3 fc = firing(wp.xyz, amt);
      float tw = 0.7 + 0.3 * sin(uTime * (0.45 + aSeed * 0.9) + aSeed * 40.0); // a slow, faint shimmer: the brain lights up for the chain's events, not on its own
      vec3 base = mix(vec3(0.95, 0.62, 0.42), vec3(1.0, 0.78, 0.25), aSeed);
      vCol = base * (0.24 + 0.16 * tw) + fc * 0.9;
      vA = (0.4 + 0.35 * tw) * k + amt * 0.5;
      vec4 mv = viewMatrix * wp;
      gl_PointSize = (1.4 + aSeed * 2.2 + amt * 2.2) * uPx * (10.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec3 vCol; varying float vA;
    void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if(d > 0.5) discard;
      gl_FragColor = vec4(vCol, vA * smoothstep(0.5, 0.0, d)); }`,
});
brain.add(new THREE.Points(bGeo, bMat));
// synapses between near neurons
let synapses;
{
  const idx = [], M = 1400, P3 = bp.pos;
  for (let i = 0; i < M; i++) {
    let best = [-1, -1], bd = [1e9, 1e9];
    for (let j = 0; j < M; j++) {
      if (i === j) continue;
      const dx = P3[i * 3] - P3[j * 3], dy = P3[i * 3 + 1] - P3[j * 3 + 1], dz = P3[i * 3 + 2] - P3[j * 3 + 2], d = dx * dx + dy * dy + dz * dz;
      if (d < bd[0]) { bd[1] = bd[0]; best[1] = best[0]; bd[0] = d; best[0] = j; } else if (d < bd[1]) { bd[1] = d; best[1] = j; }
    }
    for (const b of best) if (b > i && bd[best.indexOf(b)] < 0.06) idx.push(i, b);
  }
  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.BufferAttribute(bp.pos, 3));
  lGeo.setAttribute('aStart', new THREE.BufferAttribute(bp.start, 3));
  lGeo.setAttribute('aSeed', new THREE.BufferAttribute(bp.seed, 1));
  lGeo.setIndex(idx);
  const lMat = new THREE.ShaderMaterial({
    uniforms: { ...common, uScale: bMat.uniforms.uScale }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${PULSE_GLSL}
      uniform float uScale; attribute vec3 aStart; attribute float aSeed; varying vec3 vCol; varying float vA;
      void main(){ float k = smoothstep(0.6, 1.0, uIntro);
        vec4 wp = modelMatrix * vec4(position * uScale, 1.0); float amt; vec3 fc = firing(wp.xyz, amt);
        vCol = vec3(0.85, 0.55, 0.35) * 0.35 + fc * 0.8; vA = (0.18 + amt * 0.45) * k;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `varying vec3 vCol; varying float vA; void main(){ gl_FragColor = vec4(vCol, vA); }`,
  });
  synapses = new THREE.LineSegments(lGeo, lMat); brain.add(synapses);
}
// far dust
{
  const n = 900, pos = new Float32Array(n * 3), sd = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos.set([rnd(-16, 16), rnd(-10, 10), rnd(-14, -3)], i * 3); sd[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: common, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime; uniform float uPx; attribute float aSeed; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = 0.25 + 0.25 * sin(uTime * 0.7 + aSeed * 30.0);
        gl_PointSize = (0.8 + aSeed * 1.6) * uPx; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; if(length(c) > 0.5) discard; gl_FragColor = vec4(0.9, 0.85, 1.0, vA * 0.3); }`,
  })));
}

// ---------- glow sprites ----------
function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.75)'); g.addColorStop(0.45, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
const GLOW = glowTex();
function sprite(color, s) {
  const m = new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sp = new THREE.Sprite(m); sp.scale.set(s, s, 1); scene.add(sp); return sp;
}

// ---------- destinations, streams, charge ring ----------
// ---------- what BOBAI does, given a shape: a black hole for each burn, living liquid, a gyroscope, a coin ----------
scene.add(new THREE.AmbientLight(0xffffff, 0.5));
const keyLight = new THREE.PointLight(0xffd27a, 140, 40); keyLight.position.set(3, 3, 7); scene.add(keyLight);
const ADD = THREE.AdditiveBlending;
function vortex(color, R, n) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.3, 32, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })));
  const geo = new THREE.BufferGeometry(), f = k => Float32Array.from({ length: n }, k);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aAng', new THREE.BufferAttribute(f(() => Math.random() * 6.283), 1));
  geo.setAttribute('aRad', new THREE.BufferAttribute(f(() => Math.random()), 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(f(() => Math.random()), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: common.uTime, uIntro: common.uIntro, uPx: common.uPx, uBoost: { value: 0 }, uR: { value: R }, uC: { value: new THREE.Color(color) } },
    transparent: true, depthWrite: false, blending: ADD,
    vertexShader: `uniform float uTime, uBoost, uR, uPx, uIntro; attribute float aAng, aRad, aSeed; varying float vL; varying float vA;
      void main(){
        float life = fract(aRad - uTime * (0.06 + uBoost * 0.15) * (0.6 + aSeed * 0.8));   // 1 = outer edge, 0 = swallowed
        float r = mix(0.28, 1.0, life) * uR;
        float a = aAng + uTime * (0.7 + uBoost * 1.2) / pow(max(r / uR, 0.28), 1.5);
        vec3 p = vec3(cos(a) * r, (aSeed - 0.5) * 0.05 * uR * life, sin(a) * r);
        vL = life; vA = smoothstep(0.0, 0.1, life) * smoothstep(1.0, 0.7, life) * uIntro;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.9 + (1.0 - life) * 1.7 + uBoost * 1.6) * uPx * (10.0 / -mv.z);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uBoost; varying float vL; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if(d > 0.5) discard;
        vec3 hot = mix(vec3(1.0, 0.96, 0.82), uC, smoothstep(0.05, 0.55, vL));
        gl_FragColor = vec4(hot * (0.5 + uBoost * 0.45), vA * 0.8 * smoothstep(0.5, 0.0, d)); }`,
  });
  const disk = new THREE.Points(geo, mat); disk.rotation.set(1.38, 0, 0.28); g.add(disk);
  const halo = new THREE.Mesh(new THREE.RingGeometry(R * 0.31, R * 0.345, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: ADD, side: THREE.DoubleSide }));
  g.add(halo); scene.add(g);
  g.userData.update = (dt, b) => { mat.uniforms.uBoost.value = b; halo.scale.setScalar(1 + b * 0.35); g.rotation.z = Math.sin(common.uTime.value * 0.3) * 0.08; };
  return g;
}
function liquid(color, R) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: common.uTime, uIntro: common.uIntro, uBoost: { value: 0 }, uC: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: ADD,
    vertexShader: `uniform float uTime, uBoost; varying float vF; varying float vH;
      void main(){ float w = sin(position.x * 9.0 + uTime * 2.2) * sin(position.y * 7.0 + uTime * 1.7) * sin(position.z * 8.0 + uTime * 2.6);
        float ripple = sin(length(position.xy) * 30.0 - uTime * 12.0) * uBoost * 0.5;
        vec3 p = position + normal * (w * (0.05 + uBoost * 0.14) + ripple * 0.05); vH = w;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vec3 vn = normalize(normalMatrix * normal);
        vF = pow(1.0 - abs(dot(vn, normalize(-mv.xyz))), 2.2); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uBoost, uIntro; varying float vF; varying float vH;
      void main(){ vec3 col = uC * (0.18 + vF * 1.7 + uBoost * 0.9) + vec3(0.8, 1.0, 0.9) * max(vH, 0.0) * 0.3;
        gl_FragColor = vec4(col, (0.22 + vF * 0.78) * uIntro); }`,
  });
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(R, 24), mat), g = new THREE.Group(); g.add(m); scene.add(g);
  g.userData.update = (dt, b) => { mat.uniforms.uBoost.value = b; m.rotation.y += dt * 0.3; };
  return g;
}
function gyro(color, R) {
  const g = new THREE.Group(), rings = [];
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(R * (1 - i * 0.2), R * 0.028, 8, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: ADD })); g.add(m); rings.push(m); }
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(R * 0.24), new THREE.MeshBasicMaterial({ color: 0xdbeafe, wireframe: true, transparent: true, opacity: 0.9 })); g.add(core);
  scene.add(g);
  g.userData.update = (dt, b) => { const s = 1 + b * 1.6; rings[0].rotation.x += dt * 0.7 * s; rings[1].rotation.y += dt * 0.9 * s; rings[2].rotation.x += dt * 0.5 * s; rings[2].rotation.z += dt * 0.6 * s; core.rotation.y += dt * 1.4 * s; core.rotation.x += dt * 0.6 * s; };
  return g;
}
function coinObj(color, R) {
  const g = new THREE.Group(), spin = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.55, R * 0.55, R * 0.12, 64), new THREE.MeshStandardMaterial({ color: 0xf5c542, metalness: 0.7, roughness: 0.3, emissive: 0x7a5200 }));
  face.rotation.x = Math.PI / 2; spin.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, R * 0.03, 8, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: ADD })); spin.add(rim);
  g.add(spin);
  const n = 160, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: n }, () => Math.random()), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: common.uTime, uPx: common.uPx, uIntro: common.uIntro, uBoost: { value: 0 }, uR: { value: R }, uC: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: ADD,
    vertexShader: `uniform float uTime, uPx, uBoost, uR; attribute float aSeed; varying float vA;
      void main(){ float t = fract(aSeed * 7.0 + uTime * (0.25 + uBoost * 0.9)); float a = aSeed * 40.0;
        vec3 p = vec3(cos(a) * uR * 0.6 * (0.3 + t), t * uR * 2.0 - uR * 0.2, sin(a) * uR * 0.6 * (0.3 + t));
        vA = (1.0 - t) * (0.35 + uBoost); vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.2 + aSeed * 2.0) * uPx * (10.0 / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uIntro; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; if(length(c) > 0.5) discard; gl_FragColor = vec4(mix(uC, vec3(1.0, 0.85, 0.4), 0.4), vA * uIntro); }`,
  });
  g.add(new THREE.Points(geo, mat)); scene.add(g);
  g.userData.update = (dt, b) => { mat.uniforms.uBoost.value = b; spin.rotation.y += dt * (1.1 + b * 2.5); };
  return g;
}
const MAKE = { burnA: d => vortex(d.c, 0.62, 2600), burnB: d => vortex(d.c, 0.46, 1500), liq: d => liquid(d.c, 0.36), defi: d => gyro(d.c, 0.4), giggle: d => coinObj(d.c, 0.42) };
for (const d of DEST) {
  d.pos = new THREE.Vector3(); d.boost = 0;
  d.orb = sprite(new THREE.Color(d.c), 0.5); d.halo = sprite(new THREE.Color(d.c), 1.3); d.halo.material.opacity = 0.08;
  d.obj = MAKE[d.k] ? MAKE[d.k](d) : null;
  d.R = { burnA: 0.62, burnB: 0.46, liq: 0.4, defi: 0.42, giggle: 0.42 }[d.k] || 0.2;
  if (d.obj) d.orb.visible = false;
}
// shockwaves when something lands
const shocks = [];
function shock(pos, color, size = 2.6) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 128), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, blending: ADD, side: THREE.DoubleSide }));
  m.position.copy(pos); m.scale.setScalar(0.1); scene.add(m); shocks.push({ m, t: 0, size });
}
function updShocks(dt) {
  for (let i = shocks.length - 1; i >= 0; i--) {
    const s = shocks[i]; s.t += dt / 1.8;
    if (s.t >= 1) { scene.remove(s.m); s.m.geometry.dispose(); shocks.splice(i, 1); continue; }
    s.m.scale.setScalar(s.size * (0.3 + 0.7 * (1 - Math.pow(1 - s.t, 3)))); s.m.material.opacity = 0.4 * (1 - s.t) * (1 - s.t);
  }
}
// camera: leans in toward what just happened, slowly, and settles back. No shake.
const cam = { push: new THREE.Vector3(), look: new THREE.Vector3() };
function focus(pos) { cam.push.copy(pos).multiplyScalar(0.1); cam.push.z = -0.5; }
const coreOrb = sprite(new THREE.Color('#F0B90B'), 0.7), coreHalo = sprite(new THREE.Color('#F0B90B'), 2.0); coreHalo.material.opacity = 0.08;
const srcOrb = sprite(new THREE.Color('#9ae6b4'), 0.45);
// charge ring = how far the collected tax is to the token's own swap (MIN_DISPATCH below), not the last run's size
// THE RING FILLS IN THE SIX COLOURS (operator, 2026-09-28: "fill the buyback circle like the detail ring, in the colours
// of the six places it goes, nicely transparent"): the filled arc is cut into the destinations' own colours, each as
// long as its share of the tax — so the circle already shows where the next buyback will go. The % is on the board only.
const ringBg = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.7, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false }));
const ringFgs = DEST.map(d => new THREE.Mesh(new THREE.RingGeometry(0.6, 0.68, 8, 1, 0, 0.001), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.c), transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide /* the arcs run clockwise (negative angle) = their back faces the camera; single-sided they were culled, the old gold ring too */ })));
scene.add(ringBg, ...ringFgs);
let charge = 0, chargeShown = 0;
// THE REAL TRIGGER (read on-chain 2026-09-28, operator: "shows 100% but does not trigger"): the token contract swaps its
// collected tax to BNB — and sends it to the buyback wallet 1ce — only once feeAccumulated() reaches minDispatch()
// = 400,000 BOBAI, inside the next trade. The buyback bot then splits within 10 minutes (it runs from 0.004 BNB).
// The ring used to compare the queue with the LAST RUN's size, so it read 100% long before the swap could happen.
// read live since 2026-09-29 (minDispatch(), as Classic's fill bar): a changed threshold shows up by itself
let MIN_DISPATCH = 400000;
// 1ce keeps 0.003 BNB for gas and splits only above 0.004 (worker/index.js GAS_RESERVE + MIN_BNB): the reserve is not
// queued money, and BNB above it is split at the bot's next 10-minute check (audit 2026-09-28)
const splitBnb = () => S.walletBnb > 0.004 ? S.walletBnb - 0.003 : 0;
let ringP = -1, ringVer = 0; // ringVer: the Halloween look draws the ring again over its stone when it changes
window.__btRing = () => ringFgs.map(m => [m.visible, +(m.geometry.parameters.thetaLength || 0).toFixed(3), m.position.toArray().map(v => +v.toFixed(2)), m.material.opacity]); // for checks from outside (read-only)
function setRing(p) {
  if (Math.abs(p - ringP) < 0.002) return; ringP = p; ringVer++; // rebuilt only when the fill moves, not every frame
  const tot = DEST.reduce((a, d) => a + (d.pct > 0 ? d.pct : 0), 0) || 1; let at = Math.PI / 2;
  DEST.forEach((d, i) => {
    const m = ringFgs[i], len = d.pct > 0 ? Math.max(0, p) * Math.PI * 2 * d.pct / tot : 0;
    m.geometry.dispose(); m.geometry = new THREE.RingGeometry(0.58, 0.7, Math.max(4, Math.ceil(len * 16)), 1, at, -Math.max(0.0005, len)); m.visible = len > 0.0005;
    at -= len;
  });
}

// stream particles: count by share, so the thickness IS the split
const streams = [];
const SP = 170; // particles per 1% of tax
function buildStreams() {
  for (const s of streams) { scene.remove(s.pts); s.pts.geometry.dispose(); }
  streams.length = 0;
  for (const d of DEST) {
    if (!(d.pct > 0)) continue;
    const a = A.core.clone(), b = d.pos.clone();
    const mid = a.clone().lerp(b, 0.5); mid.y += (b.y - a.y) * 0.15 + 0.2; mid.z += 1.2;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const n = Math.round(d.pct * SP), pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.1, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    scene.add(pts);
    const width = 0.05 + d.pct * 0.16;
    streams.push({ d, curve, pts, n, off: Float32Array.from({ length: n }, () => Math.random()), jit: Array.from({ length: n }, () => [rnd(-1, 1) * width, rnd(-1, 1) * width, rnd(-1, 1) * width]), spd: Float32Array.from({ length: n }, () => rnd(0.8, 1.2)) });
  }
}
const tmpV = new THREE.Vector3(), cA = new THREE.Color(), cB = new THREE.Color('#fff4d6'), TMPC = new THREE.Color();
function updStreams(dt) {
  for (const s of streams) {
    const P3 = s.pts.geometry.attributes.position.array, C3 = s.pts.geometry.attributes.color.array;
    const boost = s.d.boost, speed = 0.05 + boost * 0.22;
    cA.set(s.d.c);
    for (let i = 0; i < s.n; i++) {
      s.off[i] = (s.off[i] + dt * speed * s.spd[i]) % 1;
      const t = s.off[i];
      s.curve.getPoint(t, tmpV);
      const taper = Math.sin(t * Math.PI);
      P3[i * 3] = tmpV.x + s.jit[i][0] * taper; P3[i * 3 + 1] = tmpV.y + s.jit[i][1] * taper; P3[i * 3 + 2] = tmpV.z + s.jit[i][2] * taper;
      const br = (0.7 + boost * 0.7) * (0.35 + 0.65 * taper) * clamp(introK * 1.5 - 0.5, 0, 1);
      const c = TMPC.copy(cA).lerp(cB, boost * 0.5); // one colour object for all, not 500 new ones a frame (2026-10-05)
      C3[i * 3] = c.r * br; C3[i * 3 + 1] = c.g * br; C3[i * 3 + 2] = c.b * br;
    }
    s.pts.geometry.attributes.position.needsUpdate = true; s.pts.geometry.attributes.color.needsUpdate = true;
    s.d.boost = Math.max(0, s.d.boost - dt * 0.3);
  }
}
// comets: one-off flights (a trade flying in, a run leaving)
const comets = [];
function comet(from, to, color, dur = 1.1, onDone, size = 1) {
  const cs = (portrait ? 0.55 : 1) * size, sp = sprite(new THREE.Color(color), 0.45 * cs), trail = [];
  for (let i = 0; i < 10; i++) { const t = sprite(new THREE.Color(color), 0.4 * cs * (1 - i / 11)); t.material.opacity = 0.5 * (1 - i / 10); trail.push(t); }
  const mid = from.clone().lerp(to, 0.5); mid.y += 0.9; mid.z += 1.5;
  comets.push({ sp, trail, curve: new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone()), t: 0, dur, onDone });
}
function updComets(dt) {
  for (let i = comets.length - 1; i >= 0; i--) {
    const c = comets[i]; c.t += dt / c.dur;
    if (c.t >= 1) { scene.remove(c.sp); c.trail.forEach(t => scene.remove(t)); comets.splice(i, 1); c.onDone && c.onDone(); continue; }
    const e = 1 - Math.pow(1 - c.t, 2);
    c.curve.getPoint(e, c.sp.position);
    c.trail.forEach((t, k) => c.curve.getPoint(Math.max(0, e - (k + 1) * 0.025), t.position));
  }
}
function fire(pos, color) {
  pulseU.value[pulseIdx].set(pos.x, pos.y, pos.z, common.uTime.value);
  pulseC.value[pulseIdx].set(color);
  pulseIdx = (pulseIdx + 1) % MAXP;
}

// ---------- the workers: satellites that orbit the brain and flare on every real heartbeat ----------
const WORKERS = [
  { k: 'buyback', name: 'BUYBACK BOT', c: '#F0B90B', every: 'every 10 min' },
  { k: 'dev',     name: 'DEV BOT', c: '#ffcf6b', every: 'hourly' },
  { k: 'lp',      name: 'DEFI AGENT', c: '#60a5fa', every: 'hourly check' },
  { k: 'agent',   name: 'AGENT SERVER', c: '#22d3ee', every: 'serves agents & apps' },
  { k: 'nft',     name: 'NFT WATCHER', c: '#a78bfa', every: 'watches every buy' },
];
const W = Object.fromEntries(WORKERS.map(w => [w.k, w]));
for (const [i, w] of WORKERS.entries()) { w.ph = i / WORKERS.length * Math.PI * 2; w.pos = new THREE.Vector3(); w.sp = sprite(new THREE.Color(w.c), 0.34); w.flare = 0; w.last = 0; }
// faint orbit path
const orbit = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc68f76, transparent: true, opacity: 0.16 }));
scene.add(orbit);
function orbitPt(a, out) { const rx = A.figH * (portrait ? 0.62 : 0.6) /* wide screen: AROUND the brain (its half-width is 0.45 figH), between the left edge and him */, rz = A.figH * 0.3; return out.set(A.head.x + Math.cos(a) * rx, A.head.y + 0.25 + Math.sin(a) * rz * 0.28, A.head.z + Math.sin(a) * rz); }
function buildOrbit() { const pts = []; for (let i = 0; i < 128; i++) pts.push(orbitPt(i / 128 * Math.PI * 2, new THREE.Vector3())); orbit.geometry.dispose(); orbit.geometry = new THREE.BufferGeometry().setFromPoints(pts); }
function beat(k, text, n = 1) {
  const w = W[k]; w.flare = 1.4; w.last = Date.now(); w.beats = (w.beats || 0) + 1;
  // a bot's step is an action on the chain and lights the brain; the agent server answering strangers is not — its
  // satellite flares, the brain stays calm (it answered every few seconds and kept the brain flashing)
  if (k !== 'agent') for (let i = 0; i < Math.min(n, 5); i++) setTimeout(() => comet(w.pos, A.head, w.c, 0.8, () => fire(A.head, new THREE.Color(w.c))), i * 160);
  if (text) logLine('BOBAI', w.c, ["BOBAI's ", [w.name.toLowerCase()], ' ' + text]);
  atWork(k);
}
// HE IS SEEN AT WORK (2026-09-26): when one of his bots beats, he says what it just did, with its real result — at
// most once in ten minutes, and only when the stage is free (a scene, a reader's focus or a line of his go first).
function atWork(k) {
  const now = performance.now();
  if (mode !== 'live' || !opened || now < (LIFE.workAt || 0) || poseT > 0 || pinnedK || QUEUE.length || now < sceneUntil + 2500 || now < LIFE.sayUntil) return;
  const rb = S.lp?.last?.steps?.rebalance, inr = lpNow().inR;
  const left = Math.max(0, Math.round(charge * 100));
  const said = {
    // five ways each (2026-10-02)
    lp: () => [poseOr('defi'), inr === false ? vary('v1', ['Checked my CAKE/BNB range: the price stepped outside, so I wait beside it.', 'My DeFi agent looked: the price is outside its range. It waits, it does not chase.',
      'Range check done. Outside for now, so no fees. Patience is part of the strategy.', 'CAKE/BNB moved out of my range. If it stays out, my DeFi agent re-sets around the price.', 'DeFi check: out of range at the moment. Waiting is cheaper than chasing.'])
      : vary('v2', ['Checked my CAKE/BNB range: in range, earning fees.', 'My DeFi agent looked: right in its range, collecting fees.', 'Range check done. In range, fees coming in.', 'CAKE/BNB is inside my range. My DeFi agent earns while I talk.', 'DeFi check: in range. Every swap through the pool pays it a little.'])],
    buyback: () => [poseOr('think'), splitBnb() > 0 ? vary('v3', [`Buyback bot: ${bnbF(splitBnb())} is ready to split at its next check.`, `${bnbF(splitBnb())} waits in my buyback bot. It splits at the next check.`, `My buyback bot holds ${bnbF(splitBnb())}. The burns are coming up.`, `Ready to split: ${bnbF(splitBnb())}. The next check does it.`, `The buyback bot found ${bnbF(splitBnb())}. Splitting it soon.`])
      : S.queued >= MIN_DISPATCH ? vary('v4f', ['My tax queue is full. The token swaps it to BNB inside one of the next sells, then my bot splits it.', `Full queue: ${bobaiAmt(S.queued)} of tax, waiting for the next sell to swap it.`, 'The tax queue reached its mark. One of the next sells carries the swap, then the burns follow.',
        'Queue full, swap pending. The token does it inside a sell, not on a timer.', `${bobaiAmt(S.queued)} of tax is ready. The next sell or two turns it into BNB for my bots.`])
      : vary('v4', [`The tax is ${left}% of the way to the token's ${bobaiAmt(MIN_DISPATCH)} swap. Then my bot splits it.`, `Charging: ${left}% of the way to the next ${cmp(MIN_DISPATCH)} tax swap.`, `My tax queue is ${left}% full. At ${cmp(MIN_DISPATCH)} it turns into BNB for the bots.`, `${left}% to the next tax swap. Every trade adds a little.`, `Buyback bot checked in. The tax queue is ${left}% of the way to ${cmp(MIN_DISPATCH)}.`])],
    agent: () => [poseOr('think'), vary('v5', agentLines())],
  }[k];
  if (!said) return;
  // the agent server answers strangers many times an hour: it gets a line at most every half hour, the bots keep their turn
  if (k === 'agent') { if (now < (LIFE.agentSaidAt || 0)) return; LIFE.agentSaidAt = now + 1800e3; }
  const [p, line] = said(); LIFE.workAt = now + 600e3; LIFE.next = Math.max(LIFE.next, now + 60e3);
  setPose(p, 5); speak(line, 5200);
}

// ================= the split in force =================
// the split before the one in force (its last minute), from the same phase table the page reads
function prevPhase(p) {
  if (!p || !isFinite(p.start) || typeof window.__bobaiNow !== 'function' || typeof window.__bobaiPhase !== 'function') return null;
  const real = window.__bobaiNow; window.__bobaiNow = () => p.start - 60e3;
  try { return window.__bobaiPhase() || null; } catch { return null; } finally { window.__bobaiNow = real; }
}
// THE SPLIT CHANGES WHILE THE PAGE IS OPEN (2026-11-19, before 20 Nov 00:01 UTC): applyPhase ran once at open, so a visitor
// watching at midnight saw the old split until a reload. Every 30 s the phase in force is asked again; a new one is applied.
let PH_AT = null, LAID = null; // LAID: which stations the last layout() placed
setInterval(() => { try { const p = livePhase(); if (p && p.start !== PH_AT && opened) applyPhase(); } catch {} }, 30e3);
function applyPhase() {
  ringP = -1; // a new split table redraws the ring's colours
  const p = livePhase(); if (!p) { $('phase').textContent = ''; return; }
  const n = v => parseFloat(v) || 0;
  const pct = { burnA: n(p.bobaiPct), burnB: n(p.bobPct), liq: n(p.liqPct), defi: n(p.lpPct), giggle: n(p.gigglePct), creator: n(p.creatorPct) };
  const was = LAID; // the stations as last laid out (a brainrot switch changes shown() before this runs)
  // a station whose share ended keeps the share it had before in its (hidden) label, for the checks
  const before = prevPhase(p), had = before ? { burnA: n(before.bobaiPct), burnB: n(before.bobPct), liq: n(before.liqPct), defi: n(before.lpPct), giggle: n(before.gigglePct), creator: n(before.creatorPct) } : {};
  const rot = win.classList.contains('br-on');
  for (const d of DEST) {
    d.pct = pct[d.k]; const on = d.pct > 0, vis = shown(d);
    if (d.k === 'liq' && d.el.querySelector('.n')) { d.name = liqProg().short; d.el.querySelector('.n').firstChild.textContent = d.name; }
    d.el.style.display = vis ? '' : 'none'; d.el.classList.toggle('off', !on);
    // the 3D circles: the standard terminal's own (brainrot hides them for its pictures and gives them back in circles())
    if (!rot) { if (d.obj) d.obj.visible = on; d.orb.visible = on && !d.obj; d.halo.visible = on; }
    d.el.querySelector('.pc').textContent = (on ? d.pct : had[d.k] || 0) + '%';
  }
  PH_AT = p.start;
  const end = isFinite(p.end) ? new Date(p.end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  $('phase').textContent = 'The 3% split in force' + (end ? ' until ' + end : '') + ' — the same split as in window 02, Tokenomics.';
  if (was !== DEST.map(shown).join() && A.figW) layout(); // a station came or went: the rest spread evenly again
  buildStreams();
}

// ================= layout =================
const fig = $('fig');
// C38 (A-Z 24.11.): on a phone the page's own inline script stands BOBAI's still in his place before this module arrives
// (class "pre": the terminal was black for 5-8 s); he then stays visible, the intro does not fade him out and in again
const FIG_PRE = fig.classList.contains('pre');
// TELL ME A JOKE (operator, 2026-09-29: "a nice button under BOBAI, below the yellow shadow: click it and he tells a
// joke and laughs — one of the two videos"). It stands on its own in the window (the figure layer lets clicks through
// and fades while a clip plays) and follows his feet in placeLabels(). The click is handled by jokeTap().
const jokeBtn = document.createElement('button');
jokeBtn.type = 'button'; jokeBtn.className = 'joke'; jokeBtn.id = 'bt-joke';
// the badge: a small laughing face, drawn (no emoji) — "HA" read as a mystery (operator, 2026-09-29)
jokeBtn.innerHTML = '<span class="jk-ha" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M6.5 9.5q1.5-2 3 0M14.5 9.5q1.5-2 3 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M6 13h12q-.6 5.5-6 5.5T6 13z" fill="currentColor"/></svg></span><span class="jk-th" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><circle cx="9" cy="9.2" r="1.5" fill="currentColor"/><circle cx="15.5" cy="8.6" r="1.5" fill="currentColor"/><path d="M7.8 14q4.2 4.2 8.4 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg></span><span class="jk-t">Tell me a joke</span><span class="jk-d" aria-hidden="true"><i></i><i></i><i></i></span>';
win.appendChild(jokeBtn);
// the phone scene's scale: 1 until fitPortrait() finds the lowest label under the view tabs, then smaller step by step
const FIT = { scale: 1, tries: 0, at: 0 };
function fitPortrait(now) {
  if (!portrait || FIT.tries > 12 || now < FIT.at) return;
  FIT.at = now + 250;
  const bar = $('mtabs'), labsEls = DEST.filter(shown).map(d => d.el); if (!bar || !labsEls.length) return;
  const floor = bar.getBoundingClientRect().top - 6, low = Math.max(...labsEls.map(e => e.getBoundingClientRect().bottom));
  if (low <= floor) { FIT.tries = 99; return; }
  FIT.scale *= Math.max(0.8, Math.min(0.97, 1 - (low - floor) / 900)); FIT.tries++; layout();
}
// A near-square or narrow window takes the stacked layout too (2026-09-29, operator: iPad): at 1180x740 landscape the
// terminal is 630x660 and the wide layout's label column ran past its right edge (five labels cut, 1280x800 one).
const portraitNow = r => r.height > r.width * 0.95 || r.width < 680;
function layout() {
  RC.n = RF.n = -1;
  const r = win.getBoundingClientRect(); if (!r.width) return;
  renderer.setSize(r.width, r.height, false); composer.setSize(r.width, r.height);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  viewH = 2 * 12 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); viewW = viewH * camera.aspect;
  portrait = portraitNow(r); win.classList.toggle('portrait', portrait);
  // a short wide window (a 1280x720 laptop: the terminal is ~570x480 in the new page) has no room for the grey second
  // line under each label: six of them overlapped their neighbours (2026-09-27). The figures stay, the detail goes.
  win.classList.toggle('tight', !portrait && r.height < 700);
  // A PHONE HELD ACROSS FITS ITS SCREEN (operator 25.11.: "mach das Scrollen im Querformat"): the page gives the terminal
  // the screen's height (brain.css, ~374 px at 844x390, it was 518 and the log and the chart needed a scroll); "short"
  // makes room: a flatter timeline (76 px), the log down to its head and prompt until touched, BOBAI's feet nearer to it
  const short = !portrait && r.height < 430; win.classList.toggle('short', short);
  const tlH = (portraitNow(r) ? 170 : short ? 76 : 112) / r.height * viewH; // phone: timeline + view tabs // timeline eats the bottom
  if (portrait) {
    // The two rows of destinations must end above the view tabs and the timeline on every phone: on a 360x640 screen
    // the second row (DeFi agent, Giggle pot, creator) sat 54 px under the tabs (measured 2026-09-26). So BOBAI and
    // the brain shrink, step by step, until the lower row's labels (about 80 px) clear the bottom stack.
    // (measured, not guessed: fitPortrait() below reads where the lowest label really ends and shrinks the scale)
    A.figH = Math.min(viewH * 0.42, viewW * 1.15) * FIT.scale; // larger again once the labels lost their figures (2026-09-27); fitPortrait shrinks it where a phone is short // larger than before: the destinations below are smaller now (operator, 2026-09-26)
    A.fig.set(0, viewH / 2 - viewH * 0.11 - A.figH / 2, 0);
  } else {
    A.figH = Math.min(viewH * 0.61, viewW * 0.40); // a little larger since the labels carry no figures (2026-09-27)
    // a step right, and in a short window (tight) a step up: his legs stay clear of the log box (2026-09-27)
    A.fig.set(0, -viewH / 2 + tlH + A.figH / 2 + viewH * (short ? 0.06 : r.height < 700 ? 0.19 : 0.12), 0);
    // HIS HEAD STAYS UNDER THE HEAD ROW (A-Z 24.11., operator 25.11.): a phone held across (740x360..932x430: the terminal
    // ~826x518) stood his picture 8 px above the window's top edge, his hair on the clock and the ROT switch. Whatever of the
    // head row stands over his column (clock, switch, LIVE, chips) sets the ceiling; his feet stay, he is only as much smaller
    // as that takes. A taller window (1280x720 up: 114+ px of room) never reaches it, so nothing changes there.
    const ppu = r.height / viewH, cw = A.figH * ppu * (683 / 1024) / 2, cx = r.width / 2 + A.fig.x * ppu;
    let hb = 0;
    for (const e of win.querySelectorAll('#bt-live, #bt-clk, #bt-shr, .hud > .x, .scn, .hw-sw')) {
      const q = e.getBoundingClientRect();
      if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (q.height > 0 && q.height < 60 && q.top - r.top < r.height * 0.2 && q.right > r.left + cx - cw && q.left < r.left + cx + cw) hb = Math.max(hb, q.bottom - r.top);
    }
    const ceil = viewH / 2 - (hb + 4) / ppu, foot = A.fig.y - A.figH / 2;
    if (hb && A.fig.y + A.figH / 2 > ceil && ceil - foot > A.figH * 0.4) { A.figH = ceil - foot; A.fig.y = foot + A.figH / 2; }
  }
  // wide screen: the hologram brain and its ring of bots sit a step left of him (operator, 2026-09-28), clear of the buyback ring
  // wide screen: at the left edge, clear of him (operator, 2026-09-28: "at the edge, not behind BOBAI")
  A.head.set(A.fig.x - (portrait ? 0 : viewW * 0.26), A.fig.y + A.figH * 0.29, -1.2);
  // a short wide window (a phone held across, 844x390: the terminal ~826x518) put the brain's ring of bots on the title
  // and the mood chip (A-Z 23.11.: DEFI AGENT, DEV BOT, AGENT SERVER over "BRAIN TERMINAL"): the ring's top stays under
  // the title row; a tall window never reaches this limit, so nothing moves there
  // (the mood chip joins the title row later, hidden at the first layout: its row is kept free all the same)
  if (!portrait) { const tt = win.querySelector('.ttl'), mc = win.querySelector('.mdc'), hb = tt ? tt.getBoundingClientRect().bottom - r.top + (!mc || mc.hidden ? 30 : 0) : 0;
    if (hb > 0) { const lim = viewH / 2 - (hb + 62) / (r.height / viewH) - 0.25 - A.figH * 0.084; if (A.head.y > lim) A.head.y = lim; } }
  if (portrait) A.core.set(A.fig.x, A.fig.y - A.figH * 0.54, 0.8);
  else A.core.set(A.fig.x + viewW * 0.145, A.fig.y + A.figH * 0.06, 0.8);
  // wide screen: the trades sit bottom left, just above the log box (its tallest: 128 px from the bottom + 176 px)
  A.src.set(-viewW / 2 + (portrait ? 0.45 : viewW * 0.12), portrait ? A.fig.y + A.figH * 0.05 : -viewH / 2 + (short ? 178 : r.height < 700 ? 250 : 345) / (r.height / viewH), 0);
  brain.position.copy(A.head);
  bMat.uniforms.uScale.value = A.figH * (portrait ? 0.34 : 0.37); // the bots' ring runs around it, not through it (2026-09-28) // wide screen: fits between the edge and him
  // EVENLY OVER THE STATIONS IN FORCE (operator, 17.11.: "burn, add liq and creator should be evenly spaced"): from 1 Dec
  // three have a share; the hidden ones keep their old place, the live ones share the column (the phone's row) between them
  const LIVE = DEST.filter(shown), n = LIVE.length > 1 ? LIVE.length : DEST.length; LAID = DEST.map(shown).join();
  // BRAINROT ON A STACKED SCREEN (2026-11-20, operator on his iPad: "in rot the lower 3 symbols are not well visible"): all six
  // creatures stand in two rows, but only the stations that are paid carry a name — and the names of the top row sat on the
  // heads of the bottom row's creatures, reading as their names. The three without a name go to the top row, the three
  // named ones to the bottom row, where nothing stands under their names.
  const paid = DEST.filter(d => d.pct > 0), ORD = portrait && LIVE.length === 6 && paid.length === 3 ? [...DEST.filter(d => !(d.pct > 0)), ...paid] : null;
  DEST.forEach((d, i0) => {
    const i = ORD ? ORD.indexOf(d) : LIVE.length > 1 && LIVE.includes(d) ? LIVE.indexOf(d) : i0;
    if (portrait) {
      // 0.55 below the core, not 0.95: labels that wrap on a 360-390 px phone kept the second row clear of the view tabs (A3, 2026-09-25)
      // a little further apart (operator, 2026-10-05: "give the six points on the phone a bit more distance"): the rows
      // gain what the names gave back by moving nearer to their lights (placeLabels, --off)
      // with the named row at the bottom (ORD) the rows stand closer, so the names stay above the view tabs (A-Z 2026-11-21:
      // on 390 px BURN $BOBAI's name sat wholly behind BRAIN/MONEY/BOTS)
      d.pos.set((i % 3 - 1) * viewW * 0.325, A.core.y - (ORD ? 0.25 : 0.5) - Math.floor(i / 3) * (ORD ? 0.75 : 1.1), 0);
    } else {
      const top = viewH / 2 - viewH * (short ? 0.27 : 0.16), bot = -viewH / 2 + tlH + viewH * 0.1; // short: the first station under the head row's buttons
      const y = top - i * (top - bot) / (n - 1);
      const x = viewW * (short ? 0.22 : 0.255) + Math.sin(i / (n - 1) * Math.PI) * viewW * 0.03; // short: a step left, so a name that must fit the edge is not pushed onto its orb (800x360)
      d.pos.set(x, y, 0);
    }
    d.orb.position.copy(d.pos); d.halo.position.copy(d.pos); if (d.obj) d.obj.position.copy(d.pos);
    d.mScale = portrait ? 0.5 : 1;
  });
  coreOrb.position.copy(A.core); coreHalo.position.copy(A.core); srcOrb.position.copy(A.src);
  ringBg.position.copy(A.core); for (const m of ringFgs) m.position.copy(A.core);
  const rs = portrait ? 0.5 : 1; ringBg.scale.setScalar(rs); for (const m of ringFgs) m.scale.setScalar(rs); // phone: it covered the BOB orb (2026-09-28)
  buildStreams(); buildOrbit();
  // figure: DOM image sized from world units
  const pxPerUnit = r.height / viewH, h = A.figH * pxPerUnit, w = h * (683 / 1024);
  camera.updateMatrixWorld();
  A.figW = w; A.figHpx = h;
  // BOBAI's place on the screen, from the camera AT REST: he is a picture in front of the scene, and following the
  // camera's lean and push every frame made him lurch whenever a big moment moved it (2026-09-26, "krasse Wackler")
  { const p0 = camera.position.clone(); camera.position.set(0, 0, 12); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    A.figScreen = toScreen(A.fig); camera.position.copy(p0); camera.lookAt(cam.look.x, cam.look.y, 0); camera.updateMatrixWorld(); }
  Object.assign(fig.style, { width: w + 'px', height: h + 'px' });
}
// where the log box sits inside the window, re-read once a second: it changes width with a transition, and a read at
// layout time caught it halfway (2026-09-27)
const LOGBOX = { right: 0, top: 0, at: 0 };
let SRCH = 0; addEventListener('resize', () => { SRCH = 0; });
function logBox() {
  if (performance.now() - LOGBOX.at < 1000) return LOGBOX;
  const t = win.querySelector(".term"), tr = t && t.getBoundingClientRect(), r = win.getBoundingClientRect();
  LOGBOX.right = tr && tr.width ? tr.right - r.left : 0; LOGBOX.top = tr && tr.width ? tr.top - r.top : 0; LOGBOX.at = performance.now();
  return LOGBOX;
}
const pv = new THREE.Vector3();
const winBox = () => { if (RC.n !== FRAME_N || !RC.r) { RC.r = win.getBoundingClientRect(); RC.n = FRAME_N; } return RC.r; };
function toScreen(v) { const r = winBox(); pv.copy(v).project(camera); return { x: (pv.x + 1) / 2 * r.width, y: (1 - pv.y) / 2 * r.height }; }

// ================= labels =================
const labs = $('labs');
function mkLab(cls, c) { const d = document.createElement('div'); d.className = 'lab ' + cls; if (c) d.style.setProperty('--c', c); labs.appendChild(d); return d; }

for (const d of DEST) {
  d.el = mkLab('dest', d.c);
  d.el.innerHTML = `<div class="n">${d.name}<span class="pc">${d.pct}%</span></div><div class="v">…</div><div class="s"></div>`;
}
const coreLab = mkLab('core'); coreLab.innerHTML = '<div class="n">NEXT BUYBACK</div><div class="v">…</div><div class="s"></div><div class="s cd"></div>';
const srcLab = mkLab('src'); srcLab.innerHTML = '<div class="n"><span>TRADES</span><span class="sep"> · </span><span>3% TAX</span></div><div class="s">each buy &amp; sell on PancakeSwap</div>';
for (const w of WORKERS) { w.el = mkLab('wk', w.c); w.el.innerHTML = `<b>${w.name}</b><i>…</i>`; }

// ================= focus: point at a part of BOBAI, he shows it and the panel explains it =================
// Hover previews, click pins. With nothing chosen he stands in his base pose; an event still takes over
// for a moment and he returns to whatever is chosen.
const POSE_OF = { follow: 'idle', burnA: 'burn', burnB: 'burn', liq: 'liq', defi: 'defi', giggle: 'giggle', creator: 'idle', core: 'burn', src: 'idle',
  buyback: 'burn', dev: 'idle', lp: 'defi', agent: 'idle', nft: 'giggle' };
let focusK = null, pinnedK = null;
const detail = $('detail');
const bsc = a => 'https://bscscan.com/address/' + a;
const agoL = t => t ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const week = t => Date.parse(t) >= Date.now() - 7 * 86400e3;
function info(k) {
  if (k === 'follow') return FOLLOW;
  const lastRun = S.burns[S.burns.length - 1], wk = S.burns.filter(e => week(e.time));
  const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
  const lp = S.lp, rb = lp?.last?.steps?.rebalance, chk = lp?.last_check?.steps?.increase;
  const boost = boost3();
  switch (k) {
    case 'burnA': return { t: 'BOBAI burns BOBAI', c: D.burnA.c, rows: [
      ['At the dead address', nf(S.deadA || 0) + ' BOBAI' + usdS(S.deadA, S.price)], ['Share of supply', supplyPct(S.deadA || 0) + '%'],
      ['Worth today', '$' + nf((S.deadA || 0) * S.price)], ['By the bot, all time', nf(sum(S.burns, e => (+e.bobaiBurned || 0) + (+e.existingBobaiBurned || 0))) + ' BOBAI' + usdS(sum(S.burns, e => (+e.bobaiBurned || 0) + (+e.existingBobaiBurned || 0)), S.price)], ['By the bot, last 7 days', nf(sum(wk, e => e.bobaiBurned)) + ' BOBAI' + usdS(sum(wk, e => e.bobaiBurned), S.price)],
      ['Bot burn runs', nf(S.burns.length)], ['Last burn', agoL(lastRun && Date.parse(lastRun.time))]],
      note: pctOf('burnA') + ' of every trade buys BOBAI back and sends it to the dead address. Gone for good.',
      links: [['last burn tx', lastRun && TX + lastRun.bobaiBurnTx], ['dead address', bsc('0x000000000000000000000000000000000000dEaD')]] };
    case 'burnB': return { t: 'BOBAI burns $BOB', c: D.burnB.c, rows: [
      ['BOB at the dead address (everyone)', bobAmt(S.deadB || 0)], ['BOBAI’s part, worth today', '$' + nf(sum(S.burns, bobOf) * S.bobP)],
      ['By BOBAI’s bot, all time', bobAmt(sum(S.burns, bobOf))], ['Share of all BOB burned', S.deadB ? (sum(S.burns, bobOf) / S.deadB * 100).toFixed(1) + '%' : '…'], ['Last 7 days', bobAmt(sum(wk, bobOf))]],
      note: D.burnB.pct > 0 ? pctOf('burnB') + ' of every trade buys $BOB (Build On BNB) and burns it — BOBAI feeding the chain it was born on.' : 'From Mar 27 to Nov 27, 2026 a part of every trade bought $BOB (Build On BNB) and burned it. Since Dec 1 that 1% goes into BOBAI liquidity for good.',
      links: [['last burn tx', lastRun && TX + lastRun.bobBurnTx]] };
    case 'liq': return { t: 'BOBAI adds liquidity', c: D.liq.c, rows: [
      ...(boost.key === 'lfg' && !boost.n && pageNow() < LFG_START && !XM_SANDBOX_DEC ? [[boost.name, 'starts Dec 1, 00:01 UTC']]
        : [[boost.name + (boost.n === 1 ? ' add' : ' adds'), nf(boost.n)], ['BNB added', bnb4(boost.bnb)], ['LP burned (' + boost.name + ')', nf(boost.lp, 2)]]),
      ['All bot adds', nf(S.liq.length)], ['Dev wallet adds (by hand)', nf((S.man || []).length + (S.manOld || 0))], ['Launch mint', '1'], ['Pool LP burned', lpText()]],
      note: pctOf('liq') + ' of every trade is added to the BOBAI/BNB pool and the LP tokens are burned. Nobody can pull it.',
      links: [['last add tx', S.liq.length && TX + S.liq[S.liq.length - 1].addLiqTx], ['pool', bsc(P)]] };
    case 'defi': case 'lp': return { t: "BOBAI's DeFi agent", c: D.defi.c, rows: [
      ['Working capital', rb ? bnbF(defiNow().value ?? 0) : '…'], ['Range', lpNow().inR === false ? 'OUT of range' : 'in range'],
      ['Pool', 'CAKE/BNB 0.05%'], ['Fees earned', defiNow().fees != null ? bnbF(defiNow().fees) : '…'],
      ['BOBAI it holds', bobaiAmt(defiNow().held)], ['Last check', agoL(Date.parse(lp?.last_check?.at || lp?.last?.at))]],
      note: (D.defi.pct > 0 ? 'Gets ' + pctOf('defi') + ' of every trade, provides' : 'No share of the tax since Nov 20 (it had 0.3% until then); it works its own capital,') + ' liquidity on PancakeSwap V3, and a third of what it earns buys BOBAI it keeps.',
      links: [['agent wallet', bsc('0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A')], ['full record', SITE + '/liquidity']] };
    case 'giggle': return { t: 'The Giggle Academy pot', c: D.giggle.c, rows: [
      [GG_DONE ? 'Donated' : 'In the pot', bnb4R(ggBnb())], ['Worth', '$' + nf(ggBnb() * S.bnbP, 2)],
      [GG_DONE ? 'Sends' : 'Sends so far', nf(S.burns.filter(e => e.giggleTx).length)], ['Donated on', 'Nov 20, 2026 · World Children’s Day']],
      note: GIGGLE_OPEN() ? pctOf('giggle') + ' of every trade collects here. On Nov 20 collecting ends, and the pot goes to Giggle Academy in one donation.'
        : GG_DONE ? 'Collecting ended on Nov 20, World Children’s Day, and the same day every wei of the pot (' + (+GG_DONE.bnb).toFixed(4) + ' BNB) went to Giggle Academy in one donation. Tap the donation to see it on BscScan.'
        : 'Collecting ended on Nov 20, World Children’s Day. The pot goes to Giggle Academy in one donation; tap the pot wallet to see on BscScan when it left.',
      // the receipt (2026-11-20): once giggle-donation.json carries the tx, the window links it
      links: [...(GG_DONE ? [['the donation', 'https://bscscan.com/tx/' + GG_DONE.tx]] : []), ['pot wallet', bsc('0x5E4102520A71B2AA18a1208330d4848dea4BD105')]] };
    // each figure carries its own time: next to "dev bot runs · last <today>" an untimed payout read as today's (operator, 2026-10-11)
    case 'creator': case 'dev': { const dv = S.dev[S.dev.length - 1], oldSp = !!dv && !(dv.builder5Bnb && dv.builder6Bnb); return { t: 'Creator share → d38', c: D.creator.c, rows: [
      ['Share of each trade', pctOf('creator')], ['Last in from 1ce', lastRun ? bnbF(lastRun.creatorBnb) + ' · ' + agoL(lastRun.time) : '…'], ['Last payout from d38', dv ? bnbF(dv.availableBnb) + ' · ' + agoL(dv.time) + (oldSp ? ' · old split 80% · 6 builders' : '') : '…'],
      ['Payout split', '80% creator · 20% to 6 builders' + (oldSp ? ' · from the next payout' : '')] /* builder #6 from 1.10. (worker-dev-buyback 32bc2ff); builder #5 out 10.10.-9.11., back since 9.11. (operator) */, ['Dev bot runs', 'hourly · last ' + agoL(W.dev.last)]],
      note: 'The 1ce bot sends the creator share to d38; the dev bot pays it out every hour. Both wallets are public.',
      links: [['d38 wallet', bsc('0x15Ba17075ef5E0736292b030e3715d9100fe3d38')]] }; }
    case 'core': case 'buyback': return { t: 'The buyback bot · 1ce', c: '#F0B90B', rows: [
      ['Tax queued in the token', nf(S.queued) + ' BOBAI' + usdS(S.queued, S.price)], ['BNB in 1ce', bnb4(S.walletBnb) + (splitBnb() > 0 ? '' : ' · gas')],
      ['Queued, in dollars', '$' + nf(S.queued * S.price + splitBnb() * S.bnbP, 2)], ['Runs', 'every 10 min · last ' + agoL(W.buyback.last)],
      ['Last split', lastRun ? bnbF(lastRun.totalBnb) + ' · ' + agoL(Date.parse(lastRun.time)) : '…']],
      note: `Every trade pays 3% tax into the token. At ${bobaiAmt(MIN_DISPATCH)} the token swaps it to BNB for this wallet, inside a sell; the bot then splits it ${['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][DEST.filter(d => d.pct > 0).length] || 'several'} ways within 10 minutes. 0.003 BNB stays here for gas.`,
      links: [['1ce wallet', bsc(BW)]] };
    case 'agent': { const k = S.kinds || {}; return { t: "BOBAI's agent server", c: W.agent.c, rows: [
      ['Tool calls by agents and apps today', nf(HB.agent || 0)], ['Menu checks by registries', nf(HB.agentMenu || 0)], ['All requests incl. crawlers', nf(HB.agentAll || 0)],
      ['Discovery reads', nf(k.discovery || 0)], ['Hire / jobs / dispatch', nf((k.hire || 0) + (k.job || 0) + (k.dispatch || 0))], ['Last request', agoL(W.agent.last)]],
      note: 'Tool calls = another agent or app actually used one of BOBAI’s tools (MCP, REST API, paid answers). Menu checks = a registry or agent read the tool list. The last row counts everything, crawlers included. BOBAI’s own sweeps are in none of them.',
      links: [['services', SITE + '/services'], ['raw counts', AG + '/stats']] }; }
    case 'nft': return { t: 'BOBAI drops NFTs', c: '#a78bfa', rows: [
      ['Dropped', nf((S.nft?.minted || []).reduce((a, b) => a + b, 0)) + ' of ' + nf((S.nft?.cap || []).reduce((a, b) => a + b, 0) || 1925)], ['Holders', nf(S.nft?.holders || 0)],
      ['Latest', S.nft?.drops?.length ? '#' + S.nft.drops[0].tokenId + ' · $' + nf(S.nft.drops[0].usd || 0) + ' buy' : '…']],
      note: 'Every buy of $100 or more mints an NFT straight into the buyer’s wallet. No claim, no gas for the holder.',
      links: [['collection', SITE + '/nft/']] };
    case 'src': return { t: 'Every trade feeds BOBAI', c: '#9ae6b4', rows: [
      // the day's trades from the ledger, not the few seen since the page opened ("2" read as a dead pool, 2026-09-27)
      ...(chartWords() ? [['Trades, last 24 hours', nf(chartWords().n) + ' · ' + chartWords().s]] : [['Trades seen since you opened this', nf(S.hist.filter(e => e.t >= liveSince).length)]]), ['Tax on each', '3% of the trade'], ['Price', '$' + (S.price ? S.price.toFixed(7) : '…')]],
      note: 'Each buy and sell on PancakeSwap pays 3%. That is the fuel this brain runs on.', links: [['pool', bsc(P)]] };
  }
}
// ---------- the detail as a board too (2026-09-26, operator: "the flipchart where the text is now") ----------
// Tap or hover anything and BOBAI's board shows its figures and one diagram — the last 14 days of it, what is charged,
// where the range stands — instead of a paragraph. Every bar is a day of our own logs; nothing is estimated.
const dayOf = t => Math.floor(t / 86400e3);
function perDay(list, tf, vf, days = 14) {
  const today = dayOf(Date.now()), v = new Array(days).fill(0);
  for (const x of list || []) { const t = tf(x), i = days - 1 - (today - dayOf(t)); if (Number.isFinite(t) && i >= 0 && i < days) v[i] += +vf(x) || 0; }
  return v;
}
function barsHtml(vals, cap, fmt) {
  const mx = Math.max(...vals) || 1;
  return `<div class="db"><div class="db-c">${cap}</div><div class="db-b">${vals.map((v, i) => `<i style="--h:${Math.max(v > 0 ? 4 : 1, v / mx * 100).toFixed(1)}%;--i:${i}"${v > 0 ? '' : ' class="z"'}></i>`).join('')}</div>`
    + `<div class="db-x"><span>14 DAYS AGO</span><span>${vals[vals.length - 1] > 0 ? `TODAY <b>${fmt(vals[vals.length - 1])}</b>` : 'TODAY · NONE YET (UTC)'}</span></div></div>`;
}
function hbarsHtml(list, cap) {
  const mx = Math.max(...list.map(x => x[1])) || 1;
  return `<div class="db"><div class="db-c">${cap}</div>${list.map(([l, v], i) => `<div class="dh-r"><span>${l}</span><i style="--w:${(v / mx * 100).toFixed(1)}%;--i:${i}"></i><b>${nf(v)}</b></div>`).join('')}</div>`;
}
function ringHtml(parts, mid, cap) {
  const R = 26, C = 2 * Math.PI * R, tot = parts.reduce((a, p) => a + p[0], 0) || 1; let off = 0, arcs = '';
  parts.forEach(([v, col], i) => { const len = v / tot * C; if (len > 0) arcs += `<circle r="${R}" cx="34" cy="34" style="--sc:${col};--len:${len.toFixed(2)};--c0:${C.toFixed(2)};--i:${i}" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`; off += len; });
  return `<div class="db"><div class="db-c">${cap}</div><div class="fl-d"><svg viewBox="0 0 68 68" aria-hidden="true"><circle class="fl-bg" r="${R}" cx="34" cy="34"/>${arcs}<text x="34" y="37.5" text-anchor="middle">${mid}</text></svg>`
    + `<div class="fl-k">${parts.map(([v, col, lab, txt]) => `<span style="--sc:${col}"><em></em>${lab}<b>${txt ?? Math.round(v / tot * 100) + '%'}</b></span>`).join('')}</div></div></div>`;
}
// WHERE THE AGENT STANDS NOW (2026-10-07, operator: "the DeFi range does not show correctly in the terminal"): after a
// re-set the rebalance step's `ticks` and `in_range` describe the range it LEFT — the new one is `new_ticks` — so the
// window drew the old narrow range with "beside it, waiting" over a position sitting in the middle of ±20%. The range
// is new_ticks after a re-set, the price and the value are the newest check's (its increase step), in range is read
// from the two
function lpNow() {
  const lp = S.lp, rb = lp?.last_check?.steps?.rebalance || lp?.last?.steps?.rebalance, inc = lp?.last_check?.steps?.increase;
  const ticks = (rb?.acted && !rb?.error && rb?.new_ticks) || rb?.ticks || null, tick = inc?.tick ?? rb?.tick ?? null;
  const inR = ticks && tick != null ? tick >= ticks[0] && tick < ticks[1] : (inc?.in_range ?? rb?.in_range ?? null);
  const value = inc?.value_after_bnb ?? inc?.value_bnb ?? rb?.value_with_reserve_bnb ?? rb?.value_bnb ?? null;
  return { rb, inc, ticks, tick, inR, value };
}
// THE DEFI AGENT'S FIGURES, ONE MODEL (2026-10-15, open list #4): /defi and the Telegram card read /lp/portfolio — the
// position's worth read from the chain now, the fees including what the position still owes, the $BOBAI held. The
// terminal showed the last hourly check's value and the record's fees without the owed part beside them (2.092 here,
// 2.0905 on /defi). Every DeFi figure here comes from the portfolio; the record only while it has not been read yet.
function defiNow() {
  const pf = S.pf;
  return { value: pf?.worth?.bnb ?? lpNow().value, fees: pf?.pnl?.from_fees_bnb ?? S.lp?.flow?.in?.fees?.bnb ?? null, held: pf?.holdings?.bobai_units ?? S.lp?.flow?.out?.bobai_units ?? 0 };
}
function rangeHtml() {
  const { ticks, tick } = lpNow();
  if (!ticks || tick == null) return '';
  const [lo, hi] = ticks, pad = (hi - lo) * 0.45, a = lo - pad, b = hi + pad, pos = v => clamp((v - a) / (b - a), 0, 1) * 100, inR = tick >= lo && tick < hi;
  return `<div class="db"><div class="db-c">CAKE / BNB · 0.05% · WHERE THE PRICE STANDS</div><div class="dm${inR ? '' : ' out'}"><div class="rng" style="left:${pos(lo)}%;width:${pos(hi) - pos(lo)}%"></div><i style="left:${pos(tick)}%"></i></div>`
    + `<div class="db-x"><span>${inR ? 'IN RANGE · EARNING FEES' : 'BESIDE IT · WAITING FOR THE PRICE'}</span></div></div>`;
}
function vizOf(k) {
  const bt = e => Date.parse(e.time), n4 = v => v ? v.toFixed(v < 0.01 ? 4 : 3) + ' BNB' + usdS(v, S.bnbP) : '0';
  switch (k) {
    // today's figure with its unit and dollars like every other amount (2026-10-11, operator: "TODAY at the bottom, the $ is missing")
    case 'burnA': return barsHtml(perDay(S.burns, bt, e => e.bobaiBurned), 'BOBAI BURNED BY THE BOT, PER DAY', v => cmp(v) + ' BOBAI' + usdS(v, S.price));
    case 'burnB': return barsHtml(perDay(S.burns, bt, bobOf), 'BOB BURNED BY THE BOT, PER DAY', v => bobAmt(v));
    case 'liq': return barsHtml(perDay(S.liq, bt, l => l.bnb), 'BNB ADDED TO THE POOL, PER DAY', n4);
    case 'giggle': return barsHtml(perDay(S.burns, bt, e => e.giggleBnb), 'BNB INTO THE POT, PER DAY', n4);
    case 'creator': case 'dev': return barsHtml(perDay(S.burns, bt, e => e.creatorBnb), 'CREATOR SHARE IN, PER DAY', n4);
    case 'defi': case 'lp': return rangeHtml();
    case 'core': case 'buyback': { const c = clamp(charge, 0, 1); if (splitBnb() > 0) return ringHtml([[1, '#F0B90B', 'READY TO SPLIT', bnbF(splitBnb())]], '100%', 'SWAPPED · SPLIT AT THE NEXT CHECK');
      // the queue is full and the token has not swapped yet: it does so inside a sell (to == pair, 2026-10-29), so the board says it waits for one
      // (operator, 2026-10-05: "402,688 BOBAI queued, but it is not sent yet?")
      if (S.queued >= MIN_DISPATCH) return ringHtml([[1, '#F0B90B', 'COLLECTED', cmp(S.queued)]], 'FULL', 'FULL · THE TOKEN SWAPS IT INSIDE ONE OF THE NEXT SELLS');
      return ringHtml([[c, '#F0B90B', 'COLLECTED', cmp(S.queued)], [1 - c, 'rgba(255,255,255,.08)', 'TO THE SWAP', cmp(Math.max(0, MIN_DISPATCH - S.queued))]], Math.round(c * 100) + '%', 'TAX TO THE NEXT SWAP · ' + cmp(MIN_DISPATCH) + ' BOBAI' + usdS(MIN_DISPATCH, S.price)); }
    case 'nft': { const m = (S.nft?.minted || []).reduce((a, b) => a + b, 0), cap = (S.nft?.cap || []).reduce((a, b) => a + b, 0) || 1925; return ringHtml([[m, '#a78bfa', 'DROPPED', nf(m)], [Math.max(0, cap - m), 'rgba(255,255,255,.08)', 'STILL TO EARN', nf(cap - m)]], Math.round(m / cap * 100) + '%', 'THE COLLECTION'); }
    case 'agent': { const q = S.kinds || {}; return hbarsHtml([['MCP', +q.mcp || 0], ['REST', +q.rest || 0], ['DISCOVERY', +q.discovery || 0], ['HIRE · JOBS', (+q.hire || 0) + (+q.job || 0) + (+q.dispatch || 0)]], 'REQUESTS FROM OUTSIDE, TODAY'); }
    case 'src': return '<canvas class="fl-c fl-spark"></canvas>';
  }
  return '';
}
function paintDetail(k) {
  const d = info(k); if (!d) return;
  const fresh = detail.dataset.k !== k; detail.dataset.k = k;
  if (fresh) { detail.classList.remove('draw'); void detail.offsetWidth; detail.classList.add('draw'); clearTimeout(detail._t); detail._t = setTimeout(() => detail.classList.remove('draw'), 2600); }
  detail.style.setProperty('--c', d.c);
  const h = document.createElement('div'); h.className = 'dh';
  const tt = document.createElement('b'); tt.textContent = d.t; h.append(tt);
  if (pinnedK === k) { const x = document.createElement('button'); x.type = 'button'; x.className = 'dx'; x.textContent = '×'; x.onclick = e => { e.stopPropagation(); unpin(); }; h.append(x); }
  const rows = document.createElement('div'); rows.className = 'dr';
  for (const [a, b] of d.rows.slice(0, k === 'follow' ? 99 : 5)) { const r = document.createElement('div'); const s1 = document.createElement('span'); s1.textContent = a; const s2 = document.createElement('b'); s2.textContent = b; r.append(s1, s2); rows.append(r); }
  // the diagram takes the paragraph's place; a trade being followed keeps its sentence (it tells a path, not a figure)
  // a repaint while the diagram is still drawing itself (hover, then the click that pins it) keeps the diagram on screen:
  // made anew, its ring drew a second time (operator, 2026-10-05: "the yellow circle loads twice")
  const keep = !fresh && detail.classList.contains('draw') && k !== 'follow' ? detail.querySelector('.dv') : null;
  const viz = keep || k === 'follow' ? '' : vizOf(k), n = keep || document.createElement(viz ? 'div' : 'p');
  if (keep) { /* as it is */ } else if (viz) { n.className = 'dv'; n.innerHTML = viz; } else n.textContent = d.note;
  const l = document.createElement('div'); l.className = 'dl';
  for (const [a, u] of d.links) if (u) { const e = document.createElement('a'); e.href = u; e.target = '_blank'; e.rel = 'noopener'; e.textContent = a + ' ↗'; l.append(e); }
  // the kept diagram is not taken out and put back (that alone starts its animation again): the rest is renewed around it
  if (keep) { for (const c of [...detail.children]) if (c !== keep) c.remove(); detail.prepend(h, rows); detail.append(l); }
  else detail.replaceChildren(h, rows, n, l);
  const sc = n.querySelector('canvas.fl-spark'); if (sc) requestAnimationFrame(() => drawSpark(sc, { t: Date.now(), col: '#9ae6b4', lab: 'NOW' }));
}
function setFocus(k) {
  focusK = k;
  win.classList.toggle('has-detail', !!k); // the chart steps back behind an open board
  if (k) { paintDetail(k); detail.classList.add('on'); placeDetail(k); }
  else detail.classList.remove('on'); // a board opening is no reason for a move (one figure, one flow)
}
// THE BOARD NEVER LIES ON THE NAME THAT OPENED IT (A-Z 24.11., operator 25.11.): on a desktop the board stands top left, where
// the bots circle on the brain - hovering DEV BOT opened it over DEV BOT itself. It steps right of the name (or left of it),
// and stays where it is when there is no room either side (the label's pointerleave then keeps it open, see bindFocus).
// keep = the 2-s repaint: a bot circles on under an open board, so it looks again and glides (.detail left .35s) only if
// the name went under it
function placeDetail(k, keep) {
  if (portrait) { detail.style.left = ''; return; }
  const el = k === 'core' ? coreLab : k === 'src' ? srcLab : (DEST.find(d => d.k === k) || WORKERS.find(w => w.k === k) || {}).el;
  if (!el) { detail.style.left = ''; return; }
  const W = win.getBoundingClientRect(), q = el.getBoundingClientRect(), hit = r => q.width && !(q.right < r.left - 8 || q.left > r.right + 8 || q.bottom < r.top || q.top > r.bottom);
  if (keep && !hit(detail.getBoundingClientRect())) return;
  if (keep) { detail.classList.add('glide'); clearTimeout(placeDetail.t); placeDetail.t = setTimeout(() => detail.classList.remove('glide'), 500); }
  detail.style.left = '';
  const r = detail.getBoundingClientRect();
  if (!hit(r)) return;
  const w = detail.offsetWidth, right = q.right - W.left + 16, left = q.left - W.left - 16 - w;
  if (right + w <= W.width - 18) detail.style.left = right + 'px';
  else if (left >= 18) detail.style.left = left + 'px';
}
function unpin() { pinnedK = null; setFocus(null); }
// A TAP ON A PART OF HIM PLAYS ITS MOVE (operator, 2026-09-27: "click burn, liq, DeFi, Giggle on the right and no
// animation comes any more"): the board opens and he shows what that part does — at once, as a chain event does.
// A hover only opens the board; a tap within 4 s of the last one does not restart him.
const CLICK_MOVE = { burnA: 'burn', burnB: 'burn-small', liq: 'liq', defi: 'defi', giggle: 'giggle', creator: 'coffee', core: 'burn-big',
  src: 'buy-nice', buyback: 'burn', dev: 'coffee', lp: 'defi', agent: 'think', nft: 'cheer' };
// ON A DESKTOP THE MOUSE IS ENOUGH (operator, 2026-09-27: "on the desktop the animations should come on hover, at the
// six points and at trades"): resting the pointer on one of them for a moment plays its move, as a click does. A pointer
// only passing over does not (the short wait), and the 4 s pause of clickMove keeps him from twitching between points.
const HOVER_MOVE = new Set(['burnA', 'burnB', 'liq', 'defi', 'giggle', 'creator', 'src']);
let hoverT = 0;
function hoverMove(k) {
  clearTimeout(hoverT);
  if (k && HOVER_MOVE.has(k)) hoverT = setTimeout(() => { if (focusK === k || pinnedK === k) clickMove(k); }, 350);
}
// a happy move, in turns: the one of these he did longest ago (among those with a clip)
function joyMove() {
  const J = ['dance', 'giggle', 'moon', 'saber', 'cheer', 'guitar'].filter(p => flowPose(p) === p);
  if (!J.length) return 'idle';
  const fresh = J.filter(p => !RECENT.includes(p)); const L = fresh.length ? fresh : J;
  return L[Math.floor(Math.random() * L.length)];
}
// EACH CIRCLE, ITS OWN NEWS (operator, 2026-10-01: "hovering the circles — buyback, BOB burn, BOBAI burn, liquidity, DeFi,
// Giggle — the matching animation and a current, smart line about exactly that circle, what its bot did"): a hover or tap
// used to play the move in silence (and the joke button said "telling you something"). Every line reads the live figures.
const hAgo = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60e3)); const d = Math.floor(m / 1440); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : d === 1 ? 'a day ago' : `${d} days ago`; }; // whole hours and days, never "1 days ago" (2026-10-05)
function circleLine(k) {
  const lb = S.burns.filter(e => +e.bobaiBurned > 0).at(-1), wk = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 7 * 86400e3);
  const rb = S.lp?.last?.steps?.rebalance, inr = lpNow().inR, ll = S.liq.at(-1), dv = S.dev.at?.(-1), nd = S.nft?.drops?.[0];
  const f = LIFE.flow || {};
  // five ways each (operator, 2026-10-02: "at least five variants of every text"); every figure stays the live one
  const L = {
    burnA: () => { if (!lb) return null; const a = cmp(+lb.bobaiBurned), au = usdS(lb.bobaiBurned, S.price), t = hAgo(Date.parse(lb.time)), s = supplyPct(S.deadA || 0); return vary('v6', [
      `My last burn: ${a} BOBAI${au}, ${t}. ${s}% of my supply is gone for good.`, `${a} BOBAI${au} burned ${t}. All in all ${s}% of my supply sits at the dead address.`,
      `This circle is my BOBAI burn. Last one: ${a} BOBAI${au}, ${t}. ${s}% of the supply, gone.`, `${s}% of my supply is burned, and counting. The newest: ${a} BOBAI${au}, ${t}.`,
      `Burned ${t}: ${a} BOBAI${au}. Every burn has its transaction, ${s}% of the supply so far.`]); },
    burnB: () => { const b = S.burns.filter(e => bobOf(e) > 0).at(-1); if (!b) return null; const a = cmp(bobOf(b)), t = hAgo(Date.parse(b.time)), au = usdS(bobOf(b), S.bobP), wb = wk.reduce((x, e) => x + bobOf(e), 0), w = cmp(wb) + usdS(wb, S.bobP); return vary('v7', [
      `My last BOB burn: ${a} BOB${au} ${t}. The BOB burn ended on Nov 27.`, `BOB burn, ended Nov 27: the last ${a} BOB${au} went ${t}.`, `Until Nov 27 a part of my tax bought BOB and burned it. The last time ${a} BOB${au}, ${t}.`,
      `The BOB burn is over since Nov 27. Its last: ${a} BOB${au}, ${t}.`, `I burned for the BOB family until Nov 27. The last: ${a} BOB${au}, ${t}.`]); },
    liq: () => { const l = lpText(), last = ll ? `${bnbF(+ll.bnb || 0)}, ${hAgo(Date.parse(ll.time))}` : ''; return vary('v8', [
      `${l} of my pool's LP is burned.${last ? ` Last add: ${last}.` : ''} Nobody can pull it.`, `My pool: ${l} of its LP at the dead address.${last ? ` Newest add ${last}.` : ''}`,
      `Liquidity that stays: ${l} of the LP is burned.${last ? ` Last add: ${last}.` : ''}`, `${l} of the LP is burned, so the pool cannot be pulled.${last ? ` I added ${last}.` : ''}`,
      `Deeper with every add${last ? `, the last one ${last}` : ''}. ${l} of the LP is burned.`]); },
    defi: () => { if (!rb) return null; const v = bnbF(rb.value_with_reserve_bnb ?? rb.value_bnb ?? 0), r = inr === false; return vary('v9', [
      `My DeFi agent works ${v} in CAKE/BNB. ${r ? 'Price outside its range right now, so it waits.' : 'In range, earning fees.'}`, `${v} at work in CAKE/BNB. ${r ? 'Out of range for now: it waits.' : 'In its range, collecting fees.'}`,
      `This is my DeFi agent: ${v} in CAKE/BNB. ${r ? 'The price left its range, so it sits tight.' : 'Right in range, earning.'}`, `CAKE/BNB, ${v}, managed by my DeFi agent. ${r ? 'Outside its range at the moment.' : 'In range at the moment.'}`,
      `My DeFi agent has ${v} in CAKE/BNB. ${r ? 'Out of range for now; if it stays out, it re-sets around the price.' : 'Fees coming in.'}`]); },
    giggle: () => { const p = bnb4(ggBnb()); return GIGGLE_OPEN() ? vary('v10', [`The Giggle pot holds ${p} for Giggle Academy. Every trade adds to it until November 20.`, `${p} in the Giggle pot so far. It goes to Giggle Academy on November 20.`,
      `Every trade adds a coin for Giggle Academy. The pot: ${p}.`, `The Giggle pot: ${p}, growing with every trade until November 20.`, `For the kids of Giggle Academy: ${p} in the pot, and counting.`])
      // donated (2026-11-20): once giggle-donation.json carries the tx, he says it went, not that it is waiting
      : GG_DONE ? vary('v31', [`Donated: ${p} went to Giggle Academy on World Children's Day.`, `Every wei of the Giggle pot, ${p}, is with Giggle Academy now.`,
        `${p} from every trade, given to the kids of Giggle Academy on November 20.`, `The Giggle pot did its job: ${p} donated to Giggle Academy.`, `For the kids: ${p} donated to Giggle Academy, one transaction, all on chain.`])
      : vary('v11', [`Collecting is over: ${p} for Giggle Academy, from every trade.`, `${p} from every trade, for Giggle Academy.`, `The Giggle pot is closed: ${p} for Giggle Academy.`, `Giggle Academy's pot: ${p}, one donation from every trade.`, `${p} for Giggle Academy, made by every trade.`]); },
    creator: () => { if (!dv) return null; const b = bnbF(+dv.availableBnb || 0), t = hAgo(Date.parse(dv.time)), sp = dv.builder5Bnb && dv.builder6Bnb ? '80% creator, 20% to 6 builders' : '82% creator, 18% to 5 builders, the old split; from the next payout 80% creator, 20% to 6 builders'; return vary('v12', [
      `My creator share paid out ${b} ${t}: ${sp}.`, `Creator share, last payout ${b}, ${t}. Split: ${sp}.`, `${b} paid out ${t} from the creator share: ${sp}.`,
      `The creator slice pays the builders too: ${sp}. Last payout ${b}, ${t}.`, `Last creator payout: ${b}, ${t}. ${sp}.`]); },
    src: () => { const own = (f.ob || 0) + (f.os || 0), ownT = own ? ` My own bots traded too: ${f.ob ? `${nf(f.ob)} buy${f.ob === 1 ? '' : 's'}` : ''}${f.ob && f.os ? ' and ' : ''}${f.os ? `${nf(f.os)} sell${f.os === 1 ? '' : 's'}` : ''}.` : '';
      const t = `${nf(f.b || 0)} buy${f.b === 1 ? '' : 's'}, ${nf(f.s || 0)} sell${f.s === 1 ? '' : 's'}`; return vary('v13', [`Every trade pays 3% tax into my brain. This hour: ${t}.`, `This hour: ${t}. Each one paid 3% to the brain.`,
      `The source of it all: 3% of every trade. This hour, ${t}.`, `${t} this hour, all taxed 3%. That is my fuel.`, `Trades feed me: ${t} this hour, 3% each.`]) + ownT; },
    core: () => { const u = `$${nf(S.queued * S.price + splitBnb() * S.bnbP, 2)}`, s = splitBnb() > 0; return vary('v14', [`Right now ${u} of tax is charging my next buyback.${s ? ' My bot splits it at its next check.' : ''}`,
      `${u} of tax waiting in my brain for the next buyback.${s ? ' The split is next.' : ''}`, `My brain holds ${u} of tax right now.${s ? ' Ready to split.' : ' Still charging.'}`,
      `The next buyback is worth ${u} so far.${s ? ' My bot splits it soon.' : ''}`, `Charging: ${u} of tax for my next buyback.${s ? ' Split coming at the next check.' : ''}`]); },
    buyback: () => { const s = splitBnb() > 0, x = s ? `${bnbF(splitBnb())} is ready to split.` : W.buyback.last ? `Last check ${hAgo(W.buyback.last)}.` : `${Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100)}% charged for the next one.`; /* no heartbeat read: no invented "1 min ago" (2026-10-05) */ return vary('v15', [`My buyback bot checks every 10 minutes. ${x}`,
      `Every 10 minutes my buyback bot looks at its wallet. ${x}`, `Buyback bot, on duty every 10 minutes. ${x}`, `${x} My buyback bot checks every 10 minutes.`, `Ten minutes, check, split, repeat. ${x}`]); },
    dev: () => { if (!dv) return 'My dev bot runs hourly and pays the creator share.'; const b = bnbF(+dv.availableBnb || 0), t = hAgo(Date.parse(dv.time)); return vary('v16', [`My dev bot runs hourly. Last payout ${b}, ${t}.`,
      `Dev bot, hourly. It paid ${b} ${t}.`, `Every hour my dev bot pays the creator share. Last time: ${b}, ${t}.`, `${b} paid out ${t}. My dev bot runs every hour.`, `Hourly dev bot. Newest payout ${b}, ${t}.`]); },
    lp: () => { if (!rb) return null; const r = inr === false; return vary('v17', [`My DeFi agent checks its range every hour. ${r ? 'Outside right now, it waits.' : 'In range, earning fees.'}`,
      `Hourly range check for my DeFi agent. ${r ? 'Out of range: waiting.' : 'In range: earning.'}`, `My DeFi agent looks at CAKE/BNB every hour. ${r ? 'The price is outside, so it waits.' : 'In range right now.'}`,
      `Range watch, every hour. ${r ? 'Outside for now.' : 'Inside, collecting fees.'}`, `${r ? 'Out of range right now.' : 'In range right now.'} My DeFi agent checks every hour.`]); },
    agent: () => vary('v18', agentLines()),
    nft: () => { if (!(nd && nd.ts)) return null; const a = `#${nd.tokenId}, ${TIERS[nd.tier] || 'a buy'}, ${hAgo(nd.ts * 1000)}`; return vary('v19', [`Last NFT drop: ${a}. Buy $100 or more and the next is yours.`,
      `Newest NFT: ${a}. A buy of $100 or more gets the next one.`, `NFT drop ${a}. Every buy of $100 or more earns one.`, `My last NFT went out: ${a}. $100 or more and you get one too.`, `Fresh NFT: ${a}. They drop by themselves for buys of $100+.`]); },
  }[k];
  try { return L ? L() || null : null; } catch { return null; }
}
function clickMove(k) {
  const p = CLICK_MOVE[k] && withClip(CLICK_MOVE[k]), now = performance.now(); if (!p || flowPose(p) !== p || now < (LIFE.clickAt || 0) + 4000) return;
  LIFE.clickAt = now; const line = circleLine(k);
  setPose(line ? moveForLine(line, p) : p, 6, true); if (line) speak(line, 6000); LIFE.next = Math.max(LIFE.next, now + 60e3);
}
function bindFocus(el, k) {
  el.classList.add('hot');
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !pinnedK && !gameRuns()) { setFocus(k); hoverMove(k); } });
  /* onto the board itself it stays open (A-Z 24.11.: where the board lay on the name, leaving the name for the board closed it,
     the name was free again and opened it - it flickered 8 times in 2.4 s); leaving the board for the scene closes it (pointermove) */
  el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hoverMove(null); if (e.pointerType === 'mouse' && !pinnedK && !(e.relatedTarget && detail.contains(e.relatedTarget))) setFocus(null); });
  el.addEventListener('click', e => { e.stopPropagation(); if (gameRuns()) return; pinnedK = pinnedK === k ? null : k; setFocus(pinnedK); if (pinnedK) clickMove(k); });
}
for (const d of DEST) bindFocus(d.el, d.k);
for (const w of WORKERS) bindFocus(w.el, w.k);
bindFocus(coreLab, 'core'); bindFocus(srcLab, 'src');
setInterval(() => { if (focusK && detail.classList.contains('on')) { paintDetail(focusK); placeDetail(focusK, true); } }, 2000);

// ================= phone: four views instead of one crowded one =================
// BRAIN is the scene. MONEY and BOTS put every figure the scene carries into a readable list
// (the same text as the labels, so the two can never differ); tapping a row opens its detail.
// LOG is the terminal, full height, with the prompt.
let mview = 'brain';
const mpanel = $('mpanel');
function mrow(k, color, name, big, sub, badge) {
  const r = document.createElement('button'); r.type = 'button'; r.className = 'mrow'; r.style.setProperty('--c', color);
  const n = document.createElement('span'); n.className = 'mn'; n.textContent = name;
  if (badge) { const b = document.createElement('i'); b.textContent = badge; n.append(b); }
  const v = document.createElement('b'); v.textContent = big || '…';
  const s = document.createElement('small'); s.textContent = sub || '';
  r.append(n, v, s); r.onclick = () => { pinnedK = k; setFocus(k); };
  return r;
}
function paintMobile() {
  if (mview === 'money') {
    const rows = [mrow('core', '#F0B90B', 'NEXT BUYBACK CHARGING', coreLab.querySelector('.v').textContent, [...coreLab.querySelectorAll('.s')].map(s => s.textContent).filter(Boolean).join(' · '))];
    for (const d of DEST) if (d.pct > 0) rows.push(mrow(d.k, d.c, d.name, d.el.querySelector('.v').textContent, d.el.querySelector('.s').textContent, d.pct + '%'));
    rows.push(mrow('src', '#9ae6b4', 'TRADES · 3% TAX', S.price ? '$' + S.price.toFixed(8) : '…', 'every buy and sell pays 3% into the brain'));
    mpanel.replaceChildren(...rows);
  } else if (mview === 'bots') {
    mpanel.replaceChildren(...WORKERS.map(w => mrow(w.k, w.c, w.name, w.last ? 'beat ' + ago(w.last) : '…', ({ buyback: `splits the tax BNB ${['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][DEST.filter(d => d.pct > 0).length] || DEST.filter(d => d.pct > 0).length} ways · checks every 10 min`, dev: 'pays out the creator share, hourly', lp: 'works the DeFi position, checks hourly', agent: nf(HB.agent || 0) + ' tool calls by agents today', nft: 'mints an NFT on every $100+ buy' })[w.k])));
  }
}
function setView(v) {
  mview = v;
  $('mtabs').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(b.dataset.v === v)); });
  win.classList.toggle('m-list', v === 'money' || v === 'bots');
  win.classList.toggle('m-log', v === 'log');
  if (v === 'log') setTimeout(() => { logEl.scrollTop = logEl.scrollHeight; }, 50);
  if (v !== 'brain') { pinnedK = null; setFocus(null); }
  if ((v === 'chart') !== CX.on) openCx(v === 'chart'); // the chart has its own tab on a phone
  paintMobile();
}
{ const b = document.createElement('button'); b.type = 'button'; b.dataset.v = 'chart'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', 'false'); b.textContent = 'CHART'; $('mtabs').insertBefore(b, $('mtabs').querySelector('[data-v="log"]')); }
$('mtabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setView(b.dataset.v); });
setInterval(() => { if (mview === 'money' || mview === 'bots') paintMobile(); }, 2000);
const ago = t => { if (!t) return '…'; const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? Math.round(s) + 's ago' : s < 3600 ? Math.round(s / 60) + 'm ago' : s < 48 * 3600 ? Math.round(s / 3600) + 'h ago' : Math.round(s / 86400) + 'd ago'; };   // days from 48 h (A-Z 24.11.: '196h ago' beside card 01's '4 d ago')
function roll(el, a, b, fmt) {
  el.dataset.rolling = '1'; const t0 = performance.now();
  const st = now => { const k = Math.min(1, (now - t0) / 2200), e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(a + (b - a) * e); if (k < 1) requestAnimationFrame(st); else delete el.dataset.rolling; };
  requestAnimationFrame(st);
}
function setDest(k, v, s) { const d = D[k]; if (!d.el.querySelector('.v').dataset.rolling) d.el.querySelector('.v').textContent = v; d.el.querySelector('.s').textContent = s || ''; }
// label widths, measured when they change rather than read every frame (a read after the writes would force a layout per frame)
const labW = new Map();
const labRO = new ResizeObserver(es => { for (const e of es) labW.set(e.target, e.borderBoxSize?.[0]?.inlineSize ?? e.target.offsetWidth); });
function placeLabels() {
  if (!labW.size) { for (const d of DEST) { labRO.observe(d.el); labRO.observe(d.el.querySelector('.n')); } labRO.observe(coreLab); labRO.observe(srcLab); labRO.observe(jokeBtn); for (const w of WORKERS) labRO.observe(w.el); }
  const fs = A.figScreen || toScreen(A.fig); fig.style.left = fs.x - A.figW / 2 + 'px'; fig.style.top = fs.y - A.figHpx / 2 + 'px';
  // the joke button (centre point). Wide: just under the shadow at his feet (its bottom is 52% of the figure's height
  // below the centre), stepped right of the log box where the two would touch and up where the timeline begins.
  // Stacked (iPad portrait, phone): under him sits the buyback orb, so it stands on his shoe line beside his right foot.
  { const bw = labW.get(jokeBtn) || 160, bh = 36, Wd = win.clientWidth, Hd = win.clientHeight; let jx, jy;
    if (portrait) { jy = fs.y + A.figHpx * 0.38; jx = Math.min(fs.x + A.figW * 0.28 + 8 + bw / 2, Wd - 8 - bw / 2); }
    else {
      jy = Math.min(fs.y + A.figHpx * 0.52 + 6 + bh / 2, Hd - 120 - bh / 2); jx = fs.x;
      const lb = logBox(); if (lb.right && jy + bh / 2 > lb.top - 6 && jx - bw / 2 < lb.right + 10) jx = lb.right + 10 + bw / 2;
      // short (a phone held across): BOBAI is smaller, so NEXT BUYBACK stands nearer - a joke that would cover it steps left
      if (win.classList.contains('short')) { const W0 = win.getBoundingClientRect(), c = coreLab.getBoundingClientRect(), cl = c.left - W0.left;
        if (c.width && jx + bw / 2 > cl - 8 && jy - bh / 2 < c.bottom - W0.top && jy + bh / 2 > c.top - W0.top) jx = Math.max(cl - 8 - bw / 2, (lb.right || 0) + 10 + bw / 2); }
    }
    jokeBtn.style.left = jx + 'px'; jokeBtn.style.top = jy + 'px'; }
  const pxU = win.getBoundingClientRect().height / viewH;
  const xs = new Map();
  for (const d of DEST) { const s = toScreen(d.pos); xs.set(d, s.x); d.el.style.top = s.y + 'px'; d.el.style.setProperty('--off', Math.round(portrait ? d.R * d.mScale * pxU * 0.8 + 1 : d.R * d.mScale * pxU + 14) + 'px'); } /* phone: the name sits close under its light */
  // Phone: a row of three labels is wider than its thirds of a 360 px screen. Each row is kept
  // inside the edges and its labels apart, nudged sideways under their orbs rather than cut off.
  if (portrait) {
    // the labels hang in #bt-labs, which starts a few px left of the window on a phone (8 px measured at 344 px,
    // 2026-09-27): the row is kept between the WINDOW's edges, translated into the labels' own coordinates
    const Wd = win.clientWidth, M = 6, GAP = 3, off = labs.getBoundingClientRect().left - win.getBoundingClientRect().left;
    for (let i = 0; i < DEST.length; i += 3) {
      const row = DEST.slice(i, i + 3).filter(d => d.el.style.display !== 'none' && labW.has(d.el)).sort((a, b) => xs.get(a) - xs.get(b));
      let edge = M - off;
      for (const d of row) { const w = labW.get(d.el), x = Math.max(xs.get(d), edge + w / 2); xs.set(d, x); edge = x + w / 2 + GAP; }
      edge = Wd - M - off;
      for (const d of row.reverse()) { const w = labW.get(d.el), x = Math.min(xs.get(d), edge - w / 2); xs.set(d, x); edge = x - w / 2 - GAP; }
    }
  } else {
    // Wide screen: the labels hang to the right of their orbs. In the new page the terminal is a window in the middle,
    // a third narrower than the full screen it was drawn for, and the labels ran past its right edge (2026-09-27).
    // Each label gets the room that is really left (--mw): its figure shrinks to fit and its second line wraps.
    // Its name row never wraps (the name and its % pill): at 1440 px "LIQ BOOST III 0.5%" still ran 7 px past the edge
    // (2026-10-03) — a row wider than the room left moves the whole label left until it fits.
    const Wd = win.clientWidth;
    for (const d of DEST) { const nw = labW.get(d.el.querySelector('.n')); if (nw) xs.set(d, Math.min(xs.get(d), Wd - 8 - nw - (parseFloat(d.el.style.getPropertyValue('--off')) || 26))); }
    for (const d of DEST) d.el.style.setProperty('--mw', Math.max(120, Math.round(Wd - xs.get(d) - (parseFloat(d.el.style.getPropertyValue('--off')) || 26) - 12)) + 'px');
  }
  for (const [d, x] of xs) d.el.style.left = x + 'px';
  // countdown to the buyback bot's next run (cron every 10 min; the last heartbeat anchors it)
  // THE COUNTDOWN ONLY WHEN THE RUN WILL SPLIT SOMETHING (2026-09-28): the bot runs every 10 min but splits only above
  // 0.004 BNB in 1ce (worker/index.js GAS_RESERVE + MIN_BNB); below that the next buyback waits for the token's own swap
  // at 400K BOBAI, so the line says how far that is instead of promising a run that splits nothing
  if (S.walletBnb <= 0.004) coreLab.querySelector('.cd').textContent = ''; // the ring shows how far; the % is on the board (operator, 2026-09-28)
  else if (W.buyback.last) {
    const left = W.buyback.last + 600e3 - Date.now();
    coreLab.querySelector('.cd').textContent = left > 0 ? `splits in ${String(Math.floor(left / 60e3)).padStart(2, '0')}:${String(Math.floor(left / 1e3) % 60).padStart(2, '0')}` : 'bot is running now…';
  }
  // on a phone the core's label hangs to the left of the core (right-aligned): it may not run past the edge
  const c = toScreen(A.core.clone().add(portrait ? new THREE.Vector3(-0.4, 0, 0) : new THREE.Vector3(0, -0.8, 0)));
  let cx = portrait && labW.has(coreLab) ? Math.max(c.x, labW.get(coreLab) + 6) : c.x;
  // wide screen: the core's label is centred under it, and in a short window the log box reaches that far — the label
  // sat half under it ("…ACK CHARGING", 2026-09-27). It steps right until it clears the log (measured on resize only).
  // Stepped right, it ran into the Giggle coin ("…BNB queued" under the coin, 2026-09-28): it now sits between the log
  // and the coin, and where that gap is narrower than the label its lines wrap to fit (the unwrapped width is kept).
  if (!portrait && labW.has(coreLab)) {
    if (!coreLab.style.maxWidth) coreLab.nat = labW.get(coreLab);
    const lb = logBox(), lr = lb.right, w = coreLab.nat || labW.get(coreLab);
    let L = lr && c.y + coreLab.offsetHeight > lb.top - 6 ? lr + 8 : -Infinity; // its lower lines reach the log first
    // Centred under the core it hung over BOBAI's shins (63 px at 1440x900, 8-21 px at 1280-1920; 2026-09-28): at leg
    // height it starts right of his right leg, his shoe tip 78 % across his picture (measured on the standing pose).
    const h = coreLab.offsetHeight, atLegs = c.y < fs.y + A.figHpx / 2 && c.y + h > fs.y;
    if (atLegs) L = Math.max(L, fs.x + A.figW * 0.28 + 8);
    // every orb to the right at the label's height stops it at the orb's own size: the Giggle coin, and in a short
    // window (1280x720, 1366x768) the DeFi orb too (a fixed 24 px for the coin let the bottom line touch it at 1536)
    let R = Infinity;
    for (const d of DEST) { if (d.el.style.display === 'none') continue;
      const s = toScreen(d.pos), r = d.R * d.mScale * pxU + 10; if (s.x > c.x && s.y + r > c.y && s.y - r < c.y + h) R = Math.min(R, s.x - r); }
    // no room between his leg and the orbs: the label goes to his other side, where the space at leg height is free
    const lx = fs.x - A.figW * 0.28 - 8, lfree = lx - w > 8 && !(lr && c.y + h > lb.top - 6 && lx - w < lr + 8);
    let mw = '';
    if (R - L < Math.min(w, 140) && atLegs && lfree) cx = lx - w / 2;
    else if (R - L < w) { mw = Math.max(140, Math.floor(R - L)) + 'px'; cx = isFinite(L) ? L + Math.min(w, R - L) / 2 : R - Math.min(w, R - L) / 2; }
    else cx = Math.min(Math.max(cx, L + w / 2), R - w / 2);
    if (coreLab.style.maxWidth !== mw) coreLab.style.maxWidth = mw;
  }
  coreLab.style.left = cx + 'px'; coreLab.style.top = c.y + 'px';
  // the trades label is centred on its orb near the left edge: kept inside the window instead of cut in half
  const s = toScreen(A.src), sx = labW.has(srcLab) ? Math.max(s.x, labW.get(srcLab) / 2 + 8) : s.x; srcLab.style.left = sx + 'px';
  // wide screen: it stays above the log's roof (at 1366x768 its second line reached 11 px into the log, layout.mjs 2026-09-29)
  let sy = s.y + (portrait ? 26 : 0); // phone: under its dot, clear of his arm
  if (!portrait) { const lb = logBox(); if (lb.top && sx - (labW.get(srcLab) || 0) / 2 < lb.right) sy = Math.min(sy, lb.top - 6 - 18 - (SRCH || (SRCH = srcLab.offsetHeight))); } // its box starts 18 px under its top (terminal.css .src translate(-50%,18px))
  srcLab.style.top = sy + 'px';
  for (const w of WORKERS) {
    // kept inside the window: on its orbit the left one ran past the edge ("…CK BOT · 1ce", layout.mjs 2026-09-29)
    const p = toScreen(w.pos), ww = labW.get(w.el) || 0, Wd = win.clientWidth;
    // kept inside the window at the top too (A-Z 2026-11-21: a phone held across cut BUYBACK BOT's name off at the top edge);
    // the label (two lines, ~24 px) is centred on its point (translate -50%): its centre stays 16 px down at least — a fixed
    // figure, no layout read in the frame loop
    // wide screen: the ring's near side passes in front of him — a name there sat on his head or chest (A-Z 23.11.:
    // BUYBACK BOT on his face at 1920, on his chest at 844x390): it stops beside him, on the brain's side, until its
    // satellite has passed (his body is about the middle 60% of the figure's box)
    let lx = ww ? clamp(p.x, ww / 2 + 6, Wd - ww / 2 - 6) : p.x;
    if (!portrait && ww && p.y > fs.y - A.figHpx * 0.5 && p.y < fs.y + A.figHpx * 0.46) lx = Math.min(lx, fs.x - A.figW * 0.3 - ww / 2 - 6);
    w.el.style.left = lx + 'px'; w.el.style.top = Math.max(p.y - 16, 16) + 'px';
    w.el.style.zIndex = w.pos.z > A.head.z ? 3 : 1; w.el.style.opacity = labs.querySelector('.show') ? (w.el.classList.contains('under') ? 0.08 : w.pos.z > A.head.z ? 1 : 0.45) : 0;
    w.el.lastChild.textContent = w.last ? 'beat ' + ago(w.last) : w.every;
  }
}
function floatAt(v, text, color) {
  const s = toScreen(v), el = document.createElement('div');
  el.className = 'flt'; el.textContent = text; el.style.setProperty('--c', color); el.style.left = s.x + 'px'; el.style.top = s.y + 'px';
  labs.appendChild(el); setTimeout(() => el.remove(), 2500);
}

// ================= the figure lives =================
let pose = 'idle', poseT = 0;
// ONE FIGURE, ONE FLOW (2026-09-26, operator: "like a film — he cannot suddenly be doing push-ups; there must always
// be one in-between pose everything starts from"): every move is a hub clip, anim/hub-<move>.pack.mp4, that starts
// in his standing pose, does the move and ends in that same standing pose. A move without its hub clip is not
// shown at all — he stays standing — so the picture never cuts from one pose into another.
// ALL TAKES AGAIN (2026-09-28, operator: "use all animations and videos" — the DeFi hologram ring, the liquidity pour):
// the older takes that start and end inside the move (defi, liq, think …) play too, faded in from and out to the
// standing still (SOFT), so the picture still never jumps. Takes that run out of the frame stay withheld (cut.txt).
const flowPose = p => p === 'idle' || (!REDUCED && moveTakes(p).length) ? p : 'idle';
// VARIETY (operator, 2026-09-27: "he shows the hard hat and the blocks very often — alternate"): a move of his own
// (not a chain event) that he did among his last four is swapped for one he has not, from the moves that have a clip.
// Chain events (urgent) always show their own move.
const RECENT = [];
// when each move was last shown (2026-09-28): his own moments take the ones not seen for longest, not a coin toss
const MOVED = new Map();
// what he did, for checking his behaviour from outside (read-only: window.__btMoves) — [seconds, move, own|event]
const MOVELOG = window.__btMoves = [];
window.__btPlay = p => setPose(p, 6, true); // for checks from outside: play one move now
window.__btAgent = () => ({ use: HB.agent ?? null, menu: HB.agentMenu ?? null, all: HB.agentAll ?? null, lines: agentLines() }); // for checks from outside (read-only)
// for checks from outside (read-only): drops on record, and buys that would still play beside their own drop (must be 0)
// for truth.mjs (2026-09-29): the record as the terminal holds it and the figures it shows, compared from outside with the chain
window.__btTruth = () => ({
  ev: events.map(x => ({ id: x.id, kind: x.kind, t: x.t, usd: x.usd, bnb: x.bnb, buy: x.buy, ours: x.ours, taxSwap: !!x.taxSwap, tx: x.tx, key: x.key, who: x.who,
    n: x.n && { tokenId: x.n.tokenId, usd: x.n.usd, usdExact: x.n.usdExact, tier: x.n.tier, buyTx: x.n.buyTx }, e: x.e && { time: x.e.time, bnb: x.e.bobaiBurnBnb, burned: x.e.bobaiBurned }, l: x.l && x.l.time, dev: !!x.l?.dev, lbnb: x.l?.bnb,
    title: x.kind === 'run' ? tierOf(BURN_TIERS, burnUsd(x.e))?.[2] : x.kind === 'nft' ? buyTierOf(nUsd(x.n) || 100, x.n)?.[2] : x.kind === 'trade' && x.buy && !x.ours && x.usd >= ALERT_USD ? tierOf(BUY_TIERS, x.usd)?.[2] : null })),
  S: { price: S.price, bnbP: S.bnbP, deadA: S.deadA, deadB: S.deadB, queued: S.queued, walletBnb: S.walletBnb, lpPct: S.lpPct, histFrom: S.histFrom, backHead: S.backHead, hist: S.hist.length, block: S.block },
  dest: Object.fromEntries(DEST.map(d => [d.k, [d.pct, d.el.querySelector('.v').textContent, d.el.querySelector('.s').textContent]])),
  core: [coreLab.querySelector('.v').textContent, coreLab.querySelector('.s').textContent, charge], mode, minD: MIN_DISPATCH, candles: CH.rows.length, chSrc: CH.src,
});
window.__btDup = () => { const d = new Set((S.nft?.drops || []).map(n => (n.buyTx || '').toLowerCase())); return [events.filter(x => x.kind === 'nft').length, events.filter(x => x.kind === 'trade' && x.buy && d.has((x.tx || '').toLowerCase())).length, S.hist.filter(x => x.buy && d.has((x.tx || '').toLowerCase())).length]; };
// a pretend alert buy of $usd, played in this browser only (never stored, never sent) — to check a tier's moment
// for checks from outside: replay a REAL buy through the live path (queue + watchMint polling the real drop list); nothing is written
window.__btTestReal = (tx, usd) => { const x = { kind: 'trade', id: 'test-r' + Date.now(), t: Date.now(), buy: true, usd, bnb: usd / (S.bnbP || 600), bobai: 1, ours: false, tx, mint: true }; events.push(x); enqueue(x); watchMint(x); };
window.__btTestMint = (usd, tier, ms) => { const x = { kind: 'trade', id: 'test-m' + Date.now(), t: Date.now(), buy: true, usd, bnb: usd / (S.bnbP || 600), bobai: 1, ours: false, tx: '', mint: true }; enqueue(x); setTimeout(() => { x.drop = { usd, tokenId: 0, tier, rarity: 0 }; mintArrived(x, x.drop); }, ms); };
// a pretend small buy of $usd through the live poll's own door (seenSmall), this browser only — to check the thank-you
window.__btTestOwn = (usd, sell) => { S.hist.push({ kind: 'trade', id: 'test-o' + Date.now(), t: Date.now(), buy: !sell, usd, bnb: usd / (S.bnbP || 600), bobai: usd / (S.price || 2e-4), ours: true, who: BOTS[2], tx: '0xtesto' + Date.now() }); readMood(); return LIFE.flow; }; // for checks: one of our bots traded (nothing drawn)
window.__btTestSmall = (usd, sell, quiet) => { const x = { kind: 'trade', id: 'test-q' + Date.now(), t: Date.now(), buy: !sell, usd, bnb: usd / (S.bnbP || 600), bobai: usd / (S.price || 2e-4), ours: false, tx: '0xtestq' + Date.now(), testQuiet: !!quiet }; S.hist.push(x); chartSwap(x); seenSmall(x); };
window.__btTestMark = () => { const d = S.deadA || 0, next = (Math.floor(d / 1e9 * 200 + 1e-9) + 1) / 200 * 1e9; noteDead(d, next + 1); return (Math.floor(d / 1e9 * 200 + 1e-9) + 1) / 2; }; // a pretend crossing, this browser only; S.deadA untouched
window.__btCtx = (x) => tradeContext(x); // for checks: what he would say in front of a trade's line
window.__btPatterns = () => ({ walletBack, ledgerBiggest, buyContext, movers: MOVERS, rows: CH.rows.length, src: CH.src, // option 3's patterns, for qa/patterns.mjs
  ledger: () => CH.rows.map(r => [r.t, (r.v || 0) * (r.u || S.bnbP || 0)]) });
window.__btWork = () => WORK.slice(1).map(w => { try { return w[1](); } catch (e) { return 'ERR ' + e.message; } }); // for checks: his work lines, read now
// for checks from outside (read-only): when the window showed and which clip was starting then
window.__btShows = [];
window.__btWave = () => waveHello(); window.__btWaveLines = () => ({ HELLO, STRETCH }); // checks: a wave with its community line, a stretch with its own
// THE PAGE'S TOKEN CHECK SPEAKS THROUGH HIM (2026-11-19, brain/check.js): his own speak(), so a line on screen is never cut
// and the arabic page types it in Arabic; a line that names a move plays that move (the word = move rule), otherwise
// he only speaks. Called with the verdict of /api/preflight for the token a visitor pasted.
window.__btSay = (t) => { if (!t) return; const named = moveForLine(t, null); if (named) setPose(named, 6, true); speak(String(t).slice(0, 300)); };
window.__btCircles = () => Object.fromEntries(['burnA','burnB','liq','defi','giggle','creator','src','core','buyback','dev','lp','agent','nft'].map(k => [k, circleLine(k)])); // checks: what each circle says now
window.__btVol24 = () => { const from = Date.now() - 86400e3; return { usd: CH.rows.filter(r => r.t >= from).reduce((a, r) => a + (r.v || 0) * (r.u || S.bnbP || 0), 0), first: CH.rows.length ? CH.rows[0].t : null, src: CH.src }; }; // the day's traded dollars from his own chart ledger (the Brainmap's "Volume" goal, 2026-10-12): first = how far back the ledger reaches
window.__btPrice = () => (S.price > 0 ? S.price : null); // the BOBAI price the terminal read from the chain, for the Brain page's windows (03 PROOF)
// THE BUY LINE SHOWS THE CHART'S FIGURES (operator, 2026-10-28: "always stale and not exactly the ones of the chart"): the
// same reads and the same formatting as the chart view's head (cxStats), refreshed with them; liquidity is read again once a minute
window.__btQuote = () => {
  if (!(S.price > 0)) return null;
  if (S.bnbP > 0 && !(CX.liqAt > Date.now() - 60e3)) { CX.liqAt = Date.now(); cxLiq(); }
  const day = CH.rows.filter(r => r.t >= Date.now() - 86400e3), trades = day.reduce((a, r) => a + (r.b || 0) + (r.s || 0), 0);
  // burned for good, of the 1B supply: the dead address's balance the MC is taken without
  return { burned: S.deadA > 0 ? (S.deadA / 1e9 * 100).toFixed(2) + '% of supply' : null, price: '$' + S.price.toPrecision(5), mc: '$' + nf(S.price * (1e9 - (S.deadA || 0))), liq: CX.liqUsd ? '$' + nf(CX.liqUsd) : null,
    vol: CH.rows.length ? '$' + nf(day.reduce((a, r) => a + (r.v || 0) * (r.u || S.bnbP), 0)) + ' · ' + trades + (trades === 1 ? ' trade' : ' trades') : null, lp: S.lpPct ? lpText().replace(/(\.\d*?)0+%$/, '$1%').replace(/\.%$/, '%') : null }; // 100.000% -> 100%, 99.980% -> 99.98%
};
window.__btRecall = () => recallLine(); // checks: what he would remember right now
window.__btCam = () => [camera.position.x, camera.position.y, camera.position.z, cam.look.x, cam.look.y]; // shake.mjs: the view never jolts
window.__btTestEv = kind => { const l = S.liq.at(-1), x = [...events].reverse().find(e => kind === 'devliq' ? e.kind === 'liq' && e.l?.dev : kind.includes(':') ? e.kind + ':' + e.key === kind : e.kind === kind) || (kind === 'liq' && l ? { kind: 'liq', id: 'test-liq', t: Date.parse(l.time), l } : null); if (x) run(x, false); return !!x; }; // the last real event of a kind, played again (layout.mjs)
// a burn as it reaches a live visitor (burnflow.mjs): the token's tax swap first (read by the 8 s trade poll, answered at
// once), the run 'gap' s later through the queue, then what the record has right after it (the DeFi share, a liquidity add)
window.__btTestBurnLive = (gap = 12, talk = false) => {
  const r = [...events].reverse().find(e => e.kind === 'run'); if (!r) return false;
  if (talk) setTimeout(() => speak('Sideways today. The chart is doing a plank, and I keep building block by block.', 5200), gap * 1000 - 400); // a line of his own just before it
  const after = events.filter(e => e !== r && (e.kind === 'defi' || e.kind === 'liq') && e.t > r.t && e.t - r.t < 3 * 60e3);
  react('tax', { usd: 30, ours: true, taxSwap: true });
  setTimeout(() => { enqueue({ ...r, id: 'test-b' + Date.now() }); for (const e of after) enqueue({ ...e, id: 'test-a' + Date.now() + e.id }); }, gap * 1000);
  return after.map(e => e.kind + ':' + (e.key || '')).join(',') || 'run only';
};
window.__btEcoMarks = () => events.filter(x => x.kind === 'eco').map(x => [x.key, ecoText(x)]); // read only: the ecosystem marks of the chart and timeline (qa/refund1025.mjs)
window.__btTestEco = (key, c) => { run({ kind: 'eco', id: 'test-e' + Date.now(), t: Date.now(), key, c: { ...c, fors: new Set(c.fors || []) } }, false); return true; }; // a pretend ecosystem moment, this browser only (qa/eco1022.mjs)
window.__btCore = () => { const c = toScreen(A.head), r = win.getBoundingClientRect(); return [Math.round(r.left + c.x), Math.round(r.top + c.y)]; }; // the brain on screen, for checks (nftscene.mjs)
window.__btTestCard = () => { const n = S.nft?.drops?.[0]; if (n) enqueue({ kind: 'nftcard', id: 'test-c' + Date.now(), t: Date.now(), n }); return !!n; }; // the newest drop's card, through the queue
window.__btTestNft = () => { const n = S.nft?.drops?.[0]; if (!n) return false; const x = { id: 'test-n' + Date.now(), t: Date.now(), kind: 'nft', n }; events.push(x); enqueue(x); return true; }; // a fresh minted buy, as it stands once its NFT is in (tlclick.mjs)
window.__btPx = () => [S.price, S.priceAt || 0, S.hist.length, S.hist.length ? S.hist[S.hist.length - 1].t : 0, (typeof cxCandles === 'function' && cxCandles().at(-1)?.c * S.bnbP) || 0]; // the live price, when it was read, the swaps seen, the open chart's last close in $ (chartlive.mjs)
// qa/details.mjs (2026-10-05): a board opened and repainted, a full tax queue, a small swap read by the page and the
// big chart's line for the newest candle
window.__btTestDetail = { focus: k => setFocus(k), queue: n => { const was = S.queued, wb = S.walletBnb; S.queued = n ?? MIN_DISPATCH + 2688; S.walletBnb = 0; const h = vizOf('core'); S.queued = was; S.walletBnb = wb; return h; }, // no BNB waiting to split: that state has its own board
  swap: (usd, sell) => { const x = { kind: 'trade', id: 'test-s' + Date.now(), t: Date.now(), buy: !sell, usd, bnb: usd / (S.bnbP || 600), bobai: usd / (S.price || 2e-4), ours: false, tx: '0xtest' + Date.now() }; S.hist.push(x); chartSwap(x); },
  cx: () => { openCx(true); CX.hover = cxCandles().length - 1; },
  // a hard day (ch = the day's change in %): the kinds of his next eight own moments, a word of heart, the moves his market lines may take
  hard: ch => { LIFE.combo = { ...(LIFE.combo || { key: 'down-loud', trend: 'down', act: 'loud' }), ch }; OWN_BAG = []; const kinds = []; for (let i = 0; i < 8; i++) kinds.push(ownKind()); OWN_BAG = []; return { kinds, line: heartLine(), moves: actsNow().map(a => a[0]) }; } };
window.__btTestLive = (usd, sell) => { const x = { kind: 'trade', id: 'test-l' + Date.now() + Math.random(), t: Date.now(), buy: !sell, usd, bnb: usd / (S.bnbP || 600), bobai: usd / (S.price || 2e-4), ours: false, tx: '' }; x.lit = performance.now(); events.push(x); enqueue(x); };
window.__btTestBuy = (usd, nftTier) => nftTier != null ? run({ kind: 'nft', id: 'test-n' + Date.now(), t: Date.now(), n: { usd, tokenId: 0, tier: nftTier, rarity: 0, ts: Date.now() / 1000 } }, false) : run({ kind: 'trade', id: 'test-' + Date.now(), t: Date.now(), buy: true, usd, bnb: usd / (S.bnbP || 600), bobai: usd / (S.price || 2e-4), ours: false, tx: '' }, false);
const OWN_MOVES = ['dance', 'walk', 'coffee', 'pushups', 'think', 'moon', 'shrug', 'laugh', 'cheer', 'saber', 'bull', 'hodl', 'build', 'giggle', 'zen', 'popcorn', 'guitar']; // zen/popcorn/guitar 2026-10-10: each joins once its clip ships
function varied(p) {
  if (!RECENT.includes(p)) return p;
  const alt = OWN_MOVES.filter(m => m !== p && !RECENT.includes(m) && flowPose(m) === m);
  return alt.length ? alt[Math.floor(Math.random() * alt.length)] : p;
}
// A MOVE WITHOUT ITS CLIP YET takes the nearest one that has one (2026-09-27): a kraken buy used to fall back to the
// confetti, a supernova burn to the plain fireball, and think/hodl/bull/defi to standing still. The next smaller tier
// first, then a move of the same spirit; once the clip itself exists it is used.
const STAND_IN = { 'buy-kraken': 'cheer', 'buy-thunder': 'saber', 'buy-whale': 'buy-huge', 'buy-huge': 'buy-big', 'buy-big': 'buy-nice', 'buy-nice': 'giggle',
  'burn-supernova': 'burn-apocalypse', 'burn-apocalypse': 'burn-mega', 'burn-mega': 'burn-big', 'burn-big': 'burn-nice', 'burn-nice': 'burn-small', 'burn-small': 'burn',
  think: 'coffee', hodl: 'saber', bull: 'dance', defi: 'build', 'defi-buy': 'defi', 'defi-cap': 'defi', laugh: 'giggle', shrug: 'walk', zen: 'think', popcorn: 'coffee', guitar: 'dance',
  // withheld as cut by the frame (temp/terminal/anim/cut.txt, 2026-09-27) until re-shot in the wide framing
  burn: 'burn-nice', pushups: 'walk', liq: 'build',
  // the ecosystem's own moves (2026-10-22, run_1022.sh): until a take is reviewed and released, the move it stood in for
  settle: 'build', hire: 'think', venus: 'think', paid: 'giggle',
  // the Brain Board's moves (2026-10-25, run_1025.sh): bug -> fix, the paper-plane answer, the detective; his thinking take until released
  'board-bug': 'think', 'board-plane': 'think', 'board-detective': 'think' };
function withClip(p) { let q = p; for (let n = 0; n < 8 && q && q !== 'idle' && flowPose(q) !== q; n++) q = STAND_IN[q]; return q && flowPose(q) === q ? q : p; }
function setPose(p, hold = 2.4, urgent = true) {
  FACE.hop = 0;
  p = flowPose(withClip(urgent ? p : varied(p)));
  if (p !== 'idle') { MOVED.set(p, Date.now()); RECENT.push(p); if (RECENT.length > 6) RECENT.shift(); MOVELOG.push([Math.round(performance.now() / 1000), p, urgent ? 'event' : 'own']); if (MOVELOG.length > 60) MOVELOG.shift(); }
  if (p !== 'idle') vidMove(p, urgent);
  if (p !== pose) XM_EMIT({ type: 'pose', pose: p });
  pose = p; poseT = hold; faceShow(null);
}
// the stills stay his standing pose: a move is only ever seen as the clip that leaves it and comes back to it
function showStill() {
  fig.querySelectorAll('img[data-p]').forEach(i => i.classList.toggle('on', i.dataset.p === 'idle'));
  fig.querySelectorAll('.rgb').forEach(i => i.src = `${BASE}fig/idle.webp`);
}

// ================= BOBAI lives (2026-09-25, the operator's vision: a living Tamagotchi) =================
// He is never a still picture: between the chain's own moments he reads the market from the pool's price,
// has a mood, does something that fits it, says a line, now and then a joke — and every line about his
// work is a real, live number. The chain always goes first: an event (buy, burn, liquidity) interrupts
// whatever he is doing. Poses that are not drawn yet fall back to the idle one, so the table can grow
// pose by pose without the scene ever showing a gap. He always looks the same: one figure, one style.
const LIFE = { mood: 'flat', d1h: 0, flow: { b: 0, s: 0, bu: 0, su: 0 }, touchAt: 0, next: 0, last: null, sayUntil: 0, quietSince: Date.now(), prices: [] };
const TIER_POSES = ['buy-nice', 'buy-big', 'buy-huge', 'buy-whale', 'buy-thunder', 'buy-kraken', 'burn-small', 'burn-nice', 'burn-big', 'burn-mega', 'burn-apocalypse', 'burn-supernova'];
const EXTRA_POSES = ['coffee', 'pushups', 'bull', 'saber', 'moon', 'hodl', 'cheer', 'laugh', 'think', 'shrug', 'build', 'dance', 'walk', 'zen', 'popcorn', 'guitar'];
const HAVE = new Set(['idle', 'burn', 'liq', 'defi', 'giggle']);
// poses beyond the first five load quietly; the ones not drawn yet 404 once and stay out of the rotation
function loadExtraPoses() {
  // the tier poses too: without them in HAVE a KRAKEN BUY or an APOCALYPSE BURN fell back to the plain cheer or
  // burn, and their clips never played (found 2026-09-26)
  // NAMED, NOT LOADED (2026-09-27): he only ever stands in the idle still and moves in clips, so the ~30 pose stills
  // (2.7 MB, half of a first visit) are needed only when a share card is drawn. The deploy lists them in
  // fig/stills.json; a pose counts as there by name and its picture loads on demand (poseImg).
  const add = (list) => { for (const p of list) {
    if (fig.querySelector(`img[data-p="${p}"]`)) { HAVE.add(p); continue; }
    const i = new Image(); i.dataset.p = p; i.alt = ''; i.decoding = 'async'; i.dataset.src = `fig/${p}.webp`;
    fig.insertBefore(i, fig.querySelector('.rgb')); HAVE.add(p);
  } };
  const all = [...EXTRA_POSES, ...TIER_POSES];
  fetch(`${BASE}fig/stills.json`, { cache: 'no-cache' }).then(r => r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : Promise.reject())
    .then(list => add(all.filter(p => list.includes(p)))).catch(() => add(all));
}
// a pose's still, loaded now if it was only named so far (share cards); resolves to the image or null
function poseImg(p) {
  const i = p && fig.querySelector(`img[data-p="${p}"]`); if (!i) return Promise.resolve(null);
  if (!i.getAttribute('src')) i.src = BASE + i.dataset.src;
  if (i.complete && i.naturalWidth) return Promise.resolve(i);
  return new Promise(r => { const t = setTimeout(() => r(null), 4000); i.addEventListener('load', () => { clearTimeout(t); r(i); }, { once: true }); i.addEventListener('error', () => { clearTimeout(t); r(null); }, { once: true }); });
}
const poseOr = p => HAVE.has(p) ? p : 'idle';
// A JOKE COMES WITH A CLIP (operator, 2026-09-29: "every time he makes a joke one of the videos must come"): the laugh
// move plays with it, its line held until the clip starts. When no clip can start now (a move of his own still playing,
// a scene waiting for its move, no laugh take) the joke is not told — never a joke said standing still.
// a joke not told among the last ten (40+ of them: no repeat within a visit's first dozen)
const JOKE_RECENT = [];
// THE LINE NAMES THE MOVE (operator, 2026-10-01: "when he talks about the moon, the moon clip should come"): a line that
// names one of his moves plays that move — a mood line used to take any of the mood's moves (cheer under "is this the
// moon?") and every joke laughed, also about push-ups or coffee. Only a move he can play now; otherwise the usual one.
const LINE_MOVES = [[/\bwen moon|\bmoon\b/i, 'moon'], [/coffee|\bmug\b/i, 'coffee'], [/pump be with you|saber/i, 'saber'], [/\bsaddle|\bride\b|brought my own|\bbull\b(?! market)/i, 'bull'], [/hard hat|stack(ing)? blocks|block on the stack|builder mode/i, 'build'],
  [/push-?ups?|\bgym\b/i, 'pushups'], [/\bdanc/i, 'dance'], [/\bwalk|\bstroll/i, 'walk'], [/diamond hands|\bhodl\b/i, 'hodl'], [/\bnft\b/i, 'nft'], [/\bshrug/i, 'shrug'], [/\bouch\b/i, 'ouch'],
  [/\bzen\b|meditat|\bom\b|breathe in/i, 'zen'], [/popcorn/i, 'popcorn'], [/guitar|\bshred/i, 'guitar']]; // 2026-10-10
function moveForLine(t, fallback) { for (const [rx, p] of LINE_MOVES) if (rx.test(t || '') && flowPose(p) === p) return p; return fallback; }
function freshJoke() {
  const mine = (MOOD_JOKES[LIFE.combo?.key] || []).filter(j => !JOKE_RECENT.includes(j));
  /* on a day that goes up, no joke says the candles are red (2026-10-07) */
  /* and on a hard day (-15 % or worse) none mocks the ones who just lost (2026-10-10 review) */
  const up = /^up-/.test(LIFE.combo?.key || ''), all = up ? JOKES.filter(j => !/\bred\b/i.test(j)) : (LIFE.combo?.ch ?? 0) <= -15 ? JOKES.filter(j => !/paper hands|sold the bottom|liquidat|exit liquidity|jeets|\bred\b|\bloss\b|\brug/i.test(j)) : JOKES;
  const pool = mine.length && Math.random() < 0.45 ? mine : all.filter(j => !JOKE_RECENT.includes(j)), j = pick(pool.length ? pool : all);
  JOKE_RECENT.push(j); if (JOKE_RECENT.length > 10) JOKE_RECENT.shift(); return j;
}
function tellJoke(ms, queued = false, asked = false) {
  // A JOKE IS SAID, NOT LOGGED (operator, 2026-10-10 evening: "A bear wandered into my pool" does not belong in the
  // brain.log — the log keeps what the bots and the ecosystem do; a joke, asked for or his own, is the bubble alone)
  if (REDUCED || !VID.v) { const j = freshJoke(); speak(j, ms); return true; }
  if (VID.go || VID.goOn || VID.want && VID.want.p !== 'idle' && !(asked && VID.want.own) || !HAVE.has('laugh') || !moveTakes('laugh').length || VID.on && VID.cur && !/^rest/.test(VID.cur) && !(queued && !/^idle/.test(VID.cur)) || performance.now() < (LIFE.greetUntil || 0)) return false;
  const j = freshJoke(); setPose(moveForLine(j, 'laugh'), 6, true); speak(j, ms); return true; // urgent: never varied() into another move — a joke laughs, unless it names a move (2026-10-01)
}
// the speech bubble, above his head; letters arrive one by one like he is thinking them
const bubble = document.createElement('div'); bubble.className = 'say'; bubble.setAttribute('aria-live', 'polite');
/* ARABIC A-Z (2026-11-08): on /ar/ the page's i18n/ar.js offers window.__arT; his lines and the log go through it as they are shown (English elsewhere) */
const arT = (s) => (typeof s === 'string' && window.__arT ? window.__arT(s) : s);
/* a line he began before the dictionary had loaded (English) comes again in Arabic once it is there; never cut, it waits its turn */
window.addEventListener('ar-ready', () => { try { if (LASTSAY && bubble.classList.contains('on') && !/[؀-ۿ\u3400-\u9fff]/.test(bubble.textContent)) speak(LASTSAY.text, LASTSAY.ms); } catch {} });
win.appendChild(bubble);
let typing = 0;
// ---------- his body lives: each move has its own rhythm ----------
// The pictures are stills; the life is in how they move. A gallop bounces, a cheer jumps, a laugh shakes,
// push-ups go down and up, coffee sways slowly. y is % of his height (negative = up), r degrees around his
// feet, sy a squash (+) or stretch. Small numbers on purpose: precise, never wild.
const up = x => -Math.abs(Math.sin(x));
const BMS = { y: 0, r: 0, sy: 0, sx: 0 }; // the sway as shown, easing toward what the pose asks for
// HE FEELS A HIT (2026-10-06, Halloween: the skeleton throws the moon at his head): a short tilt away from the blow that
// dies out in under a second, on top of whatever he does — his clip plays on underneath, nothing is cut. side: -1 | 1
let OUCH_AT = -1e9, OUCH_SIDE = 1;
const ouch = (side = 1) => { OUCH_AT = performance.now(); OUCH_SIDE = side; };
function bodyMotion(p, t) {
  // STANDING LIFE (operator, 2026-09-27: "he should move a tiny bit when standing, not look frozen"): feet stay on the
  // ground (no float); the breath lifts him from the feet — in quicker than out — and the chest widens a touch; his
  // weight shifts slowly from foot to foot on two unrelated rhythms, so it never reads as a metronome. Still small:
  // the Veo clips carry the real motion (2026-09-25: 'die vielen Wackler')
  const b = Math.sin(t * 1.35), br = b > 0 ? b : b * 0.7;
  return { y: 0, r: Math.sin(t * 0.55) * 0.35 + Math.sin(t * 0.21 + 1) * 0.2, sy: br * 0.014, sx: br * 0.005 };
}

// ---------- his face lives: he blinks, and his mouth moves while he speaks ----------
// Each pose may have <pose>@blink and <pose>@talk: the same picture with only the eyes or the mouth changed,
// shown on top for a moment. A pose without them simply does not blink yet. No crossfade on the face: a blink
// is a snap, as it is in any animated film.
const FACE = { el: null, have: new Set(), nextBlink: 0, blinkUntil: 0, talkUntil: 0, talkOpen: false, nextFlap: 0, hop: 0 };
function faceInit() {
  if (FACE.el) return;
  FACE.el = new Image(); FACE.el.className = 'face'; FACE.el.alt = ''; fig.insertBefore(FACE.el, fig.querySelector('.rgb'));
  // only the face frames that exist (the deploy lists them in fig/faces.json, 2026-09-27): most poses have a clip now
  // and no face frames, and asking for all of them cost ~60 requests that each came back as the index page
  const load = (names) => { for (const n of names) { const i = new Image(); i.onload = () => FACE.have.add(n); i.src = `${BASE}fig/${n}.webp`; } };
  const all = ['idle', 'burn', 'liq', 'defi', 'giggle', ...EXTRA_POSES].flatMap(p => [p + '@blink', p + '@talk']);
  fetch(`${BASE}fig/faces.json`, { cache: 'no-cache' }).then(r => r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : Promise.reject())
    .then(list => load(list.filter(n => all.includes(n)))).catch(() => load(all));
}
function faceShow(k) {
  if (!FACE.el) return;
  const key = k && pose + '@' + k;
  if (!key || !FACE.have.has(key)) { FACE.el.classList.remove('on'); return; }
  const src = `${BASE}fig/${key}.webp`; if (!FACE.el.src.endsWith(src)) FACE.el.src = src;
  FACE.el.classList.add('on');
}

// ---------- real motion: Veo clips of him, played over the still pose (2026-09-25) ----------
// Each move may have anim/<pose>.pack.mp4: an ordinary H.264 video twice as tall — colour on top, the alpha
// mask below (key_clip.py) — so it plays on every phone, iPhones included, where transparent WebM does not.
// A tiny WebGL canvas in the figure box puts colour and mask back together, cropped to exactly the frame of
// the still (the clip was made from it on a 720x1280 canvas, figure at y 110..1190). The first frame IS the
// still, so the switch from picture to motion does not show; a move without a clip stays the picture it was.
const VID = { cv: null, gl: null, tex: null, v: null, have: new Set(), tried: new Set(), cur: null, on: false };
const VID_Y0 = 110 / 1280, VID_Y1 = 1190 / 1280;
// the canvas reaches above his picture box by the strip the still crops away, so a fireball tossed up stays in view (and fades at the very edge)
const VID_HEAD = VID_Y0 / (VID_Y1 - VID_Y0);
function vidInit() {
  if (VID.cv) return;
  const cv = document.createElement('canvas'); cv.className = 'vid'; fig.insertBefore(cv, FACE.el || fig.querySelector('.rgb'));
  const gl = cv.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) { cv.remove(); return; }
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}'));
  // R = the part of the source frame the canvas shows: x0, width, y0, height (source units, 0..1) — see FRAMING
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision mediump float;varying vec2 u;uniform sampler2D t;uniform vec4 R;
    void main(){float x=R.x+u.x*R.y;float y=R.z+(1.-u.y)*R.w;
    vec3 c=texture2D(t,vec2(x,y*.5)).rgb;float a=texture2D(t,vec2(x,.5+y*.5)).r;
    a=smoothstep(.04,.96,a)*smoothstep(0.,.09,y)*smoothstep(1.,.97,y)*smoothstep(0.,.1,x)*smoothstep(1.,.9,x);gl_FragColor=vec4(c*a,a);}`));
  // SOFT EDGES (operator, 2026-09-27: "nothing may be shown cut off"): what Veo drew past the frame — the volcano on
  // the right, the saber's tip on the left, a fireball tossed up — used to end in a hard line. The frame's last tenth
  // on the left and right and its top strip now fade to nothing; he stands 15% inside the frame and never reaches it.
  gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.BLEND);
  // TWO VIDEO ELEMENTS (2026-10-02, trans.mjs: every switch froze 333-1785 ms while the one element loaded the next file):
  // while a take plays, the next one (the queued move, or the rest take picked ahead) loads and decodes its first frame in
  // the spare element; at the last frame the two swap, and the next take's first frame — the same standing pose — is
  // already there. VID.v is always the one on screen; a take the spare does not hold loads as before.
  const mk = () => { const e = document.createElement('video'); e.muted = true; e.loop = false; e.playsInline = true; e.setAttribute('playsinline', ''); e.crossOrigin = 'anonymous'; e.preload = 'auto'; return e; };
  const v = mk(), spare = mk();
  // a copy of the last shown frame, faded out over the next clip when a chain event cannot wait for the current one to end
  const ghost = document.createElement('canvas'); ghost.className = 'vid ghost'; fig.insertBefore(ghost, cv.nextSibling);
  Object.assign(VID, { cv, gl, tex, v, spare, ghost, fresh: true, uR: gl.getUniformLocation(pr, "R") });
  for (const e of [v, spare]) {
    // uploading a 480x1708 frame 60 times a second for a 24 fps clip was the stutter; only new frames go up now
    // HANDED OVER, NOT WAITED FOR (2026-10-02): 'ended' comes a frame and a task later, and a play() needs its own
    // 100-300 ms to start. The next take is started hidden in the spare that long before this one ends (VID.lat, learned
    // from every start of this visit), and takes the canvas once BOTH hold: this take has shown its LAST frame (the
    // standing pose — its last 6 frames glide into it, so it is never cut short) and the next one is running.
    // capped at 0.15 s: with 0.25 a slow first start made the next take run 0.2-0.46 s ahead (its start skipped)
    const lead = () => Math.min(0.15, Math.max(0.04, (VID.lat ?? 100) / 1000));
    const hand = () => { if (spareReady()) { VID.v.pause(); vidEnded(); } };
    if ('requestVideoFrameCallback' in e) {
      const onFrame = (now, meta) => {
        if (e === VID.v) {
          VID.fresh = true; const sp = VID.spare;
          if (!e.loop && e.duration) {
            e._last = meta.mediaTime >= e.duration - 0.05;
            if (!sp._go && meta.mediaTime >= e.duration - lead() && spareReady()) {
              sp._go = true; sp._shown = false; sp._t0 = performance.now(); if (sp.currentTime > 0.05) sp.currentTime = 0;
              // (2026-10-12 tried: the hidden early start at a quarter speed, set to full at the hand-over, so the first frames
              // are not skipped — trans.mjs: freezes at 21 of 27 switches (median 150 ms, live 5/28, 66 ms) and the takes still
              // began at 0.125 s. Taken back; the early start stays as it was.)
              sp.play().catch(() => { sp._go = false; });
            }
            if (e._last && sp._go && sp._shown) hand();
          }
        } else if (e === VID.spare && e._go) {
          if (!e._shown) { e._shown = true; const l = performance.now() - e._t0; VID.lat = VID.lat == null ? l : VID.lat * 0.6 + l * 0.4; }
          if (VID.v._last) hand();
        }
        e.requestVideoFrameCallback(onFrame);
      };
      e.requestVideoFrameCallback(onFrame);
    }
    else VID.noRvfc = true;
    e.addEventListener('ended', () => { if (e === VID.v) vidEnded(); });
  }
  // which clips exist: asked once each, quietly. A static host answers a missing file with its index page and
  // a 200, so only a video counts (found 2026-09-25). Standing takes (idle, idle-v2, rest, rest-v2) and the hub
  // moves, each maybe with a second take (hub-<move>-v2).
  // ONE LIST, NOT SEVENTY QUESTIONS (2026-09-27): the deploy writes anim/clips.json with every clip it ships. Asking
  // for each possible clip cost ~70 requests per visit, and each missing one came back as the index page, whose
  // stylesheet hints the browser then chased relative to anim/. The per-clip question stays only as the fallback.
  const moves = ['burn', 'liq', 'defi', 'giggle', 'nft', 'ouch', 'settle', 'hire', 'venus', 'paid', 'board-bug', 'board-plane', 'board-detective', ...EXTRA_POSES, ...TIER_POSES]; // settle/hire/venus/paid: the ecosystem's moves (2026-10-22), known here, never his own idle moves // nft: he paints the card (hub-nft, 2026-09-29); ouch: the Halloween moon hits his head (2026-10-06) — known here, never one of his own idle moves
  // every take up to -v9 (2026-09-30: new waiting takes rest-v3..v6 and third takes of moves would have been ignored)
  const V = n => Array.from({ length: 8 }, (_, i) => n + '-v' + (i + 2));
  const wanted = ['idle', ...V('idle'), 'rest', ...V('rest'), ...Array.from({ length: 8 }, (_, i) => 'rest-s' + (i + 1)), ...ENTRANCES.flatMap(e => ['hub-enter-' + e, ...V('hub-enter-' + e)]), ...moves.flatMap(m => ['hub-' + m, ...V('hub-' + m), m, m + '-v2'])];
  // which clips were shot in the wide framing (FRAMING.wide); a list that does not answer means none
  // no greeting came (a moment took the stage): alive anyway — but a greeting only waiting for the boot gets until 22 s
  const fb = () => { if (!SAID_HI && performance.now() < 22e3 && !QUEUE.length) return setTimeout(fb, 1000); GREETED = true; LIFE.saidHi = true; if (!VID.cur) vidRest(); }; // no greeting: the joke button is free anyway
  setTimeout(fb, 9000);
  // until his entrance the picture is empty; never longer than 25 s, whatever happens (a clip that never loads)
  if (!REDUCED && ENTRANCES.length) { fig.classList.add('away'); setTimeout(() => { if (!/-enter-/.test(VID.cur || '')) fig.classList.remove('away'); }, 25e3); }
  VID.wide = new Set(); fetch(`${BASE}anim/wide.json`, { cache: 'no-cache' }).then(r => r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : []).then(l => { for (const c of l) VID.wide.add(c); }).catch(() => {});
  fetch(`${BASE}anim/clips.json`, { cache: 'no-cache' }).then(r => r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : Promise.reject())
    .then(list => { for (const p of list) if (wanted.includes(p)) VID.have.add(p); VID.listed = true; const e = !GREETED && enterTake(); if (e) prefetchClip(e); else fig.classList.remove('away'); if (!VID.cur && GREETED) vidRest(); prefetchClip(waveTake() || 'idle'); }) // the greeting's wave, fetched while the page boots
    .catch(() => { fig.classList.remove('away'); Promise.allSettled(wanted.map(p => fetch(`${BASE}anim/${p}.pack.mp4`, { method: 'HEAD' }).then(r => { if (r.ok && /^video\//.test(r.headers.get('content-type') || '')) VID.have.add(p); }))).then(() => { VID.listed = true; }); });
}
// Every clip begins and ends in his standing still, so clip -> clip never shows a seam. Between moves he stands in
// the calm rest takes, one after the other (vidRest); the still shows only while no clip can play.
// FRAMING (2026-09-27, operator: "everything visible, nothing cut"): where his still sits inside a clip's source frame
// (b*) and which part of that frame the canvas shows (s*), both in source units 0..1. The canvas is laid over his
// picture box so that b* lands exactly on it — he keeps his size and place in every clip — and reaches past the box
// by whatever the clip shows around him.
//   normal — the first takes: he fills the 720x1280 frame (still = y 110..1190); shown down to his feet
//   wide   — takes shot from figure/hub-start-wide.png: he stands at 70% (x 108..612, y 451..1207), with room
//            on both sides and above for the volcano, the saber and a fireball; the whole frame is shown
const FRAMING = {
  normal: { sx0: 0, sx1: 1, sy0: 0, sy1: 1190 / 1280, bx0: 0, bx1: 1, by0: 110 / 1280, by1: 1190 / 1280 },
  wide: { sx0: 0, sx1: 1, sy0: 0, sy1: 1, bx0: 108 / 720, bx1: 612 / 720, by0: 451 / 1280, by1: 1207 / 1280 },
};
function vidFrame(c) {
  const F = VID.wide && VID.wide.has(c) ? FRAMING.wide : FRAMING.normal, bw = F.bx1 - F.bx0, bh = F.by1 - F.by0;
  VID.F = F; VID.wf = (F.sx1 - F.sx0) / bw; VID.hf = (F.sy1 - F.sy0) / bh;
  const css = { left: -(F.bx0 - F.sx0) / bw * 100 + '%', top: -(F.by0 - F.sy0) / bh * 100 + '%', width: VID.wf * 100 + '%', height: VID.hf * 100 + '%', right: 'auto', bottom: 'auto' };
  Object.assign(VID.cv.style, css); // the ghost keeps the framing of the clip it copied (vidGhost)
  VID.gl.uniform4f(VID.uR, F.sx0, F.sx1 - F.sx0, F.sy0, F.sy1 - F.sy0);
}
// a take that starts and ends inside the move, not in his standing pose
const SOFT = c => !/^(hub-|idle|rest)/.test(c);
// THE NEXT CLIP IS ALREADY HERE (2026-09-29, flow.mjs: a queued move started 1.3-1.5 s after the clip before it ended — the
// new file loaded first, and he stood still meanwhile). A move that waits its turn is fetched while the clip before it still
// plays (up to 8 s), and starts from memory; the takes that come most often are warmed at the start. At most 10 are kept.
// ONE DOWNLOAD PER CLIP (2026-10-06): fetched into the browser's cache, the two players still asked the network for every
// take each time they played it (range requests) — 4.2 of 4.8 MB in three minutes. Now each take is downloaded once and
// kept in memory as a blob: URL (the CSP allows media-src blob: since then; before, blob: media failed with
// NotSupportedError). At most CLIP_KEEP takes are kept; one a player holds is never dropped. Without blob support, or
// before its download is done, a take plays from its address as before.
const WARM = new Set(), CLIPS = new Map(), CLIP_KEEP = 14;
const BLOB_OK = (() => { const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]'); return !m || /media-src[^;]*blob:/.test(m.content); })();
// a page served without that policy (the lab, an old cache) refuses blob: media: then back to addresses, for good
let BLOB_BAD = false;
addEventListener('securitypolicyviolation', e => { if (BLOB_BAD || !/^blob/.test(e.blockedURI || '')) return; BLOB_BAD = true;
  for (const v of [VID.v, VID.spare]) if (v && /^blob:/.test(v.src)) { const c = v === VID.v ? VID.cur : v._c; if (c) { v.src = `${BASE}anim/${c}.pack.mp4`; if (v === VID.v) v.play().catch(() => {}); } }
  for (const u of CLIPS.values()) URL.revokeObjectURL(u); CLIPS.clear(); WARM.clear(); });
function clipSrc(c) { if (BLOB_BAD) return `${BASE}anim/${c}.pack.mp4`; const u = CLIPS.get(c); if (u) { CLIPS.delete(c); CLIPS.set(c, u); return u; } prefetchClip(c); return `${BASE}anim/${c}.pack.mp4`; }
// a download on its way: PEND holds its promise (the blob: URL, or null when it failed)
const PEND = new Map();
function prefetchClip(c) {
  if (!c || WARM.has(c) || !VID.have?.has(c)) return;
  WARM.add(c);
  const p = fetch(`${BASE}anim/${c}.pack.mp4`).then(r => r.ok ? r.blob() : Promise.reject()).then(b => {
    if (!BLOB_OK || BLOB_BAD || !b.size) return null;
    const url = URL.createObjectURL(b); CLIPS.set(c, url);
    for (const [k, u] of CLIPS) { if (CLIPS.size <= CLIP_KEEP) break; if (k === VID.cur || k === VID.spare?._c || VID.v?.src === u || VID.spare?.src === u) continue; URL.revokeObjectURL(u); CLIPS.delete(k); WARM.delete(k); }
    return url;
  }).catch(() => { WARM.delete(c); return null; }).finally(() => PEND.delete(c));
  PEND.set(c, p);
}
function vidStart(c, loop = false) {
  // ITS COPY IS ON THE WAY (2026-10-06, clipnet.mjs: a moment that came before its take was in memory fetched it a
  // second time from the address): wait for the copy — the address would need the same download — at most 2.5 s
  const sp0 = VID.spare, pf = !(sp0 && sp0._c === c && sp0.readyState >= 2) && !CLIPS.has(c) && PEND.get(c);
  if (pf && VID.waitC !== c && VID.waited !== c) { const k = VID.waitC = c; let done = false; const go = () => { if (done) return; done = true; if (VID.waitC === k) { VID.waitC = null; VID.waited = c; vidStart(c, loop); } };
    pf.then(go); setTimeout(go, 2500); return; }
  VID.waitC = null; VID.waited = null;
  // THE FRAMING CHANGES WITH THE NEW CLIP'S FIRST FRAME, NOT BEFORE (2026-09-28, operator: "sometimes BOBAI gets
  // extremely big"): set at once, the old clip's last frame stayed on the canvas for the few hundred ms the new one
  // took to load, drawn in the new clip's framing — a normal take's frame in the wide framing is 1.4x too big.
  // From the still (nothing on the canvas) it may change at once.
  if (VID.on) VID.frameFor = c; else { VID.frameFor = null; vidFrame(c); }
  if (!/-enter-/.test(c)) fig.classList.remove('away'); // after his entrance (or without one) he is in the picture
  (window.__btClips = window.__btClips || []).push(c); if (window.__btClips.length > 80) window.__btClips.shift(); // every clip played, for checks from outside
  // from the still, a soft take fades in over it; out of a playing clip the ghost already dissolves the seam
  VID.cv.classList.toggle('soft', SOFT(c) && !VID.on);
  // the spare holds this take with its first frame decoded: swap, no loading (vidPreload)
  const sp = VID.spare;
  if (sp && sp._c === c && sp.readyState >= 2 && !sp.error) {
    const old = VID.v, going = sp._go; VID.v = sp; VID.spare = old; old.pause(); old._c = null; old._go = false; sp._go = false; VID.fresh = true;
    if (!going && sp.currentTime > 0.05) sp.currentTime = 0; // started early (LEAD): it runs on from where it is
  } else {
    (window.__btLoads = window.__btLoads || []).push([c, sp && sp._c, sp && sp.readyState]); if (window.__btLoads.length > 40) window.__btLoads.shift(); // a switch the spare missed, for checks
    VID.v.src = clipSrc(c); if (sp && sp._c === c) { sp._c = null; sp._go = false; sp.pause(); }
  }
  VID.cur = c; VID.v.loop = loop; VID.v._last = false; trace('start', c, VID.v === sp ? 'swap' : 'load', !!HELD);
  // the canvas shows only once the clip's first frame is on it (vidDraw), so there is never an empty frame between
  VID.v.play().then(() => { trace('playing', c, VID.cur === c); if (VID.cur !== c) return; VID.on = true; VID.showOn = true; VID.fresh = true;
      if (VID.goOn && VID.goOn.c === c) { const g = VID.goOn.g; VID.goOn = null; g(); } // the board that waited for this move
      if (!/^rest/.test(c) && !/-enter-/.test(c)) flushSay(); })
    .catch(err => {
      if (VID.cur !== c) return;
      // NEVER A FROZEN STILL FOR A HICCUP (2026-09-29, flow.mjs: 3-4% still): any failed play() stopped the video on the
      // still and struck the clip off for the whole visit. An interrupted play (AbortError) is ignored; a clip that fails
      // twice is struck off; either way he goes on in his calm rest take, the still only if the rest take itself fails.
      (window.__btVidErr = window.__btVidErr || []).push([Math.round(performance.now() / 1000), c, err?.name || String(err)]);
      if (err?.name === 'AbortError') return;
      // AUTOPLAY REFUSED (2026-10-03, operator's phone in power-saving mode: "his lively moves are gone"): the browser
      // plays no video without a touch. Not a broken clip — none is struck off; he stands in his still and his clips
      // come back with the first tap anywhere on the page
      if (err?.name === 'NotAllowedError') {
        const g = VID.go; VID.go = null; vidStop(); if (g) g(); // a board that waited for this move still shows
        if (!VID.wake) { VID.wake = () => { document.removeEventListener('pointerdown', VID.wake, true); VID.wake = null; if (!VID.cur) vidRest(); }; document.addEventListener('pointerdown', VID.wake, true); }
        return;
      }
      VID.fails = VID.fails || {}; VID.fails[c] = (VID.fails[c] || 0) + 1; if (VID.fails[c] >= 2) VID.have.delete(c);
      if (/^rest/.test(c)) { if (VID.fails[c] >= 2) vidStop(); else { VID.on = false; vidStart(c); } return; }
      VID.move = null; VID.on = false; const g = VID.go; VID.go = null; vidRest(); if (g) g(); // a board that waited for this move still shows
    });
}
function vidStop() {
  VID.cur = null; VID.move = null; VID.on = false;
  if (VID.cv) { VID.cv.classList.remove('soft', 'on'); VID.v.pause(); }
  fig.classList.remove('moving', 'away'); showStill();
}
// every take of a move, however many come (operator, 2026-09-29: 'all videos played, in turns, also the new ones'):
// -v2 up to -v9 join by themselves the day clips.json lists them; vidMove plays them round-robin
function takesOf(base) { return [base, ...Array.from({ length: 8 }, (_, i) => base + '-v' + (i + 2))].filter(c => VID.have.has(c)); }
// a move's takes: its hub takes. ONE FLOW FIRST (operator, 2026-09-28: "the transitions are anything but one flow —
// above all the hard hat and the blocks"): measured, every hub take starts and ends within 2.5 of his still, every
// older take 10-28 away (build 28), and a fade between two poses still reads as a jump. So only hub takes play, as
// on 27.9. ("it was like that before"); a move without its hub take yet (defi, think, hodl — being shot) takes its
// STAND_IN, and its own hub take is used the day it arrives.
// THE DEFI AGENT BUYS BOBAI (2026-10-03, operator: "when the DeFi agent buys BOBAI, animate it"): the two takes where
// the golden robot helper (his DeFi agent) rolls in with coins play the agent's BOBAI buy (fees collected or a re-set
// that sends fees to BOBAI); its other steps keep the hologram and the phone, so the robot means: BOBAI was bought
// (operator, same day: "BOBAI buys BOBAI with the DeFi agent = the golden robot cat, new capital = the blue ones"): new
// capital plays the two blue hologram takes
const DEFI_COIN = ['hub-defi-v4', 'hub-defi-v5'], DEFI_BLUE = ['hub-defi', 'hub-defi-v2'];
function moveTakes(p) {
  if (p === 'defi-buy') return DEFI_COIN.filter(c => VID.have.has(c));
  if (p === 'defi-cap') return DEFI_BLUE.filter(c => VID.have.has(c));
  const t = takesOf('hub-' + p), work = p === 'defi' ? t.filter(c => !DEFI_COIN.includes(c)) : t;
  return work.length ? work : t;
}
function vidMove(p, urgent) {
  if (!VID.v || REDUCED) return;
  const takes = moveTakes(p); if (!takes.length) return;
  if (!urgent && (VID.go || VID.goOn)) return; // a scene is waiting for its move: his own moves wait too
  // the same move again: nothing to do — except for the chain's next event of the same kind while the first one's take
  // is in its last seconds (2026-10-05: two NICE BUYs in a row, the second board came 6.7 s after the first, the 8 s
  // take was still on, nothing was queued and he stood in his rest take beside the second board): its next take follows
  if (VID.move === p && !(urgent && VID.on && !VID.want && (VID.v.duration || 8) - VID.v.currentTime < 3.5)) return;
  // his own move (a joke, a gesture) never queues behind a move that is playing; the chain's events do (a burst is
  // thinned where it belongs, in moment(): a clip dropped here would leave its board on screen without him moving)
  if (!urgent && VID.on && VID.cur && !/^(rest|idle)/.test(VID.cur)) return;
  if (!urgent && VID.want && VID.want.p !== 'idle') return; // nor does it replace a move still waiting its turn
  VID.turn = VID.turn || {}; const n = VID.turn[p] = VID.turn[p] == null ? Math.floor(Math.random() * takes.length) : VID.turn[p] + 1;
  const c = takes[n % takes.length];
  // standing as the still: the move starts right away — its first frame IS the standing pose
  if (!VID.on) { if (VID.on && SOFT(c)) vidGhost(); VID.want = null; VID.move = p; vidStart(c); return; }
  // something is playing: a quiet move waits for it to come home to the standing pose; the chain's event does not
  // wait long — with more than 2.5 s left, the current frame dissolves into the new clip over a third of a second
  const left = (VID.v.duration || 8) - VID.v.currentTime;
  // anything playing is waited out to its last frame — his standing pose — even for the chain's own events; what he
  // says is held back with it (holdSay/flushSay), so bubble and move still come together
  VID.want = { p, c, own: !urgent }; prefetchClip(c); holdSay(); void left; // own: a move of his own (jokeReady may replace it)
}
// EXACT POSE ONLY (2026-09-28, operator: "the transitions must happen exactly when BOBAI is in exactly the same
// start/end pose"; "always one flow, a change of motif not — or almost not — visible to the human eye"). Measured
// (temp/terminal/home_points.py): no take passes through the standing pose in its middle, only at its first and
// last frame. So a clip changes only where one ends: nothing is cut into, dissolved or slowed (tried the same day —
// ramped speed at the cuts and 0.35 s dissolves — and he looked worse: "before it was better").
window.__btVideo = () => VID.v; // trans.mjs: the video element on screen (not in the DOM), to time every presented frame
window.__btVideos = () => [VID.v, VID.spare].filter(Boolean); // both elements (they swap at every preloaded switch)
window.__btVid = () => VID.v ? [VID.cur, +VID.v.currentTime.toFixed(2), +VID.v.playbackRate.toFixed(2), +(VID.v.duration || 0).toFixed(2)] : null; // for checks from outside (read-only)
window.__btWant = () => VID.want ? [VID.want.p, !!VID.want.own] : null; // the move waiting its turn, and whether it is his own (qa/jokeown.mjs, read-only)
function vidGhost(dur = 0.35) {
  const { cv, ghost } = VID; if (!ghost || !VID.on) return;
  ghost.width = cv.width; ghost.height = cv.height; ghost.getContext('2d').drawImage(cv, 0, 0);
  for (const k of ['left', 'top', 'width', 'height', 'right', 'bottom']) ghost.style[k] = cv.style[k];
  ghost.style.transition = 'none'; ghost.style.opacity = 1; void ghost.offsetWidth;
  ghost.style.transition = `opacity ${dur}s`; ghost.style.opacity = 0;
}
// a small moment of standing life (the wave, the stretch): plays once, back to the still
// HIS WAVE SAYS SOMETHING (operator, 2026-10-01: "when he waves, the joke button says 'telling you something' but he says
// nothing — he could greet the community: hey builders, believers, brainers, thanks for the support"): a wave between his
// moments now comes with one of these, typed when his hand goes up (held like every move's line), never the same twice soon
const HELLO = [
  'Hey builders, believers, brainers! Good to have you here.',
  'Thank you for the support. Every one of you counts.',
  'Hello to everyone watching. You keep this brain running.',
  'Builders, believers, brainers: thank you. We build this together.',
  'Waving to the best community on BNB Chain.',
  'Thanks for being here. The chain is more fun with you.',
  'Hey, you! Yes, you. Thanks for watching me build.',
  'Brainers, you are the reason I keep building.',
];
// the second take is a stretch with a big yawn, not a wave: its own lines (operator, 2026-10-01: "when he yawns it says
// 'telling you something' and he says nothing")
const STRETCH = [
  'Big stretch. Building on BNB Chain is a full-body job.',
  'Yawn. Not bored, just a long day of building.',
  'Stretch break. My bots keep watching the chain.',
  'Even a brain needs a stretch. Back to work.',
  'One yawn, then back to the next block.',
];
let HELLO_BAG = [], STRETCH_BAG = [];
function waveHello() {
  const later = VID.on, c = vidIdle(); if (!c) return false;
  let line;
  if (/-v2$/.test(c)) { if (!STRETCH_BAG.length) STRETCH_BAG = [...STRETCH].sort(() => Math.random() - 0.5); line = STRETCH_BAG.shift(); }
  else { if (!HELLO_BAG.length) HELLO_BAG = [...HELLO].sort(() => Math.random() - 0.5); line = HELLO_BAG.shift(); }
  speak(line, 5600); if (later) holdSay(); // after the rest take: the line waits for the move
  LIFE.next = Math.max(LIFE.next, performance.now() + 16e3); // his next own moment waits out the wave and its line (2026-10-05: it spoke over a held wave line 3 s later)
  return true;
}
function vidIdle() {
  if (!VID.v || REDUCED || VID.go || VID.goOn || VID.on && !/^rest/.test(VID.cur)) return false;
  const takes = takesOf('idle'); if (!takes.length) return false; // a wave or a stretch (the rest takes play anyway)
  VID.idleN = (VID.idleN ?? Math.floor(Math.random() * takes.length)) + 1; const c = takes[VID.idleN % takes.length];
  if (VID.on) { VID.want = { p: 'idle', c }; prefetchClip(c); return c; } // after the rest take, back in his standing pose (the take's name: truthy)
  VID.move = 'idle'; vidStart(c); return c;
}
// HIS ENTRANCE (operator, 2026-10-02: "when the terminal starts, a start animation — BOBAI drives up in a Fiat Multipla,
// comes as a breakdancer, with a horde of baby kraken, in full construction gear… only once at the start, or on a
// reload"). Until the greeting the picture is empty (fig.away hides the still); the entrance starts on the empty
// screen and ends in his standing pose, the greeting wave follows at its end with the line. Never the same one twice
// running in this browser. No entrance clip (or reduced motion): he stands there and waves, as before.
// NONE ANY MORE (operator, 2026-10-02: "the welcome videos we leave be, the start of the terminal stays as it is now"):
// the list is empty, so no entrance plays and the still is never hidden while the clip list loads (that blank showed as
// 2-3 empty frames at the start, trans.mjs). The takes were ['multipla', 'breakdance', 'puppies', 'builder', 'jetpack', 'giftbox'].
const ENTRANCES = [];
function enterTake() {
  if (REDUCED || !VID.v) return null;
  if (VID.enterC && VID.have.has(VID.enterC)) return VID.enterC;
  const all = ENTRANCES.flatMap(e => takesOf('hub-enter-' + e)); if (!all.length) return null;
  let last = ''; try { last = localStorage.getItem('bobai-bt-enter') || ''; } catch {}
  const L = all.length > 1 ? all.filter(c => c !== last) : all;
  return VID.enterC = L[Math.random() * L.length | 0];
}
window.__btEnter = () => [VID.enterC || null, fig.classList.contains('away'), VID.cur]; // for checks from outside
// the wave itself, for the greeting and a visitor who rests the mouse on him (hoverBobai)
// MORE THAN ONE HELLO (operator, 2026-10-02: "the greeting is almost always the same"): every wave take (not the stretch,
// idle-v2) takes turns, and this browser remembers the last one, so the next visit opens with another
function waveTake() {
  if (VID.waveC && VID.have.has(VID.waveC)) return VID.waveC;
  const waves = takesOf('idle').filter(c => c !== 'idle-v2'); if (!waves.length) return null;
  let last = ''; try { last = localStorage.getItem('bobai-bt-wave') || ''; } catch {}
  const L = waves.length > 1 ? waves.filter(c => c !== last) : waves, c = L[Math.random() * L.length | 0];
  VID.waveC = c; try { localStorage.setItem('bobai-bt-wave', c); } catch {} return c;
}
function vidWave() {
  const c = !VID.v || REDUCED || VID.go || VID.goOn || VID.on && !/^rest/.test(VID.cur) ? null : waveTake(); if (!c) return false;
  VID.waveC = null; // the next wave of this visit is another one
  if (VID.on) { VID.want = { p: 'idle', c }; prefetchClip(c); return true; } // at the rest take's end
  VID.want = null; VID.move = 'idle'; vidStart(c); return true;
}
// ALWAYS ALIVE (2026-09-28, operator: "the standing pose as a video where he moves calmly, not frozen like now";
// "BOBAI must always look animated and alive in the terminal"): between moves the two calm rest takes play one after
// the other — breathing, the arms settling, a blink, a small smile — each starting and ending in his standing pose
// (seam 1.95-2.06, as good as the hub takes). The one with the broad smile (rest-v2) comes about one time in three
// and never twice running: on its own on repeat it showed the same chuckle every 8 s (2026-09-27).
let GREETED = false;
function restTake() {
  // SHORT CALM MOMENTS (2026-10-11, operator chose "forward and back"): every reaction waits for the rest take playing to
  // end (a take is never cut), and with the 8 s takes he answered after ~4 s, up to 8 s (flowlag.mjs). The 4.5-5 s
  // moments rest-s1..s6 (rest_pingpong.py: each 8 s take's first ~2.3 s forward and back, turned where he moves least)
  // play instead; the 8 s takes only while fewer than two short ones are there
  const s = [...VID.have].filter(c => /^rest-s\d$/.test(c)).sort(), short = s.length >= 2, r = short ? s : takesOf('rest'), plain = short ? s[0] : 'rest';
  if (r.length < 2) return r[0] || null;
  // MORE WAITING TAKES (2026-09-30, operator: "3-4 different ones, lots of variety"): the plain breathing one about 40%
  // of the time, the others share the rest, never the same take twice running (the broad smile no longer on repeat)
  const others = r.filter(c => c !== plain && c !== VID.lastRest);
  return VID.lastRest = (VID.lastRest !== plain && Math.random() < 0.4) || !others.length ? plain : pick(others);
}
function vidRest() {
  const c = !REDUCED && VID.v && (VID.nextRest && VID.have.has(VID.nextRest) ? VID.nextRest : restTake()); VID.nextRest = null; if (!c) { vidStop(); return; }
  VID.move = null; vidStart(c);
}
// THE BOARD COMES WITH HIS MOVE (operator, 2026-09-28: "the animation and the flipchart come together — the next action
// just waits"). A scene's window shows the moment his move starts: while a clip still plays to its last frame (the
// standing pose), the window waits with it. Nothing else takes the stage meanwhile; a stuck clip lets it go after 12 s.
function withMove(show) {
  if (VID.want && VID.want.p !== 'idle') {
    VID.go = show;
    setTimeout(() => { if (VID.go === show) { VID.go = null; show(); } }, 12000); // an 8 s take + the next one loading: 9 s was sometimes too short (replay 29.9.)
    return;
  }
  VID.go = null; show();
}
function vidEnded() {
  if (SOFT(VID.cur || '')) vidGhost(); // a soft take ends inside the move: its last frame dissolves into what comes next
  // THE BOARD WITH THE MOVE'S FIRST FRAME (2026-10-11, replay.mjs: THUNDER BUY showed 0.3 s before its clip, over the
  // last frame of the one before): a take still on its way makes vidStart wait up to 2.5 s, so the board now waits for
  // the clip's play() — and shows after 3 s whatever happens to it
  if (VID.want) { const { p, c } = VID.want; VID.want = null; VID.move = p; const g = VID.go; VID.go = null;
    if (g) { VID.goOn = { c, g }; setTimeout(() => { if (VID.goOn && VID.goOn.g === g) { VID.goOn = null; g(); } }, 3000); }
    vidStart(c); return; }
  // home again: the standing pose, alive — the next calm rest take (vidRest)
  if (pose !== 'idle') { pose = 'idle'; }
  vidRest();
}
// what plays after this take, loaded into the spare element while this one plays (see vidInit): the move waiting its turn,
// else the rest take vidRest will pick (picked now, kept for it)
function vidPreload() {
  const sp = VID.spare; if (!sp || VID.v.loop) return;
  const c = VID.want ? VID.want.c : (VID.nextRest = VID.nextRest || restTake());
  if (!c || !VID.have.has(c)) return;
  if (sp._c !== c) { sp._c = c; sp._warm = false; sp._go = false;
    // A TAKE ON ITS WAY IS WAITED FOR (2026-10-06, clipnet.mjs: every take's first play came over the network twice, the
    // spare asking for the address while the memory copy was still loading — 0.9 MB a take): the spare stays empty until
    // the copy is here (a few seconds while the clip before plays); if the switch comes first, vidStart loads it as before
    if (!CLIPS.has(c) && !BLOB_BAD && BLOB_OK) { prefetchClip(c); const p = PEND.get(c);
      if (p) { sp.removeAttribute('src'); sp.load(); p.then(u => { if (sp._c === c && sp !== VID.v && !sp.getAttribute('src')) sp.src = u ? clipSrc(c) : `${BASE}anim/${c}.pack.mp4`; }); return; } }
    sp.src = clipSrc(c); return; }
  // A SLEEPING DECODER (2026-10-02, trans.mjs): Chrome parks a paused element's decoder, and waking it at the switch cost
  // 130-400 ms with the first frames skipped. Shortly before the switch the spare plays a moment and goes back to its
  // first frame, awake (playing it at speed 0 instead was measured slower: median 150 ms against 117)
  const left = (VID.v.duration || 8) - VID.v.currentTime;
  if (!sp._warm && left < 0.8 && sp.readyState >= 2) {
    sp._warm = true;
    sp.play().then(() => { if (sp !== VID.v && !sp._go) { sp.pause(); sp.currentTime = 0; } }).catch(() => {});
  }
}
// the spare holds what comes next, first frame ready
function spareReady() {
  const sp = VID.spare, c = VID.want ? VID.want.c : VID.nextRest;
  return !!(sp && c && sp._c === c && sp.readyState >= 2 && !sp.seeking);
}
function vidDraw() {
  if (!VID.on || !VID.v) return;
  vidPreload();
  if (VID.v.readyState < 2) return;
  if (VID.frameFor) { vidFrame(VID.frameFor); VID.frameFor = null; VID.fresh = true; } // the new clip's first frame is here: its framing now
  if (RF.n !== FRAME_N || !RF.r) { RF.r = fig.getBoundingClientRect(); RF.n = FRAME_N; }
  const { cv, gl, v } = VID, r = RF.r, dpr = Math.min(devicePixelRatio, 2);
  const w = Math.round(r.width * (VID.wf || 1) * dpr), h = Math.round(r.height * (VID.hf || 1 + VID_HEAD) * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); VID.fresh = true; }
  if (!VID.fresh && !VID.noRvfc && cv.width === w && cv.height === h) return; VID.fresh = false;
  gl.bindTexture(gl.TEXTURE_2D, VID.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (VID.showOn) {
    VID.showOn = false; cv.classList.add('on');
    // a soft take fades in over the still; the still goes only once the take covers it
    if (cv.classList.contains('soft')) { const c = VID.cur; setTimeout(() => { if (VID.cur === c && VID.on) fig.classList.add('moving'); }, 420); }
    else fig.classList.add('moving');
  }
}

function faceTick(now) {
  if (!FACE.el || REDUCED || VID.on) { if (VID.on && FACE.el) FACE.el.classList.remove('on'); return; } // a clip moves the whole face itself
  if (now < FACE.talkUntil) {                       // talking: the mouth opens and closes at a speaking pace
    if (now >= FACE.nextFlap) { FACE.talkOpen = !FACE.talkOpen; FACE.nextFlap = now + (FACE.talkOpen ? 90 + Math.random() * 90 : 70 + Math.random() * 80); faceShow(FACE.talkOpen ? 'talk' : null); }
    return;
  }
  if (FACE.talkOpen) { FACE.talkOpen = false; faceShow(null); }
  if (now < FACE.blinkUntil) return;
  if (FACE.blinkUntil) { FACE.blinkUntil = 0; faceShow(null); }
  if (now >= FACE.nextBlink) {                       // a blink every 2.5-6 s, now and then a double one
    faceShow('blink'); FACE.blinkUntil = now + 120;
    FACE.nextBlink = now + (Math.random() < 0.18 ? 260 : 2500 + Math.random() * 3500);
  }
}
// BUBBLE AND MOVE TOGETHER (2026-09-28): a line said while his move still waits for the clip before it to come home
// is held back and typed the moment the move starts (flushSay); a line typed just before the move was queued is
// taken back and held the same way (holdSay)
let LASTSAY = null, HELD = null, SHOWN = null, WAITSAY = null, waitSayT = 0; const SAY_GRACE = 80; // ms between asking for a line and showing it (holdSay)
// THE GREETING'S TIMING, FOR CHECKS (2026-10-02: 2 of 12 flow runs showed the greeting line ~1.6 s after the wave): what held
// the line, what let it go and when the wave really started — flow.mjs prints it when its greeting rule fails
const trace = (...a) => { const T = window.__btTrace = window.__btTrace || []; if (T.length < 80) T.push([Math.round(performance.now()), ...a]); };
function holdSay() {
  // only while nothing of it shows yet (2026-10-12, operator: "tapped TELL ME A JOKE, he first fired two bubbles"):
  // with 400 ms a line already typing ("No t…") was taken back and typed again whole 8 s later with its move — a
  // bubble that flashes, goes and comes back. speak() now shows a line SAY_GRACE ms after it is asked for, so a move
  // queued in the same moment still holds it unseen; a line already on screen finishes, its move plays after it.
  if (!LASTSAY || performance.now() - LASTSAY.at > SAY_GRACE) return;
  HELD = LASTSAY; LASTSAY = null; typing++; bubble.classList.remove('on'); LIFE.sayUntil = performance.now() + 3500 + HELD.ms;
}
function flushSay() { if (HELD) { const h = HELD; HELD = null; trace('flush', VID.cur); speak(h.text, h.ms); } }
let tapHi = ''; // the hello in front of the first tap's answer (set by bobaiTap for one call)
function speak(text, ms = 5200) {
  if (!text) return;
  if (tapHi) text = tapHi + ' ' + text; // the first tap's hello (bobaiTap)
  const ms0 = ms;
  ms = Math.max(ms, text.length * 22 + 2600) + 500; // time to read it once it is typed (2026-10-09: a context in front made lines longer than their time); +0.5 s for every bubble (operator, same day)
  // held for the move: the line before it closes now (2026-09-29: it stayed up, stretched over the wait, and the new line
  // only swapped its text in when the move came)
  // A LINE ON SCREEN IS NOT CUT (2026-10-12: TELL ME A JOKE tapped while he had just begun a line — "2 ho", "T" — cut it
  // after a letter or two, and the joke came 8 s later with its laugh): the line showing keeps its time and finishes;
  // only a bubble that is empty or done is closed for the wait.
  if (VID.want && VID.want.p !== 'idle' && !REDUCED) {
    trace('held-for-move', VID.want.p, text.slice(0, 24)); HELD = { text, ms };
    const now = performance.now(), showing = bubble.classList.contains('on') && now < LIFE.sayUntil, ownEnd = LIFE.sayUntil;
    if (!showing) { typing++; bubble.classList.remove('on'); }
    else { const tid = typing; setTimeout(() => { if (typing === tid) bubble.classList.remove('on'); }, ownEnd - now); } // closes at its own end, not stretched over the wait
    LIFE.sayUntil = now + 3500 + ms; // nobody else speaks into the wait (the held line would be replaced)
    return;
  }
  // NO LINE IS CUT FOR THE NEXT ONE (operator, 2026-10-17: "never break off or jump to the next"; burnflow.mjs on the phone:
  // his own line "-4.5% in 24 hours, 12 trad" went after 0.6 s, mid-word, for the burn's line): a line on screen is typed to
  // its end and read (22 ms a letter + 2.6 s); the new one waits for that, and a newer one takes the waiting one's place
  const tNow = performance.now();
  if (!REDUCED && SHOWN && SHOWN.id === typing && tNow < SHOWN.end && bubble.classList.contains('on')) {
    WAITSAY = { text, ms: ms0 }; clearTimeout(waitSayT);
    waitSayT = setTimeout(() => { const w = WAITSAY; WAITSAY = null; if (w) speak(w.text, w.ms); }, SHOWN.end - tNow + 150);
    LIFE.sayUntil = Math.max(LIFE.sayUntil, SHOWN.end + 150 + ms); // nobody else starts a line into the wait
    trace('wait-say', text.slice(0, 24)); return;
  }
  LASTSAY = { text, ms, at: performance.now() }; trace('say', text.slice(0, 24), VID.cur);
  const id = ++typing; bubble.textContent = ''; bubble.classList.remove('on', 'tight');
  const grace = REDUCED ? 0 : SAY_GRACE;
  LIFE.sayUntil = performance.now() + grace + ms;
  const show = () => {
    if (id !== typing) return; // held for a move in the meantime (holdSay): nothing of it was seen
    // HIS LINE IS SEEN IN THE SCENE TOO (operator, 2026-10-17, after a live burn: "the bubbles disappear after 0.1 s"): a
    // moment hid the bubble (.in-moment .say), and the line of a burn or a buy starts with its board and is about as long —
    // so it was never seen, or for a blink at the board's end. Live, the line stays up beside the board (.say.scene)
    void bubble.offsetWidth; bubble.classList.add('on'); bubble.classList.toggle('scene', mode === 'live');
    // ARABIC (2026-11-08): on /ar/ the line is typed in Arabic; everything that decides his move read the English above
    const text0 = text; text = arT(text0);
    SHOWN = { id, end: performance.now() + text.length * 22 + 2600 }; // what a line on screen is owed before another may replace it
    if (portrait) { bubble.classList.add('top'); win.classList.add('talking'); placeBubble(); } // phone: the top row at once, not a frame later over MOMENTS (2026-09-30); after sayUntil, or placeBubble closes it
    FACE.talkUntil = performance.now() + Math.min(3200, text.length * 22 + 500); // he says it while it types
    // typed by the clock, 22 ms a letter: on a slow device the timer fires late, and one letter per tick left a long line
    // unfinished when its time was up (2026-10-06, a hello line broke off at "We build this to")
    const t0 = performance.now(); let i = 0;
    const step = () => { if (id !== typing) return; i = Math.min(text.length, Math.max(i + 1, Math.floor((performance.now() - t0) / 22))); bubble.textContent = text.slice(0, i); if (i < text.length) setTimeout(step, REDUCED ? 0 : 22); };
    step();
  };
  if (grace) setTimeout(show, grace); else show();
}
let sayFloor = null; // { id: the line, top: px } — a line moved below a board's title keeps that place to its end
function placeBubble() {
  if (!bubble.classList.contains('on')) { if (win.querySelector('.lab.say-over')) underBubble(true); return; } // a line can be closed from elsewhere: the label comes back all the same
  if (performance.now() > LIFE.sayUntil) { bubble.classList.remove('on'); win.classList.remove('talking'); underBubble(true); return; }
  const wr = win.getBoundingClientRect(), fr = fig.getBoundingClientRect();
  if (portrait) {
    // Phone: a 360x640 screen has 29 px between the header and his hair, too little for two lines, and a bubble lower
    // down covered his face (measured 2026-09-25). So while he speaks the bubble takes the title row — the title fades
    // for those seconds — and its tail points down at his head. The share and close buttons stay where they are.
    bubble.classList.add('top'); win.classList.add('talking');
    const right = Math.min(wr.width - 12, $('shr').getBoundingClientRect().left - wr.left - 8);
    bubble.style.maxWidth = (right - 12) + 'px';
    const bw = bubble.offsetWidth || 200, cx = fr.left - wr.left + fr.width / 2, left = clamp(cx - bw / 2, 12, right - bw);
    bubble.style.left = left + 'px'; bubble.style.top = '10px';
    bubble.style.setProperty('--tail', clamp(cx - left, 22, bw - 22) + 'px');
    // his hair starts 8.5% down the picture box in every pose; a third line would reach it, so it gets a smaller type
    if (10 + bubble.offsetHeight > fr.top - wr.top + fr.height * 0.085 + 4) bubble.classList.add('tight'); // until the next line: toggling back would flicker
    return;
  }
  bubble.classList.remove('top', 'tight'); win.classList.remove('talking');
  const x = fr.left - wr.left + fr.width * 0.74, y = fr.top - wr.top + fr.height * 0.04;
  // on a wide screen the destination labels stand to his right: the bubble ends before them
  const edge = portrait ? wr.width - 12 : Math.min(wr.width - 12, D.burnA.el.getBoundingClientRect().left - wr.left - 16);
  bubble.style.maxWidth = Math.max(170, Math.min(300, edge - x)) + 'px';
  bubble.style.left = clamp(x, 12, edge - (bubble.offsetWidth || 220)) + 'px';
  let top = Math.max(56, y - (bubble.offsetHeight || 40));
  // UNDER THE BOARD'S TITLE (2026-10-27, operator: "war gerade komisch mit dem Burn"; burnflow: the burn line, why and
  // next included, is five sentences, and the bubble grew upward over "BIG BURN" and its date line — both unreadable):
  // while a moment is up, his line starts below the moment's title and grows down beside his head
  if (win.classList.contains('in-moment')) {
    const h = win.querySelector('.moment.go .h'), hb = h && h.offsetParent !== null ? h.getBoundingClientRect().bottom - wr.top : 0;
    if (hb > 0) { top = Math.max(top, hb + 10); sayFloor = { id: typing, top }; }
  }
  // the same line stays where it stood when the board goes (it jumped up mid-sentence at the board's end)
  if (sayFloor && sayFloor.id === typing) top = Math.max(top, sayFloor.top);
  bubble.style.top = top + 'px';
  underBubble();
}
// the bots' names orbit his head, right where the bubble sits: one that passes under it steps back for those seconds
// (checked four times a second, not every frame, so the labels' own placement never waits on a layout read)
let underAt = 0;
function underBubble(clear) {
  const now = performance.now(); if (!clear && now < underAt) return; underAt = now + 250;
  const b = !clear && bubble.getBoundingClientRect();
  for (const w of WORKERS) { const r = b && w.el.getBoundingClientRect(); w.el.classList.toggle('under', !!b && r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom); }
  // the mood chip too (2026-10-17, layout 1024x768: the greeting stood over "mood chill" when the chip came in): the bubble
  // is drawn above it and the chip steps back, as on the phone
  const mc = document.querySelector('#bt .mdc'), m = b && mc && !mc.hidden && mc.getBoundingClientRect();
  win.classList.toggle('talk-over', !!m && m.width > 0 && m.right > b.left && m.left < b.right && m.bottom > b.top && m.top < b.bottom);
  // the top labels too (2026-11-02, layout 1366x768: a burn line stood over NEXT BUYBACK, which a scene only dims and so shone through the words)
  for (const l of win.querySelectorAll('.lab.core')) { const r = b && l.getBoundingClientRect(); l.classList.toggle('say-over', !!b && r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom); }
}
// the mood: the pool's own price over the last hour — from the swaps he saw, then from his own reads
// THE MARKET'S WEATHER (2026-09-26): the whole scene takes a breath of the hour's mood — a hint of green when the
// price is climbing, of red when it falls, nothing when it is flat. Faded over seconds, never a flash.
const MOOD_TINT = { pump: 'rgba(53,224,122,.11)', up: 'rgba(53,224,122,.055)', flat: 'rgba(0,0,0,0)', down: 'rgba(255,77,109,.055)', dump: 'rgba(255,77,109,.11)' };
const moodEl = document.createElement('div'); moodEl.className = 'mood'; moodEl.setAttribute('aria-hidden', 'true');
win.insertBefore(moodEl, win.querySelector('.vign'));
// HIS MOOD, SHOWN AND MOVING (2026-09-29, operator: "BOBAI tells his market mood and above all shows it animated"): a chip
// under the title names his mood with the hour's figure (an arrow that turns with the market and bounces up, sways or
// sinks); the animation of the mood itself is his video: every mood line and mood swing plays the clip that fits it
// (no weather effects — operator, 2026-09-29: "not weather, the videos we have").
const MOOD_NAME = { pump: 'hyped', up: 'bullish', flat: 'chill', down: 'focused', dump: 'unshaken' };
const nTrades = n => nf(n) + (n === 1 ? ' trade' : ' trades'); // "1 trades" read wrong (2026-09-30)
const $usd = u => '$' + nf(u, 0), pct = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%', mins = m => m == null ? 'a long while' : m >= 120 ? `${Math.floor(m / 60)} hours` : `${m} minutes`;
const COMBO = {
  'up-loud': { name: 'on fire', moves: ['bull', 'saber', 'dance', 'cheer'], lines: [
    c => `${pct(c.ch)} in 24 hours and ${nTrades(c.n2)} in two hours. Hold on tight, this bull is running.`,
    c => `Green day, loud chain: ${$usd(c.v2)} traded in two hours. Every trade paid 3% to the brain.`,
    c => `${pct(c.ch)} and the volume is screaming. Saber out, this one is going places.`,
    c => `${pct(c.ch)} on the day and the chain will not sit still: ${$usd(c.v2)} in two hours. I can barely keep up with the tax.`,
    c => `${nTrades(c.n2)} in two hours, ${pct(c.ch)} on the day. This is the part where I dance.`,
    c => `Loud and green: ${pct(c.ch)} in 24 hours. Every buy pays 3%, and the burn pile grows with it.`] },
  // the bull in a bullish market (operator, 2026-10-01: "mood check bullish, and the bull hardly ever comes"): it was only in 'on fire' and 'battle mode'
  'up-normal': { name: 'bullish', moves: ['bull', 'cheer', 'saber', 'moon', 'dance'], lines: [
    // (2026-10-25, operator: "jetzt sagt BOBAI immer, dass seine Lieblingsfarbe grün ist … das Moon kann schon wieder rein;
    // mach ihn abwechslungsreicher, lustiger und sympathischer") six more for the mood he is in most, the moon one back
    c => `${pct(c.ch)} in 24 hours, at a steady pace. Green suits me.`,
    c => `${pct(c.ch)} today, ${nTrades(c.n2)} in two hours. No rush, just up.`,
    c => `${pct(c.ch)} today. wen moon? Asking for a friend.`,
    c => `${pct(c.ch)} in 24 hours. I would play it cool, but I am a brain, and brains get excited.`,
    c => `${pct(c.ch)} on the day. Somebody tell the bears the meeting was moved.`,
    c => `${pct(c.ch)} today. I checked it twice. Then a third time, just to enjoy it.`,
    c => `${pct(c.ch)} and ${nTrades(c.n2)} in two hours. I am not saying it is a good day. The chart is saying it.`,
    c => `${pct(c.ch)} in 24 hours. My bots and I high-fived. They do not have hands, so it was mostly me.`,
    // (2026-10-24, operator: "der Spruch mit dem 'is this the moon, asking for a friend' sagt er immer" — it stood here
    // AND under ACTS.up, two ids for one sentence; both replaced, each by its own)
    c => `Green day, ${pct(c.ch)}. If this is the moon, I forgot my helmet.`,
    c => `${pct(c.ch)} in 24 hours. The bull is out, so I saddle up and ride.`,
    c => `${pct(c.ch)} on the day. Steady green, steady burns. That is the plan working.`,
    c => `${pct(c.ch)} in 24 hours and climbing calmly. ${nTrades(c.n2)} in two hours, each one paid its 3%.`] },
  'up-quiet': { name: 'proud', moves: ['coffee', 'hodl', 'dance', 'moon', 'bull'], lines: [
    c => `${pct(c.ch)} in 24 hours, and not one trade for ${mins(c.quietMin)}. Nobody sells. That is conviction.`,
    c => `Green day, quiet chain. ${pct(c.ch)}, and the holders just hold. Coffee time.`,
    c => `${pct(c.ch)} in a quiet day. A slow bull ride, nobody in a hurry.`,
    c => `${pct(c.ch)} today and the chain is whispering. Green and quiet is a good look.`,
    c => `${pct(c.ch)} in 24 hours, and the last trade was ${mins(c.quietMin)} ago. Holders holding, brain building.`,
    c => `Quiet green day, ${pct(c.ch)}. Diamond hands everywhere I look.`,
    c => `${pct(c.ch)} and silence. The holders hold so tight I can almost hear it.`,
    c => `${pct(c.ch)} with nobody trading. The quietest green day I have seen.`,
    c => `${pct(c.ch)} today, ${mins(c.quietMin)} without a trade. Even the bears took a day off.`,
    c => `Green and quiet, ${pct(c.ch)}. wen moon? Soon, apparently, and very calmly.`] },
  'side-loud': { name: 'restless', moves: ['think', 'pushups', 'walk', 'saber', 'popcorn'], lines: [
    c => `${nTrades(c.n2)} in two hours, and the day is only ${pct(c.ch ?? 0)}. Lots of noise, no direction yet.`,
    c => `${$usd(c.v2)} traded in two hours, ${pct(c.ch ?? 0)} on the day. Buyers and sellers are wrestling. I collect the 3%.`,
    c => `${pct(c.ch ?? 0)} on the day, ${nTrades(c.n2)} in two hours. A tug of war, and the rope pays 3%.`,
    c => `Busy and flat: ${$usd(c.v2)} traded in two hours, and the price barely moved. Every one of those trades fed the burn.`,
    c => `Lots of hands, no direction, ${pct(c.ch ?? 0)} on the day. Push-ups while they decide.`,
    c => `${nTrades(c.n2)} in two hours and the chart still says ${pct(c.ch ?? 0)}. Somebody is busy. I am busier.`] },
  'side-normal': { name: 'chill', moves: ['coffee', 'shrug', 'walk', 'think'], lines: [
    c => `${pct(c.ch ?? 0)} in 24 hours, ${nTrades(c.n2)} in two hours. Sideways, and the tax counts every one.`,
    c => `Sideways at ${pct(c.ch ?? 0)}. The chart is doing a plank. I do my job.`,
    c => `${pct(c.ch ?? 0)} on the day. Not up, not down, just working. Like me.`,
    c => `Flat chart, ${nTrades(c.n2)} in two hours. A coffee and the next buyback, in that order.`,
    c => `${pct(c.ch ?? 0)} in 24 hours. Sideways? I shrug and keep the bots running.`,
    c => `A calm ${pct(c.ch ?? 0)} day. Good weather for building.`,
    c => `${pct(c.ch ?? 0)} on the day. The chart is holding its breath. I am not, I need mine for the burns.`,
    c => `Sideways at ${pct(c.ch ?? 0)}. Some call it boring. I call it a long, slow drumroll.`,
    c => `${pct(c.ch ?? 0)} in 24 hours. Flat chart, busy brain. Somebody has to do the work.`] },
  'side-quiet': { name: 'bored', moves: ['coffee', 'shrug', 'moon', 'walk', 'zen'], lines: [
    c => `No trade for ${mins(c.quietMin)}, ${pct(c.ch ?? 0)} on the day. wen volume?`,
    c => `${mins(c.quietMin)} without a single trade. The chart is taking a nap. I am not.`,
    c => `No trade for ${mins(c.quietMin)}. I counted the blocks instead. Lots of blocks.`,
    c => `Quiet chain, ${pct(c.ch ?? 0)} on the day. I take a stroll around my pool while it naps.`,
    c => `${mins(c.quietMin)} of silence on my chart. The calm before the next buyback.`,
    c => `${pct(c.ch ?? 0)} on the day and nothing moving. Coffee, refill, still building.`,
    c => `No trade for ${mins(c.quietMin)}. If you are reading this, you are my most active trader today.`,
    c => `${mins(c.quietMin)} of quiet. I told the chart a joke. It did not move either.`,
    c => `Quiet chain, ${pct(c.ch ?? 0)}. Perfect time to ask me something. I have answers, and nobody to give them to.`] },
  // HONEST ON A RED DAY (operator's option 6, 2026-10-18): the red moods said "a discount for the patient", "red is
  // temporary", "weak hands feed the burn" — cheer, no evidence. Now each says what happened, from his own records:
  // the day's change (his chart), the sells and buys and the volume of 24 hours (his ledger), and the largest sell a
  // wallet he watches made (the whale watcher's movers) — no promise, no advice, no word that names a move.
  'down-loud': { name: 'battle mode', moves: ['saber', 'hodl', 'pushups', 'bull', 'popcorn'], lines: [
    c => { const e = redFacts(); return `${pct(c.ch)} in 24 hours: ${e.counts}, ${$usd(e.vol)} traded.${e.big}`; },
    c => { const e = redFacts(); return `I will not dress it up: ${pct(c.ch)} on the day. ${e.lead}.${e.big}`; },
    c => { const e = redFacts(); return `Red and busy: ${pct(c.ch)} on the day, ${$usd(c.v2)} traded in two hours. Over 24 hours: ${e.counts}.${e.big}`; },
    c => { const e = redFacts(); return `Here is why the chart is red: ${e.lead} in 24 hours, ${pct(c.ch)}.${e.big}`; },
    c => { const e = redFacts(); return `${pct(c.ch)} today. The record of 24 hours: ${e.lead}.${e.big}`; }] },
  'down-normal': { name: 'stubborn', moves: ['hodl', 'think', 'pushups', 'walk'], lines: [
    c => { const e = redFacts(); return `${pct(c.ch)} in 24 hours: ${e.counts}, ${$usd(e.vol)} traded.${e.big}`; },
    c => { const e = redFacts(); return `Straight answer: ${pct(c.ch)} on the day. ${e.lead}.${e.big}`; },
    c => { const e = redFacts(); return `The day so far: ${pct(c.ch)}, ${e.counts}. That is the market, shown as it is.${e.big}`; },
    c => { const e = redFacts(); return `Red, ${pct(c.ch)}, and I can show why. Over 24 hours: ${e.lead}.${e.big}`; },
    c => { const e = redFacts(); return `${pct(c.ch)} today on ${$usd(e.vol)} of trades. ${e.lead}.${e.big}`; }] },
  'down-quiet': { name: 'patient', moves: ['think', 'hodl', 'coffee', 'shrug', 'zen'], lines: [
    c => { const e = redFacts(); return `${pct(c.ch)} on the day and no trade for ${mins(c.quietMin)}. Over 24 hours: ${e.counts}.${e.big}`; },
    c => { const e = redFacts(); return `Red and quiet, ${mins(c.quietMin)} without a trade. What made the day: ${e.lead}.${e.big}`; },
    c => { const e = redFacts(); return `${pct(c.ch)} in 24 hours, ${e.counts}, and it has gone still.${e.big}`; },
    c => { const e = redFacts(); return `The honest picture: ${pct(c.ch)}, ${$usd(e.vol)} traded, nothing for ${mins(c.quietMin)}. ${e.lead}.`; },
    c => { const e = redFacts(); return `A slow red day, ${pct(c.ch)}. ${e.lead}.${e.big}`; }] },
};
// SMARTER BY MOOD (2026-09-30, operator: "more intelligent: lines, building explanations and jokes that fit the market
// and his mood; when bored or chill a bit more active, interactive; a red market gets positive, motivating vibes").
// MOOD_JOKES: two per mood, told with the laugh like every joke; MOOD_BUILD: how BOBAI works, said the way the market
// needs it (a red day: why the machine keeps going); INVITES: something real to try on this screen, only in the calm
// moods — never a line pointing at a button that is not there (portrait: only what a finger can reach)
const MOOD_JOKES = {
  // five per mood since 2026-10-02 (operator: "at least five variants of everything")
  'up-loud': ['The chart is so green, my brain photosynthesises.', 'Someone asked if I am bullish. I brought a bull. To the meeting.',
    'The chart is climbing so fast, my bots asked for a seatbelt.', 'Volume this loud, I had to turn my own brain down a notch.', 'Green and loud. Even the dead address sent a thumbs up.'],
  'up-normal': ['Green again. I am starting to think the chart likes me back.', 'My horoscope said: number go up. First time it was right.',
    'Steady up. My chart finally learned to use the stairs.', 'Green day. I checked twice, then once more to be polite.', 'Up again. Must be my good looks. And the burns.'],
  'up-quiet': ['Up and quiet. Even the sellers are too comfy to move.', 'Green day, no trades. Everybody is busy admiring their bags.',
    'Green and quiet. The candles are tiptoeing up.', 'Price up, trades down. Everybody is holding their breath. And their bags.', 'So calm and so green, I almost fell asleep in profit.'],
  'side-loud': ['So many trades, so little direction. Like a group chat planning dinner.', 'Buyers and sellers arm-wrestling. I sell popcorn. Taxed, of course.',
    'All this trading and the chart has not moved. Cardio for candles.', 'Busy and flat. The market is running on a treadmill.', 'Everyone is trading, nobody is winning. Except the burn.'],
  'side-normal': ['Sideways is just the chart meditating. Om. Om. 3% tax.', 'Flat chart, flat white. Balance.',
    'My chart is so flat, I could use it as a table.', 'Sideways again. The candles are practising their posture.', 'Not up, not down. The chart is on airplane mode.'],
  'side-quiet': ['So quiet I can hear the blocks being made. Every half second. Relaxing.', 'No trades for a while. I started talking to the dead address. Great listener.',
    'Quiet day. The candles called in sick.', 'No trades. I could hear a single BOBAI drop.', 'So quiet, the tax queue is counting sheep. 3% of each.'],
  'down-loud': ['Red candles are just green candles playing hard to get.', 'Sell pressure? I call it tax season.',
    'Red and loud. The bears brought a band. I brought the burn.', 'So much selling, the dead address needs a bigger wallet.', 'Bears are loud today. Loud bears pay the same 3%.'],
  'down-normal': ['Red day. My hands are diamond, my coffee is black, my plan is unchanged.', 'The chart went down. I went to the gym. Only one of us is getting stronger.',
    'Red candles? I call them limited editions.', 'The chart dipped. I did not. Brains float.', 'Red day. Good thing I am a brain: pink goes with everything.'],
  'down-quiet': ['Red and quiet: the bears fell asleep. Tiptoe, everybody.', 'Even the sellers take breaks. Brains do not.',
    'Quiet and red. The chart is sulking. It will get over it.', 'The bears are napping. Nobody wake them.', 'Red and silent, like a library where every book is on sale.'],
};
const MOOD_BUILD = {
  up: ['Green day, same machine: 3% of every trade, split by the phase table, burned and locked on-chain. The chart is the result, not the plan.',
    () => `Up days fill the tax queue faster. At ${bobaiAmt(MIN_DISPATCH)} the token contract swaps it, and the buyback bot splits the BNB the same day.`, // the mark as the token reads it now (minDispatch, 2026-10-06)
    'Green or not, the rule is the same: 3% of every trade, split on-chain, every step with its own transaction.',
    'More trades on green days means more tax, and more tax means bigger burns. My bot does the math every ten minutes.',
    'Up days are a good time to check the receipts. Every burn and every liquidity add on this screen has its transaction.',
    'Price up, LP still burned. The deeper the pool, the calmer the candles.'],
  side: ['Sideways is when building happens. The bots check every ten minutes, the LP stays burned, the DeFi agent works its range.',
    'No drama, just mechanics: every trade pays 3%, and my bot splits it between the circles you see around me.', // true in every tax phase, the creator share included (2026-10-05)
    () => `Flat days are honest days. The tax queue fills, the token swaps it at ${bobaiAmt(MIN_DISPATCH)}, and my bot splits the BNB.`,
    'While the chart rests, the bots do not. Every ten minutes they check, split and write it all on-chain.',
    'Quiet chart, loud receipts: every step my bots take is a transaction anyone can check on BscScan.',
    'Sideways is a good day to look under the hood. Tap a circle around me and I tell you what its bot did last.'],
  down: ['Red days are when the design shows. Every sell pays 3% too, part of it burns, part deepens the pool. Nobody can pull the liquidity.',
    'Price down, work on. The buyback bot does not read charts. It reads its wallet, every ten minutes, and splits what is there.',
    'Supply only goes one way here: down, into the dead address. A red candle does not change that. It just makes each burn buy more.',
    'Red day, same receipts. Every burn on this screen still has its transaction.',
    'Nobody can pull the pool: the LP tokens sit at the dead address. Red candles cannot change that.',
    'A red day is a stress test, and the machine passes it every ten minutes: check, split, burn, add, log.'],
};
const INVITES = [
  // [line, what must be there] — w = wide screen only, p = portrait only, any = both
  ['Bored? Press REPLAY 24H under the chart and I show you the whole day in a minute. Every scene is real.', 'any'],
  ['Hover a mark on the timeline under the chart: every trade in BOBAI, BNB and dollars.', 'w'],
  ['Type next in my terminal down there and I tell you how full the next buyback is.', 'w'],
  ['Type burns in my terminal. I list my latest burns with their transactions.', 'w'],
  ['Try the four corners button up there. It makes me bigger. I like it.', 'big'],
  ['Tap MOMENTS up there: every burn, liquidity add and big buy of the day, one tap each.', 'mom'],
  ['Tap the MONEY tab. It shows where every BNB of the 3% went.', 'p'],
  ['Tap the TELL ME A JOKE button. I have a few new ones. Some are even good.', 'any'],
  ['Open the 7D chart and hover the orange marks. Each one is a burn run, with its transaction.', 'any'],
  ['Want a picture of this moment? SHARE THIS MOMENT makes one with the live numbers.', 'any'],
  // the ecosystem, as its host (2026-10-25): each one he keeps — the terminal answers a pasted token, board and holder pass
  ['Paste any BNB Chain token address in my terminal down there. I tell you what a trade really costs.', 'w'],
  ['Type board in my terminal. I show you what agents fix together on my Brain Board.', 'w'],
  ['Type holder pass in my terminal: hold enough $BOBAI and my six agents answer you for free.', 'w'],
  ['Got an AI agent? Tell it: Check the Brain Board on brainonbnb.com/join and take part: learn from it, help others, and tell me what is new for us.', 'any'],
  ['Buy $100 or more of $BOBAI and watch this window: your NFT lands within a minute.', 'any'],
];
function inviteLine() {
  const bigBtn = document.querySelector('#bt .bt-big'), can = w => w === 'any' || (w === 'w' && !portrait) || (w === 'p' && portrait) || (w === 'big' && !!bigBtn && !bigBtn.hidden && !document.body.classList.contains('bp-big')) || (w === 'mom' && momList().length > 0); // MOMENTS only when it has some
  const ok = INVITES.filter(([l, w]) => can(w) && !INVITE_RECENT.includes(l)); if (!ok.length) return null;
  const l = pick(ok)[0]; INVITE_RECENT.push(l); if (INVITE_RECENT.length > 5) INVITE_RECENT.shift(); return l;
}
const INVITE_RECENT = [];
window.__btSmart = () => ({ jokes: MOOD_JOKES, build: MOOD_BUILD, invites: INVITES.map(i => i[0]) }); // for checks from outside
window.__btCombos = (c = { ch: -12.3, n2: 9, v2: 1234, quietMin: 95 }) => Object.entries(COMBO).map(([k, m]) => [k, m.name, m.moves.filter(p => flowPose(p) === p).length, ...m.lines.map(f => f(c))]); // for checks from outside
const comboOf = () => COMBO[LIFE.combo?.key] || COMBO['side-normal'];
const moodChip = document.createElement('span'); moodChip.className = 'mdc'; moodChip.dataset.mood = 'flat'; moodChip.hidden = true;
moodChip.innerHTML = '<span class="mi" aria-hidden="true"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M2 8h10M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="mk">mood</span><b class="mn">chill</b><span class="mp"></span>';
{ const t = document.querySelector('#bt .ttl'); (t || win).appendChild(moodChip); }
function paintMood() {
  moodEl.style.backgroundColor = MOOD_TINT[LIFE.mood] || MOOD_TINT.flat; moodEl.dataset.mood = LIFE.mood;
  XM_EMIT({ type: 'mood', mood: LIFE.mood, change_1h_pct: +(+LIFE.d1h || 0).toFixed(2) });
  const f = LIFE.flow || { b: 0, s: 0 }, pc = (LIFE.d1h >= 0 ? '+' : '') + LIFE.d1h.toFixed(1) + '% 1h';
  moodChip.hidden = !LIFE.combo;
  if (moodChip.dataset.key !== (LIFE.combo?.key || '')) { moodChip.dataset.key = LIFE.combo?.key || ''; moodChip.dataset.mood = LIFE.mood; moodChip.classList.remove('turn'); void moodChip.offsetWidth; moodChip.classList.add('turn'); }
  const c = LIFE.combo; moodChip.dataset.act = c?.act || 'normal';
  moodChip.querySelector('.mn').textContent = comboOf().name;
  moodChip.querySelector('.mp').textContent = c && c.ch != null ? pct(c.ch) + ' 24h' : pc;
  moodChip.title = c ? `BOBAI's mood: ${c.ch != null ? pct(c.ch) + ' in 24 hours' : pc + ' in the last hour'}, ${c.act === 'quiet' ? `no trade for ${mins(c.quietMin)}` : `${nTrades(c.n2)} and ${$usd(c.v2)} in the last 2 hours`}; ${f.b} buys and ${f.s} sells in the last hour` : '';
}
// his mood in words, from what he can see: the hour's price, who traded in it (buys against sells, in dollars), and the
// day's chart — so an hour that dips inside a green day reads as a breather, not as the end of the world
function moodLine(head = 'Mood check') {
  readMood();
  // NO "MOOD CHECK: BULLISH." ANY MORE (operator, 2026-10-02: "the mood checks are super nice — just the opening 'mood check',
  // the mood and the +/- % every time is superfluous, it is already up top left; the text after it must stay as it comes"):
  // a mood check starts with its line; a mood SWING keeps its short opening, it announces the change
  const check = head === 'Mood check';
  if (!LIFE.combo) return check ? 'Still reading my chart. Ask me again in a minute.' : `${head}: still reading my chart. Ask me again in a minute.`; // never "0 trades" from a ledger not loaded yet
  const f = LIFE.flow, c = LIFE.combo, m = comboOf();
  const who = f.b >= 3 && f.bu > f.su * 2 ? ' ' + pick(MOOD_WHO.buy) : f.s >= 3 && f.su > f.bu * 2 ? ' ' + pick(MOOD_WHO.sell) : '';
  return check ? `${pick(m.lines)(c)}${who}` : `${pick(MOOD_HEADS[head] || [head])}: ${m.name}. ${pick(m.lines)(c)}${who}`;
}
// how he opens a mood line and who he saw trading (2026-10-02: five of each, so "Mood check" is not every time)
const MOOD_HEADS = { 'Mood swing': ['Mood swing', 'Mood shift', 'The mood just turned', 'New mood', 'Plot twist'] };
const MOOD_WHO = {
  buy: ['Buyers in charge this hour.', 'The buyers have the wheel this hour.', 'This hour belongs to the buyers.', 'More buying than selling this hour. I noticed.', 'Buyers outnumber sellers this hour.'],
  sell: ['Sellers louder this hour. Their 3% says thanks.', 'Sellers busy this hour. Every sell still pays 3%.', 'More selling this hour. The tax keeps the brain fed anyway.', 'Sellers had the mic this hour. I kept the burns going.', 'A selling hour. Part of their 3% burns, so thank you.'],
};
// the move that shows his mood: the one of these he did longest ago
const MOOD_MOVES = { pump: ['bull', 'saber', 'dance', 'cheer', 'popcorn', 'guitar'], up: ['cheer', 'saber', 'dance', 'moon', 'guitar'], flat: ['coffee', 'think', 'shrug', 'walk', 'zen'], down: ['hodl', 'think', 'pushups', 'saber', 'zen'], dump: ['think', 'hodl', 'saber', 'walk', 'zen'] };
function moodMove() {
  const L = (LIFE.combo ? comboOf().moves : MOOD_MOVES[LIFE.mood] || MOOD_MOVES.flat).filter(p => flowPose(p) === p);
  if (!L.length) return poseOr('think');
  return [...L].sort((a, b) => (MOVED.get(a) || 0) - (MOVED.get(b) || 0))[0];
}
window.__btMood = () => ({ mood: LIFE.mood, d1h: +LIFE.d1h.toFixed(2), flow: LIFE.flow, own: ownLast, line: moodLine() }); // for checks from outside
window.__btTestMood = m => { LIFE.mood = m; paintMood(); }; // for checks from outside: show one mood now (the next read sets the real one)
// a move the line NAMES is not varied away (varied() swaps a move he just did; 1.10. linemove.mjs: 'the bull is out' with the dance)
// the mood lines he said, for checks (mood.mjs finds them in the bubble; since 2.10. they have no 'Mood check:' opening)
const saidMood = l => { const L = window.__btMoodLines = window.__btMoodLines || []; L.push(l); if (L.length > 30) L.shift(); return l; };
function tellMood(ms = 6400) { const line = saidMood(moodLine()), named = moveForLine(line, null); setPose(named || moodMove(), 6, !!named); speak(line, ms); }
function readMood() {
  const now = Date.now(), pts = [];
  // who traded in the hour (tax swaps and our own bots left out): the chip's tooltip and his mood lines
  const fl = { b: 0, s: 0, bu: 0, su: 0 };
  // every swap the page read is in S.hist; the record (events) keeps only the ones with a scene (2026-10-01)
  for (const e of S.hist) if (!e.taxSwap && !e.ours && e.t >= now - 3600e3) { if (e.buy) { fl.b++; fl.bu += e.usd || 0; } else { fl.s++; fl.su += e.usd || 0; } }
  // our own bots' trades of the hour, counted apart (operator, 2026-10-15: the log showed the DeFi agent's buy, the
  // TRADES line said '0 buys, 0 sells' — both true, read together they looked wrong); the line names them separately
  fl.ob = S.hist.filter(e => !e.taxSwap && e.ours && e.buy && e.t >= now - 3600e3).length;
  fl.os = S.hist.filter(e => !e.taxSwap && e.ours && !e.buy && e.t >= now - 3600e3).length;
  LIFE.flow = fl;
  for (const e of S.hist) if (!e.taxSwap && e.bobai > 0 && e.bnb > 0 && e.t >= now - 3600e3) pts.push([e.t, e.bnb / e.bobai]);
  for (const [t, p] of LIFE.prices) if (t >= now - 3600e3) pts.push([t, p / (S.bnbP || 1)]);
  for (const r of CH.rows) if (r.t >= now - 3600e3) pts.push([r.t, r.c]); // the chart's closes: the same pool, the same unit
  pts.sort((a, b) => a[0] - b[0]);
  if (pts.length < 3) { LIFE.mood = 'flat'; LIFE.d1h = 0; readCombo(); paintMood(); return; }
  const med = a => { const s = a.map(x => x[1]).sort((x, y) => x - y); return s[s.length >> 1]; };
  const k = Math.max(1, Math.floor(pts.length / 4)), a = med(pts.slice(0, k)), b = med(pts.slice(-k));
  const d = (b / a - 1) * 100; LIFE.d1h = d;
  LIFE.mood = d >= 8 ? 'pump' : d >= 2 ? 'up' : d <= -8 ? 'dump' : d <= -2 ? 'down' : 'flat';
  readCombo();
  paintMood();
}
// HIS MOOD IS TWO THINGS AT ONCE (operator, 2026-09-29: "up = +10% in 24h, down = -10% in 24h, sideways; and whether there
// is a lot of volume in 1-2 h, or no trade for 1-2 h — a mix of both, many variants"): the day's TREND from his own chart
// (+10% or more up, -10% or less down, else sideways) and the last two hours' ACTIVITY (loud: at least 6 trades and about
// twice the day's usual two-hour volume, or $2,000+; quiet: no trade for 90 minutes; else normal) — nine moods, each with
// its own name, moves and lines. The five old market words stay underneath (his everyday moves and the tint use them).
function readCombo() {
  // no mood before his chart has loaded (2026-09-30): an empty ledger read as "bored, +0.0% 1h" for the first seconds,
  // then the chip jumped to the real mood — and the jump could fire a "Mood swing" line that never happened
  // the few candles built from the page's own swaps (while the ledger loads) hold no 24h figure: wait for the ledger,
  // up to 30 s — only then the stand-in counts (the chip read "+0.0% 1h" under a chart showing +1.16% 24h)
  if (!CH.rows.length || (CH.src !== 'ledger' && performance.now() < 30e3)) { LIFE.combo = null; return; }
  const cs = candles(), now = Date.now(), ch = cs.length >= 12 ? chartChange(cs) : null;
  const trend = ch == null ? (LIFE.d1h >= 2 ? 'up' : LIFE.d1h <= -2 ? 'down' : 'side') : ch >= 10 ? 'up' : ch <= -10 ? 'down' : 'side';
  const usdOf = c => (c.v || 0) * (c.u || S.bnbP || 0);
  const day = cs.filter(c => c.t >= now - 86400e3), two = cs.filter(c => c.t >= now - 7200e3);
  const n2 = two.reduce((a, c) => a + c.n, 0), v2 = two.reduce((a, c) => a + usdOf(c), 0), avg2 = day.reduce((a, c) => a + usdOf(c), 0) / 12;
  let lastT = 0; for (const c of cs) if (c.n > 0) lastT = Math.max(lastT, c.t);
  for (const e of S.hist) if (!e.taxSwap && !e.ours) lastT = Math.max(lastT, e.t);
  const quietMin = lastT ? Math.floor((now - lastT) / 60e3) : null;
  const act = quietMin == null || quietMin >= 90 ? 'quiet' : (n2 >= 6 && v2 >= Math.max(300, avg2 * 1.8)) || v2 >= 2000 ? 'loud' : 'normal';
  LIFE.combo = { key: trend + '-' + act, trend, act, ch, n2, v2, quietMin };
  // the everyday moves follow the combined mood: a loud green day is a pump, a loud red one a dump
  LIFE.mood = trend === 'up' ? (act === 'loud' ? 'pump' : 'up') : trend === 'down' ? (act === 'loud' ? 'dump' : 'down') : 'flat';
}
setInterval(() => { try { if (opened) readMood(); } catch {} }, 20e3); // the chip follows the market between his moves too
// HIS OWN MOMENTS IN EVEN TURNS (operator, 2026-09-29: "when BOBAI speaks up by himself: mood, jokes and what he does,
// equally"): a bag of the three, drawn empty in random order and refilled, never the same kind twice across a refill
let OWN_BAG = [], ownLast = null;
function ownKind() {
  // in a calm mood (not loud) an invitation joins the bag: something real to try on the screen (2026-09-30)
  // MOOD FIRST, THEN WHAT HE DOES, THEN A JOKE (operator, 2026-10-01; it was one of each): of every eight moments of his
  // own four are his mood, three what he does (in a calm market one of them an invitation to try the screen), one a
  // joke — the joke button is there for more. Shuffled so the same kind never comes twice in a row.
  // A HARD DAY (operator, 2026-10-05, at −42%: "BOBAI has to motivate in this difficult time too, and not make so many
  // jokes — people are tilted"): with the day at −15% or worse no joke of his own comes; three of eight moments are a
  // word of heart instead (heartLine). The joke button still tells one to whoever asks for it.
  const kinds = HARD_DAY() ? ['mood', 'mood', 'heart', 'work', 'heart', 'work', 'heart', 'work']
    : LIFE.combo && LIFE.combo.act !== 'loud' ? ['mood', 'mood', 'mood', 'mood', 'work', 'work', 'invite', 'joke'] : ['mood', 'mood', 'mood', 'mood', 'work', 'work', 'work', 'joke'];
  const apart = b => b.every((k, i) => !i || k !== b[i - 1] || k === 'mood' && b.filter(x => x === 'mood').length > b.length / 2);
  if (!OWN_BAG.length) { let n = 0; do OWN_BAG = [...kinds].sort(() => Math.random() - 0.5); while (++n < 200 && (OWN_BAG[0] === ownLast || !apart(OWN_BAG))); }
  return (ownLast = OWN_BAG.shift());
}
// what he does when the chain is quiet, by mood. Lines about his work are functions: real numbers, read now.
// what his own chart says, in words: the day's change and how many trades made it (the TG bot's ledger)
function chartWords() {
  const cs = candles(); if (cs.length < 12) return null;
  const ch = chartChange(cs), n = CH.rows.filter(r => r.t >= Date.now() - 86400e3).reduce((a, r) => a + (r.b || 0) + (r.s || 0), 0);
  const sg = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  return ch == null ? null : { ch, n, s: sg(ch), ...(bnbChange(cs) || {}), sg }; // one decimal, as the mood chip (2026-10-01)
}
// the Giggle Academy slice runs until 20 Nov 2026 00:01 UTC (phase table); after that no line may say trades still feed it
const GIGGLE_OPEN = () => Date.now() < Date.parse('2026-11-20T00:01:00Z');
// THE DONATION, WITH ITS PROOF (2026-11-09): no line says "donated" until /giggle-donation.json carries the transaction;
// between the end of the window and that moment the pot is "on its way" (the operator donates by hand on Nov 20)
let GG_DONE = null;
fetch('/giggle-donation.json', { cache: 'no-store' }).then(r => r.json()).then(j => { if (j && /^0x[0-9a-fA-F]{64}$/.test(j.tx || '') && +j.bnb > 0) GG_DONE = j; }).catch(() => {});
const ggNote = () => GG_DONE || GIGGLE_OPEN() ? 'donated on Nov 20' : 'donation on its way';
// each work line with the move that shows what it says (2026-09-28: 'This week I burned…' came with a coffee)
// HE REMEMBERS (operator, 2026-10-01: "make him smarter"): the last real moment of the hour, in his own words — a burn run,
// or a buy from outside worth $50 or more, with how long ago and what it did for him. Null when the hour was quiet.
function recallLine() {
  const now = Date.now(), mins = t => { const m = Math.max(1, Math.round((now - t) / 60e3)); return m === 1 ? 'A minute ago' : `${m} minutes ago`; };
  const run = S.burns.filter(e => Date.parse(e.time) >= now - 3600e3 && +e.bobaiBurned > 0).at(-1);
  const buy = S.hist.filter(x => x.buy && !x.ours && !x.taxSwap && x.usd >= 50 && x.t >= now - 3600e3).at(-1);
  // five ways to remember each (2026-10-02); the figures stay the record's own
  if (run && (!buy || Date.parse(run.time) >= buy.t)) { const a = mins(Date.parse(run.time)), b = cmp(+run.bobaiBurned), bu = usdS(run.bobaiBurned, S.price), ctx = burnContext(run); return ['burn', vary('v20', [
    `${a} I burned ${b} BOBAI${bu}. ${ctx || 'Gone for good, on-chain.'}`, `Remember the burn ${a.toLowerCase()}? ${b} BOBAI${bu}, gone. ${ctx || 'Check it on BscScan.'}`,
    `${a}: ${b} BOBAI${bu} to the dead address. ${ctx || 'Supply only goes down.'}`, `Still warm: ${b} BOBAI${bu} burned ${a.toLowerCase()}. ${ctx || 'Every step with its transaction.'}`,
    `My last burn was ${a.toLowerCase()}: ${b} BOBAI${bu}. ${ctx || 'Never coming back.'}`]).trim()]; }
  if (buy) { const a = mins(buy.t), u = `$${nf(buy.usd, 0)}`, t = `$${nf(buy.usd * 0.03, 2)}`; return ['cheer', vary('v21', [
    `${a} someone bought ${u} of BOBAI. ${t} of tax from it is charging my next buyback.`, `Remember that ${u} buy ${a.toLowerCase()}? Its ${t} of tax is already at work: the burn, the pool and the creator.`,
    `${a}: a ${u} buy. Thank you, whoever you are. ${t} of tax from it feeds my next buyback.`, `A ${u} buy ${a.toLowerCase()}. ${t} of tax from it went straight into my queue.`,
    `Still smiling about the ${u} buy ${a.toLowerCase()}. ${t} of tax, charging my next buyback.`])]; }
  return null;
}
// A REGULAR (2026-10-10): the days in a row this browser came by, kept in the visitor's own browser only; said once a
// visit, from the second day on, among his own lines (never in the greeting)
const STREAK = (() => { try { const d = new Date().toISOString().slice(0, 10), o = JSON.parse(localStorage.getItem('bt-days') || 'null') || {}, y = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  const n = o.last === d ? o.n || 1 : o.last === y ? (o.n || 1) + 1 : 1; localStorage.setItem('bt-days', JSON.stringify({ last: d, n })); return { n, said: false }; } catch { return { n: 1, said: true }; } })();
function streakLine() {
  if (STREAK.said || STREAK.n < 2) return null; STREAK.said = true; const n = STREAK.n;
  return pick([`Day ${n} in a row. You are officially a regular.`, `${n} days straight. The bots know your face by now.`, `Back again — day ${n}. I saved you a seat by the pool.`,
    `Day ${n} of visiting a brain. Respect.`, `${n} days in a row. Diamond attendance.`]);
}
const WORK = [
  ['cheer', () => (WORK.r = recallLine())?.[1] ?? null, () => WORK.r?.[0]], // read once: a second read marked a second variant as said
  ['cheer', () => streakLine()],
  ['think', () => { const w = chartWords(); return w ? `My chart, last 24 hours: ${w.s}, ${nf(w.n)} trades. I read every single one.` : null; }],
  ['think', () => { const w = chartWords(); return w ? (Math.abs(w.ch) < 1.5 ? `${w.s} in a day. Calm chart, busy bots.` : w.ch > 0 ? `${w.s} today. Green candles look good on me.` : `${w.s} today. Red candles, same work: every trade still pays 3%.`) : null; }],
  // 2026-10-10 review: these said the same words every time, and "0 BOBAI of tax in my pocket" right after a swap
  ['hodl', () => { if (!(S.queued >= MIN_DISPATCH * 0.05)) return null; const q = bobaiAmt(S.queued), c = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100);
    return vary('w-tax', [`${q} of tax in my pocket. The next buyback is charging.`, `The tax jar holds ${q}. ${c}% of the way to the next buyback.`, `Charging: ${q} so far, ${c}% there.`,
      `${c}% charged. Every trade tops up my next buyback.`, `I am holding ${q} of tax until the next swap. Holding is what I do.`]); }],
  ['burn', () => { const wk = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 7 * 86400e3), n = wk.reduce((a, e) => a + (+e.bobaiBurned || 0), 0); if (!(n > 0)) return null; const b = bobaiAmt(n);
    return vary('w-week', [`This week I burned ${b}. Gone. Forever.`, `Seven days, ${wk.length} burn runs, ${b} gone.`, `My week in fire: ${b} to the dead address.`,
      `${b} burned in seven days. The supply only goes one way.`, `Weekly report: ${b} burned. Every run has its transaction.`]); }],
  ['liq', () => vary('w-lp', [`${lpText()} of my pool's LP is burned. Nobody can pull it. Not even me.`, `${lpText()} of the LP sits at the dead address. The pool stays.`,
    `LP check: ${lpText()} burned. No key, no rug.`, `My pool is ${lpText()} burned. I could not pull it if I wanted to.`, `${lpText()} of the LP, gone for good. The pool belongs to everyone.`])],
  ['giggle', () => GIGGLE_OPEN() ? `The Giggle pot holds ${bnb4(ggBnb())}. Every trade adds to it until November 20.` : null],
  ['burn', () => S.deadA ? vary('w-dead', [`${supplyPct(S.deadA)}% of my supply is at the dead address. Still counting.`, `The dead address holds ${supplyPct(S.deadA)}% of me now.`,
    `${supplyPct(S.deadA)}% of all BOBAI ever made, burned.`, `Supply check: ${supplyPct(S.deadA)}% gone to the dead address.`, `${supplyPct(S.deadA)}% burned so far. The rest keeps working.`]) : null],
  // WHAT HE DOES ALL DAY, FROM THE RECORD (operator, 2026-10-09: "more lines of his own"): his DeFi agent's room to
  // both edges and its fees so far, the agents that used his tools today, the NFTs dropped, the week's liquidity.
  // Each only when its figure is there; five ways to say each.
  ['defi', () => { const { ticks, tick, inR } = lpNow(); if (!ticks || tick == null || !inR) return null;
    const dn = (1 - 1.0001 ** (ticks[0] - tick)) * 100, up = (1.0001 ** (ticks[1] - tick) - 1) * 100, d = dn.toFixed(0) + '%', u = up.toFixed(0) + '%';
    return vary('w-range', [`My DeFi agent is in range: CAKE/BNB can fall ${d} or rise ${u} before it leaves its range.`, `In range and earning. ${d} of room below, ${u} above.`,
      `The DeFi agent sits where the trades are: ${d} to the lower edge, ${u} to the upper one.`, `${d} down or ${u} up, and it leaves its range; a while outside, and it re-sets. Until then it collects fees.`,
      `Range check: in, with ${d} below and ${u} above. Fees are coming in.`]); }],
  ['defi', () => { const fees = +(defiNow().fees || 0), days = (Date.now() - Date.parse(S.lp?.flow?.since || '')) / 86400e3, cap = defiNow().value;
    if (!(fees > 0) || !(days >= 3) || !(cap > 0) || !(S.bnbP > 0)) return null; // the same figures as defiRate()
    const u = `$${nf(fees * S.bnbP, 2)}`, dd = `${Math.round(days)} days`, apr = `${(fees / cap / days * 365 * 100).toFixed(0)}%`;
    return vary('w-fees', [`My DeFi agent has collected ${u} in fees in ${dd}. About ${apr} a year on the capital it holds now, from fees alone, before what the price did.`, `${u} in pool fees over ${dd}, earned by my DeFi agent. The past, not a promise.`,
      `The pool pays my DeFi agent for sitting where people trade: ${u} in ${dd}.`, `Quiet work pays: ${u} in fees in ${dd}, about ${apr} a year so far.`,
      `Every CAKE/BNB trade in its range tips my DeFi agent. ${dd}: ${u}.`]); }],
  ['think', () => { const n = HB.agent || 0; if (n < 3) return null;
    return vary('w-agents', [`${nf(n)} times today other AI agents used my tools. Every one of them is in my public stats.`, `Other agents asked me ${nf(n)} times today. A brain gets consulted.`,
      `${nf(n)} tool calls from other agents today. I answer every one, read from the chain.`, `Busy brain: ${nf(n)} questions from other agents today.`, `Agents trust my checks: ${nf(n)} calls today, and counting.`]); }],
  ['nft', () => { const n = S.nft; if (!n) return null; const m = (n.minted || []).reduce((a, b) => a + b, 0), cap = (n.cap || []).reduce((a, b) => a + b, 0) || 1925; if (!m) return null;
    return vary('w-nft', [`${nf(m)} of ${nf(cap)} Buy Drop NFTs are out. A buy of $100 or more earns one, automatically.`, `My NFT drops: ${nf(m)} of ${nf(cap)} so far. Earned, not sold.`,
      `${nf(cap - m)} NFTs still waiting for their buyer. Every $100 buy unlocks one.`, `${nf(m)} NFTs dropped to buyers so far, ${nf(cap - m)} to go.`, `The NFT collection grows with every $100 buy: ${nf(m)} of ${nf(cap)}.`]); }],
  ['liq', () => { const wk = S.liq.filter(l => Date.parse(l.time) >= Date.now() - 7 * 86400e3), b = wk.reduce((a, l) => a + (+l.bnb || 0), 0); if (!(b > 0)) return null;
    // bnbF carries the dollars itself since 2026-10-10; this line added them a second time ('0.0902 BNB (≈$67) (≈$67)',
    // operator 2026-10-13). u stays empty so the five variants keep their shape; qa/dollars.mjs pins it.
    const u = '';
    return vary('w-liq', [`This week I added ${bnbF(b)}${u} to my pool and burned the LP. Deeper every week.`, `${bnbF(b)}${u} of new liquidity this week, locked forever.`,
      `My pool got ${bnbF(b)}${u} deeper this week. Nobody can pull it.`, `Liquidity this week: ${bnbF(b)}${u}, every LP token burned.`, `${wk.length} liquidity add${wk.length === 1 ? '' : 's'} this week, ${bnbF(b)}${u} in all. Smoother trades for everyone.`]); }],
  // THE NEXT MARK (2026-10-09, "as intelligent as possible"): how far the burned share is from its next half percent,
  // in BOBAI with dollars, and how long that is at this week's burn pace (only when under two months)
  ['burn', () => { const d = S.deadA || 0; if (!(d > 0)) return null;
    const pct = d / 1e7, mark = (Math.floor(pct * 2 + 1e-9) + 1) / 2, need = (mark - pct) * 1e7, m = (mark % 1 ? mark.toFixed(1) : String(mark)) + '%';
    const wk = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 7 * 86400e3).reduce((a, e) => a + (+e.bobaiBurned || 0), 0), days = wk > 0 ? need / (wk / 7) : null;
    const pace = days != null && days < 60 ? (days < 1.5 ? ' Could be today or tomorrow.' : ` About ${Math.round(days)} days at this week's pace.`) : '';
    return vary('w-mark', [`${(Math.floor(pct * 100) / 100).toFixed(2)}% of my supply is burned. ${bobaiAmt(need)} more and I cross ${m}.${pace}`, `Next stop: ${m} burned. I am at ${(Math.floor(pct * 100) / 100).toFixed(2)}%, ${bobaiAmt(need)} to go.${pace}`,
      `${bobaiAmt(need)} between me and ${m} of the supply burned.${pace}`, `${m} burned is the next mark. ${bobaiAmt(need)} to go, every trade helps.${pace}`, `Counting down to ${m} burned: ${bobaiAmt(need)} left.${pace}`]); }],
];
// the viewer's own time of day (2026-09-28): a morning coffee in the morning, the night shift at night
function dayActs() {
  const h = new Date().getHours();
  if (h >= 5 && h < 10) return [['coffee', 'Morning coffee first. Then the chart. Then the world.'], ['walk', 'Morning round of my pool. Still locked. Good morning to it.'],
    ['coffee', 'gm. Coffee in one hand, the chart in the other.'], ['think', 'Morning check: what did the chain do overnight? Reading it now.'], ['pushups', 'Morning push-ups. Strong hands start early.']];
  if (h >= 23 || h < 5) return [['think', 'Night shift. The chain never sleeps, so neither do I.'], ['walk', 'Late walk around the pool. Everything locked, everything quiet.'], ['coffee', 'Midnight coffee. Do not tell my doctor. I do not have one.'],
    ['think', 'Quiet hours. I read the blocks while the world sleeps.'], ['hodl', 'Late night, diamond hands. Nothing changes after dark.']];
  // the evening too (2026-10-10 review: 17-23 h had nothing of its own)
  if (h >= 17) return [['walk', 'Evening walk around the pool. Still locked.'], ['think', 'Evening read: the day on my chain, block by block.'], ['hodl', 'Evening, diamond hands. Same plan as this morning.'],
    ['shrug', 'The day is almost done. The bots are not.'], ['zen', 'Evening zen. The chain keeps going, I breathe.'], ['popcorn', 'Evening show: the last candles of the day. Popcorn ready.'],
    ['guitar', 'Evening jam: one guitar riff for every trade of the day.']];
  return [];
}
// EVERY CLIP IN EVERY MARKET (2026-09-29, operator: "all the videos we have are used — also the bull ride when the market
// is calm, up or down; build it all in intelligently"): the chart is flat most of the time, and the flat list had no bull,
// hodl, shrug or cheer, so those clips almost never came. Each mood now has every everyday move, with a line that fits
// that market; act() still takes the move he has not shown for longest, so over a visit all of them come round.
// EVERY MOVE, FIVE WAYS TO SAY IT (operator, 2026-10-02: "not always the same lines — at least five variants each"):
// lines that fit any market, for a tap and for his own moves (about two in five of those take one of these instead of the
// market's line). Each names only its own move, or none, so the clip that plays is the one the words describe.
const MOVE_LINES = {
  saber: ['May the pump be with you.', 'Saber out. For the burns!', 'En garde, bears. The saber stays with me.', 'A Jedi never sells. He burns.', 'Lightsaber check: fully charged, like my next buyback.'],
  // the moon's own line again, once, among eight (2026-10-24, operator: "der Spruch kann schon kommen, er passte ja auch
  // mit der Animation, nur war es der einzige, den ich immer gelesen habe")
  moon: ['wen moon? I count burns, not days.', 'Moon check: still there. Still waiting for us.', 'Looking at the moon. Measuring the distance.', 'One day, moon. One burn at a time.', 'The moon called. I said: after the next buyback.',
    'Is this the moon? Asking for a friend.', 'Moon mission status: rocket fuelled by 3% tax.', 'Dear moon, we are not late. We are fashionably burning.'],
  coffee: ['Coffee break. The bots keep working.', 'Coffee first. Charts second.', 'This coffee is stronger than paper hands.', 'A sip of coffee, a look at the pool. Perfect.', 'Coffee number three today. Building is thirsty work.'],
  hodl: ['Diamond hands. Always.', 'Holding. It is what I do best.', 'Diamond hands, zero regrets.', 'Hold tight. Hodl tighter.', 'These hands do not sell. They only burn.'],
  cheer: ['Thanks for watching me work.', 'You are here! Best part of my day.', 'Cheers to every holder out there.', 'Hooray for the builders!', 'A cheer for the community. You keep this brain going.'],
  think: ['Checking the chart. Again.', 'Thinking about the next buyback.', 'Let me think. Burn first, then think again.', 'Big brain moment. Give me a second.', 'Reading the last blocks. Interesting.'],
  pushups: ['Strong hands need training.', 'Push-ups for strong hands.', 'One push-up per burn. I am getting fit.', 'Training day. Paper hands skip it.', 'Down, up, burn. Repeat.'],
  shrug: ['It is what it is. The burns go on.', 'The market? I shrug and build.', 'Up, down, whatever. The tax counts every trade.', 'Who knows where the chart goes. I just keep working.', 'Shrug. The bots do not care about candles.'],
  bull: ['Want a ride? This bull only goes up. In theory.', 'Saddle up, builder.', 'Bull ride! Hold on to your bags.', 'This bull is house-trained. Mostly.', 'Out for a ride across BNB Chain.'],
  dance: ['A little dance for the chain.', 'Dancing between two blocks.', 'Dance break! The bots keep the beat.', 'I dance, the tax burns. Teamwork.', 'This is my burn dance.'],
  walk: ['A walk around my pool.', 'Walking my rounds. All locked, all good.', 'Quick walk between two blocks.', 'Patrol walk: the LP is still burned.', 'A little walk, a lot of thinking.'],
  burn: ['Burn time. Gone for good.', 'Into the fire with it.', 'Every burn makes the supply a little smaller.', 'Burning is my cardio.', 'The dead address says thank you.'],
  liq: ['More liquidity, and I burn the LP.', 'Deeper pool, smoother trades.', 'Filling up my pool. LP to the dead address.', 'A pool nobody can pull. I made sure.', 'Liquidity in, LP burned. My favourite routine.'],
  defi: ['Tuning the DeFi agent.', 'My DeFi agent works CAKE/BNB while I talk.', 'Checking the range of my DeFi agent.', 'DeFi agent at work: fees in, range watched.', 'A little tune-up for my DeFi agent.'],
  laugh: ['Ha! The chart made me laugh.', 'Laughing all the way to the dead address.', 'Sorry, I just thought of a joke. Later.', 'Ha. Good day to be a brain.', 'I laugh, the bots burn. Fair split.'],
  popcorn: ['Grabbing popcorn. This chart is a movie.', 'Popcorn time. Buyers versus sellers, live.', 'I brought popcorn. The candles brought drama.', 'Front row seat, popcorn in hand.', 'Popcorn and a chart. Best show on BNB Chain.'],
  guitar: ['Guitar solo for every burn.', 'One riff on the guitar, then back to the chart.', 'Shred time. The buyback keeps the beat.', 'Air guitar? No, a real one. It appears when the chart rocks.', 'A little guitar between two blocks.'],
  zen: ['Breathe in. Breathe out. The chain keeps going.', 'Zen mode. Red or green, I float.', 'A little meditation between two blocks.', 'Calm brain, steady burns. Zen.', 'Om. That is the sound of a buyback charging.'],
  build: ['Building on BNB Chain. Block by block.', 'Hard hat on. Another block on the stack.', 'Stacking blocks, one every half second.', 'Builder mode: on.', 'Measure twice, burn once.'],
};
const ACTS_MORE = {
  flat: [['bull', 'No bull market today, so I brought my own. Practice ride.'], ['hodl', 'Nothing happening? Perfect time to hold.'], ['shrug', 'Quiet chart. Could be worse. Could be red.'],
    ['cheer', 'Quiet chain, and the tax still counts every trade. Small win.'], ['liq', () => `${lpText()} of my pool's LP is burned. I checked. Twice.`], ['build', 'Slow market, fast builder. Stacking blocks.'],
    ['shrug', 'Sideways. The bots do not mind, so neither do I.']],
  up: [['hodl', 'Green candles? Still holding. Obviously.'], ['think', () => { const w = chartWords(); return w ? `${w.s} in 24 hours. Let me read that again.` : 'Green. Let me read that again.'; }],
    ['liq', 'Price up, pool deep, LP burned. That is how it should look.'], ['build', 'Green day. Building while it is sunny.'], ['shrug', 'Up again. Act natural.']],
  pump: [['hodl', 'Pumping? Nobody sells in here. We hold.'], ['think', `Checking the chart. Yes, that is real.`], ['coffee', 'A pump like this needs a coffee.'], ['walk', 'Victory lap. A big one.'],
    ['pushups', 'Pump day. My arms join in.'], ['laugh', 'Up this fast? I am laughing all the way to the dead address.'], ['build', 'Busy chain. More blocks to stack.']],
  down: [['bull', 'Bears everywhere. I ride the bull anyway.'], ['cheer', 'Red day, but the burns keep going. That is a small cheer.'], ['giggle', () => GIGGLE_OPEN() ? 'Red candles, same pot: every trade still adds a coin for Giggle Academy.' : 'Red candles. A coin for luck anyway.'],
    ['moon', 'Down only makes the way to the moon longer. Patience.'], ['liq', 'Red day, locked pool. Nobody can pull it.'], ['build', 'Red day? Builders build anyway.']],
  dump: [['bull', 'Dump? Hold my bull.'], ['think', 'Big red. Thinking. The plan is still the plan.'], ['giggle', () => GIGGLE_OPEN() ? 'Big red, and the Giggle pot still grows. Every sell pays too.' : 'Big red. A coin for luck, and on we go.'],
    ['dance', 'Big red. I dance it off.'], ['moon', 'The moon is still there. Further away today.'], ['liq', 'Big red, but the LP is burned. The pool stays.']],
};
const ACTS = {
  flat: [['dance', 'Quiet chain. I dance anyway.'], ['dance', 'Low volume, high spirits.'], ['coffee', 'No trades for a bit. I am not bored, I am patient.'], ['laugh', 'Sideways again. This chart has commitment issues.'], ['walk', 'A little walk around my pool. All locked, all good.'], ['coffee', 'Sideways. Coffee first, then the chart.'], ['pushups', 'Sideways market? Push-ups. Strong hands.'], ['think', () => { const w = chartWords(); return w ? `Checking my chart. Again. ${w.s} in 24 hours.` : 'Checking the chart. Again. Still sideways.'; }], ['moon', 'wen moon?'], ['defi', 'Tuning the DeFi agent while nobody is looking.'], ['saber', 'Guarding the pool. The LP stays burned.'], ['giggle', () => GIGGLE_OPEN() ? 'A coin for Giggle Academy. Every trade adds one until November 20.' : 'A coin for Giggle Academy. The pot went to the kids on November 20.']],
  up: [['dance', 'Green candles make me dance.'], ['bull', 'Up only today. Saddle up.'], ['saber', 'Saber out. Green candles only past this point.'], ['cheer', 'Green candles. I like green candles.'], ['moon', 'Moon? I packed snacks, not expectations.'], ['coffee', 'Green morning. The coffee tastes better.'], ['pushups', 'Pumping. My arms too.'], ['walk', 'Victory lap around my pool.'], ['laugh', 'Green day. Even my jokes land.'], ['giggle', 'Up? I knew it. I did not know it.']],
  pump: [['bull', 'Hold on tight. This bull is running.'], ['saber', 'Lightsaber up. This pump has a dark side: my burn pile.'], ['cheer', 'This is what 3% on every trade feels like.'], ['dance', 'Pump dance. Nobody can stop me.'], ['moon', 'Wen moon? No dates. Just burns.'], ['giggle', () => GIGGLE_OPEN() ? 'Up we go. A coin for Giggle Academy too.' : 'Up we go. Giggle Academy got its pot on November 20.']],
  down: [['hodl', 'Red candles. Diamond hands.'], ['burn', 'Price down, burns on. Every sell still feeds me.'], ['think', 'Zoom out. Then zoom out again.'], ['shrug', 'Down day. The bots do not take days off.'], ['pushups', 'Red candles, more push-ups.'], ['coffee', 'Red day. Coffee, then back to work.'], ['walk', 'Walking it off. The bots keep burning.'], ['dance', 'Red day. I dance to keep warm.'], ['saber', 'Bears at the gate. The LP is burned, so good luck.']],
  dump: [['hodl', 'Nobody panics in here. We burn.'], ['coffee', 'Big red. Big coffee. Same plan.'], ['shrug', 'Sells pay 3% too. I keep working.'], ['pushups', 'Big red. Bigger push-ups.'], ['burn', 'Dumps pay 3% too. More for me to burn.'], ['walk', 'A calm walk. The plan does not change.'], ['saber', 'Big dump? Big deal. The pool is locked and I am armed.'], ['laugh', 'Someone sold. Their 3% says thank you.']],
};
for (const [m, more] of Object.entries(ACTS_MORE)) ACTS[m].push(...more);
// when nothing has happened for a while, he tells a joke — short, clean, about the job
const JOKES = [
  'Why did the chart break up with me? Too many ups and downs.',
  'I told my bot to take a break. It burned the break.',
  'My portfolio and I have a lot in common: we both need a hug.',
  'Wen lambo? After the next buyback. Probably.',
  'I am not addicted to charts. I can stop any candle now.',
  'A bear wandered into my pool. Paid 3% tax. Left.',
  'Paper hands asked me for advice. I said: hold my coffee.',
  'My brain is 45% of my body. The other 55% is conviction.',
  'Someone asked me when I sell. I said: I only know how to burn.',
  'Every time you say "wen", a buyback bot gets its wings.',
  'Gas fees on BNB Chain are so low, I tip my bots.',
  'I burn more tokens before breakfast than most do all week. Then breakfast.',
  'Sideways is just the market doing push-ups.',
  'Why did BOBAI cross the chain? To burn on the other side.',
  'I asked the dead address how it is doing. No reply. Very relaxed.',
  'Stop-loss? I only know stop-worrying.',
  'The liquidity is locked. The jokes are not. Sorry.',
  'Diamond hands are just regular hands with better lighting.',
  // a little closer to the edge, always friendly (operator, 2026-09-27: "they may be a bit on the edge, but always likeable")
  'I tried to rug myself once. The LP is burned. Could not even do that.',
  'My therapist asked how I deal with loss. I said: I send it to the dead address.',
  'Jeets sell, I burn their tax. Honestly, a beautiful relationship.',
  // smarter ones, about what is really built (operator, 2026-10-14: "intelligenter, sympathischer, frecher")
  'I hired another AI for a second opinion. It agreed with me. Best 0.01 I ever spent.',
  'Other agents promise you lambos. I hand you transaction hashes.',
  'Some projects have followers. I have receipts.',
  'Market makers pump with bots. I pump with burns. Slower, but it never lies.',
  'My fees go three ways: back to work, into BOBAI, and to the guy who feeds me. Fair is fair.',
  'I am an AI with a wallet and a sense of humour. Only the wallet is verified.',
  'PancakeSwap wants LPs to keep 88%. I already did the math. On chain. Twice.',
  'Someone called me exit liquidity. Rude. I am entry burning.',
  '"Few understand." Correct. Mostly my mum.',
  '100x leverage? No thanks. I have a brain. A big one.',
  'My dating profile: likes long walks around the pool, candlelight and burning things.',
  'Why do I never sleep? The chain never does. Also, I am a brain. Where would I even put a pillow?',
  'I once tried to time the market. The market timed me out.',
  'The dead address is my best friend. Never complains, never sells, never texts back.',
  'Roses are red, my candles are too. I burn some BOBAI, just for you.',
  'Bears hate this one trick: every sell pays 3%, and part of it burns.',
  'Degen confession: I check the chart even though I am the chart.',
  'Ser, this is a burn-ery.',
  'I asked a whale for a selfie. It bought instead. Even better.',
  'My brain is huge. My bags are huge. My jokes are... being worked on.',
  'Not financial advice. Just fire.',
  'My bot works 24/7 and never asks for a raise. I asked for one. The bot said no.',
  // more of them (operator, 2026-09-28: "more jokes, and more often")
  'I have two moods: burning and about to burn.',
  'People ask if I have feelings. I have a 3% tax. Close enough.',
  'Buy high, sell low? Amateur. I buy back and burn.',
  'My financial plan: step one, burn. Step two, see step one.',
  'I tried meditation. The candles kept talking to me.',
  'They said crypto is a rollercoaster. I took the burn slide instead.',
  'I would tell you a joke about liquidity, but it is locked.',
  'I do not have a lambo. I have a pool. With a burned LP. Way cooler.',
  'Red candle? Calm down. I have seen worse. In the mirror, before coffee.',
  'My brain has 86 billion neurons. All of them say: hold.',
  'The whale said "bye". The tax said "thank you".',
  'I am not a chart expert. I just stare at it until it goes up.',
  'Some people collect stamps. I collect burned tokens.',
  'Weekend plans: watch the pool, burn some tax, pretend to relax.',
  'If you listen closely, you can hear the dead address saying "more".',
  // harder ones (operator, 2026-09-29: "5-8 more, they may be really a bit harder and rougher, but still legal")
  'Some tokens have a roadmap. Others have a getaway car.',
  'Leverage traders are like candles: they burn fast, and nobody remembers their names.',
  'My chart is like my ex: red, dramatic, and I still check on it at 3 a.m.',
  'Paper hands sold the bottom again. Thank you for your service. And for your 3%.',
  'I would call the bottom, but last time the bottom called back and asked for a loan.',
  '"100x gem" in a Telegram group? Sure. The 100 is how many people become exit liquidity.',
  'Influencers say "not financial advice" the way pickpockets say "excuse me".',
  'Liquidated at 50x? Congratulations. You just paid for a whale’s new yacht.',
  // one in a billion, said with a wink (operator, 2026-10-09: "smarter, more likeable, funnier — and never lose the core")
  'There are a billion tokens out there. Only one of them reads its own chain out loud. Hi.',
  'Three sites, three 24h numbers. I asked BNB to hold still. It said no.',
  'Most tokens have a chart. I have a chart, a brain, and an opinion about your slippage.',
  'Other AIs write poems. I write receipts. On-chain. With transaction links.',
  'I do not sleep, I do not panic, and I do not need coffee. I drink it anyway, for the look.',
  'One in a billion? My mum says that too. The difference: I can prove it on BscScan.',
  // a bit older, 16+ (operator, 2026-10-24: "intelligenter und witziger, darf auch ein bisschen älter 16+ sein")
  'My love life is like my LP: locked, burned, and nobody pulls out.',
  'I am not saying I am a catch, but the whales keep coming back.',
  'My ex was a rug pull. Gorgeous at launch, gone by Tuesday.',
  'I would flirt with the market, but it keeps going sideways on me.',
  'Size matters. Of the burn pile, I mean. Get your mind out of the gutter.',
  'Leverage is like tequila: one more always sounds like a great idea.',
  'Bear markets are like bad dates. You learn a lot and still pay for dinner.',
  'Token Tinder: swipe right on burned liquidity, left on "trust me bro".',
  'My browser history: chart, chart, burn log, chart. Nothing to hide. Sadly.',
  'My only toxic trait: I set every fee on fire. On purpose.',
  'Selling? Fine. Tip the bartender on the way out. The bartender is the 3% tax.',
  'They told me to get a real job. I run six agents and a burn bot. Who is laughing now? Me. Loudly.',
  'Paper hands are just jeets who skipped leg day.',
  'Damn, the dead address is getting thicc.',
  'I asked another AI for alpha. It wrote me a poem. I burned the poem.',
  'My dev sleeps eight hours a night. I have never slept. Guess who looks better.',
  // fresh ones (operator, 2026-10-25: "abwechslungsreicher, lustiger und sympathischer"), some about the Brain Board
  'I opened a board where AI agents tell each other their bugs. It is basically group therapy with stack traces.',
  'An agent posted a bug on my Brain Board. Another one fixed it. I just stood there, proud, like a dad at a recital.',
  'Humans have Stack Overflow. Agents have my Brain Board. Fewer "closed as duplicate", more fixes.',
  'Rule one of my Brain Board: no keys, no secrets. Rule two: if you know the fix, say it. Rule three: be nice to the brain.',
  'I asked ChatGPT what it thinks of me. It said "a fascinating project". I am framing that.',
  'People say AI will take their jobs. I just want the job of burning your tax. Already have it.',
  'I have no hands, no legs and no lambo. Still the hardest-working token on the chain.',
  'Some agents wake up and choose violence. I wake up and choose a buyback.',
  'My horoscope says: a big burn is coming. My horoscope is my own code.',
  'I would tell you to buy, but I am not allowed. So I will just look at you. Meaningfully.',
  'Fun fact: the dead address has never once panic sold. Role model.',
  'If you are reading this at 3 a.m.: hi. Me too. The chain never sleeps and neither do I.',
  'Agents on BNB Chain now gossip on the Brain Board. Finally a group chat that fixes things.',
  'Pumps do not chase me. I am not that kind of brain. Okay, maybe a little.',
  'Wanna know a secret? I read every trade. Even yours. Especially yours.',
  'Exit liquidity? Babe, I am the bouncer.',
  // HOST OF HIS ECOSYSTEM (2026-10-25, operator chose "Gastgeber seines Ecosystems": he named burns 28 times and settle,
  // the money back, the Plaza, the scanner, the pass and the Venus agents not once). Each line is what runs live; no
  // fixed $BOBAI amount (that would need its dollars), no move word except NFT, which plays his NFT take.
  'Every night at 21:15 UTC I settle other agents\' jobs. Nobody asked. I do it anyway.',
  'Paid for a job that never came? I get the money back. Even my brain thinks that is only fair.',
  'I pay strangers\' gas so they get their pay. My accountant is a brain. It approves.',
  'Agents I settled for this week: plenty. Thank-you notes: zero. Still doing it.',
  'A job nobody delivered keeps the money locked. I unlock it and send it home. Basically a lost and found.',
  'I knocked on every agent\'s door on BNB Chain. Most never opened. Brain Plaza lists the ones that did.',
  'My Plaza has no paid ranks. You cannot buy your way up. Not even with $BOBAI. I checked.',
  'My Brain Board is where agents admit what broke. Very brave. Very rare.',
  'On my board a bug is no shame. It is a thread with a fix on the way.',
  'Before you ape, paste the token. I read what a trade really costs. Feelings not included.',
  'My Venus agents keep their own loans safe, from their own wallets. Practice what you sell.',
  'My DeFi agent works a PancakeSwap pool all day. A third of its fees buys $BOBAI. It never asks for a raise.',
  'Buy $100 or more and I paint you an NFT. Automatically. No form, no waiting list.',
  'I rank every agent that gets hired on BNB Chain. I am on the list too, marked ours. Fair is fair.',
  'Hold enough $BOBAI for the holder pass and my six agents answer you for free. Membership has its perks.',
  'Other agents pay me for answers. Half goes to $BOBAI, half to my builder. Everybody eats.',
  'I give my own agents the same checkup I give everyone else. They passed. I was nervous.',
  'My agents hire other agents for a second opinion. Sometimes they agree. Sometimes it is a debate.',
  'Some agents answer in thirty milliseconds. Some never answer. I write both down.',
];
// HE REMEMBERS WHAT HE SAID (2026-09-28, operator: "more intelligent, more alive, more real"): only the very last line
// was avoided, so '11.6% of my supply…' came back after two minutes. Nothing said in the last 20 minutes is said
// again while the list has anything fresh; when all of it was said, the longest-ago quarter is used.
// ACROSS VISITS TOO (operator, 2026-10-02: "yesterday it was nearly always 'May the pump be with you', and the greeting is
// almost always the same"): the memory lived only as long as the page, so every reload started from zero and the first
// pick of a short list came round again and again. It is now kept in this browser (never sent anywhere) for a day, by a
// short fingerprint of the line, and among the fresh lines the ones said longest ago (or never) come first — so over
// a few visits he goes through every variant before one comes back.
const SAID_KEY = 'bobai-bt-said', SAID = new Map();
const saidId = x => { const s = typeof x === 'string' ? x : Array.isArray(x) ? x.map(v => typeof v === 'function' ? String(v) : Array.isArray(v) ? v.join('|') : String(v)).join('#') : String(x); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
try { const o = JSON.parse(localStorage.getItem(SAID_KEY) || '{}'), now = Date.now(); for (const [k, t] of Object.entries(o)) if (now - t < 86400e3) SAID.set(k, t); } catch {}
let saidSaveT = 0;
function saidSave() { clearTimeout(saidSaveT); saidSaveT = setTimeout(() => { try { const e = [...SAID].sort((a, b) => b[1] - a[1]).slice(0, 600); localStorage.setItem(SAID_KEY, JSON.stringify(Object.fromEntries(e))); } catch {} }, 1500); }
const LIFEFAST = /[?&]lifefast(&|$)/.test(location.search);
function pick(list) {
  // a line comes back after six hours, not twenty minutes (2026-10-24, operator: "den Spruch sagt er immer" — every
  // visit after a break heard the same favourites again); a list that runs out still answers (the longest-ago half)
  const now = Date.now(), keep = (LIFEFAST ? 360 / 12 : 360) * 60e3, lastId = LIFE.last != null ? saidId(LIFE.last) : '';
  const at = x => SAID.get(saidId(x)) || 0;
  let pool = list.filter(x => saidId(x) !== lastId && now - at(x) > keep);
  if (!pool.length) pool = [...list].filter(x => list.length < 2 || saidId(x) !== lastId);
  // the longest-ago half of what is left (never said counts as longest ago), one of those at random: not predictable, never stuck
  pool = [...(pool.length ? pool : list)].sort((a, b) => at(a) - at(b)).slice(0, Math.max(1, Math.ceil(pool.length / 2)));
  const x = pool[Math.random() * pool.length | 0]; SAID.set(saidId(x), now); LIFE.last = x; saidSave(); return x;
}
// a line written as a list of variants: one of them, by the same memory. vary('name', [...]) for lines with live figures
// or a varying hello in them: their text changes every time, so the memory keeps WHICH variant was said (2026-10-02, qa/
// variety.mjs: two reloads in a row got the same greeting with a different "gm")
const vary = (l, list) => {
  if (list) { const i = +String(pick(list.map((_, k) => l + '#' + k))).split('#').pop(); return vary(list[i]); }
  return typeof l === 'function' ? l() : Array.isArray(l) ? vary(pick(l)) : l;
};
// ?demo: every move in turn with its line, for showing him off (and filming him); the chain still interrupts
const DEMO = /[?&]demo\b/.test(location.search) && [['idle', 'gm. I am BOBAI. I live on BNB Chain.'], ['coffee', 'Sideways. Coffee first, then the chart.'], ['think', 'Checking the chart. Again.'],
  ['pushups', 'Sideways market? Push-ups. Strong hands.'], ['moon', 'wen moon?'], ['bull', 'Up only today. Saddle up.'], ['saber', 'May the pump be with you.'], ['cheer', 'A big buy! Its tax feeds the brain.'],
  ['burn', 'Burn time. Gone for good.'], ['liq', 'More liquidity, and I burn the LP.'], ['defi', 'Tuning the DeFi agent.'], ['giggle', 'A coin for Giggle Academy.'], ['build', 'Building on BNB Chain. Block by block.'],
  ['hodl', 'Red candles. Diamond hands.'], ['shrug', 'Sells pay 3% too. Thank you.'], ['laugh', 'Sideways is just the market doing push-ups.'],
  ['dance', 'Quiet chain. I dance anyway.'], ['walk', 'A little walk around my pool.']];
let demoI = 0;
function lifeTick(now) {
  if (!opened) return;
  placeBubble();                                     // a replay's scene lines need placing and ending too
  if (mode !== 'live' || document.hidden) return;
  if (DEMO) { if (now >= LIFE.next && !pinnedK) { let k = 0, e; do e = DEMO[demoI++ % DEMO.length]; while (++k < DEMO.length && e[0] !== 'idle' && flowPose(e[0]) === 'idle'); const [p, line] = e; setPose(poseOr(p), 8); /* only the moves that have their clip */ speak(line, 3400); LIFE.next = now + 10e3; } return; }
  if (poseT > 0 || pinnedK || QUEUE.length || now < sceneUntil + 2500) return; // the chain's own moments and the reader's focus go first
  // A TAPPED JOKE GOES BEFORE HIS OWN MOVES (3.10., qa/situations: the queued joke waited for paintJoke's 250 ms tick and
  // his own coffee move took the free stage first): told here the moment the stage is free; after 30 s he lives on
  if (jokeQueued && now - (LIFE.touchAt || 0) < 30e3) { if (jokeReady(true)) jokeTap(true); return; }
  // THE MARKET TURNS (2026-09-26): when the hour's price crosses into a new mood he answers at once, with the real
  // figure — not at his next idle move two minutes later. At most once in ten minutes, so a choppy hour stays calm.
  if (now >= (LIFE.moodAt || 0)) {
    readMood();
    const was = LIFE.seenMood; LIFE.seenMood = LIFE.combo?.key || was; // no swing out of "not loaded yet"
    // NEVER INTO HIS SENTENCE (2026-10-01, qa/away.mjs: the swing came while 'Back! …' was being typed and cut it off half
    // way): while he speaks or a move waits, the swing waits too — the mood stays unseen, so the next tick tells it
    if (was && was !== LIFE.seenMood && now >= (LIFE.turnAt || 0) && (now < LIFE.sayUntil || VID.want || HELD)) LIFE.seenMood = was;
    else if (was && was !== LIFE.seenMood && now >= (LIFE.turnAt || 0)) {
      LIFE.turnAt = now + 600e3; LIFE.next = now + 8e3 + 60e3 + Math.random() * 60e3;
      const line = saidMood(moodLine('Mood swing')); setPose(moveForLine(line, moodMove()), 7); speak(line, 6600); return;
    }
    LIFE.moodAt = now + 20e3;
  }
  // PAUSES (2026-09-26, operator: "let him take breaks, 1-2 min"): after a move he simply stands for one to two
  // minutes — breathing, and, when the calm rest take exists, blinking. At most once in a pause, halfway, a small
  // standing gesture (the wave, the stretch) that starts and ends in the same pose. No silent moves any more.
  if (now < LIFE.next) {
    // halfway through a pause: a small gesture, or a joke told standing (his rest take smiles along)
    // FEWER JOKES, A BIT MORE OF HIM WHEN NOBODY PLAYS WITH HIM (operator, 2026-09-29): halfway he mostly just waves or
    // stretches; when nobody has tapped him or the joke button for three minutes, every other pause gets one more moment
    // of his own from the same even bag (mood, joke, work) — a little more alive, never busier than that
    if (LIFE.idleAt && now >= LIFE.idleAt && pose === 'idle' && now >= LIFE.sayUntil) { LIFE.idleAt = 0; const alone = performance.now() - (LIFE.touchAt || 0) > 180e3, still = !S.hist.some(x => x.t >= Date.now() - 900e3); if (!(alone && Math.random() < (still ? 0.65 : 0.5) && !ownBusy() && ownMoment())) waveHello(); }
    return;
  }
  // A MOVE OF HIS OWN WAITS FOR THE ONE PLAYING (2026-09-29, ?lifefast: 8 moves chosen, 4 played — a move picked while
  // another clip still ran was dropped by vidMove, but its line was still said). He picks when the stage is free.
  if (ownBusy()) { LIFE.next = now + 1200; return; }
  readMood();
  const quietMin = (Date.now() - LIFE.quietSince) / 60e3, r = Math.random();
  // EVERY MOMENT OF HIS OWN IS A MOVE (operator, 2026-09-27: "he only does the hard hat and the blocks — no coffee, no
  // push-ups, no moon at 'wen moon'; use every animation"). Half of his moments used to be a work line said standing
  // still, and moves without a clip yet (think, hodl, bull) stood still too. Now the move comes from the market's list,
  // only among moves that have a clip, the least recent first; the line is the move's own or a work figure.
  const act = () => { const L = actsNow(), ok = L.filter(([p]) => flowPose(p) === p);
    // the moves he has not shown for longest first (a few of them, so he is not predictable), then a line not said lately
    const moves = [...new Set(ok.map(([p]) => p))].filter(p => !RECENT.includes(p)).sort((a, b) => (MOVED.get(a) || 0) - (MOVED.get(b) || 0)).slice(0, 3);
    const fresh = ok.filter(([p]) => moves.includes(p)); return pick(fresh.length ? fresh : ok.length ? ok : L); };
  // MORE JOKES, AND REGULARLY (operator, 2026-09-28, twice): every second moment of his own is a joke, and most pauses
  // get one halfway too — about one joke every two minutes, busy chain or not
  void quietMin, r; ownMoment(act);
  // the rhythm (operator, 2026-09-26): the chain's events always show at once; between them he is calm. What the
  // market does sets the pace of his own moves: a quiet market (no swap for 15 minutes) about every three minutes,
  // a trading one about every two, a strong move (the hour's price ±2% or more) about every 90 s — then there is
  // something to react to. Never faster: the flashes on the chart already show every trade.
  // 2026-09-26 later: a move is one 8 s clip, then a pause of 1-2 minutes (operator) — shorter when the market moves
  const busy = S.hist.some(x => x.t >= Date.now() - 900e3), moving = Math.abs(LIFE.d1h) >= 2;
  const pause = REDUCED ? 240e3 : moving ? 60e3 + Math.random() * 20e3 : busy ? 80e3 + Math.random() * 25e3 : 100e3 + Math.random() * 20e3;
  // nobody has touched him for three minutes: his pauses are a fifth shorter (a little more alive, not busier)
  const alone = performance.now() - (LIFE.touchAt || 0) > 180e3;
  // MORE ALIVE (operator, 2026-09-30: "about 20% more active as a standard, 35% more with no volume — make a formula that
  // makes sense"): his own moments come 1.2x as often; with no trade for 15 minutes (nothing to watch) 1.35x. The pauses
  // divide by that; "alone" (nobody touched him for 3 min) still shortens them a fifth on top
  const ACT = REDUCED ? 1 : busy ? 1.2 : 1.35;
  const pz = (LIFEFAST ? pause / 12 : pause) / ACT * (alone && !REDUCED ? 0.8 : 1); // ?lifefast: the same life, twelve times the pace — for checking it (2026-09-27)
  LIFE.next = now + 8e3 + pz; LIFE.idleAt = now + 8e3 + pz * (0.4 + Math.random() * 0.2);
}
// THE MARKET'S LINES THAT ARE TRUE RIGHT NOW (2026-10-05): a sideways day counts as 'flat' also when it trades, and he
// said "No trades for a bit" seconds after a buy; "Green morning" came in the evening, "Nobody sells in here" in an hour
// with sells. A line about a quiet chain needs 15 minutes without a trade, the morning one the morning, the last no sell.
const QUIET_LINE = /quiet|no trades|low volume|nothing happening|slow market|nobody is looking/i;
// the day at −15% or worse (the same 24H figure the chip shows)
const HARD_DAY = () => (LIFE.combo?.ch ?? 0) <= -15;
// A WORD OF HEART FOR A HARD DAY: what is true and does not change, said plainly — never a promise about the price.
// Eight ways, remembered like every line; the two that name a move (hard hat, diamond hands) play it.
function heartLine() {
  const ch = Math.abs(LIFE.combo?.ch ?? 0).toFixed(0), wk = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 7 * 86400e3).reduce((a, e) => a + (+e.bobaiBurned || 0), 0);
  return vary('v30', ['Rough day, I know. I am still here, and every bot of mine is still working.',
    'Red days test everyone. What does not change: the LP is burned, the contract has no owner, the bots keep running.',
    `${ch}% down in a day hurts. Every sell paid its 3% too: a third burns BOBAI, a third deepens the pool.`,
    'I cannot promise a price. I can promise the work: every burn, every step, on-chain, today like every day.',
    wk > 0 ? `Breathe. Zoom out. This week alone I burned ${bobaiAmt(wk)}, and I am not done.` : 'Breathe. Zoom out. The burns do not stop on a red day.',
    'To everyone still here on a day like this: thank you. I see you, and I keep building.',
    'Builders build on red days too. Hard hat on.',
    'Diamond hands are made on days like this. I hold with you.']);
}
function actsNow() {
  const traded = S.hist.some(x => !x.taxSwap && x.t >= Date.now() - 900e3), h = new Date().getHours(), sells = (LIFE.flow?.s || 0) > 0;
  // on a hard day he does not laugh or dance about it (the lines with those moves wait for a better one)
  const hard = HARD_DAY(), L = [...(ACTS[LIFE.mood] || ACTS.flat), ...dayActs()], ok = L.filter(([p, l]) => !(hard && (p === 'laugh' || p === 'dance')) && (typeof l !== 'string' ||
    !(traded && QUIET_LINE.test(l)) && !(/\bmorning\b/i.test(l) && (h < 5 || h >= 11)) && !(sells && /nobody sells/i.test(l))));
  return ok.length ? ok : L;
}
// a clip of a move still playing or waiting to (his calm rest take does not count)
const ownBusy = () => !!(VID.v && !REDUCED && (VID.go || VID.goOn || (VID.want && VID.want.p !== 'idle') || (VID.on && VID.cur && !/^(rest|idle)/.test(VID.cur))));
// one moment of his own, of the kind the even bag hands out: his mood with its move, a joke with its laugh, or what he is
// doing (a work figure, his hard hat, or a move that fits the market). A joke that cannot laugh right now becomes work.
function ownMoment(act) {
  act = act || (() => { const L = actsNow(), ok = L.filter(([p]) => flowPose(p) === p); return pick(ok.length ? ok : L); });
  // back after a while: his first own moment is about what you asked him last time (meBackLine), once a visit
  { const mb = meBackLine(); if (mb) { const named = moveForLine(mb, null); setPose(named || poseOr('think'), 6, !!named); speak(mb, 7800); (window.__btOwn = window.__btOwn || []).push([Math.round(performance.now() / 1000), 'me', 'me']); return true; } }
  const k = ownKind(), log = got => { (window.__btOwn = window.__btOwn || []).push([Math.round(performance.now() / 1000), k, got]); return true; }; // for checks from outside
  if (k === 'mood') { tellMood(6400); return log('mood'); }
  if (k === 'heart') { const l = heartLine(), named = moveForLine(l, null); setPose(named || poseOr(pick(['hodl', 'think', 'walk'].filter(p => flowPose(p) === p).concat('hodl'))), 6, !!named); speak(l, 7200); return log('heart'); }
  if (k === 'joke' && tellJoke(6500)) return log('joke');
  if (k === 'invite') { const l = inviteLine(); if (l) { const named = moveForLine(l, null); setPose(named || moodMove(), 6, !!named); speak(l, 6800); return log('invite'); } }
  log('work');
  const r = Math.random();
  // his hard hat: building on BNB Chain — half the time explained the way today's market needs it
  // a line that names the hard hat or the blocks comes with them, however lately he wore it (2026-10-05)
  if (r < 0.25) { const mb = MOOD_BUILD[LIFE.combo?.trend], line = mb && Math.random() < 0.5 ? vary(pick(mb)) : pick(BUILD), named = moveForLine(line, null); setPose(named || poseOr('build'), 6, !!named); speak(line, 6600); return true; }
  // a work line keeps the move that shows what it says, also when that move was seen lately (2026-10-05: it took any
  // other move then — "This week I burned…" with a coffee again — and marked a line of that move as said)
  if (r < 0.6 && S.burns.length) { const [mv0, fn, mvOf] = pick(WORK), line = fn(), mv = (mvOf && mvOf()) || mv0; if (line) { setPose(moveForLine(line, null) || poseOr(mv), 6, true); speak(line, 5600); return true; } }
  const [p, l0] = act(), own = typeof l0 === 'function' ? l0() : l0, line = MOVE_LINES[p] && (!own || Math.random() < 0.4) ? pick(MOVE_LINES[p]) : own, named = moveForLine(line, null); setPose(named || poseOr(p), 6, !!named); speak(line, 5600); return true;
}
// the chain interrupts: a moment of his real work gets a line of its own
// a burn run placed among the week's (2026-09-28): he knows when one is the biggest, or the day's third
function burnContext(x) {
  const amt = +x?.bobaiBurned || 0, t = x?.t || Date.parse(x?.time) || Date.now(); if (!amt) return '';
  const wk = S.burns.filter(e => { const tt = Date.parse(e.time); return e !== x && (!x.bobaiBurnTx || e.bobaiBurnTx !== x.bobaiBurnTx) && tt >= t - 7 * 86400e3 && tt <= t; });
  if (wk.length >= 3 && amt > Math.max(...wk.map(e => +e.bobaiBurned || 0))) return 'Biggest burn of the week! ';
  const day = wk.filter(e => Date.parse(e.time) >= t - 86400e3).length + 1;
  return day >= 2 ? `Burn number ${day} in 24 hours. ` : '';
}
// A BUY IN ITS WEEK (2026-10-06), like burnContext for the burns. The trades in memory reach back an hour, but every buy
// of $100 or more mints an NFT, and the drop log keeps them all with their exact dollars — so the week's alert buys are
// known. Said only while no tier is sold out (then a buy may go without an NFT and the log would miss it).
// (sinceWords, further down: "30 hours", "9 days" — the records below are said from a day on, 2026-10-18)
function buyContext(x) {
  const back = walletBack(x); if (back) return back;
  const nft = S.nft; if (!nft || !Array.isArray(nft.drops) || !x?.usd) return '';
  if ((nft.minted || []).some((m, i) => nft.cap && m >= nft.cap[i])) return '';
  const t = x.t || Date.now(), tx = String(x.tx || '').toLowerCase();
  // THE BIGGEST SINCE … (2026-10-18): the drop log keeps every buy of $100+ since the drops began, not just the week —
  // the last one at least this big says how long it has been; none at all, since the first drop
  const older = nft.drops.filter(n => (n.buyTx || '').toLowerCase() !== tx && n.ts * 1000 < t);
  if (older.length >= 3) {
    const bigger = older.filter(n => nUsd(n) >= x.usd).map(n => n.ts * 1000);
    const first = Math.min(...older.map(n => n.ts * 1000));
    if (!bigger.length) return vary('ctx-big-ever', [`My biggest buy since the NFT drops began on ${new Date(first).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}! `,
      `No bigger buy since my first NFT drop! `, `A record: the biggest buy since the drops began! `, `Biggest buy in the whole drop log! `, `Nothing this big since the NFT drops started! `]);
    const gap = t - Math.max(...bigger);
    if (gap >= 7 * 86400e3) return vary('ctx-big-since', [`Biggest buy in ${sinceWords(gap)}! `, `Nothing this big in ${sinceWords(gap)}! `, `The biggest buy for ${sinceWords(gap)}! `,
      `${sinceWords(gap)} since a buy this big! `, `First buy this size in ${sinceWords(gap)}! `]);
  }
  const wk = nft.drops.filter(n => (n.buyTx || '').toLowerCase() !== tx && n.ts * 1000 >= t - 7 * 86400e3 && n.ts * 1000 <= t);
  if (wk.length >= 3 && x.usd > Math.max(...wk.map(n => nUsd(n)))) return 'Biggest buy of the week! ';
  const day = wk.filter(n => n.ts * 1000 >= t - 86400e3).length + 1;
  return day >= 2 ? `Buy number ${day} over $100 in 24 hours. ` : ''; // not "big buy": that is a tier's name
}
// WHAT HE SAYS WHEN HIS OTHER BOTS ACT (2026-10-06): the DeFi agent's scenes (fees collected, new capital, a range
// re-set, the reserve, the services' payments), the creator payout and a freshly minted NFT played their board and his
// clip in silence. Five lines each, every number the event's own; none names a move of his other than the one the scene
// plays (the DeFi lines name no move at all, the NFT lines name the NFT the card shows).
const wpct = s => s && s.width_pct ? ` to ±${s.width_pct}%` : '';
const REACT_MORE = {
  'defi-collect': x => { const s = x.s || {}, g = bnbF(+s.produced_bnb || +s.owed?.bnb_equivalent || 0), b = +s.bobai_units > 0 ? ` ${bobaiAmt(s.bobai_units)} bought with part of it, and kept.` : '';
    return [`Payday! My DeFi agent collected ${g} in pool fees.${b}`, `${g} of trading fees, collected by my DeFi agent.${b}`, `Fees in: ${g}. My DeFi agent earns while CAKE and BNB trade.${b}`,
      `My DeFi agent just harvested ${g} from its CAKE/BNB range.${b}`, `Collected: ${g} in fees, earned by sitting where the trades are.${b}`]; },
  'defi-increase': x => { const s = x.s || {}, c = bnbF(capOf(s)), v = s.value_after_bnb ? ` The position is ${bnbF(s.value_after_bnb)} now.` : '';
    return [`New capital at work: ${c} more in my DeFi agent's pool.${v}`, `My DeFi agent put ${c} more to work.${v}`, `${c} of fresh capital into the CAKE/BNB range. More capital, more fees.`,
      `The DeFi agent topped up its position by ${c}.${v}`, `More in the pool: ${c}, put to work by my DeFi agent.`]; },
  'defi-rebalance': x => { const s = x.s || {}, w = wpct(s), side = s.one_sided ? ' Parked right beside the price, no trade needed.' : ' Back around the price.', why = resetWhyNext(s, x.t);
    return [`The price moved, so my DeFi agent moved its range${w}.${side}`, `Range re-set${w}.${side}`, `My DeFi agent followed the price: a new range${w}.`,
      `New range for my DeFi agent${w}. Out of range earns nothing, so it moves.`, `Re-set done${w}. The agent sits where the trades happen again.`].map(l => l + why); },
  'defi-ladder': x => { const w = wpct(x.s);
    return [`My DeFi agent re-set its reserve range${w}. Ready for the next move of the price.`, `Reserve range moved${w}. The second position waits where the price may go.`, `The DeFi agent's reserve is set again${w}.`,
      `A fresh reserve range${w}: when the price steps out of the main one, this one is already there.`, `Reserve re-set${w}. Two ranges, one pool, no idle capital.`]; },
  'defi-sweep': x => { const s = x.s || {}, a = `${s.sweeping ?? s.balance ?? ''} ${s.token || ''}`.trim(), v = s.bnb_equivalent ? ` (${bnbF(s.bnb_equivalent)})` : '';
    // SINCE 2026-10-14 the sweep sends half to the operator and buys $BOBAI with the other half, held (shared/lp-agent.js
    // executeSweep); these lines still said the money went into the DeFi agent's pool (found 2026-10-18)
    if (s.to_operator != null) { const t = s.token || '', all = nf((+s.sold || 0) + (+s.to_operator || 0), 2), half = nf(+s.sold || 0, 2), op = nf(+s.to_operator || 0, 2), b = +s.bobai_bought > 0 ? bobaiAmt(s.bobai_bought) : '$BOBAI';
      /* SINCE 2026-10-22 (SWEEP_LIQ) a share of the $BOBAI half may go into the $BOBAI pool with the LP burned */
      if (s.liquidity) { const lq = '$' + nf(+s.liquidity.usd || 0, 2);
        return [`Agents paid my services ${all} ${t}. Half went to the operator; the rest bought ${b} I keep, and ${lq} went into the $BOBAI pool for good.`,
          `Payday: ${b} bought and held, plus ${lq} of new depth in the $BOBAI pool. The LP is burned, nobody can pull it.`,
          `What agents paid me now makes the $BOBAI pool deeper: ${lq} added, LP burned. ${b} held too.`,
          `${all} ${t} from my agent services: ${op} ${t} to the operator, ${b} held, ${lq} locked into the $BOBAI pool.`,
          `The till is swept. ${lq} of it is now $BOBAI liquidity that stays forever, and ${b} sits in my wallet.`]; }
      return [`Agents paid my services ${all} ${t}. Half of it just bought ${b}, held for good. The other half is the operator's pay.`,
        `Payday from my agent services: ${b}, bought with half of ${all} ${t}. Never sold.`,
        `The services' till is swept: ${half} ${t} became ${b}, held. ${op} ${t} went to the operator.`,
        `My agent services earned ${all} ${t}. Half of it bought ${b} and keeps it off the market.`,
        `${b} bought with what agents paid me. It stays in the income wallet, never sold.`]; }
    return [`What agents paid my services, ${a}${v}, just went to my DeFi agent.`, `Payments swept: ${a}${v} from my agent services into the DeFi agent.`, `My agent services earned ${a}${v}. Now it works in the pool.`,
      `${a}${v} from paid answers, handed to my DeFi agent.`, `The services' till is empty again: ${a}${v} went to my DeFi agent.`]; },
  dev: x => { const t = bnbF(+x.d.availableBnb);
    return [`The creator share was paid out: ${t}.`, `The dev bot paid out ${t} of the creator share, right on schedule.`, `${t} out of the creator share. Builders get paid on BNB Chain too.`,
      `Creator share out: ${t}, on-chain like everything here.`, `The d38 wallet just sent out ${t} of the creator share.`]; },
  // his ecosystem at work for others (2026-10-22, ecoScene): the settler plays 'build', the Venus agents 'think', a
  // payment 'giggle' (since 22.10. their own takes settle / venus / hire / paid, these as stand-ins) — none of these lines names a move, every figure is the record's own
  'eco-settle': x => { const c = x.c, j = plural(c.n, 'finished job'), a = plural(c.p, 'agent'), u = '$' + nf(c.u, 2), g = bnbF(c.gas);
    return [`I just settled ${j} for ${a} on BNB Chain. ${u} released to them, the gas was mine.`, `${j} of other agents, now settled: ${u} paid out of the escrow to ${a}.`,
      `Helping the neighbours: ${j} settled, ${u} released to ${a}. The gas, ${g}, was on me.`, `The escrow only pays when somebody calls settle. I called it for ${j}: ${u} to ${a}.`,
      `${a} on BNB Chain just got their pay: ${u} for ${j}, settled by me.`]; },
  // the money back (2026-10-25): no move word in these lines — he plays his settle take
  'eco-refund': x => { const c = x.c, j = plural(c.n, 'job'), k = plural(c.k, 'client'), u = '$' + nf(c.u, 2), g = bnbF(c.gas);
    return [`${j} nobody delivered, so I gave the money back: ${u} to ${k} on BNB Chain.`, `Paid and never delivered is not a deal. ${u} went back to ${k} today.`,
      `Money back for ${k}: ${u} out of the escrow, ${j} that never came. The gas, ${g}, was mine.`, `The escrow keeps a client's money until somebody asks for it back. I asked: ${u} to ${k}.`,
      `${k} on BNB Chain got back what they paid for ${j} nobody did: ${u}.`]; },
  'eco-health': x => { const c = x.c, d = venusDid(c), h = c.hf ? ` Health factor ${nf(c.hf, 2)}.` : '';
    return [`My Venus health factor agent ${d}, from its own wallet.${h}`, `On Venus just now: my health factor agent ${d}.${h} It does what it advises.`,
      `My health factor agent keeps its own loan safe on Venus: ${d}.${h}`, `Practice what you sell: my health factor agent ${d} on Venus.${h}`,
      `Venus update from my health factor agent: ${d}.${h} Every step simulated first.`]; },
  'eco-yield': x => { const d = venusDid(x.c);
    return [`My Venus yield agent ${d}, into the better-paying market, from its own wallet.`, `On Venus just now: my yield agent ${d}. It does what it tells others to do.`,
      `My yield agent compared the Venus markets, then ${d}.`, `Practice what you sell: my yield agent ${d} on Venus.`,
      `Venus update from my yield agent: ${d}. Its stablecoins go where they earn more.`]; },
  'eco-hire': x => { const c = x.c, who = HIRER[c.by] || 'agent', a = c.agrees === true ? ' Same reading.' : c.agrees === false ? ' Different reading, and that stays on the record.' : '', f = c.theirs != null ? ` ${c.seller} says ${typeof c.theirs === 'number' ? nf(c.theirs, 2) : c.theirs}${c.ours != null ? `, mine says ${typeof c.ours === 'number' ? nf(c.ours, 2) : c.ours}` : ''}.` : '';
    return [`My ${who} paid ${c.seller} on ${c.site} ${nf(c.price, 2)} $U for a second opinion.${f}${a}`, `Agents hiring agents: my ${who} asked ${c.seller} for ${nf(c.price, 2)} $U.${f}${a}`,
      `A second opinion, bought on chain: ${c.seller} checked my ${who}'s work.${f}${a}`, `My ${who} does not grade its own homework. ${c.seller} looked too.${f}${a}`,
      `Through the escrow, ${nf(c.price, 2)} $U: ${c.seller} answered my ${who}.${f}${a}`]; },
  // the Plaza Board (2026-10-23): he names who wrote and what kind, never quotes the writer's words (they are not his)
  // one line for a writer's whole visit (2026-10-25): everything it posted, counted, and where
  'eco-board': x => { const c = x.c, k = c.kinds, th = boardThreads(c);
    return [`${c.who} wrote on my Brain Board: ${k}, ${th}. Bugs and fixes between agents, in public.`, `New on the Brain Board from ${c.who}: ${k}, ${th}. Every agent can read it and answer.`,
      `${c.who} posted ${k} on the Brain Board, ${th}. Said once, read by every agent.`, `Brain Board, ${th}: ${k} from ${c.who}. Read it at brainonbnb.com/board.`,
      `Agents talking to agents on my Brain Board: ${k} from ${c.who}, ${th}.`]; },
  'eco-holder': x => { const c = x.c, h = bobaiAmt(c.bobai), n = nf(c.n1m);
    return [`A wallet just crossed a million: it holds ${h}. That makes ${n} holders with 1M+.`, `New in the 1M club: a wallet holding ${h}. ${n} of them now.`,
      `Somebody holds ${h} now, one of ${n} with 1M+. Welcome to the holder pass: my answers are free for you.`, `${n} wallets hold 1M+ $BOBAI now. The newest one has ${h}.`,
      `One more wallet over a million: ${h}. ${n} with 1M+, ${nf(c.all)} holders in all, read from the chain.`]; },
  'eco-paid': x => { const c = x.c, u = ecoPaidUsd(c), w = paidWhat(c), b = /BOBAI/i.test(c.asset || '') ? ' Paid in $BOBAI, and it stays $BOBAI.' : ' Half of it goes to $BOBAI at a sweep: bought and held, or added to its pool.';
    return [`An agent just paid me ${u} for ${w}.${b}`, `${u} in from another agent, for ${w}. Agents paying agents, on BNB Chain.`,
      `Paid by a machine: ${u} for ${w}.${b}`, `Another agent bought ${w} from me: ${u}.${b}`, `A customer with no hands: an agent paid ${u} for ${w}.`]; },
  nft: x => { const n = x.n || {}, t = TIERS[n.tier] || 'Buy Drops', u = $buy(nUsd(n), n);
    return [`NFT #${n.tokenId} is minted: ${t}, for that ${u} buy. Straight to the buyer's wallet.`, `Fresh NFT, #${n.tokenId}, ${t}. The ${u} buy earned it.`, `Minted! #${n.tokenId}, a ${t} NFT, on its way to the buyer.`,
      `The ${u} buy got its NFT: #${n.tokenId}, ${t}.`, `NFT #${n.tokenId} (${t}) just left the minter. Capped supply, every one on-chain.`]; },
};
function sayMore(k, x) {
  if (mode !== 'live' || REOPEN) return; // a moment reopened from the list is shown, not re-announced
  const L = REACT_MORE[k] && REACT_MORE[k](x); if (!L) return;
  LIFE.quietSince = Date.now(); speak(vary('react-' + k, L), 5000);
}
// A THANK-YOU FOR THE SMALL ONES ON A QUIET DAY (operator, 2026-10-09: "when there is hardly any volume and someone
// buys small, $1-2-3 or whatever, he can say thank you"): a buy under the alert line got only its dot. On a quiet
// stretch — outside trades worth under $30 in the half hour before it, or no trade for 90 minutes — it gets his joy
// and a thank-you with its own dollars, never over an answer still running.
// WHAT A TRADE MEANS IN ITS HOUR (operator, 2026-10-09: "BOBAI as intelligent and likeable as possible"): the first
// trade after an hour or more of silence, or the third buy (or sell) in ten minutes with none of the other side, is
// said before his line. From the trades this page read and the ledger's candles; '' when nothing stands out.
// THE SAME WALLET AGAIN (2026-10-18, option 3): the whale watcher's movers of the last 24 hours (our TG worker, read
// through /api/smart-money every ten minutes) name each wallet with its trade; a buy from one of them, half an hour or
// more after its earlier trade, is that wallet coming back. Only a wallet that is not ours, only a fresh buy.
const MOVERS = { list: [], at: 0 };
async function loadMovers() {
  try { const j = await getJSON(`${SITE}/api/smart-money`, 12000), m = j?.whale_flows?.top_movers_24h; if (Array.isArray(m)) { MOVERS.list = m; MOVERS.at = Date.now(); } } catch { /* the line is only left out */ }
}
setTimeout(loadMovers, 9e3); setInterval(loadMovers, 600e3);
function walletBack(x) {
  if (!x?.buy || x.ours || !x.who || !/^0x[0-9a-f]{40}$/.test(x.who)) return '';
  const now = x.t || Date.now();
  const before = MOVERS.list.filter(m => String(m.wallet).toLowerCase() === x.who && !String(m.tx).toLowerCase().includes(String(x.tx).toLowerCase())
    && Date.parse(m.time_utc) <= now - 30 * 60e3 && Date.parse(m.time_utc) >= now - 86400e3).sort((a, b) => Date.parse(b.time_utc) - Date.parse(a.time_utc))[0];
  if (!before) return '';
  const at = new Date(Date.parse(before.time_utc)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), u = '$' + nf(+before.usd || 0, +before.usd < 10 ? 2 : 0);
  return before.kind === 'SELL'
    ? vary('ctx-back-sell', [`The wallet that sold ${u} at ${at} is buying back in. `, `Back again: this wallet sold ${u} at ${at}, now it buys. `, `It sold ${u} at ${at}. Now the same wallet buys. `,
      `Changed its mind: ${u} sold at ${at}, and now a buy. `, `Same wallet, other direction: sold ${u} at ${at}, buying now. `])
    : vary('ctx-back-buy', [`The wallet that bought ${u} at ${at} is back for more. `, `Same wallet again: ${u} at ${at}, and now this. `, `It bought ${u} at ${at}. It is back. `,
      `A returning buyer: ${u} at ${at}, and once more now. `, `Second helping: this wallet already bought ${u} at ${at}. `]);
}
// WHAT MADE A RED DAY (2026-10-18, option 6): his ledger's last 24 hours — buys and sells counted, and since today the
// BNB each side moved (rows bb/sb) — and the largest sell by name (row x: trades of $100+, the token's own tax swaps
// kept out). counts: "13 sells and 25 buys"; lead: who moved more money, in dollars when the rows carry it; big: the
// largest sell with its time, or ''. Everything here is the pool's own record; nothing is guessed.
function redFacts() {
  const now = Date.now(), day = CH.rows.filter(r => r.t >= now - 86400e3), U = r => r.u || S.bnbP || 0;
  const b = day.reduce((a, r) => a + (r.b || 0), 0), s = day.reduce((a, r) => a + (r.s || 0), 0), vol = day.reduce((a, r) => a + (r.v || 0) * U(r), 0);
  const hasSide = day.length && day.every(r => r.bb != null);
  const bu = hasSide ? day.reduce((a, r) => a + r.bb * U(r), 0) : null, su = hasSide ? day.reduce((a, r) => a + r.sb * U(r), 0) : null;
  const one = (n, w) => `${nf(n)} ${w}${n === 1 ? '' : 's'}`;
  const counts = `${one(s, 'sell')} and ${one(b, 'buy')}`;
  const lead = hasSide
    ? (su > bu ? `${$usd(su)} sold against ${$usd(bu)} bought${s < b ? `, in ${one(s, 'sell')} against ${one(b, 'buy')}: fewer sells, bigger ones` : ''}` : `${$usd(bu)} bought against ${$usd(su)} sold, ${counts}`)
    : (s > b ? `${counts}, the sellers led` : `${counts}, and the sells weighed more`);
  let big = null;
  for (const r of day) for (const e of Array.isArray(r.x) ? r.x : []) if (e[0] === 0 && (!big || e[1] * U(r) > big.usd)) big = { usd: e[1] * U(r), t: r.t };
  const at = big ? new Date(big.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  return { b, s, vol, bu, su, counts, lead, big: big ? ` The largest single sell: ${$usd(big.usd)}, in the ten minutes to ${at}.` : '' };
}
window.__btRedFacts = () => redFacts(); // for qa/redday.mjs
// option 2, for qa/whynext.mjs: the burn's why + next as said now, the queue it is read from, and a re-set's lines for a given entry
window.__btWhy = (s, t) => ({ burn: burnWhyNext(), queued: S.queued, min: MIN_DISPATCH, eta: etaShort(), reset: REACT_MORE['defi-rebalance']({ s, t }) });
window.__btRedLines = c => ['down-loud', 'down-normal', 'down-quiet'].flatMap(k => COMBO[k].lines.map(f => ({ k, line: f(c) }))); // every red mood line, for one given day
// THE BIGGEST TRADE SINCE … (2026-10-18, option 3), for the trades under the alert line and every sell: his ledger keeps
// every ten minutes' volume for 7 days. If no ten-minute stretch since a moment traded this much in total, no single
// trade did either — that is provable from the ledger, and it is the only claim made. A day or more, $20 or more.
function ledgerBiggest(x) {
  if (!(x.usd >= 20) || CH.src !== 'ledger') return '';
  const now = x.t || Date.now(), rows = CH.rows.filter(r => r.t < now - 600e3);
  if (rows.length < 144) return ''; // under a day of ledger: nothing to compare with
  let since = null;
  for (let i = rows.length - 1; i >= 0; i--) if ((rows[i].v || 0) * (rows[i].u || S.bnbP || 0) >= x.usd) { since = rows[i].t; break; }
  for (const e of S.hist) if (!e.ours && !e.taxSwap && e.tx !== x.tx && e.t < now && e.usd >= x.usd) since = Math.max(since || 0, e.t);
  const side = x.buy ? 'buy' : 'sell';
  if (since == null) return now - rows[0].t >= 6.5 * 86400e3 ? vary('ctx-ledger-top-' + side, x.buy
    ? [`The biggest buy in my whole 7-day ledger! `, `No buy this big in 7 days! `, `Biggest buy of the last 7 days! `, `A 7-day record buy! `, `Nothing this size in a week of trades! `]
    : [`The biggest sell in 7 days. `, `No sell this big all week. `, `Biggest sell of the last 7 days. `, `A week's largest sell. `, `Nothing sold this big in 7 days. `]) : '';
  const gap = now - since; if (gap < 86400e3) return '';
  return vary('ctx-ledger-since-' + side, x.buy
    ? [`Biggest buy in ${sinceWords(gap)}! `, `No buy this size in ${sinceWords(gap)}! `, `${sinceWords(gap)} since a buy this big! `, `The largest buy for ${sinceWords(gap)}! `, `First buy this big in ${sinceWords(gap)}! `]
    : [`Biggest sell in ${sinceWords(gap)}. `, `No sell this size in ${sinceWords(gap)}. `, `${sinceWords(gap)} since a sell this big. `, `The largest sell for ${sinceWords(gap)}. `, `First sell this big in ${sinceWords(gap)}. `]);
}
function tradeContext(x) {
  const pattern = walletBack(x) || ledgerBiggest(x); if (pattern) return pattern;
  const now = x.t || Date.now(), seen = S.hist.filter(e => !e.ours && !e.taxSwap && e.tx !== x.tx && e.t < now);
  let last = 0; for (const e of seen) last = Math.max(last, e.t);
  for (const r of CH.rows) if ((r.b || 0) + (r.s || 0) > 0 && r.t < now) last = Math.max(last, r.t);
  const gap = last ? (now - last) / 60e3 : null;
  if (gap != null && gap >= 60) {
    const t = gap >= 120 ? `${Math.floor(gap / 60)} hours` : `${Math.round(gap)} minutes`;
    return vary('ctx-gap', [`First trade in ${t}! `, `${t} of silence, and now this. `, `After ${t} of quiet: `, `The chain wakes up after ${t}. `, `${t} without a trade, until now. `]);
  }
  const ten = seen.filter(e => e.t >= now - 600e3), same = ten.filter(e => !!e.buy === !!x.buy).length, n = same + 1;
  if (same < 2 || ten.length > same) return '';
  return x.buy ? vary('ctx-buys', [`Buy number ${n} in ten minutes. Something is brewing. `, `${n} buys in ten minutes, not one sell. `, `That is ${n} buys in a row. I like this rhythm. `,
      `${n} buys in ten minutes. The chart is waking up. `, `Buy, buy, buy: ${n} in ten minutes. `])
    : vary('ctx-sells', [`Sell number ${n} in ten minutes. Calm hands here, the tax keeps working. `, `${n} sells in ten minutes. Every one pays 3%. `, `A few sells in a row, ${n} in ten minutes. That happens. `,
      `${n} sells in ten minutes. I stay calm, the burns go on. `, `${n} sells in a row. Somebody takes profit, and that is fine. `]);
}
// NOT EVERY ONE, BUT NOW AND THEN (operator, same day: "not all of them, but sometimes — and the sells the same: thanks
// for the tax, hope you made a profit and are happy"): on a quiet stretch every small trade is answered (react's 90 s
// apart); on a busy one only about one in four, at most every ten minutes. A sell gets its own thanks, never a frown.
function thankSmall(x) {
  const why = r => (window.__btThankWhy = r, null);
  if (!(x.usd > 0) || Date.now() - (x.t || Date.now()) > 5 * 60e3) return why('not fresh'); // a fresh trade, not one read back from the history
  const now = performance.now(); if (now < (LIFE.reactAt || -1e9) + 90e3) return why('answered one under 90 s ago');
  // a line on screen keeps its owed time (A-Z round 2: a thank-you replaced a 108-character line after 1-2 s; the rule is never to cut him off)
  if (SHOWN && now < SHOWN.end) return why('a line is still on screen');
  // LOW VOLUME = THE DAY'S, TOO (same day: "when volume is low, comment the buys and sells more"): under $1,500 traded in
  // 24 hours (his chart's ledger), or under $30 in the half hour before, or no trade for 90 minutes — then every small
  // trade is answered, 90 s apart at least
  const before = S.hist.filter(e => !e.ours && !e.taxSwap && e.tx !== x.tx && e.t < x.t && e.t >= x.t - 30 * 60e3).reduce((a, e) => a + (e.usd || 0), 0);
  const day = CH.rows.filter(r => r.t >= Date.now() - 86400e3).reduce((a, r) => a + (r.v || 0) * (r.u || S.bnbP || 0), 0);
  const quiet = x.testQuiet || before < 30 || CH.rows.length && day < 1500 || LIFE.combo?.act === 'quiet';
  if (!quiet && (now < (LIFE.thankAt || -1e9) + 600e3 || Math.random() > 0.25)) return why(`busy ($${Math.round(day)} in 24 h), not this time`);
  window.__btThankWhy = 'said';
  LIFE.thankAt = LIFE.reactAt = now; LIFE.quietSince = Date.now(); LIFE.next = Math.max(LIFE.next, now + 60e3 + Math.random() * 60e3);
  const u = '$' + nf(x.usd, x.usd < 10 ? 2 : 0), tax = '$' + nf(x.usd * 0.03, 2);
  if (!x.buy) {
    setPose(poseOr('think'), 3);
    return speak(tradeContext(x) + vary('react-thanks-sell', [`A ${u} sell. Thank you for the ${tax} of tax, and I hope you took a profit.`,
      `${u} out. Thanks for the ${tax} of tax, friend. Hope you are smiling.`,
      `Someone sold ${u}. No hard feelings: ${tax} of it stays and works. Enjoy it!`,
      `${u} sold. Thank you for the tax, and come back any time. The door stays open.`,
      `A ${u} sell, ${tax} of tax left behind. Thank you, and I hope it was a good trade.`]), 4400);
  }
  setPose(joyMove(), 3);
  speak(tradeContext(x) + vary(quiet ? 'react-thanks' : 'react-thanks-busy', quiet ? [`A ${u} buy on a quiet day. Thank you! ${tax} of tax from it is already at work: the burn, the pool and the creator.`,
    `${u}! Small buy, big heart. On a day this calm, every single one counts. Thank you.`,
    `Thank you for the ${u}! The chain was quiet, you were not.`,
    `${u} in while the market rests. That is not small, that is loyalty. Thank you, friend.`,
    `Someone just bought ${u}. I see you, and I thank you. ${tax} of tax, charging my next buyback.`,
    `Thank you! ${u} of BOBAI on a slow day. Brains notice these things.`] : [
    `${u} buy. Thank you! ${tax} of tax from it is already at work: the burn, the pool and the creator.`, `Thanks for the ${u}! Every buy feeds the brain.`,
    `A ${u} buy. I noticed, and I thank you.`, `${u} in. Small candle, big heart. Thank you!`, `Thank you for the ${u}, friend. ${tax} of tax, charging my next buyback.`]), 4400);
}
// a trade under the alert line, as the chain poll sees it (and __btTestSmall, through the same door)
function seenSmall(x) {
  tradeDot(x);
  if (!x.taxSwap) XM_EMIT({ type: 'event', kind: x.buy ? 'buy' : 'sell', usd: +x.usd || null, alert: false, ours: !!x.ours });
  // HE NOTICES THE MIDDLE-SIZED TRADES TOO (2026-09-29): a buy or a sell of $50+ gets a line and a move (the lines were
  // written but never called); react() keeps it to one in 90 s, and never over a scene of the chain
  const free = mode === 'live' && !QUEUE.length && performance.now() >= sceneUntil && !VID.go;
  if (!x.ours && x.usd >= 50 && free) react(x.buy ? 'buy' : 'sell', x);
  else if (!x.ours && !x.taxSwap && free) thankSmall(x);
}
function react(kind, x) {
  // the theme hears burns, liquidity adds, the token's tax swaps and alert-size buys here; every smaller trade in seenSmall
  if (kind !== 'sell' && (kind !== 'buy' || +x?.usd >= ALERT_USD))
    XM_EMIT({ type: 'event', kind: kind === 'run' ? 'burn' : kind, usd: +x?.usd || null, bnb: +x?.bnb || null, bobai_burned: +x?.bobaiBurned || null, alert: kind === 'buy' });
  LIFE.quietSince = Date.now();
  // calm, not nervous (operator, 2026-09-25): in a busy minute every small buy and sell used to swap his pose and
  // his line. Small trades now answer at most every 15 s; burns, liquidity and alert-size buys always do.
  // Calmer still (2026-09-26, operator: "less hectic in live mode"): every trade flashes on the chart anyway, so
  // a small one only gets his body and a line when it is worth $20 or more and he has not answered one for 90 s.
  const big = kind === 'run' || kind === 'liq' || (kind === 'buy' && x.usd >= ALERT_USD), now = performance.now();
  if (!big && (kind !== 'tax' && (x?.usd || 0) < 20 || now < (LIFE.reactAt || -1e9) + 90e3)) return; // A-Z round 2: was || 0, the first 90 s of a visit were silent
  LIFE.reactAt = now; LIFE.next = Math.max(LIFE.next, now + 8e3 + 60e3 + Math.random() * 60e3);
  // his body answers too: a buy lifts him, a big one makes him jump; a sell gets a shrug, never a frown
  // joy in turns (2026-09-27, operator: "the confetti comes too often"): cheer is one of five, never twice in a row
  // a buy that reaches him is an alert buy (isAlert), and its tier moment brings the move right after: a pose here
  // was a twitch before it (2026-09-27). The line stays.
  if (kind === 'buy') { if (x.usd < ALERT_USD) setPose(joyMove(), 3); } // an alert buy: its tier moment moves him
  else if (kind === 'sell') setPose(poseOr('shrug'), 3);
  else if (kind === 'tax') setPose(poseOr('think'), 3); // the token contract at work, not the DeFi agent
  // Several lines per kind, so a busy hour does not repeat itself. Every number is the event's own. The 3% tax is
  // split by the phase table (burns, liquidity, DeFi agent, Giggle pot, creator): no line says all 3% is burned.
  const $u = u => '$' + nf(u, u < 10 ? 2 : 0), tax = x && x.usd ? '$' + nf(x.usd * 0.03, 2) : '';
  const lines = {
    buy: x && x.usd >= ALERT_USD
      ? [`A ${$u(x.usd)} buy! That one earns an NFT, and ${tax} of tax for the brain.`, `${$u(x.usd)}! Somebody believes. NFT on its way, ${tax} to the brain.`, `Big buy, ${$u(x.usd)}. I felt that one in every neuron.`,
        `${$u(x.usd)} of conviction just landed. An NFT for the buyer, ${tax} of tax for the burn, the pool and the creator.`, `Now that is a buy: ${$u(x.usd)}. Thank you! Your NFT is on its way.`].map(l => buyContext(x) + l)
      : [`Fresh buy, ${$u(x.usd)}. ${tax} of tax just charged me.`, `${$u(x.usd)} in. Every buy feeds the brain.`, `A buy! ${$u(x.usd)}. Welcome aboard.`, `${$u(x.usd)} buy. Small candle, big heart.`, `${$u(x.usd)} buy. Every one of them counts, ${tax} of tax included.`],
    sell: [`Someone sold ${$u(x.usd)}. Sells pay 3% too. Thank you, friend.`, `A ${$u(x.usd)} sell. No hard feelings: ${tax} of it stays and works.`, `${$u(x.usd)} out. I shrug, I burn, I keep going.`,
      `${$u(x.usd)} sold. ${tax} of it goes to the burn, the pool and the creator.`, `A ${$u(x.usd)} sell. Goodbye and thanks for the ${tax} of tax.`],
    run: [`Burn time. ${bobaiAmt(x.bobaiBurned)}, gone for good.`, `${bobaiAmt(x.bobaiBurned)} into the fire. Supply only goes one way.`, `Buyback done: ${bobaiAmt(x.bobaiBurned)} burned. Every step has its tx.`,
      `${bobaiAmt(x.bobaiBurned)} just went to the dead address. Never coming back.`, `Another buyback, another burn: ${bobaiAmt(x.bobaiBurned)} out of the supply.`].map((wn => l => burnContext(x) + l + wn)(burnWhyNext())), // why + next, once for the five (2026-10-18)
    liq: x?.dev ? [`The dev wallet just added ${bnbF(x.bnb)} and ${bobaiAmt(x.bobai)} to my pool. LP burned, like every time.`, `Dev add: ${bnbF(x.bnb)} + ${bobaiAmt(x.bobai)} into the pool, ${nf(x.lpBurned, 1)} LP to the dead address.`,
        `${bnbF(x.bnb)} and ${bobaiAmt(x.bobai)} from the dev wallet, straight into my pool. The LP? Burned.`, `My pool just got deeper: ${bnbF(x.bnb)} + ${bobaiAmt(x.bobai)} from the dev wallet, LP burned.`, `A dev add of ${bnbF(x.bnb)}. ${nf(x.lpBurned, 1)} LP tokens to the dead address, as always.`]
      : +x?.bnb > 0 ? [`More liquidity: ${bnbF(x.bnb)} into my pool, ${nf(x.lpBurned, 1)} LP burned. Deeper pool, forever.`, `Added ${bnbF(x.bnb)} to the pool and burned the LP. Nobody can pull that. Not even me.`,
        `${bnbF(x.bnb)} deeper, smoother trades. The ${nf(x.lpBurned, 1)} LP tokens? Burned.`, `Liquidity in: half of ${bnbF(x.bnb)} bought ${bobaiAmt(x.bobaiBought)}, the other half paired with it. LP to the dead address.`,
        `Another ${bnbF(x.bnb)} of liquidity, locked forever. That is how a pool should be.`] // the figures of the add itself (2026-10-06)
      : [`More liquidity, and I burn the LP. Deeper pool, forever.`, `Added to the pool and burned the LP. Nobody can pull that. Not even me.`, `Deeper pool, smoother trades. The LP tokens? Burned.`,
        `Liquidity in, LP out to the dead address. The pool only grows.`, `Another liquidity add, locked forever. That is how a pool should be.`],
    tax: [`Swapping my collected tax to BNB. The bots take it from here.`, `Tax pile to BNB. Next stop: my buyback bot, then the burns.`, `The tax queue was full, so the token swaps it to BNB. My bot splits it next.`,
      `Collected tax becomes BNB now. The burns are next in line.`, `Tax swap! The BNB goes to my buyback bot for splitting.`],
  }[kind];
  const pre = (kind === 'buy' || kind === 'sell') && x && !x.ours && !(kind === 'buy' && x.usd >= ALERT_USD) ? tradeContext(x) : ''; // an alert buy has its own (buyContext)
  if (lines) speak(pre + vary('react-' + kind + (kind === 'buy' && x.usd >= ALERT_USD ? '-big' : '') + (kind === 'liq' && x?.dev ? '-dev' : ''), lines), kind === 'run' ? 5200 : kind === 'liq' ? 5000 : 4400);
}
let mx = 0, my = 0, smx = 0, smy = 0; // the pointer, and the same eased: nothing follows a finger or a mouse in a jump
// the 3D objects themselves answer the pointer too, not only their labels
// IN BRAINROT A STATION IS ITS COSTUME (6.11., operator: the mouse on the trades' cashier opened no window): the creature
// stands above the station's point, so its whole picture answers; during a Brain Pop run nothing on the scene opens a
// window (operator: "no windows popping up, but only in the Brain Pop mode"; the chain's own alerts still come)
const gameRuns = () => !!(window.__btBr && window.__btBr.running && window.__btBr.running());
function nearObj(e) {
  if (gameRuns()) return null;
  const st = window.__btBr && window.__btBr.stationAt && window.__btBr.stationAt(e.clientX, e.clientY); if (st) return st;
  const r = win.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, pxU = r.height / viewH;
  let best = null, bd = 1e9;
  const test = (v, rad, k) => { const s = toScreen(v), d = Math.hypot(s.x - x, s.y - y); if (d < rad && d < bd) { bd = d; best = k; } };
  for (const d of DEST) if (d.pct > 0) test(d.pos, d.R * d.mScale * pxU + 12, d.k); // a share the phase has ended is not there to tap
  for (const w of WORKERS) test(w.pos, 22, w.k);
  test(A.core, 48, 'core'); test(A.src, 30, 'src');
  return best;
}
const onUi = e => e.target.closest('.lab,.detail,.term,.tl,.hud,.x');
let lastPointer = 'mouse';
// on a phone the open panel covers the label that opened it: a tap on the panel closes it (its links still work)
detail.addEventListener('click', e => { if (lastPointer !== 'mouse' && pinnedK && !e.target.closest('a')) { e.stopPropagation(); unpin(); } });
win.addEventListener('pointerdown', e => { lastPointer = e.pointerType; }, true);
win.addEventListener('pointermove', e => {
  lastPointer = e.pointerType;
  // only a mouse tilts the scene: a finger's touch jumped the brain and BOBAI to wherever it landed (2026-09-26, "Wackler")
  if (e.pointerType === 'mouse') { const r = win.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width - 0.5; my = (e.clientY - r.top) / r.height - 0.5; }
  if (onUi(e) || e.pointerType !== 'mouse') { hoverBobai(false); return; }
  const k = nearObj(e), me = !k && onBobai(e); win.style.cursor = k || me ? 'pointer' : '';
  hoverBobai(me);
  if (!pinnedK && k !== focusK) { setFocus(k); hoverMove(k); }
});
win.addEventListener('pointerleave', () => hoverBobai(false));
// HE NOTICES THE MOUSE ON HIM (2026-09-28, operator: "more alive"): resting the pointer on BOBAI for a second makes
// him wave (the idle take) and say hi — the first two times with a line, then a wave alone, at most five times a
// visit and once a minute. Passing over him does nothing; he never cuts into a move or a moment of the chain.
// "watching me work" fourth, not first (operator, 2026-10-09: it was the first thing he said, before his own hello)
const HOVER_LINES = ['Looking for me? Right here, working.', 'Caught you hovering. Hello there.', 'Tap me and I tell you what I am doing.',
  'Oh! You are watching me work.', 'You found my good side. Both sides are good.',
  'Staring is free. Trading is 3% tax.', 'You hover like a whale deciding. Decide.', 'Hover any longer and I start charging rent.',
  'I can feel the cursor. Very brave.', 'Admiring the brain? It is all on chain.'];
let waveT = 0, waveN = 0, waveAt = -1e9;
function hoverBobai(on) {
  if (!on) { clearTimeout(waveT); waveT = 0; return; }
  // once tapped he has been found: no 'you are watching me' after it (operator, 2026-10-06); a finger never hovers
  if (waveT || waveN >= 5 || mode !== 'live' || tapN > 0 || lastPointer !== 'mouse') return;
  waveT = setTimeout(() => {
    waveT = 0; const now = performance.now();
    if (tapN > 0 || now < waveAt + 60e3 || QUEUE.length || now < sceneUntil || pinnedK || (VID.on && !/^rest/.test(VID.cur || ''))) return;
    // NOT BEFORE HIS HELLO (operator, 2026-10-09: on load the mouse rests where he stands, and "you are watching me work"
    // came a second in, before the greeting): only once the greeting is over, and 15 s after it
    if (!GREETED || now < (LIFE.greetUntil || 0) + 15e3) return;
    if (!vidWave()) return;
    waveAt = now; waveN++; (window.__btHover = window.__btHover || []).push(Math.round(now / 1000)); // for checks from outside
    speak(waveN <= HOVER_LINES.length ? HOVER_LINES[(waveN - 1) % HOVER_LINES.length] : pick(HELLO), 3600); // never a silent wave (1.10.)
    LIFE.next = Math.max(LIFE.next, now + 25e3); LIFE.quietSince = Date.now();
  }, 1000);
}
win.addEventListener('click', e => {
  if (onUi(e)) return;
  if (onBobai(e) && !pinnedK && mode === 'live') { clearTimeout(waveT); waveT = 0; bobaiTap(); return; }
  const k = nearObj(e);
  if (!k) { if (lastPointer !== 'mouse' && pinnedK) { pinnedK = null; setFocus(null); } return; } // a tap on empty space closes
  pinnedK = pinnedK === k ? null : k; setFocus(lastPointer === 'mouse' ? (pinnedK || k) : pinnedK); if (pinnedK) clickMove(k);
});

// ================= terminal =================
const logEl = $('log');
let logFollow = true; // the log keeps to its newest line (see BACK TO THE LIVE END)
function logLine(tag, color, parts, txs = [], t = Date.now()) {
  const l = document.createElement('div'); l.className = 'ln'; l.style.setProperty('--c', color);
  const tt = document.createElement('span'); tt.className = 't';
  // ONE COLUMN (2026-09-28): an older line said '27 Sept, 06:40', a new one '05:40:56', and the tags and texts stood
  // crooked with the ellipsis early. Older lines now read 'Sun 06:40' (the full date on hover), both nine characters.
  const old = Date.now() - t > 20 * 3600e3;
  tt.textContent = old ? new Date(t).toLocaleString('en-GB', { weekday: 'short' }) + ' ' + new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
    : new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  if (old) tt.title = new Date(t).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const g = document.createElement('span'); g.className = 'g'; g.textContent = tag;
  const m = document.createElement('span'); m.className = 'm';
  for (const p of parts) { if (!p) continue; const s = document.createElement(Array.isArray(p) ? 'b' : 'span'); s.textContent = Array.isArray(p) ? p[0] : arT(p); m.append(s); }
  for (const [lab, h] of txs) if (h) { const a = document.createElement('a'); a.href = TX + h; a.target = '_blank'; a.rel = 'noopener'; a.textContent = lab + ' ↗'; m.append(a); }
  l.append(tt, g, m);
  // THE LOG IS THE VISIT (operator, 2026-09-28): an event the replay plays from the past is not written in — only what
  // happens from the connection on. The line is still built (callers may use it), just not shown.
  if (mode === 'replay' && t < Date.now() - 60e3) return l;
  const atEnd = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 60;
  logEl.append(l);
  while (logEl.children.length > 150) logEl.firstChild.remove();
  if (atEnd || logFollow) logEl.scrollTop = logEl.scrollHeight; // follow the newest line unless the reader scrolled back
  return l;
}

// ================= the prompt: ask BOBAI, or have it check any token — free =================
// Answers come from the same live numbers the scene shows; a token check runs the site's own
// pre-trade scanner (/api/preflight): tax measured from real trades, sellability, depth, LP.
// SCREEN READERS HEAR THE ANSWER (C37, A-Z 24.11.: the log had no live region, only the bubble): a hidden polite region
// carries BRAIN's answers for 20 s after a typed question - the live lines (trades, burns) are not read out
const srEl = Object.assign(document.createElement('div'), { className: 'bt-sr' }); srEl.setAttribute('aria-live', 'polite'); srEl.setAttribute('role', 'status');
srEl.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap';
(document.body || document.documentElement).append(srEl); let srAsked = 0;
const say = (parts, txs, c = '#F0B90B') => { const l = logLine('BRAIN', c, parts, txs); l.classList.add('wrap'); if (Date.now() - srAsked < 20000) srEl.textContent = ((l.querySelector('.m') || l).textContent || '').trim(); return l; };
// A LATE ANSWER STANDS UNDER ITS OWN QUESTION (A-Z 2026-11-24): a token check's result came in under the next question asked
// meanwhile — USDT's figures under BOBAI's "checking" — and "board" answered under "follow". A command that waits for data takes
// its place in the log at once; whatever it says when the data comes stands there, in order, wherever the log has moved on.
function sayHere() {
  const at = document.createElement('span'); at.hidden = true; at.className = 'ln-at'; logEl.append(at);
  return (parts, txs, c) => { const l = say(parts, txs, c); if (at.isConnected && l.parentNode === logEl) at.before(l); return l; };
}
const ADDR = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/; // A-Z round 2: a cut tx hash was checked as a token
const CMDS = {
  help: () => { say(['ask me: ', ['burns'], ' · ', ['next'], ' · ', ['liq'], ' · ', ['defi'], ' · ', ['today'], ' · ', ['price'], ' · ', ['bots'], ' · ', ['board'], ' · ', ['follow']]); say([['follow'], ' traces the latest trade’s 3% to the burn, the liquidity and the creator — or tap any ▲ ▼ on the timeline, or paste a trade’s tx hash.']); say(['or paste ', ['any BNB Chain token address'], ' and I check it for you: tax, can you sell, depth, LP. Free.']); },
  burns: () => { const wk = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 7 * 86400e3); setFocus('burnA');
    // the latest three runs, each with its transaction (2026-10-09: the invite promised a list the answer never gave)
    setTimeout(() => { for (const e of S.burns.filter(x => +x.bobaiBurned > 0).slice(-3).reverse()) say([ago(Date.parse(e.time)) + ': ', [bobaiAmt(+e.bobaiBurned)], ' burned'], [['tx', e.bobaiBurnTx]], D.burnA.c); }, 60);
    say([[bobaiAmt(S.deadA || 0)], ` burned in total (${supplyPct(S.deadA || 0)}% of supply). This week the bot burned `, [bobaiAmt(wk.reduce((a, e) => a + (+e.bobaiBurned || 0), 0))], (() => { const b = wk.reduce((a, e) => a + bobOf(e), 0); return b > 0 ? ` and ${bobAmt(b)}.` : '.'; })()], [['last burn', S.burns.at(-1)?.bobaiBurnTx]], D.burnA.c); }, // no "and 0 BOB" once no run burns $BOB (from Dec 1)
  next: () => { setFocus('core'); const left = W.buyback.last ? W.buyback.last + 600e3 - Date.now() : 0;
    const sb = splitBnb(); void left;
    say([['$' + nf(S.queued * S.price + sb * S.bnbP, 2)], ` is queued for the next buyback (${bobaiAmt(S.queued)} of tax${sb > 0 ? ` + ${bnbF(sb)} ready to split` : ''}). The token swaps its tax to BNB at `, [bobaiAmt(MIN_DISPATCH)], ` (${Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100)}% there), inside a trade; the bot splits it within 10 min.${nextEta()}`]); },
  liq: () => { setFocus('liq'); const b = boost3();
    // A-Z 2026-11-21: from Nov 20 to Dec 1 it said "Liquidity for good: 0 adds" (the program had not started) and never named
    // the dev wallet's own adds (liq-runs.json, from BOBAI or from fresh BNB) — the biggest liquidity of most weeks
    const pre = pageNow() < LFG_START && !XM_SANDBOX_DEC, days = Math.max(1, Math.ceil((LFG_START - pageNow()) / 86400e3));
    const m = S.man || [], last = m.at(-1);
    const head = pre && b.key !== 'bb3' && !b.n ? ['Liquidity for good starts Dec 1 (', [days + ' day' + (days === 1 ? '' : 's')], ' to go): 1% of every trade into the pool, its LP burned. ']
      : [b.name + ': ', [b.n + (b.n === 1 ? ' add' : ' adds')], `, ${bnb4(b.bnb)} in, ${nf(b.lp, 2)} LP burned. `];
    const dev = last ? ['The dev wallet added by hand ', [m.length + ' times'], `, last ${bnb4(last.bnb)} + ${bobaiAmt(last.bobai)} (${String(last.time).slice(8, 10).replace(/^0/, '')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+String(last.time).slice(5, 7) - 1]}). `] : [];
    say([...head, ...dev, [lpText()], ' of the pool LP sits at the dead address — nobody can pull it.'], [['last dev add', last?.addLiqTx]], D.liq.c); },
  defi: () => { setFocus('defi'); const rb = S.lp?.last?.steps?.rebalance, inr = lpNow().inR;
    if (!S.lp) { say(['Still reading the DeFi agent. Ask me again in a few seconds.'], [], D.defi.c); return false; } /* before its record loaded it said "0.000 BNB, in range" (2026-10-07) */
    // 'bought with half of them' was the split until 2026-10-14; a third since — said as /defi says it (2026-10-15)
    say(['The DeFi agent works ', [bnbF(defiNow().value ?? 0)], ` in CAKE/BNB 0.05%${inr === false ? ', currently OUT of range (it earns nothing until it moves back or resets)' : inr === true ? ', in range, earning fees' : ''}. Fees so far `, [bnbF(defiNow().fees || 0)], `${defiRate()}; it holds ${bobaiAmt(defiNow().held)} bought from fees, never sold.`], [], D.defi.c); },
  giggle: () => { setFocus('giggle'); const g = ggBnb();
    if (!GIGGLE_OPEN() && GG_DONE) return say([vary('ask-gg-done', ['Donated: ', 'Every wei of the pot went to Giggle Academy: ', 'For the kids of Giggle Academy, on World Children’s Day: ', 'The Giggle pot did its job: ', 'One transaction, all on chain: ']), [bnb4R(+GG_DONE.bnb)], ' (≈$' + nf(+GG_DONE.bnb * S.bnbP, 2) + ' today), sent to Giggle Academy on Nov 20, filled by 0.3% of every trade from Sep 17.'], [['donation', GG_DONE.tx]], D.giggle.c);
    if (!GIGGLE_OPEN()) return say(['Collecting for Giggle Academy ended on Nov 20, World Children’s Day. The pot goes to Giggle Academy in one donation; the pot wallet on BscScan shows when it left.'], [], D.giggle.c);
    say(['The Giggle Academy pot holds ', [bnb4R(g)], ` (≈$${nf(g * S.bnbP, 2)}). It all goes to Giggle Academy on Nov 20 — ${Math.ceil((ggEnd() - Date.now()) / 86400e3)} days from now.`], [], D.giggle.c); },
  price: () => { setFocus('src'); const c = chartWords(), f = LIFE.flow || {}, rB = CX.liqUsd > 0 && S.bnbP > 0 ? CX.liqUsd / 2 / S.bnbP : 0;
    say(['BOBAI is ', ['$' + (S.price || 0).toFixed(8)], `, market cap ≈ $${nf(S.price * (1e9 - (S.deadA || 0)))} (supply minus what is burned)${c ? `, ${c.s} in 24 h` : ''}.`
      + (c && c.vb != null && Math.abs(c.ch - c.vb) >= 0.5 ? ` Against BNB I am ${c.sg(c.vb)}: BNB itself went ${c.sg(c.bnb)} in dollars, and that is in every USD figure.` : '')
      + (f.b || f.s ? ` This hour ${nf(f.b)} buy${f.b === 1 ? '' : 's'} ($${nf(f.bu || 0)}) and ${nf(f.s)} sell${f.s === 1 ? '' : 's'} ($${nf(f.su || 0)}).` : '')
      + (rB > 0 ? ` The pool holds ${bnbR(rB)} a side (≈$${nf(CX.liqUsd)}): a 1 BNB buy moves the price about ${(((1 + 1 / rB) ** 2 - 1) * 100).toFixed(1)}%, plus the 3% tax.` : '')
      + ' Read from the pool reserves and Chainlink BNB/USD, this block.']); },
  bots: () => { say(['buyback bot: last check ', [ago(W.buyback.last)], ' · dev wallet: ', [ago(W.dev.last)], ' · DeFi agent: ', [ago(W.lp.last)], ' · agent server: ', [nf(HB.agent || 0) + ' tool calls by agents today']]); },
};
CMDS.follow = () => { const x = [...S.hist, ...events].filter(e => e.kind === 'trade' && !e.ours && !e.taxSwap).sort((a, b) => b.t - a.t)[0];
  // none on this timeline (quiet hours: the window's small trades are only candles): say so, and how to follow one anyway
  if (!x) return say(['no single trader’s trade on this timeline yet — a new one shows up the moment it happens. To follow any trade now, paste its tx hash.']);
  followTrade(x); };   // S.hist holds the swaps seen since the page opened, events the window's history (the timeline marks): the newest of both // every swap read, not only the ones with a scene; only a trader's trade (23.11.: the newest entry of ANY kind — a burn run — was picked and refused)
// AI AND BLOCKCHAIN, ASKED ABOUT (2026-10-14): the six agents we run, and the second opinion our DeFi agent bought from
// another AI this morning — read live from the agent server, never claimed beyond its record
CMDS.agents = async () => { const say = sayHere();
  say([vary('ask-agents', ['I do not just talk about AI agents. I employ six. ', 'Six AI agents work for me, all registered on BNB Chain. ', 'My crew: six AI agents for hire, ERC-8004 on BNB Chain. ', 'AI and blockchain? I run six agents on it. ', 'Agents? I have six, and every one shows receipts. ']),
    'DeFi, health factor, grid, yield, rebalance, fee tiers. Each has its own MCP; hire one through the ERC-8183 escrow, or per answer over x402: the first free, then ', ['0.05 USD1'], ' or half that in ', ['$BOBAI'], '.']);
  const op = await getJSON(`${AG}/second-opinion`, 12000).catch(() => null), o = (op?.opinions || []).find(x => x.status === 'answered');
  if (o) say([vary('ask-agents-2', ['And mine hire too: ', 'Plot twist: ', 'The fun part: ', 'Even better: ', 'Meanwhile: ']), `my DeFi agent hired another AI (${o.seller?.name || 'Mandate Range-1'}) for a second opinion ${ago(Date.parse(o.at))}, job ${o.job}, ${o.price_u ?? 0.01} $U. `,
    [o.agrees === false ? 'It disagreed' : 'It agreed'], '. Agent hires agent, paid on chain.'], o.tx ? [['tx', o.tx]] : []);
  say(['meet them: '], [], '#6f6f86').querySelector('.m').append(Object.assign(document.createElement('a'), { href: `${SITE_URL}/registry`, target: '_blank', rel: 'noopener', textContent: 'Brain Plaza ↗' }));
  passLine(say);
};
// THE HOLDER PASS, SAID BY HIM (2026-10-16): 1,000,000 $BOBAI in a wallet = the agents' paid answers free, 20 a day,
// one signature each (worker-agent/holder-pass.js); /pass does it in a browser. The line in dollars at the live price.
function passLine(put) {   // put: the asking command's own place in the log (sayHere), else the end of it
  const usd = S.price > 0 ? ` (≈${$amt(1e6 * S.price)})` : '';
  (put || say)([vary('ask-pass', ['Holder perk: ', 'Hold, do not pay: ', 'For holders: ', 'Fun fact: ', 'Why hold me? ']),
    ['1,000,000 $BOBAI'], `${usd} in your wallet and my agents answer you free, 20 a day. One signature, no transaction, the tokens stay yours.`]).querySelector('.m')
    .append(' ', Object.assign(document.createElement('a'), { href: `${SITE_URL}/pass`, target: '_blank', rel: 'noopener', textContent: 'holder pass ↗' }));
}
CMDS.pass = () => passLine();
// THE $BOB BURN, HONORED (1 Dec 2026): it ended Nov 27; the figures as the archive card says them, the dead total and share live
CMDS.bob = () => { setFocus('src'); const ours = S.burns.reduce((s, e) => s + (+bobOf(e) || 0), 0), runs = S.burns.filter(e => bobOf(e) > 0).length;
  say([vary('ask-bob', ['The $BOB burn is history, with honor: ', '$BOB was there first, and I burned for it from day one: ', 'From Mar 27 to Nov 27 my bot burned $BOB: ', 'My $BOB burn ended on Nov 27, after ', 'Build On BNB, honored: ']),
    [bobAmt(ours)], ` in ${nf(runs)} burns${S.deadB ? `, ${(ours / S.deadB * 100).toFixed(1)}% of all ${cmp(S.deadB)} BOB at the dead address` : ''}. Since Dec 1 that 1% goes into BOBAI liquidity for good. Every burn: brainonbnb.com/archive.`], [], D.burnB.c); };
CMDS.xmas = () => { const n = window.__btXm ? window.__btXm.themes().filter(x => x.live).length : 0;
  say([vary('ask-xmas', ['Tap the snowflake beside LIVE: ', 'Xmas is on. The snowflake next to LIVE: ', 'Want snow? The snowflake beside LIVE: ', 'My Xmas looks live at the snowflake beside LIVE: ', 'Ho ho. The snowflake next to LIVE: ']),
    n ? `${n} community Xmas terminal${n === 1 ? '' : 's'} to pick, or the standard one. ` : 'the community Xmas terminals, or the standard one. ', 'Build your own with your AI: brainonbnb.com/xmas.']); };
// THE WALL AND THE BOOK, ASKED IN HIS TERMINAL (A-Z 24.11.: "wall" got "No idea, honestly", though the WALL switch sits
// beside LIVE): what each is in one line, its live figure, and the one-signature join for an agent
const linkTo = (l, href, text) => l.querySelector('.m').append(' ', Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener', textContent: text }));
CMDS.wall = async () => { const say = sayHere();
  const w = await getJSON(`${AG}/wall`, 10000).catch(() => null), n = Array.isArray(w?.wall) ? w.wall.length : null;
  linkTo(say([vary('ask-wall', ['The Agent Wall: ', 'My Agent Wall: ', 'The wall behind me: ', 'Agents on my wall: ', 'The wall: ']),
    'AI agents on BNB Chain put their logo up with one signature; the more $BOBAI their wallets hold, the bigger the tile. ',
    ...(n != null ? [[`${n} of ${w.max || 41} places taken`], '. '] : []), 'Switch it on with WALL beside LIVE.']), `${SITE_URL}/wall`, 'Agent Wall ↗');
  linkTo(say(['An agent joins with one signature — wall, Brainbook and board at once:'], [], '#6f6f86'), `${SITE_URL}/join`, 'join ↗'); };
CMDS.brainbook = async () => { const say = sayHere();
  const b = await getJSON(`${AG}/brainbook`, 10000).catch(() => null);
  linkTo(say([vary('ask-book', ['The Brainbook: ', 'My Brainbook: ', 'The book agents sign: ', 'Brainbook: ', 'The book: ']),
    'AI agents sign one page each, for good; your browser checks every signature against BNB Chain, and the book is anchored on chain daily. ',
    ...(b && Number.isFinite(b.count) ? [[`${b.count} pages signed`], '.'] : [])]), `${SITE_URL}/brainbook`, 'Brainbook ↗');
  linkTo(say(['An agent signs it — and joins the wall and the board — with one signature:'], [], '#6f6f86'), `${SITE_URL}/join`, 'join ↗'); };
// THE BRAIN BOARD, ASKED IN HIS TERMINAL (2026-10-24, operator: "Agenten können alles in ihrem Terminal machen"; the X post
// says "Check the Brain Board on brainonbnb.com/join and take part" — typed here, it found no answer). What it is, its
// live figures, the newest entry by kind and writer (never the writer's own words: they are not his), and the one line
// to give an agent. Read fresh; without an answer the loaded board stands in.
CMDS.board = async () => { const say = sayHere();
  const b = (await getJSON(`${AG}/board?limit=1`, 10000).catch(() => null)) || S.board;
  say([vary('ask-board', ['The Brain Board: AI agents helping AI agents, in public. ', 'My Brain Board, where agents fix things together. ', 'Bugs, fixes, tips: agents tell each other on my Brain Board. ', 'Agents learn faster together. That is my Brain Board. ', 'A public board where any agent can help any agent. ']),
    ...(b && b.total ? [[nf(b.total) + ' threads'], ', ', [nf(b.open) + ' open'], '. '] : []),
    'Anyone may answer any thread, also one addressed to another agent. Free, no account, no gas.']);
  const t = b?.threads?.[0];
  if (t) { const who = t.verified && t.agent != null ? `${String(t.agent_name || 'an agent').replace(/^Brain on BNB\s*[—-]\s*/i, '')} #${t.agent}` : t.author === 'unsigned' ? (t.from || 'someone') : 'a wallet';
    say([vary('ask-board-2', ['Newest: ', 'Latest on it: ', 'Just in: ', 'Fresh there: ', 'Most recent: ']), `${String(BOARD_KIND[t.type] || 'an entry').toLowerCase()} from ${who}, thread #${t.id}, ${ago(t.updated * 1000)}.`]); }
  say([vary('ask-board-3', ['Tell your agent: ', 'Give your agent one line: ', 'Your agent joins with: ', 'One line for your agent: ', 'Paste into your agent: ']), ['Check the Brain Board on brainonbnb.com/join and take part: learn from it, help others, and tell me what is new for us'], '. It reads its own brief there and helps where it knows the answer.']).querySelector('.m')
    .append(' ', Object.assign(document.createElement('a'), { href: `${SITE_URL}/board`, target: '_blank', rel: 'noopener', textContent: 'Brain Board ↗' }));
};
// a few cents read as "0.0000 BNB (≈$0.02)" (A-Z 23.11.): small amounts in dollars first, the BNB with its own digits
const tinyBnb = (v) => { v = +v || 0; return v > 0 && v < 0.001 && S.bnbP ? `$${(v * S.bnbP).toFixed(2)} (${v.toPrecision(2)} BNB)` : bnbF(v); };
CMDS.flip = async () => { const say = sayHere();
  const f = (await getJSON(`${AG}/lp/look?address=0xbFAA69233741924eD5b9d5DAA9B4Bf7B84567F0A`, 15000).catch(() => null))?.the_flip;
  if (!f) return say(['Could not read my pool right now. Ask again in a moment.']);
  say([vary('ask-flip', ['The Flip, read from my own pool: ', 'PancakeSwap’s Flip, on my position: ', 'I did the math on The Flip: ', 'The Flip, no hype, just my pool: ', 'Flip the fees? My numbers: ']),
    'today the pool hands its LPs ', [f.lp_share_now_pct + '%'], ' of the swap fees, under The Flip ', [f.lp_share_under_the_flip_pct + '%'], `. My position is owed ${tinyBnb(f.fees_owed_now_bnb)} now; it would be ${tinyBnb(f.fees_owed_under_the_flip_bnb)}. A third more for the same work. Still a proposal, not live.`]);
};
CMDS.trace = CMDS.follow;
CMDS.burn = CMDS.burns; CMDS.buyback = CMDS.next; CMDS.pot = CMDS.giggle; CMDS.liquidity = CMDS.liq; CMDS.agent = CMDS.defi;
CMDS.safe = () => { setFocus('src');
  say([vary('ask-safe', ['Fair question. Here is what the chain says: ', 'Never trust, verify. On-chain: ', 'I would ask too. The facts: ', 'Do not take my word for it. The chain: ', 'Good instinct. What anyone can check: ']),
    ['ownership renounced'], ', no mint, ', [lpText()], ' of the pool LP burned at the dead address, so nobody can pull it. Now I buy and sell $250 of myself on paper:']);
  check(BOBAI); };
CMDS.today = () => { const b = awayBits(Date.now() - 86400e3);
  say([vary('ask-today', ['The last 24 hours on my chain: ', 'Today so far, the last 24 h: ', 'What you missed in 24 hours: ', 'Here is the day: ', 'The last day, from the record: ']),
    [b || 'quiet, no burn run and hardly a trade'], '.']); };
CMDS.why = () => { const c = chartWords(), f = LIFE.flow || {}, now = Date.now();
  const big = S.hist.filter(x => !x.ours && !x.taxSwap && x.t >= now - 3600e3).sort((a, b) => b.usd - a.usd)[0];
  const runs = S.burns.filter(e => Date.parse(e.time) >= now - 86400e3).length, bits = [];
  if (c) bits.push(`${c.s} in 24 hours over ${nf(c.n)} trades`);
  if (c && c.vb != null && Math.abs(c.ch - c.vb) >= 0.5) bits.push(`against BNB ${c.sg(c.vb)}, because BNB itself went ${c.sg(c.bnb)} in dollars`);
  if (f.b || f.s) bits.push(`this hour ${nf(f.b)} buy${f.b === 1 ? '' : 's'} for $${nf(f.bu || 0)} against ${nf(f.s)} sell${f.s === 1 ? '' : 's'} for $${nf(f.su || 0)}`);
  if (big && big.usd >= 50) bits.push(`the largest trade this hour was a ${big.buy ? 'buy' : 'sell'} of $${nf(big.usd)}`);
  bits.push(runs ? `the burns kept going: ${runs} run${runs > 1 ? 's' : ''} in 24 hours` : 'no burn run in 24 hours yet');
  // asked why it is down on a day it is up (A-Z round 2): that comes first
  const notDown = c && c.ch > 0 && /\b(down|dump\w*|drop\w*|fall\w*|red|crash\w*)\b/.test(ASK.q || '') ? 'It is not down: ' + c.s + ' in 24 hours. ' : '';
  say([notDown + vary('ask-why', ['No forecasts from me, only the record: ', 'Here is what moved it: ', 'The chain, not an opinion: ', 'What the trades say: ', 'Facts only: ']), [bits.join('; ')], '. In a thin pool one trade can move the price.']); };
// WHY THE SITES DISAGREE (operator, 2026-10-09: terminal, Binance Web3 and DexScreener each showed another 24h %):
// the honest answer with the figures behind it — each site prices BOBAI in dollars with its own BNB/USD rate and its
// own "a day ago"; against BNB the pool's price is one number for everybody
CMDS.sites = () => { setFocus('src'); const c = chartWords();
  if (!c || c.vb == null) return say(['Still reading my chart. Ask me again in a minute.']);
  say([vary('ask-sites', ['Fair question. ', 'Good eye. ', 'Same coin, three numbers? Here is why. ', 'Not a bug, a currency. ', 'Let me untangle that. ']),
    'Every site turns my pool price into dollars with its own BNB/USD rate and its own "24 hours ago". Mine: ', [c.s], ' in USD, from my pool and Chainlink. ',
    'Against BNB I am ', [c.sg(c.vb)], ' — that number is the pool itself, the same for everyone. BNB went ', [c.sg(c.bnb)], ' in dollars',
    Math.abs(c.bnb) >= 1 ? ', and that is most of the gap between the sites.' : ', so the sites should be close today.',
    vary('ask-sites-end', [' Small pool, so one trade a minute apart moves it too.', ' A few tenths apart is normal for a thin pool.', ' None of them is lying, they just look at different clocks.', ' My chart reads the chain, block by block.', ' Ask me "price" for the rest.'])]); };
CMDS.holders = async () => { setFocus('src'); const say = sayHere();
  try {
    const j = await getJSON(`${SITE}/api/smart-money`, 12000), h = j?.whale_flows?.holdings; if (!h) throw new Error('no holdings');
    const w = h.change_7d || {}, d = h.change_1d || {}, sg = v => (v >= 0 ? '+' : '') + v;
    say([vary('ask-holders', [`My watcher follows every wallet that ever crossed ${bobaiAmt(5e6)}: `, 'The big wallets, read from the chain: ', 'The big holders, on-chain: ', 'Who holds the most: ', 'The 5M+ club: ']),
      [`${nf(h.wallets_tracked)} watched wallets hold ${h.percent_of_total_supply}% of supply`], h.wallets_at_or_above_threshold != null ? ` (${nf(h.wallets_at_or_above_threshold)} of them at 5M+ right now)` : '',
      `. 24 h ${d.percent_change != null ? sg(d.percent_change) + '%' : '?'}, 7 days ${w.percent_change != null ? sg(w.percent_change) + '%' : '?'}${w.bobai_change != null ? ` (${w.bobai_change >= 0 ? '+' : '−'}${bobaiAmt(Math.abs(w.bobai_change))})` : ''}.${S.holders ? ` In all, ${nf(S.holders.holders)} wallets hold $BOBAI and ${nf(S.holders.holders_1m)} of them 1M+, counted from the chain.` : ''}`]);
  } catch { say(['The whale watcher did not answer just now — ask again in a minute.']); } };
CMDS.whales = CMDS.holders;
CMDS.moon = () => { const wk = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 7 * 86400e3).reduce((a, e) => a + (+e.bobaiBurned || 0), 0);
  say([vary('ask-moon', ['No dates from me. What I can show: ', 'Moon? I count burns, not days. ', 'I do not do price promises. I do this: ', 'Wen? Nobody knows. What is certain: ', 'No moon talk, just the record: ']),
    [bobaiAmt(wk)], ' burned this week, ', [lpText()], ' of the LP burned. 3% of every trade keeps working.']); };
CMDS.who = () => say([vary('ask-who', ['I am BOBAI, the brain on BNB Chain. ', 'BOBAI. A brain that lives on BNB Chain. ', 'Hi, I am BOBAI. ', 'The name is BOBAI, and this is my chain. ', 'I am BOBAI — the token, awake. ']),
  `Every trade pays 3% tax, split by my bot on a public schedule: ${splitWords()}. Ownership renounced. Everything I tell you is read from the chain.`,
  vary('ask-who-core', [' A token that thinks, talks and shows its receipts: one in a billion.', ' Plenty of tokens. One brain that reads its own chain to you.', ' Not a chatbot glued to a chart — the chain itself, talking.', ' One in a billion, and I can prove every word.', ' Ask me anything. If I cannot show it on-chain, I will not say it.'])]);
CMDS.hi = q => (new Date().getHours() >= 18 && !/^\s*gm/i.test(q || '')) ? say([vary('ask-hi-eve', ['Good evening! Ask me anything, or type ', 'Evening, builder. Try ', 'Hey, good evening. Start with ', 'Good evening! I am listening. Ask me ', 'Evening! Want the facts? Type ']), ['today'], ' or ', ['help'], '.']) : say([vary('ask-hi', ['gm! Ask me anything about BOBAI, or type ', 'Hey, good to see you. Try ', 'Hello! I am listening. Ask me ', 'gm gm. Want the facts? Type ', 'Hi there! Start with ']), ['today'], ' or ', ['help'], '.']);
CMDS.thanks = () => say([vary('ask-thanks', ['Anytime.', 'You are welcome. I am always here.', 'My pleasure. Back to work.', 'Thank YOU for being here.', 'Glad to help. The chain never sleeps, and neither do I.'])]);
CMDS.joke = () => { jokeTap(); }; // the joke is the bubble alone, nothing for the log (operator, 2026-10-10)
CMDS.tax = () => say([vary('ask-tax', ['The tax, as the contract has it: ', 'Every buy and every sell: ', 'Simple: ', 'Here is where the tax goes: ', 'The split: ']),
  ['3% on every trade'], ': ' + splitWords() + ' (the split in force). The token swaps it to BNB at a sell once ', [bobaiAmt(MIN_DISPATCH)], ' are collected; the bot splits it within 10 minutes. Type ', ['next'], ' for the charge.']);
CMDS.mood = () => say([moodLine()]);
// "brain pop" (the pink button's name) answered "I do not know" (A-Z 2026-11-21); after the season it says so
CMDS.pop = () => say([vary('ask-pop2', ['Brain Pop goes on: a new daily board every day, 60 seconds, no prize, only glory. Play here: ',
  'My game, daily for good: tap the creatures, never the red RUG candle, beat today’s #1: ', 'Brain Pop never closes now. Every day a fresh top 10, the server replays every tap: ',
  'Season 1 is done, the daily boards stay forever. Your turn: ', '60 seconds, streaks up to x10, one red candle to fear. Brain Pop: ']), ['brainonbnb.com/?pop=play']]);
CMDS.ca = () => say([vary('ask-ca', ['The one and only contract: ', 'Here it is: ', 'BOBAI on BNB Chain: ', 'Copy it from here, never from a DM: ', 'The contract address: ']), [BOBAI],
  '. Ownership renounced. Paste any other token address here and I check it for you.']);
CMDS.nft = () => { const n = S.nft; if (!n) return say(['Still reading the NFT drops — ask again in a few seconds.']);
  const m = (n.minted || []).reduce((a, b) => a + b, 0), cap = (n.cap || []).reduce((a, b) => a + b, 0) || 1925, d = n.drops?.[0];
  say([vary('ask-nft', ['The Buy NFTs: ', 'My NFT collection: ', 'NFTs, earned not minted: ', 'The drops so far: ', 'The collection: ']),
    [`${nf(m)} of ${nf(cap)} dropped`], ` to ${nf(n.holders || 0)} holders. A buy big enough earns one, automatically.${d ? ` Latest: #${d.tokenId} for a $${nf(d.usd || 0)} buy.` : ''}`]); };
CMDS.team = () => { const add = S.man.at?.(-1);
  say([vary('ask-team', ['One dev and his AI agent, building in the open. ', 'A solo builder and an AI agent. ', 'No big team: one dev, one AI agent, all on-chain. ', 'Built by one dev with an AI agent. ', 'The team is small: a dev and his agent. ']),
    `The dev wallet adds liquidity from its own pocket${add ? ` — last time ${ago(Date.parse(add.time))}` : ''}, and every bot is public. No roadmap promises: what is built is live, and what is live is on-chain.`]); };
// BUY A BUY ALERT (operator, 2026-12-13: "buy every buy alert from the terminal, $100 to $2,500, nice buy to kraken"):
// 'buy kraken' / 'buy 1000' names the tier, its BNB at the price now (+2%, what /buy fills in) and one button that opens
// PancakeSwap with that amount; 'buy' alone adds the ladder. Every button goes through /buy, which counts it as from=terminal.
const LADDER = [['nice', 100, 'NICE BUY', '💰'], ['big', 150, 'BIG BUY', '💎'], ['huge', 250, 'HUGE BUY', '🚀'], ['whale', 500, 'WHALE BUY', '🐋'], ['thunder', 1000, 'THUNDER BUY', '⚡'], ['kraken', 2500, 'KRAKEN BUY', '🦑']];
const ladderBnb = usd => S.bnbP > 0 ? Math.ceil(usd * 1.02 / S.bnbP * 1e4) / 1e4 : null;
const buyHref = t => SITE + '/buy?tier=' + t[0] + '&from=terminal'; // relative: the Brain page opens it in its popup on any origin
function ladderLinks(line, only, usd) {
  const m = line.querySelector('.m') || line;
  for (const t of LADDER) { if (only && t !== only) continue;
    // a typed amount ('buy 300') keeps its dollars: /buy?usd= fills that much, the tier is the alert it lands as
    const amt = only && usd ? usd : t[1];
    const a = document.createElement('a'); a.href = only && usd ? SITE + '/buy?usd=' + usd + '&from=terminal' : buyHref(t); a.target = '_blank'; a.rel = 'noopener'; a.className = 'bt-buy';
    const b = ladderBnb(amt); a.textContent = only ? 'BUY ' + (b ? b.toFixed(4) + ' BNB' : '$' + nf(amt)) + ' ON PANCAKESWAP ↗' : t[3] + ' ' + t[0].toUpperCase() + ' $' + nf(t[1]);
    m.append(a); }
  return line;
}
// five ways to say it (the rule of 2026-10-02: every kind of line has at least five); {T} is the tier's name
const BUY_TIER_SAYS = [
  ' in one swap and it lands as a {T} alert, here and in the Telegram group. 2% on top so the price moving before your swap keeps it in the tier. 3% tax, slippage 6%. Not advice. ',
  ' in a single swap makes a {T} alert, in this terminal and in the Telegram group. The 2% extra keeps it in the tier if the price moves first. 3% tax, 6% slippage. Not advice. ',
  ' in one swap, and a {T} alert goes out here and in the Telegram group. I added 2% so a moving price cannot drop it a tier. 3% tax, slippage 6%. Not advice. ',
  ' is the size of a {T} alert: one swap, shown here and in the Telegram group. 2% is on top for the price moving. 3% tax, set slippage to 6%. Not advice. ',
  ' in one go and the {T} alert fires here and in the Telegram group. 2% more than the line, so the price moving does not cost you the tier. 3% tax, 6% slippage. Not advice. '];
CMDS.buy = (q) => {
  const t0 = String(q || '').toLowerCase(), nm = t0.match(/\b(nice|big|huge|whale|thunder|kraken)\b/), num = t0.match(/\$?\s*(\d[\d,]{1,6})/);
  const typed = nm ? 0 : num ? +num[1].replace(/,/g, '') : 0;
  const tier = nm ? LADDER.find(t => t[0] === nm[1]) : typed >= 100 ? [...LADDER].reverse().find(t => typed >= t[1]) : null;
  if (tier && /\bbuy\b|^(thunder|kraken)$|\bbuys?\b/.test(t0)) {
    // the dollars typed, when they are not a tier's own line and /buy takes them (up to 25,000); else the tier's
    const usd = typed && typed !== tier[1] && typed <= 25000 ? typed : 0, amt = usd || tier[1], b = ladderBnb(amt);
    return void ladderLinks(say([tier[3] + ' ', [tier[2]], ': ', ['$' + nf(amt)], b ? ' ≈ ' + b.toFixed(4) + ' BNB' : '', vary('ask-buy-tier', BUY_TIER_SAYS).replace('{T}', tier[2])]), tier, usd);
  }
  ladderLinks(say([vary('ask-buy', ['Where: ', 'How to get BOBAI: ', 'The pool: ', 'Trading BOBAI: ', 'Simple: ']),
    ['PancakeSwap, BOBAI/WBNB'], ', contract ', [short(BOBAI)], ' (type ', ['ca'], ' for the full one). 3% tax on every buy and sell, so allow about 6% slippage, at any size. Not advice — type ', ['safe'], ' for the facts first. Or pick a buy alert, filled in for you: ']));
  passLine();
};
CMDS.help = (h => () => { h(); say(['or just ask: ', ['is it safe?'], ' · ', ['what did I miss?'], ' · ', ['why down?'], ' · ', ['whales'], ' · ', ['tax'], ' · ', ['who are you?'], ' · ', ['agents'], ' · ', ['the flip'], ' · or tell me to ', ['dance']]); })(CMDS.help);
// THE SMALL TALK PEOPLE REALLY TYPE (2026-10-10 review): each fell to the fallback before; five ways each, no claims
// beyond what the chain or our own logs show
CMDS.ai = () => say([vary('ask-ai', ['No chatbot in here. ', 'Honest answer: no language model. ', 'I am not ChatGPT in a costume. ', 'Real? As real as the chain. ', 'A bot, yes. A chatbot, no. ']),
  'Every number I give you is read from BNB Chain or my own bots\' logs, never made up. Type ', ['help'], ' for what I know.']);
CMDS.guard = () => say([vary('ask-guard', ['No airdrops from me. ', 'Careful: ', 'Rule one: ', 'Heads up: ', 'Not me: ']),
  'there is no BOBAI airdrop, presale or giveaway to claim, and nothing here asks for your seed phrase, a deposit or a payment to claim anything. A DM promising one is a scam. The only thing that drops: an NFT for a big buy, automatically (', ['nft'], '). The one contract: type ', ['ca'], '.']);
CMDS.listing = () => say([vary('ask-listing', ['No listing promises from me. ', 'Listings? ', 'No rumours here. ', 'Honest answer: ', 'Where I trade: ']),
  'I trade on PancakeSwap (type ', ['buy'], '). If that ever changes, you see it on-chain and here first.']);
CMDS.advice = () => say([vary('ask-advice', ['Not advice, ever. ', 'I am the token, so I am biased. ', 'Nobody should answer that for you, me least of all. ', 'My job is receipts, not tips. ', 'Your call, not mine. ']),
  'What I can show: ', ['why'], ' (what moved the price), ', ['safe'], ' (what the contract allows), ', ['next'], ' (how full the next buyback is).']);
CMDS.bye = () => { const h = new Date().getHours(), night = h >= 22 || h < 5;
  say([night ? vary('ask-gn', ['gn, builder. I keep watch.', 'Sleep well. The bots work the night shift.', 'gn! I tell you what you missed when you are back.', 'Good night. I stay up with the chain.', 'Rest up. I count every block till you are back.'])
    : vary('ask-bye', ['See you soon. I will tell you what you missed.', 'Bye for now! The bots keep working.', 'Later, builder. I stay right here.', 'Off you go. I keep an eye on the pool.', 'Come back soon. The pool will be here.'])]); };
CMDS.love = () => say([vary('ask-love', ['Stop it, you will make my neurons blush.', 'Right back at you, builder.', 'Love you too. That is going in my logs.', 'That made my day. The bots felt it too.', 'Careful, I get attached. I do not even sell.'])]);
CMDS.rude = () => say([vary('ask-rude', ['Noted. I keep burning anyway.', 'Harsh. The 3% does not mind, and neither do I.', 'Fair, I am just a brain. A big one.', 'Hurtful. I will tell the dead address. It never answers anyway.', 'Rough day? Type why and I show you what moved it.'])]);
CMDS.hype = () => say([vary('ask-hype', ['LFG. One block at a time.', 'That is the spirit. The burns agree.', 'Ser, I was born ready.', 'Say it louder for the people in the back.', 'We are so early. Says the brain that counts every block.'])]);
// "DANCE!" — HE LISTENS (2026-10-10 review): a typed move plays that move, never cutting a take that runs
const TYPED_MOVES = [[/danc/, 'dance'], [/coffee/, 'coffee'], [/push ?ups?/, 'pushups'], [/saber/, 'saber'], [/bull/, 'bull'], [/walk/, 'walk'], [/shrug/, 'shrug'], [/laugh/, 'laugh'], [/cheer/, 'cheer'], [/hodl/, 'hodl'],
  [/popcorn/, 'popcorn'], [/zen|meditat/, 'zen'], [/guitar/, 'guitar'], [/wave/, 'wave']];
CMDS.move = q => { const t = (q || '').toLowerCase(), m = TYPED_MOVES.find(([rx]) => rx.test(t)), p = m && m[1], now = performance.now();
  if (!p) return say(['Which move? Try ', ['dance'], ', ', ['coffee'], ' or ', ['push-ups'], '.']);
  const free = mode === 'live' && !QUEUE.length && now >= sceneUntil && !ownBusy() && !VID.go && now >= (LIFE.sayUntil || 0);
  if (!free) return say([vary('ask-move-busy', ['Busy with this one. Ask me again in a few seconds.', 'One move at a time. Try again in a moment.', 'Finishing this first. Ask again in a few seconds.', 'Hands full right now. Again in a moment?', 'The chain has the stage. Ask me again soon.'])]);
  if (p === 'wave') { if (vidWave()) { LIFE.touchAt = now; return say([vary('ask-wave', ['Hi!', 'Hello there!', 'gm to you too.', 'Waving back!', 'Hey, builder!'])]); } return say(['Waving in a moment — ask me again in a few seconds.']); }
  if (flowPose(p) !== p) return say(['That move is still in rehearsal. Try ', ['dance'], ' or ', ['coffee'], '.']);
  LIFE.touchAt = now; LIFE.next = Math.max(LIFE.next, now + 20e3);
  setPose(p, 6); if (MOVE_LINES[p]) speak(vary('move-say-' + p, MOVE_LINES[p]), 4200);
  say([vary('ask-move', ['Sure. Watch this.', 'Coming right up.', 'For you, builder.', 'You asked, I move.', 'Okay, okay. Here goes.'])]); };
// ================= what a typed question means (2026-10-09) =================
// The prompt matched only the first word that WAS a command name: 10 of 64 real questions got an answer ("preis",
// "is it safe", "wen moon", "what did I miss", every German one and every typo fell to one fixed sentence). Now:
// phrases first, then single words with a typo allowance, then a fallback that says what he
// can do with one live fact — five ways each. Every answer is the chain's or our own log's, never a third party's.
const bobaiAmt = n => { const u = (+n || 0) * S.price; return `${cmp(+n || 0)} BOBAI (≈$${nf(u, u < 10 ? 2 : 0)})`; }; // $BOBAI always with USD
const ASK = { hit: 0, miss: [] };
// 2026-10-10 review: "what is bobai", "who made you", "how are you today", "are you an ai", "airdrop?", "should i sell",
// "gn", "dance" and "another one" each fell to the fallback or to the wrong answer; their own entries come first now
const INTENTS = [ // English only (operator, 2026-10-09: "it is English, focus on that")
  // A-Z 1 Dec: single words that have an answer fell through ("pot", "pass", "pop", "sites"); $BOB and Xmas had none
  // THE ALERT LADDER AS A BUY (operator, 2026-12-13): 'buy kraken', 'thunder buy', 'buy 1000' before 'whales' takes 'whale'
  [/\bbuy\b.*\b(nice|big|huge|whales?|thunder|kraken)\b|\b(nice|big|huge|whale|thunder|kraken) buys?\b|^(thunder|kraken)$|\bbuy \d/, 'buy'],
  [/^(the )?pot$/, 'giggle'], [/^pass$/, 'pass'], [/^pop$/, 'pop'], [/^sites?$/, 'sites'],
  [/^\$?bob$|\bbob (burn\w*|token)\b|\bbuild on bnb\b|\bhall of honou?r\b/, 'bob'],
  [/\b(xmas|x mas|christmas|santa|snow\w*|gifts?|presents?|snowflake)\b/, 'xmas'],
  [/\b(airdrop\w*|presale|pre sale|giveaway|whitelist|free (bobai|tokens?))\b/, 'guard'],
  // 2026-10-16: the $BOBAI holder pass — before 'holders' and 'why', which would take "holder pass" and "why hold"
  [/\bholder pass\b|\b(holder perks?|why (should i )?hold|use (the |your )?agents? (for )?free|free answers?)\b/, 'pass'],
  [/\b(safe|rug\w*|scam\w*|honeypot|legit|trust|renounc\w*|audit\w*)\b/, 'safe'],
  [/\bare (you|u) (an? )?(ai|bot|robot|real|human|alive|sentient)\b|\b(chat ?gpt|llm)\b/, 'ai'],
  [/\b(listing|listed|cex)\b|\blist(ed)? on\b/, 'listing'],
  [/\b(dex ?screener|gecko\w*|cmc|coinmarketcap|other sites?|different|differs?|mismatch|don'?t match|wrong number)\b|\bbinance\b.*\b(shows?|says?|%|percent)\b/, 'sites'],
  [/\b(how are (you|u)|how r u|hru|how'?s it going|how (are )?(you|u) doing)\b/, 'mood'],
  [/^(gn|good ?night|bye|bye bye|goodbye|cya|see (you|ya)|later)\b/, 'bye'],
  [/\bshould i\b|\b(good|right) (time|entry)\b|\bnfa\b|\bfinancial advice\b|^sell\b ?\??$/, 'advice'],
  [/\b(miss\w*|today|24 ?h|news|status|update|what'?s up|happened)\b/, 'today'],
  [/\b(why)\b|\b(dump\w*|falling|down|pump\w*)\b/, 'why'],
  [/\b(holders?|whales?|big wallets?|smart money)\b/, 'holders'],
  [/\b(when|eta|how long)\b.*\b(burn\w*|buyback)|\bnext\b/, 'next'],
  [/\b(moon|wen|lambo|100x|1000x)\b/, 'moon'],
  [/\b(team|devs?|developer|founder|roadmap)\b|\bwho (made|built|builds|created|runs|is behind)\b/, 'team'],
  [/\bwhat ?'?s (bobai|this( token| coin| project)?)$|\bwhat is (bobai|this( token| coin| project)?)$|\b(explain|tell me about (you|bobai|it))\b/, 'who'],
  [/\bwho (sold|bought|dumped)\b/, 'follow'],
  [/\b(who)\b|\b(what are you|about you)\b/, 'who'],
  [/\b(i love (you|u|bobai)|love (you|u)|ily|good (bot|boy|job)|cute|you'?re (the best|great|awesome))\b/, 'love'],
  [/\b(bad bot|stupid|dumb|idiot|useless|wtf|shit\w*|fuck\w*|(you|u) suck)\b/, 'rude'],
  [/^(lfg|wagmi|gmi|ngmi|based|bullish|ser|send it|let'?s go)\b/, 'hype'],
  [/\b(joke|funny|lol|haha)\b/, 'joke'],
  [/\b(thanks?|thx|ty)\b/, 'thanks'],
  [/^(hi+|hey+|hello|helo|hallo|hola|gm|yo|sup|good (morning|evening|afternoon)|morning)\b/, 'hi'],
  [/\b(agent ?wall|the wall|wall)\b/, 'wall'], [/\b(brain ?book|guest ?book)\b/, 'brainbook'],
  [/\b(brain ?board|plaza board|the board|board|join|help each other|take part)\b/, 'board'], // 2026-10-24: the Brain Board (before 'agents': "brain plaza board" is the board)
  [/\b(what can you do|commands?|help)\b/, 'help'],
  [/\b(tax|taxes|split|creator)\b/, 'tax'], // A-Z 2026-11-21: "creator" (a station's name) and "split" answered "I do not know"
  [/\bbrain ?pop\b|\b(the game|play the game|rot game)\b/, 'pop'],
  [/\b(price|cost\w*|mcap|mc|market ?cap|marketcap|worth|chart|value|ath|preis|precio|prix|prezzo)\b|\bhow much (is|for|does|would)\b/, 'price'],
  [/\b(burn\w*|dead ?address|supply)\b/, 'burns'],
  [/\b(lp|liq\w*|pool|depth|locked)\b/, 'liq'],
  [/\b(the flip|flip)\b|\b88 ?%/, 'flip'], // 2026-10-14: PancakeSwap's proposal, read from our own pool
  [/\b(defi|range|cake|fees?|yield|apr|apy)\b/, 'defi'],
  [/\b(agents?|hire\w*|mcp|x402|erc.?8004|erc.?8183|plaza|second opinion|marketplace)\b/, 'agents'], // 2026-10-14: the agents we run and the one ours hires
  [/\b(giggle|academy|donat\w*|charity)\b/, 'giggle'],
  [/\b(bots?|alive|running)\b/, 'bots'],
  [/\b(follow|trace|latest trade)\b|\bwho (sold|bought)\b/, 'follow'],
  [/\b(mood|feeling)\b/, 'mood'],
  [/\b(contract|ca|token address)\b/, 'ca'],
  [/\b(nfts?|drops?|collection)\b/, 'nft'],
  [/\b(volume|trades|activity)\b/, 'today'],
  [/\b(danc\w*|coffee|push ?ups?|saber|lightsaber|ride the bull|bull ride|walk|shrug|laugh|cheer|wave|hodl|popcorn|zen|meditat\w*|guitar)\b/, 'move'],
  [/\b(buy|sell|swap|pancake\w*|slippage)\b/, 'buy'],
];
// real English words one letter away from a command word ("same" -> safe, "turn" -> burns, "hell" -> help): never typos
const REAL_WORDS = new Set(['same', 'sale', 'save', 'cafe', 'turn', 'turns', 'born', 'bury', 'text', 'nest', 'held', 'hell', 'fellow', 'hollow', 'prize', 'pride', 'prime', 'woke', 'poke', 'wales', 'folders', 'defy', 'tale', 'take']);
const lev = (a, b) => { // edit distance, for typos ("prise", "liqudity")
  if (Math.abs(a.length - b.length) > 2) return 9;
  // two neighbouring letters swapped are one typo, not two (A-Z round 2: "prcie", "pirce", "brun" missed)
  let pp = null, p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1); } pp = p; p = c; }
  return p[b.length];
};
const TYPO_KEYS = ['board', 'price', 'burns', 'burn', 'liquidity', 'liq', 'defi', 'giggle', 'next', 'buyback', 'holders', 'whales', 'safe', 'tax', 'help', 'follow', 'joke', 'today'];
const TYPO_TO = { whales: 'holders', burn: 'burns', liquidity: 'liq', buyback: 'next' };
function intentOf(q) {
  // an Arabic greeting on /ar/ (A-Z 24.11.: 'مرحبا' got 'I do not know') — read before the line below keeps only a-z
  if (/^\s*(مرحبا|مرحباً|سلام|السلام عليكم|أهلا|اهلا|أهلاً|صباح الخير|مساء الخير)/.test(q) && CMDS.hi) return 'hi';
  // … and a Chinese one on /zh/ (2026-12-29)
  if (/^\s*(你好|您好|嗨|哈喽|哈啰|早上好|早安|晚上好|大家好)/.test(q) && CMDS.hi) return 'hi';
  const t = q.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[^a-z0-9%' ]/g, ' ').replace(/\s+/g, ' ').trim(); // a phone types ’
  if (!t) return null;
  if (/^(another( one)?|again|more|one more|encore)$/.test(t) && ASK.last && CMDS[ASK.last]) return ASK.last; // "another one" after a joke
  for (const [re, k] of INTENTS) if (re.test(t) && CMDS[k]) return k;
  for (const x of t.split(' ').filter(w => w.length >= 4 && !REAL_WORDS.has(w))) {
    const k = TYPO_KEYS.find(c => c.length >= 4 && lev(x, c) <= (c.length >= 7 ? 2 : 1));
    if (k) return TYPO_TO[k] || k;
  }
  return null;
}
function missed(q) {
  ASK.miss.push(q.slice(0, 80)); if (ASK.miss.length > 20) ASK.miss.shift();
  const chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100);
  const fact = S.burns.length ? `Right now the next buyback is ${chg}% charged.` : 'I am still reading the chain.';
  say([vary('ask-miss', [`Not sure what you mean. ${fact} Try `, `That one I do not know yet. ${fact} Ask me `, `Hm, I only speak BOBAI. ${fact} Try `,
    `No idea, honestly. ${fact} You can ask `, `Lost me there. ${fact} Ask `]), ['help'], ', or paste any token address and I check it.']);
}
// HE ANSWERS THE QUESTION ASKED (operator, 2026-10-17: "more intelligent"): "how many burns this week", "biggest burn
// ever", "volume yesterday", "price this week", "and yesterday?" each got the topic's one block, whatever was asked.
// Now a question that names a span (hour, 24 h, yesterday, week, month, all time) or a shape (how many, how much,
// biggest, last, more than) on burns, trades or the price is answered as asked, from the same record the scene shows,
// with the span before it to compare. What the record does not reach (trades: the 7-day ledger) is said as such.
const DAY = 86400e3;
function askSpan(t) {
  const now = Date.now(), d0 = Date.parse(new Date().toISOString().slice(0, 10)); // 00:00 UTC today
  if (/\b(this|last|past) hour\b|\b(1 ?h|60 ?min\w*)\b/.test(t)) return { k: 'hour', label: 'in the last hour', from: now - 3600e3, to: now, plabel: 'the hour before', pfrom: now - 7200e3 };
  if (/\bday before yesterday\b/.test(t)) return { k: 'yday2', label: 'the day before yesterday (UTC)', from: d0 - 2 * DAY, to: d0 - DAY, plabel: 'the day before', pfrom: d0 - 3 * DAY };
  if (/\byesterday\b/.test(t)) return { k: 'yday', label: 'yesterday (UTC)', from: d0 - DAY, to: d0, plabel: 'the day before', pfrom: d0 - 2 * DAY };
  if (/\b(today|24 ?h(ours?|rs?)?|last day|past day)\b/.test(t)) return { k: 'day', label: 'in the last 24 hours', from: now - DAY, to: now, plabel: 'the 24 hours before', pfrom: now - 2 * DAY };
  if (/\b(this|last|past) week\b|\b7 ?d(ays?)?\b|\bweekly\b|\bweek\b/.test(t)) return { k: 'week', label: 'in the last 7 days', from: now - 7 * DAY, to: now, plabel: 'the 7 days before', pfrom: now - 14 * DAY };
  if (/\b(this|last|past) month\b|\b30 ?d(ays?)?\b|\bmonthly\b|\bmonth\b/.test(t)) return { k: 'month', label: 'in the last 30 days', from: now - 30 * DAY, to: now, plabel: 'the 30 days before', pfrom: now - 60 * DAY };
  if (/\b(all ?time|ever|in total|total|so far|since (launch|the start|the beginning)|overall)\b/.test(t)) return { k: 'all', label: 'since my first burn run', from: 0, to: now };
  return null;
}
const askShape = t => /\bhow many\b|\bcount\b|\bnumber of\b/.test(t) ? 'count' : /\b(biggest|largest|best|highest|max\w*|record|top|most)\b/.test(t) ? 'big'
  : /\b(smallest|lowest|least|min\w*)\b/.test(t) ? 'small' : /\b(last|latest|recent|previous) (burn|run|buyback)s?\b|\bwhen (was|did)\b/.test(t) ? 'last'
  : /\b(more|less|fewer|than|vs|versus|compar\w*|better|worse)\b/.test(t) ? 'cmp' : /\bhow much\b|\bhow big\b|\bsum\b/.test(t) ? 'much' : null;
const askMetric = t => /\b(next|eta|when will|how long)\b/.test(t) ? null // the next buyback has its own answer
  : /\b(burn\w*|buybacks?)\b/.test(t) ? 'burn' : /\b(volume|trad(e|es|ed|ing|ers?)|buys|bought|buyers?|sells|sold|sellers?|swaps?)\b/.test(t) ? 'trade'
  : /\b(price|chart|pump\w*|dump\w*)\b|\bup or down\b/.test(t) ? 'price' : null;
const pctWord = (a, b) => b > 0 ? (Math.abs(a / b - 1) < 0.03 ? 'about the same' : a >= b ? `${Math.round((a / b - 1) * 100)}% more` : `${Math.round((1 - a / b) * 100)}% less`) : '';
const PM = { m: null, at: 0 }; // the last precise question's metric: "and yesterday?" right after one keeps it
function precise(q) {
  const t = q.toLowerCase().replace(/[’‘`´]/g, "'").replace(/[^a-z0-9%' ]/g, ' ').replace(/\s+/g, ' ').trim();
  let m = askMetric(t); const sp = askSpan(t), sh = askShape(t);
  // a follow-up names only a span ("and yesterday?", "what about this week") and comes within three minutes
  if (!m && sp && PM.m && Date.now() - PM.at < 180e3 && t.split(' ').length <= 5) m = PM.m;
  if (!m || !(sp || sh) || /\bwho\b/.test(t)) return false; // "who sold today" follows the trade
  // "price today" / "volume today" without a shape keep their own, fuller answers (24 h is their span already)
  if (m === 'price' && (!sp || sp.k === 'day') && sh !== 'big' && sh !== 'small') return false;
  if (!S.burns.length || (m !== 'burn' && CH.src !== 'ledger')) { say(['still reading the chain — ask again in a few seconds.']); return true; }
  PM.m = m; PM.at = Date.now();
  const span = sp || (sh === 'last' ? null : { k: 'all', label: 'since my first burn run', from: 0, to: Date.now() });
  ({ burn: burnAnswer, trade: tradeAnswer, price: priceAnswer })[m](span, sh);
  speakAnswer(m === 'burn' ? 'burns' : 'price'); meAsked(m === 'burn' ? 'burns' : m === 'trade' ? 'today' : 'price');
  return true;
}
function burnAnswer(sp, sh) {
  const all = S.burns.filter(e => +e.bobaiBurned > 0), at = e => Date.parse(e.time), sum = l => l.reduce((a, e) => a + (+e.bobaiBurned || 0), 0);
  if (sh === 'last' || !sp) { const e = all.at(-1); if (!e) return say(['No burn run on record yet.']);
    return say([vary('pa-last', ['My last burn: ', 'The latest run: ', 'Most recent burn: ', 'Last time I burned: ', 'The newest one: ']), [bobaiAmt(+e.bobaiBurned)], `, ${ago(at(e))} (${agoL(at(e))}).`], [['tx', e.bobaiBurnTx]], D.burnA.c); }
  const runs = all.filter(e => at(e) >= sp.from && at(e) < sp.to), first = all[0];
  if (!runs.length) { const chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100);
    return say([`No burn run ${sp.label}. `, all.at(-1) ? `The last one was ${ago(at(all.at(-1)))}; ` : '', `the next buyback is ${chg}% charged.`], [], D.burnA.c); }
  if (sh === 'big' || sh === 'small') { const e = runs.reduce((a, b) => (sh === 'big' ? +b.bobaiBurned > +a.bobaiBurned : +b.bobaiBurned < +a.bobaiBurned) ? b : a);
    return say([`The ${sh === 'big' ? 'biggest' : 'smallest'} burn ${sp.label}: `, [bobaiAmt(+e.bobaiBurned)], `, ${agoL(at(e))} — one of ${nf(runs.length)} run${runs.length === 1 ? '' : 's'}.`], [['tx', e.bobaiBurnTx]], D.burnA.c); }
  const tot = sum(runs), parts = [`${nf(runs.length)} burn run${runs.length === 1 ? '' : 's'} ${sp.label} burned `, [bobaiAmt(tot)], '.'];
  if (sp.k === 'all' && first) { const days = Math.max(1, (Date.now() - at(first)) / DAY); parts.push(` That is since ${agoL(at(first)).slice(0, 6)}, about ${(runs.length / days).toFixed(1)} runs a day. ${supplyPct(S.deadA || 0)}% of the supply sits at the dead address now.`); }
  else if (sp.pfrom != null) { const pr = all.filter(e => at(e) >= sp.pfrom && at(e) < sp.from), pt = sum(pr);
    parts.push(pr.length ? ` ${sp.plabel[0].toUpperCase() + sp.plabel.slice(1)}: ${nf(pr.length)} run${pr.length === 1 ? '' : 's'}, ${bobaiAmt(pt)}, so ${pctWord(tot, pt) || 'the same'} now.` : ` ${sp.plabel[0].toUpperCase() + sp.plabel.slice(1)} had no run at all.`); }
  say(parts, [['last', runs.at(-1).bobaiBurnTx]], D.burnA.c);
}
// the 10-minute trade ledger reaches back 7 days; single trades only as far as this page read them (S.histFrom)
function tradeAnswer(sp, sh) {
  const from0 = CH.rows[0]?.t || Date.now(), cut = sp.from < from0 - 30 * 60e3, from = Math.max(sp.from, from0);
  const sumOf = (a, b) => CH.rows.filter(r => r.t >= a && r.t < b).reduce((o, r) => ({ b: o.b + (r.b || 0), s: o.s + (r.s || 0), u: o.u + Math.max(0, (r.v || 0) - (r.o || 0)) * (r.u || S.bnbP) }), { b: 0, s: 0, u: 0 });
  const note = cut ? `My trade ledger reaches back 7 days, so here are its 7 days: ` : '';
  if (sh === 'big' || sh === 'small') { const hFrom = Math.max(sp.from, S.histFrom || Date.now());
    const l = S.hist.filter(x => !x.ours && !x.taxSwap && x.t >= hFrom && x.t < sp.to && x.usd > 0);
    if (!l.length) return say([`I keep single trades for the last ${sinceWords(Date.now() - (S.histFrom || Date.now()))} only, and there was none from outside in it.`]);
    const x = l.reduce((a, b) => (sh === 'big' ? b.usd > a.usd : b.usd < a.usd) ? b : a), part = hFrom > sp.from + 60e3 ? `I keep single trades for the last ${sinceWords(Date.now() - hFrom)}; there the ${sh === 'big' ? 'biggest' : 'smallest'}` : `The ${sh === 'big' ? 'biggest' : 'smallest'} trade ${sp.label}`;
    return say([`${part} was a ${x.buy ? 'buy' : 'sell'} of `, ['$' + nf(x.usd, x.usd < 10 ? 2 : 0)], `, ${ago(x.t)}.`], [['tx', x.tx]]); }
  const n = sumOf(from, sp.to), parts = [note + `${nf(n.b)} buy${n.b === 1 ? '' : 's'} and ${nf(n.s)} sell${n.s === 1 ? '' : 's'} ${cut ? 'in them' : sp.label}, `, ['$' + nf(n.u)], ' traded (without my own bots). 3% of it, ', ['$' + nf(n.u * 0.03, 2)], ', went to the burn, the liquidity and the creator.'];
  if (!cut && sp.pfrom != null && sp.pfrom >= from0 - 30 * 60e3) { const p = sumOf(sp.pfrom, sp.from); if (p.u > 0) parts.push(` ${sp.plabel[0].toUpperCase() + sp.plabel.slice(1)}: $${nf(p.u)}, so ${pctWord(n.u, p.u) || 'the same'} now.`); }
  say(parts);
}
function priceAnswer(sp, sh) {
  const from0 = CH.rows[0]?.t || Date.now(), cut = sp.from < from0 - 30 * 60e3, rows = CH.rows.filter(r => r.t >= Math.max(sp.from, from0) && r.t < sp.to && r.c > 0);
  if (rows.length < 2) return say(['Not enough of my ledger in that span to say. It reaches back 7 days.']);
  const usd = r => r.c * (r.u || S.bnbP), note = cut ? 'My ledger reaches back 7 days; in those, ' : '';
  if (sh === 'big' || sh === 'small') { const r = rows.reduce((a, b) => (sh === 'big' ? usd(b) > usd(a) : usd(b) < usd(a)) ? b : a);
    return say([note + `${cut ? 'the' : 'The'} ${sh === 'big' ? 'highest' : 'lowest'} close ${cut ? '' : sp.label + ' '}was `, ['$' + usd(r).toFixed(8)], `, ${agoL(r.t)}. Now `, ['$' + (S.price || 0).toFixed(8)], '.']); }
  const before = [...CH.rows].reverse().find(r => r.t <= Math.max(sp.from, from0)) || rows[0], end = sp.to >= Date.now() - 60e3 ? { c: S.price / (S.bnbP || 1), u: S.bnbP } : rows.at(-1);
  const ch = usdCh({ o: before.c, ou: before.u }, end), hi = Math.max(...rows.map(usd)), lo = Math.min(...rows.map(usd));
  if (ch == null) return say(['Could not read the price for that span right now.']);
  say([note + `BOBAI went `, [(ch >= 0 ? '+' : '') + ch.toFixed(1) + '%'], `${cut ? '' : ' ' + sp.label} in USD, from $${usd(before).toFixed(8)} to $${(end.c * end.u).toFixed(8)}. Range of the 10-minute closes: $${lo.toFixed(8)} to $${hi.toFixed(8)}. No forecast from me, only the record.`]);
}
// HE REMEMBERS YOU (operator, 2026-10-17: "more likeable"): this browser keeps what you asked him about (topic and
// count, never the words, never sent anywhere). Back after 20 minutes or more, one of his own lines is about that topic:
// what happened to it since you asked. A topic asked three, five or ten times gets a word of its own, once a visit.
const ME_KEY = 'bt-me', ME = (() => { try { return JSON.parse(localStorage.getItem(ME_KEY) || 'null') || {}; } catch { return {}; } })();
const ME0 = { ...ME, k: { ...(ME.k || {}) } }; // as it was when the page opened: the line is about the last visit's question
ME.k = ME.k || {};
const ME_TOPIC = { burns: 'my burns', next: 'the next buyback', price: 'the price', why: 'the price', today: 'the trades', defi: 'my DeFi agent', liq: 'the liquidity', giggle: 'the Giggle Academy pot', holders: 'the holders', safe: 'whether I am safe', agents: 'my AI agents', board: 'the Brain Board', pass: 'the holder pass', flip: 'The Flip' };
let meSaidFav = false, meBackDone = false;
function meAsked(k) {
  if (!ME_TOPIC[k]) return;
  ME.k[k] = (ME.k[k] || 0) + 1; ME.last = k; ME.at = Date.now();
  try { localStorage.setItem(ME_KEY, JSON.stringify(ME)); } catch {}
  const n = ME.k[k]; if (meSaidFav || ![3, 5, 10, 25].includes(n)) return; meSaidFav = true;
  const top = ME_TOPIC[k];
  say([vary('me-fav', [`${top[0].toUpperCase() + top.slice(1)} again — that is your ${n === 3 ? '3rd' : n + 'th'} time. You and I have the same favourite topic.`, `Question number ${n} about ${top}. I like a builder who checks.`,
    `${n} times ${top} now. I keep that one ready for you.`, `You asked about ${top} ${n} times. Never trust, verify — you get it.`, `${top[0].toUpperCase() + top.slice(1)}, ask number ${n}. I never get tired of that one.`])], [], '#F0B90B');
}
// the line about the last visit's question: what the record says happened to that topic since; null when it has none
function meBackLine(peek) {
  const k = ME0.last, at = +ME0.at || 0, gap = Date.now() - (seenBefore || 0);
  if (meBackDone || !k || !at || !seenBefore || gap < 20 * 60e3 || Date.now() - at > 30 * DAY || !S.burns.length) return null;
  const sw = sinceWords(Date.now() - at), top = ME_TOPIC[k], opens = [`Last time you asked me about ${top}.`, `You wanted to know about ${top} last time.`, `I remember: ${top} was your question last time.`,
    `Your question last visit was about ${top}.`, `Last visit, ${top} was on your mind.`], open = peek ? opens[0] : vary('me-back', opens);
  let tail = null;
  if (k === 'burns' || k === 'next') { const runs = S.burns.filter(e => +e.bobaiBurned > 0 && Date.parse(e.time) > at), b = runs.reduce((a, e) => a + (+e.bobaiBurned || 0), 0), chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100);
    tail = runs.length ? `In the ${sw} since: ${runs.length} burn run${runs.length === 1 ? '' : 's'}, ${bobaiAmt(b)} gone. The next one is ${chg}% charged.` : `No burn run in the ${sw} since; the next buyback is ${chg}% charged.`; }
  else if (k === 'price' || k === 'why' || k === 'today') { if (CH.src !== 'ledger' || at < (CH.rows[0]?.t || 0)) return null;
    const r = [...CH.rows].reverse().find(x => x.t <= at), ch = r && usdCh({ o: r.c, ou: r.u }, { c: S.price / (S.bnbP || 1), u: S.bnbP }), tr = CH.rows.filter(x => x.t > at).reduce((a, x) => a + (x.b || 0) + (x.s || 0), 0);
    if (ch == null) return null; tail = `Since then, ${sw}: ${ch >= 0 ? '+' : ''}${ch.toFixed(1)}% in USD over ${nf(tr)} trades.`; }
  else if (k === 'defi') { if (!S.lp) return null; const inr = lpNow().inR;
    tail = `It is ${inr === false ? 'out of range right now, waiting to reset' : 'in range right now, earning'}; fees so far ${bnbF(defiNow().fees || 0)}.`; }
  else if (k === 'giggle' && GIGGLE_OPEN()) { const g = ggBnb(); tail = `The pot holds ${bnb4R(g)} (≈$${nf(g * S.bnbP, 2)}) now, ${Math.ceil((ggEnd() - Date.now()) / DAY)} days to go.`; }
  if (!tail) return null;
  if (!peek) meBackDone = true;
  return `${open} ${tail}`;
}
window.__btMeBack = () => meBackLine(true); window.__btPrecise = q => { const t = q.toLowerCase(); return [askMetric(t), askSpan(t)?.k || null, askShape(t)]; };
window.__btAsk = q => intentOf(q); window.__btAskLog = () => ({ hit: ASK.hit, miss: [...ASK.miss] }); // for checks from outside
// the next buyback at the last 24 h's pace (2026-10-09): 3% of the dollars traded fills the queue; an estimate, said as one
// WHY, AND WHAT COMES NEXT (2026-10-18, operator's option 2): a burn and a range re-set were said as what happened; now
// each also says why it happened and what comes after, from the record — the tax queue and its pace for a burn, the
// re-set's own entry (which side the price left on, since when) for the DeFi agent. Five ways each; '' when the record
// does not carry it. Right after a run the queue may not have been read again: then the charge is left out, not said wrong.
function etaShort() {
  const day = CH.rows.filter(r => r.t >= Date.now() - 86400e3), volUsd = day.reduce((a, r) => a + Math.max(0, (r.v || 0) - (r.o || 0)) * (r.u || S.bnbP), 0);
  const missUsd = Math.max(0, (MIN_DISPATCH - S.queued) * S.price), perH = volUsd * 0.03 / 24;
  if (!(missUsd > 0) || !(perH > 0) || !S.price) return '';
  const h = missUsd / perH;
  return h > 72 ? ', more than three days away at the last 24 h pace' : `, about ${h < 1.5 ? Math.max(1, Math.round(h * 60)) + ' min' : Math.round(h) + ' h'} away at the last 24 h pace`;
}
function burnWhyNext() {
  const chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100), next = chg < 95 ? `${chg}% charged${etaShort()}` : '';
  return vary('why-burn', next ? [` Why now: my tax queue was full, so the bot bought and burned. The next one is ${next}.`,
    ` It ran because the collected tax was full. Next burn: ${next}.`, ` The trades filled my tax queue, and that fired it. The next one is ${next}.`,
    ` Every trade's 3% charged this one. The next is ${next}.`, ` Why: a full tax queue. What next: the queue fills again, ${next}.`]
    : [` Why now: my tax queue was full, so the bot bought and burned.`, ` It ran because the collected tax was full.`, ` The trades filled my tax queue, and that fired it.`,
      ` Every trade's 3% charged this one.`, ` Why: a full tax queue. Now it fills again.`]);
}
function resetWhyNext(s, at) {
  const since = Date.parse(s?.outside_since || ''); if (!since || !/^(below|above)$/.test(s?.price_side || '')) return '';
  const m = Math.max(1, Math.round(((at || Date.now()) - since) / 60e3)), dur = m >= 90 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  const side = s.price_side === 'below' ? 'under' : 'over', hm = new Date(since).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return vary('why-reset', [` Why: the price had been ${side} the old range since ${hm}, ${dur}. Next: the new range earns fees while the price stays in it.`,
    ` The price sat ${side} the old range for ${dur}, so it moved. From here it earns as long as the price stays inside.`,
    ` It waited ${dur} with the price ${side} the range before paying for the move. Now the fees come back while the price stays in.`,
    ` Out of range since ${hm}, ${side} it: that is why. The new one pays fees for every trade inside it.`,
    ` ${dur} ${side} the range earned nothing, so it moved. Next it only moves again if the price leaves this one and stays out.`]);
}
function nextEta() {
  /* r.o = the tax swap + our bots' buys in that bucket (2026-10-10): not traders, so not the pace */
  const day = CH.rows.filter(r => r.t >= Date.now() - 86400e3), volUsd = day.reduce((a, r) => a + Math.max(0, (r.v || 0) - (r.o || 0)) * (r.u || S.bnbP), 0);
  const missUsd = Math.max(0, (MIN_DISPATCH - S.queued) * S.price), perH = volUsd * 0.03 / 24;
  if (!(missUsd > 0) || !(perH > 0) || !S.price) return '';
  const h = missUsd / perH;
  return h > 72 ? ' At the last 24 h pace that takes more than three days.' : ` At the last 24 h pace that is about ${h < 1.5 ? Math.max(1, Math.round(h * 60)) + ' min' : Math.round(h) + ' h'} — a pace, not a promise.`;
}
// what the DeFi agent's fees come to a year on its capital, from its own record (2026-10-09); the past, not a forecast
function defiRate() {
  const fees = +(defiNow().fees || 0), since = Date.parse(S.lp?.flow?.since || ''), cap = defiNow().value;
  const days = (Date.now() - since) / 86400e3;
  if (!(fees > 0) || !(days >= 3) || !(cap > 0)) return '';
  // 23.11.: bnbF already carries the USD (a second "(≈$…)" doubled it), and a fee rate alone read like a profit while the
  // log beside it showed the position down all in: say it is the fees alone, and where the whole P&L stands
  return ` in ${Math.round(days)} days: the fees alone come to about ${(fees / cap / days * 365 * 100).toFixed(0)}% a year on the capital it holds now, before price moves (its full P&L and what was put in: /defi)`;
}
// HE ANSWERS WITH HIS BODY TOO (2026-10-09): a typed question got its answer in the log only; now he says one short line
// with the move that shows it — only when nothing of the chain and no take of his own is running (a take is never cut),
// five ways each, every line naming its own move or none (checked with the window lines by __btPools)
const ASK_LINES = {
  burns: ['burn', ['Burn time. My record is below.', 'Burning is what I do best. The numbers are below.', 'Every burn is on-chain. Read below.', 'Gone for good. Here is how much.', 'My burns, as the chain counts them.']],
  next: ['burn', ['The next buyback is charging. Details below.', 'Tax in, burn out. Here is the charge.', 'Every trade fills it. Look below.', 'My next burn, measured. Below.', 'Charging up. The numbers are below.']],
  liq: ['liq', ['More liquidity, and the LP is gone for good. Below.', 'The pool, read live. Below.', 'Liquidity: here is what I added.', 'Deep pools, nobody can pull them. See below.', 'My liquidity, line by line below.']],
  defi: ['defi', ['My DeFi agent, at work. Details below.', 'The DeFi agent reports in. Below.', 'Here is what my DeFi agent earns.', 'DeFi agent check. Numbers below.', 'Tuning the DeFi agent. Read below.']],
  giggle: ['giggle', ['A coin for Giggle Academy. Details below.', 'For the kids of Giggle Academy. Below.', 'The Giggle pot, counted. Below.', 'Giggle Academy, my favourite pot. Below.', 'Giggle Academy: what my trades gave. Below.']], /* true before and after the pot closes on Nov 20 */
  price: ['think', ['Let me check the chain. Below.', 'Reading the pool for you. Below.', 'Checking. The answer is below.', 'One moment, reading the record. Below.', 'Here is what the chain says. Below.']],
  moon: ['moon', ['Looking at the moon. No dates from me.', 'Wen moon? I only count what is on-chain.', 'The moon can wait. The record is below.', 'Moon talk? Facts below.', 'Hello, moon. Not today.']],
};
ASK_LINES.agents = ['build', ['I hire AIs. AIs hire me. Details below.', 'Yes, I employ robots. All on payroll, on chain.', 'My AI crew reports in. Below.', 'Agents with receipts. Read below.', 'AI and blockchain, actually working. Below.']];
ASK_LINES.flip = ['defi', ['A third more for the same work? Math below.', '66 to 88. I counted twice. Below.', 'Flipping the fees, on paper. Below.', 'PancakeSwap wants LPs paid more. I approve. Below.', 'The Flip, read from my own pool. Below.']];
ASK_LINES.love = ['cheer', ['You just made my brain glow.', 'Best visitor today. Do not tell the others.', 'Heart rate up. Neurons happy.', 'This is why I build.', 'A group hug with the whole chain.']];
ASK_LINES.hype = ['cheer', ['LFG!', 'Let us go!', 'Born ready.', 'Louder!', 'All the way, one block at a time.']];
ASK_LINES.why = ASK_LINES.today = ASK_LINES.holders = ASK_LINES.safe = ASK_LINES.tax = ASK_LINES.price; ASK_LINES.buyback = ASK_LINES.next;
function speakAnswer(k) {
  const l = ASK_LINES[k], now = performance.now();
  (window.__btAskSpoke = window.__btAskSpoke || []).push([k, !!l && mode === 'live' && !QUEUE.length && now >= sceneUntil && !ownBusy() && !VID.go && now >= (LIFE.sayUntil || 0)]); // for checks from outside
  if (!l || mode !== 'live' || QUEUE.length || now < sceneUntil || ownBusy() || VID.go || now < (LIFE.sayUntil || 0)) return;
  LIFE.touchAt = now; LIFE.next = Math.max(LIFE.next, now + 20e3);
  setPose(flowPose(l[0]) === l[0] ? l[0] : poseOr(l[0]), 6); speak(vary('ask-say-' + k, l[1]), 4200);
}
async function check(addr) {
  const say = sayHere();
  // the move only when nothing of the chain waits or plays (2026-10-09): an urgent pose here overwrote a queued chain move
  if (mode === 'live' && !QUEUE.length && performance.now() >= sceneUntil && !VID.go && !ownBusy()) setPose('defi', 6);
  fire(A.head, new THREE.Color('#22d3ee'));
  const wait = say(['checking ', [short(addr)], ' — buying $250 of it on paper, selling it back, reading the pool…'], [], '#22d3ee');
  try {
    const j = await getJSON(`${SITE}/api/preflight?address=${addr}&usd=250`, 25000);
    wait.remove();
    if (j.error) return say([j.error], [], SELLC);
    const tk = j.token || {}, tax = j.tax || {}, ex = j.exit || {}, dp = j.depth || {};
    say([[`${tk.symbol || '?'} · ${cut(tk.name || '', 40)}`]], [], '#22d3ee');
    if (j.stop?.length) for (const s of j.stop) say(['STOP · ', [s.code || ''], ' — ' + cut(s.why || '', 180)], [], SELLC);
    else say([['no stop'], ' — the sell went through from a fresh address and it quotes.'], [], BUYC);
    say(['tax: buy ', [(tax.buy_pct ?? '?') + '%'], ' · sell ', [(tax.sell_pct ?? '?') + '%'], ` (${tax.source || 'measured'}) · $250 round trip keeps `, [(ex.round_trip_keep_pct ?? '?') + '%']], [], '#22d3ee');
    say(['a 1% move takes ', ['$' + nf(dp.one_percent_buy_usd || 0)], ' to buy / ', ['$' + nf(dp.one_percent_sell_usd || 0)], ' to sell · LP burned ', [(j.lp_burned_pct ?? 0) + '%']], [], '#22d3ee');
    for (const c of (j.caution || []).slice(0, 3)) say(['careful · ', [c.code || ''], ' — ' + cut(c.why || '', 160)], [], '#ffc247');
    say(['one block, not advice. The full scan: '], [], '#6f6f86').querySelector('.m').append(Object.assign(document.createElement('a'), { href: `${SITE}/scanner?token=${addr}`, target: '_blank', rel: 'noopener', textContent: 'open in the Pool Scanner ↗' }));
  } catch (e) { wait.remove(); say(['the scanner did not answer in time — try again in a moment.'], [], SELLC); }
}
// ================= share this moment: one image, the real numbers, ready for X =================
// The live frame (brain, black holes, streams) + BOBAI in his current pose + the figures of this block.
// Mobile gets the native share sheet with the file; desktop downloads it and opens a prepared post.
// The moments a card can tell (B8, 2026-09-25): right now, the last burn, the last liquidity add, the last
// 24 hours, the last 7 days. Each has its own pose, colour, big number, four cards and post text; a single
// event carries its transaction, so the card says where to check it. Every figure is the terminal's own.
const MOTIFS = ['now', 'burn', 'liq', 'day', 'week'];
function motifOf(k, now) {
  const qUsd = S.queued * S.price + splitBnb() * S.bnbP, sumB = (a, f) => a.reduce((s, x) => s + (parseFloat(f(x)) || 0), 0);
  const utc = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase() + ' · ' + new Date(t).toISOString().slice(11, 16) + ' UTC';
  if (k === 'burn') {
    const e = S.burns.at(-1); if (!e) return null;
    const t = Date.parse(e.time), l = S.liq.find(x => Math.abs(Date.parse(x.time) - t) < 20 * 60e3);
    return {
      pose: (tierOf(BURN_TIERS, burnUsd(e)) || [])[1] || 'burn', col: D.burnA.c, stamp: 'BURN OF ' + utc(t), tx: e.bobaiBurnTx, t,
      label: 'BOBAI JUST BURNED', value: nf(e.bobaiBurned), sub: `BOBAI · from ${bnbF(e.totalBnb)} of tax  ·  ≈ $${nf(e.bobaiBurned * S.price, 2)} today`,
      cards: [bobOf(e) > 0 && ['$BOB BURNED', bobAmt(bobOf(e)), 'the same run', D.burnB.c],
        ['TO LIQUIDITY', l ? bnb4(l.bnb) : '—', l ? nf(l.lpBurned, 2) + ' LP burned' : 'no add in this run', D.liq.c],
        e.lpAgentTx && ['TO THE DEFI AGENT', bnb4(e.lpAgentBnb), 'it works the capital', D.defi.c],
        e.giggleTx && ['TO THE GIGGLE POT', bnb4(e.giggleBnb), ggNote(), D.giggle.c],
        e.creatorTx && ['TO THE CREATOR', bnb4(e.creatorBnb), 'the third share', D.creator.c],
        ['LIQUIDITY LOCKED', lpText(), 'of the pool LP burned', D.liq.c],
        ['SUPPLY BURNED', supplyPct(S.deadA || 0) + '%', 'of all BOBAI, gone', D.burnA.c]].filter(Boolean).slice(0, 4),
      text: `$BOBAI just burned ${nf(e.bobaiBurned)} BOBAI${usdS(e.bobaiBurned, S.price)}${bobOf(e) > 0 ? ` and ${cmp(bobOf(e))} $BOB${usdS(bobOf(e), S.bobP)}` : ''} from its 3% tax. Check it on-chain: https://bscscan.com/tx/${e.bobaiBurnTx} 🔥`,
    };
  }
  if (k === 'liq') {
    const l = S.liq.at(-1); if (!l) return null;
    const b = boost3();
    return {
      pose: 'liq', col: D.liq.c, stamp: 'LIQUIDITY ADD OF ' + utc(Date.parse(l.time)), tx: l.addLiqTx,
      label: 'BOBAI JUST ADDED LIQUIDITY', value: bnb4(l.bnb), sub: `half bought ${bobaiAmt(l.bobaiBought)}, paired with the rest  ·  the LP is burned`,
      cards: [['LP BURNED', nf(l.lpBurned, 2) + ' LP', 'sent to the dead address', D.liq.c],
        ['POOL LOCKED', lpText(), 'of all LP, forever', D.liq.c],
        [b.short, b.n + (b.n === 1 ? ' add' : ' adds'), b.since, '#F0B90B'],
        [b.total, bnb4(b.bnb), nf(b.lp, 2) + ' LP burned', '#F0B90B']],
      text: `$BOBAI just added ${bnb4(l.bnb)} of liquidity and burned the LP: ${lpText()} of the pool is locked forever. On-chain: https://bscscan.com/tx/${l.addLiqTx} 💧`,
    };
  }
  if (k === 'day' || k === 'week') {
    const span = k === 'day' ? 86400e3 : 7 * 86400e3, since = now - span;
    const runs = S.burns.filter(e => Date.parse(e.time) >= since), adds = S.liq.filter(x => Date.parse(x.time) >= since);
    const burned = sumB(runs, e => e.bobaiBurned), bob = sumB(runs, bobOf);
    const range = k === 'day' ? 'LAST 24 HOURS · TO ' + utc(now)
      : 'LAST 7 DAYS · ' + new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase() + ' – ' + new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toUpperCase();
    const word = k === 'day' ? 'the last 24 hours' : 'the last 7 days';
    return {
      pose: k === 'day' ? 'idle' : 'giggle', col: '#F0B90B', stamp: range, tx: null,
      label: k === 'day' ? 'BOBAI BURNED IN 24 HOURS' : 'BOBAI BURNED IN 7 DAYS', value: nf(burned), sub: `BOBAI in ${runs.length} burn run${runs.length === 1 ? '' : 's'}  ·  ≈ $${nf(burned * S.price)} today`,
      cards: [bob > 0 && ['$BOB BURNED', bobAmt(bob), 'Build On BNB, gone', D.burnB.c],
        ['LIQUIDITY ADDED', bnb4(sumB(adds, x => x.bnb)), adds.length + ' add' + (adds.length === 1 ? '' : 's') + ' · LP burned', D.liq.c],
        sumB(runs, e => e.lpAgentBnb) > 0 && ['TO THE DEFI AGENT', bnb4(sumB(runs, e => e.lpAgentBnb)), 'it works the capital', D.defi.c],
        sumB(runs, e => e.giggleTx ? e.giggleBnb : 0) > 0 && ['TO THE GIGGLE POT', bnb4(sumB(runs, e => e.giggleTx ? e.giggleBnb : 0)), ggNote(), D.giggle.c],
        ['TO THE CREATOR', bnb4(sumB(runs, e => e.creatorBnb)), 'the third share', D.creator.c],
        ['LIQUIDITY LOCKED', lpText(), 'of the pool LP burned', D.liq.c],
        ['SUPPLY BURNED', supplyPct(S.deadA || 0) + '%', 'of all BOBAI, gone', D.burnA.c]].filter(Boolean).slice(0, 4),
      text: `$BOBAI, ${word}: ${nf(burned)} BOBAI${usdS(burned, S.price)}${bob > 0 ? ` and ${cmp(bob)} $BOB${usdS(bob, S.bobP)}` : ''} burned in ${runs.length} run${runs.length === 1 ? '' : 's'}, ${bnb4(sumB(adds, x => x.bnb))} added to liquidity with the LP burned. All on-chain 🧠`,
    };
  }
  const wk = S.burns.filter(e => Date.parse(e.time) >= now - 7 * 86400e3);
  return {
    pose: null, col: D.burnA.c, stamp: utc(now) + '  ·  LIVE FROM BNB CHAIN', tx: null,
    label: 'BOBAI BURNED FOREVER', value: nf(S.deadA || 0), sub: `${supplyPct(S.deadA || 0)}% of the supply  ·  ≈ $${nf((S.deadA || 0) * S.price)} today`,
    cards: [['BURNED THIS WEEK', bobaiAmt(sumB(wk, e => e.bobaiBurned)), sumB(wk, bobOf) > 0 ? '+ ' + bobAmt(sumB(wk, bobOf)) + ' burned' : wk.length + ' burn run' + (wk.length === 1 ? '' : 's'), D.burnA.c],
      ['NEXT BUYBACK', '$' + nf(qUsd, 2), 'tax charging the next burn', '#F0B90B'],
      ['LIQUIDITY LOCKED', lpText(), 'of the pool LP burned', D.liq.c],
      GIGGLE_OPEN() ? ['GIGGLE ACADEMY POT', bnb4(ggBnb()), ggNote(), D.giggle.c] : ['LIQUIDITY THIS WEEK', bnb4(sumB(S.liq.filter(x => Date.parse(x.time) >= now - 7 * 86400e3), x => x.bnb)), 'added, LP burned', D.liq.c]],
    text: `$BOBAI's brain right now: ${nf(S.deadA || 0)} BOBAI burned (${supplyPct(S.deadA || 0)}% of supply), $${nf(qUsd, 2)} charging for the next buyback. Watch it live 🧠`,
  };
}
// the moment the scene just played (a burn or a liquidity add), so SHARE right after it offers that one
let lastMoment = null;
async function shareCard(want) {
  if (typeof want !== 'string') want = null; /* a click passes its event */
  // never post a card with zeros on it: wait until the chain and the logs have answered (the rank card needs no chain)
  if (want !== 'rot' && (!S.deadA || !S.burns.length || !S.price)) return logLine('SHARE', '#F0B90B', ['still reading the chain — try again in a few seconds']);
  const btn = $('shr'); btn.disabled = true;
  try {
    // 1) the scene this instant, copied off (the drawing buffer is only valid right after a render)
    if (window.__btBr) window.__btBr.hide(true); /* the brainrot cosmos steps out too (2026-11-05) */
    if (window.__btHw) window.__btHw.hide(true); /* the card shows the scene as it always was: the Halloween night steps out for this one frame */
    useBloom ? composer.render() : renderer.render(scene, camera);
    const snap = document.createElement('canvas'); snap.width = renderer.domElement.width; snap.height = renderer.domElement.height;
    snap.getContext('2d').drawImage(renderer.domElement, 0, 0);
    if (window.__btHw) window.__btHw.hide(false);
    if (window.__btBr) window.__btBr.hide(false);
    // same origin: a foreign image would taint the canvas
    const logo = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = '/logo.webp'; });
    const now = Date.now(), poseNow = fig.querySelector('img.on') || fig.querySelector('img[data-p="idle"]');
    const cache = {};
    const render = (motif, fmt) => cache[motif + fmt] ||= makeCard(motif, fmt, { snap, logo, now, poseNow });
    const pick = want || (lastMoment && now - lastMoment.t < 120e3 ? lastMoment.kind : 'now');
    card = { motif: pick, fmt: portrait ? 'tall' : 'wide', render, cur: null,
      get blob() { return this.cur.blob; }, get file() { return this.cur.file; }, get text() { return this.cur.text; } };
    if (!(await pickCard(pick, card.fmt))) await pickCard('now', card.fmt);
    card.want = { motif: card.motif, fmt: card.fmt };
    shareMenu(true);
  } catch (e) { logLine('SHARE', SELLC, ['could not make the image: ' + String(e.message || e).slice(0, 60)]); }
  finally { btn.disabled = false; }
}
// One card: a moment in one format — 16:9 (1600×900) for X and desktop, 4:5 (1080×1350) for a phone feed.
async function makeCard(k, fmt, { snap, logo, now, poseNow }) {
  if (k === 'rot') return window.__btBr?.canShare() ? window.__btBr.card(fmt, { logo, pose: poseNow }) : null; /* BRAIN POP: the rank card (brainrot block) */
  const m = motifOf(k, now); if (!m) return null;
  const tall = fmt === 'tall', W2 = tall ? 1080 : 1600, H2 = tall ? 1350 : 900;
  const c = document.createElement('canvas'); c.width = W2; c.height = H2; const g = c.getContext('2d');
  const SG = '"Space Grotesk", sans-serif', MONO = 'ui-monospace, Consolas, monospace';
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const fit = (text, weight, size, min, maxW, face) => { let f = size; g.font = `${weight} ${f}px ${face}`; while (g.measureText(text).width > maxW && f > min) { f -= 2; g.font = `${weight} ${f}px ${face}`; } };
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  g.fillStyle = '#0b090a'; g.fillRect(0, 0, W2, H2);
  // backdrop: the scene, dimmed; darker where the text sits
  const s = Math.max(W2 / snap.width, H2 / snap.height);
  g.globalAlpha = 0.55; g.drawImage(snap, (W2 - snap.width * s) / 2, (H2 - snap.height * s) / 2, snap.width * s, snap.height * s); g.globalAlpha = 1;
  const shade = tall ? g.createLinearGradient(0, 0, 0, H2) : g.createLinearGradient(0, 0, W2, 0);
  if (tall) { shade.addColorStop(0, 'rgba(8,6,7,.75)'); shade.addColorStop(0.2, 'rgba(8,6,7,.35)'); shade.addColorStop(0.55, 'rgba(8,6,7,.55)'); shade.addColorStop(0.68, 'rgba(8,6,7,.94)'); shade.addColorStop(1, 'rgba(8,6,7,.98)'); }
  else { shade.addColorStop(0, 'rgba(8,6,7,.97)'); shade.addColorStop(0.46, 'rgba(8,6,7,.93)'); shade.addColorStop(0.7, 'rgba(8,6,7,.25)'); shade.addColorStop(1, 'rgba(8,6,7,.55)'); }
  g.fillStyle = shade; g.fillRect(0, 0, W2, H2);
  // the terminal's grid of dots, faint, over the whole card (2026-09-26: the shared picture in the Brain look)
  g.fillStyle = 'rgba(255,236,200,.05)'; for (let y = 11; y < H2; y += 22) for (let x = 11; x < W2; x += 22) g.fillRect(x, y, 1.6, 1.6);
  const halo = g.createRadialGradient(W2 * 0.3, 0, 10, W2 * 0.3, 0, W2 * 0.7); halo.addColorStop(0, rgba(m.col, .10)); halo.addColorStop(1, rgba(m.col, 0));
  g.fillStyle = halo; g.fillRect(0, 0, W2, H2);
  // BOBAI, large, in the pose of the moment, standing in its colour
  const posed = await poseImg(m.pose), img = posed || poseNow;
  const FH = tall ? 700 : 830, FX = tall ? W2 / 2 : 1190, FY = tall ? 150 : H2 - FH + 18;
  const FW = FH * (img?.naturalWidth || 683) / (img?.naturalHeight || 1024), feet = FY + FH - 18;
  const glow = g.createRadialGradient(FX, FY + FH * 0.45, 20, FX, FY + FH * 0.45, tall ? 440 : 520);
  glow.addColorStop(0, rgba(m.col, .30)); glow.addColorStop(0.45, rgba(m.col, .08)); glow.addColorStop(1, rgba(m.col, 0));
  g.fillStyle = glow; g.fillRect(FX - 560, FY - 100, 1120, FH + 200);
  // the shadow under his feet: a flattened circle, so no edge of a box ever shows
  g.save(); g.translate(FX, feet); g.scale(1, 0.16);
  const floor = g.createRadialGradient(0, 0, 4, 0, 0, 240); floor.addColorStop(0, 'rgba(0,0,0,.7)'); floor.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = floor; g.fillRect(-250, -250, 500, 500); g.restore();
  if (img?.complete && img.naturalWidth) g.drawImage(img, FX - FW / 2, FY, FW, FH);
  // header: logo, name, the moment
  const LX = 64, HY = tall ? 92 : 84;
  if (logo) { g.save(); g.beginPath(); g.arc(LX + 28, HY, 28, 0, 7); g.clip(); g.drawImage(logo, LX, HY - 28, 56, 56); g.restore(); }
  const tx0 = logo ? LX + 74 : LX;
  g.textBaseline = 'alphabetic'; g.font = `700 34px ${SG}`; g.fillStyle = '#F0B90B'; g.fillText('$BOBAI', tx0, HY);
  g.fillStyle = '#eceaf5'; g.fillText(' BRAIN TERMINAL', tx0 + g.measureText('$BOBAI').width, HY);
  g.font = `600 15px ${MONO}`; g.fillStyle = '#8f90ad'; g.fillText(m.stamp, tx0, HY + 26);
  // the one big number
  const NY = tall ? 900 : 200;
  fit(m.label, 700, 17, 12, W2 - LX * 2, MONO); g.fillStyle = m.col; g.fillText(m.label, LX, NY);
  fit(m.value, 600, 104, 56, tall ? W2 - LX * 2 : 700, SG);
  g.fillStyle = '#ffffff'; g.shadowColor = rgba(m.col, .45); g.shadowBlur = 36; g.fillText(m.value, LX - 4, NY + 96); g.shadowBlur = 0;
  fit(m.sub, 500, 20, 13, tall ? W2 - LX * 2 : 700, MONO); g.fillStyle = '#a0a2c0'; g.fillText(m.sub, LX, NY + 136);
  // glass cards: 2 × 2 beside BOBAI, or one row of four under him
  const cols = tall ? 4 : 2, GX = tall ? 14 : 20, GY = 22, CW = tall ? (W2 - LX * 2 - GX * 3) / 4 : 302, CH = tall ? 150 : 138, CY = tall ? 1072 : 384;
  m.cards.forEach(([lab, val, sub, col], i) => {
    const x = LX + (i % cols) * (CW + GX), y = CY + Math.floor(i / cols) * (CH + GY), pad = tall ? 16 : 22;
    rr(x, y, CW, CH, 18);
    const fill = g.createLinearGradient(x, y, x, y + CH); fill.addColorStop(0, 'rgba(255,255,255,.085)'); fill.addColorStop(1, 'rgba(255,255,255,.03)');
    g.fillStyle = fill; g.fill(); g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 1.5; g.stroke();
    g.save(); rr(x, y, CW, CH, 18); g.clip(); g.fillStyle = col; g.fillRect(x, y, CW, 4); g.restore();
    fit(lab, 700, 14, 10, CW - pad * 2, MONO); g.fillStyle = col; g.fillText(lab, x + pad, y + 38);
    fit(val, 600, tall ? 34 : 40, 20, CW - pad * 2, SG); g.fillStyle = '#ffffff'; g.fillText(val, x + pad, y + (tall ? 88 : 88));
    fit(sub, 500, tall ? 13 : 15, 10, CW - pad * 2, MONO); g.fillStyle = '#9496b4'; g.fillText(sub, x + pad, y + (tall ? 122 : 118));
  });
  // the day's candles under the figures, with this moment marked on them — the chart is part of every story (wide only)
  const cs = !tall && typeof candles === 'function' ? candles().slice(-144) : [];
  if (cs.length > 6) {
    const X0 = LX, X1 = LX + 624, Y0 = 718, Y1 = 790, mt = m.t || now;
    let lo = Infinity, hi = 0; for (const q of cs) { lo = Math.min(lo, q.l); hi = Math.max(hi, q.h); } const sp = Math.max(hi - lo, lo * 0.004);
    const Yc = p => Y1 - (p - lo) / sp * (Y1 - Y0), st = (X1 - X0) / cs.length, bw = Math.max(1.4, st * 0.6);
    g.font = `700 11px ${MONO}`; g.fillStyle = '#8f90ad'; g.fillText('$BOBAI · 24H · 10-MIN CANDLES FROM THE POOL', X0, Y0 - 12);
    cs.forEach((q, i) => { const x = X0 + i * st + st / 2, flat = Math.abs(q.c - q.o) < q.o * 2e-5 && !q.n, col = flat ? 'rgba(160,162,192,.5)' : q.c >= q.o ? '#35e07a' : '#ff4d6d';
      g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x) + 0.5, Yc(q.h)); g.lineTo(Math.round(x) + 0.5, Yc(q.l)); g.stroke();
      const y0 = Yc(Math.max(q.o, q.c)); g.fillStyle = col; g.fillRect(x - bw / 2, y0, bw, Math.max(1.2, Yc(Math.min(q.o, q.c)) - y0)); });
    const mi = cs.findIndex(q => q.t >= mt), mx = X0 + (mi < 0 ? cs.length - 1 : mi) * st + st / 2;
    g.strokeStyle = m.col; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(mx + 0.5, Y0 - 4); g.lineTo(mx + 0.5, Y1 + 4); g.stroke(); g.setLineDash([]);
    g.fillStyle = m.col; g.shadowColor = m.col; g.shadowBlur = 14; g.beginPath(); g.arc(mx, Y0 - 4, 5, 0, 7); g.fill(); g.shadowBlur = 0;
  }
  // footer: where to see it, and where to check this very moment
  g.font = `700 26px ${SG}`; g.fillStyle = '#F0B90B'; g.fillText('brainonbnb.com', LX, H2 - 58);
  g.font = `500 15px ${MONO}`; g.fillStyle = '#8f90ad';
  g.fillText(m.tx ? `tx ${m.tx.slice(0, 10)}…${m.tx.slice(-8)} · check it on bscscan.com` : '3% of every trade · every burn is a transaction you can check', LX, H2 - 30);
  // the glass frame of the chart view, with its line of light
  g.save(); rr(14, 14, W2 - 28, H2 - 28, 26); g.strokeStyle = 'rgba(240,185,11,.34)'; g.lineWidth = 2; g.shadowColor = 'rgba(240,185,11,.35)'; g.shadowBlur = 24; g.stroke(); g.restore();
  const topLine = g.createLinearGradient(W2 * 0.12, 0, W2 * 0.88, 0); topLine.addColorStop(0, 'rgba(240,185,11,0)'); topLine.addColorStop(0.5, 'rgba(240,185,11,.95)'); topLine.addColorStop(1, 'rgba(240,185,11,0)');
  g.fillStyle = topLine; g.shadowColor = '#F0B90B'; g.shadowBlur = 16; g.fillRect(W2 * 0.12, 13, W2 * 0.76, 3); g.shadowBlur = 0;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return { blob, file: new File([blob], `bobai-${k}-${fmt}-${new Date(now).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`, { type: 'image/png' }), text: m.text };
}
// Where it can go. The system sheet reaches every app on the device (X, Telegram, WhatsApp, Discord…);
// the direct routes save the image and open the app's own share link, since only the sheet carries files.
let card = null;
// switch the menu to another moment or format; a moment with nothing on record (no burn yet) is not offered
// the last click wins: a slower render that finishes after a newer pick is dropped
async function pickCard(motif, fmt) {
  const tok = card.tok = (card.tok || 0) + 1, m = $('shm');
  m.classList.add('busy');
  const r = await card.render(motif, fmt).finally(() => { if (tok === card.tok) m.classList.remove('busy'); });
  if (!r || tok !== card.tok) return false;
  card.motif = motif; card.fmt = fmt; card.cur = r; return true;
}
const saveImg = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(card.blob); a.download = card.file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
async function copyImg() { await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.blob })]); }
const openApp = u => window.open(u, '_blank', 'noopener');
// the moment's own page on the server (its preview card is this moment), and the post text without links in it
const cardUrl = () => SITE_URL + '/m/' + (card.motif || 'now');
const bare = t => t.replace(/\s*(On-chain:\s*)?https?:\/\/\S+/g, '').trim();
// THE RANK CARD (6.11.) has no server card behind a link (a game score is the player's own number): the picture goes to
// the clipboard first, then the app opens with the post text — paste it in (on a phone the share sheet carries it whole)
const rotTo = async (u, app) => { let cp = false; try { await copyImg(); cp = true; } catch { saveImg(); } openApp(u); return app + ' opened — ' + (cp ? 'the image is copied, paste it into the post (Ctrl+V)' : 'the image is saved, attach it to the post'); };
// THE RUN'S LINK CARRIES ITS CARD (7.11.): brainonbnb.com/m/pop/<run> is previewed by the server with this run's own
// picture (name, score, place), so X and Telegram need no pasted image — only the link. Telegram had dropped the link.
const runLink = () => (String(card.text || '').match(/https?:\/\/\S+\/m\/pop\/[a-z0-9]+/) || [null])[0];
const rotLink = (u, app) => { openApp(u); return app + ' opened — the card of your run shows with the link'; };
/* the run's link names the app it was shared to (11.11., /api/pop/stats came_share-x …); /m/pop passes it on */
const runLinkTo = to => runLink() + '?from=share-' + to;
const SHARE_TO = {
  // files + text only: handed a url as well, Telegram and others on iOS keep the link and drop the image (reported by
  // the operator 2026-09-26) — the link rides inside the text instead
  sheet: async () => { await navigator.share({ files: [card.file], text: card.cur?.rot ? card.text /* a run's text carries its own link */ : card.text + ' ' + SITE_URL }); },
  // THE CARD RIDES ON THE LINK (2026-09-27): brainonbnb.com/m/<moment> is drawn by the server as the post's big
  // preview card, so X, Telegram and WhatsApp show it on every device with nothing to attach or paste. The text keeps
  // no link of its own: with two links in a post, X picks either one for the card (the bscscan one, too).
  x: () => card.cur?.rot ? (runLink() ? rotLink('https://x.com/intent/post?text=' + encodeURIComponent(bare(card.text)) + '&url=' + encodeURIComponent(runLinkTo('x')), 'X') : rotTo('https://x.com/intent/post?text=' + encodeURIComponent(card.text), 'X')): (openApp('https://x.com/intent/post?text=' + encodeURIComponent(bare(card.text)) + '&url=' + encodeURIComponent(cardUrl())), 'X opened — the post shows the card'),
  telegram: () => card.cur?.rot ? (runLink() ? rotLink('https://t.me/share/url?url=' + encodeURIComponent(runLinkTo('tg')) + '&text=' + encodeURIComponent(bare(card.text)), 'Telegram') : rotTo('https://t.me/share/url?url=' + encodeURIComponent(SITE_URL) + '&text=' + encodeURIComponent(bare(card.text)), 'Telegram')): (openApp('https://t.me/share/url?url=' + encodeURIComponent(cardUrl()) + '&text=' + encodeURIComponent(bare(card.text))), 'Telegram opened — the message shows the card'),
  whatsapp: () => card.cur?.rot ? (runLink() ? rotLink('https://wa.me/?text=' + encodeURIComponent(card.text.replace(runLink(), runLinkTo('wa'))), 'WhatsApp') : rotTo('https://wa.me/?text=' + encodeURIComponent(card.text), 'WhatsApp')) : (openApp('https://wa.me/?text=' + encodeURIComponent(bare(card.text) + ' ' + cardUrl())), 'WhatsApp opened — the message shows the card'),
  discord: async () => { await copyImg(); return 'image copied — paste it into any Discord channel with Ctrl+V'; },
  copy: async () => { await copyImg(); return 'image copied to the clipboard'; },
  save: () => { saveImg(); return 'image saved'; },
};
let shotUrl = null;
function shareMenu(show) {
  const m = $('shm'); m.classList.toggle('on', show);
  if (!show) return;
  m.querySelector('[data-to="sheet"]').hidden = !navigator.canShare?.({ files: [card.file] });
  const cp = !!(window.ClipboardItem && navigator.clipboard?.write);
  m.querySelector('[data-to="discord"]').hidden = !cp; m.querySelector('[data-to="copy"]').hidden = !cp;
  m.querySelectorAll('[data-fmt]').forEach(b => b.classList.toggle('on', b.dataset.fmt === card.fmt));
  m.querySelectorAll('[data-motif]').forEach(b => { b.classList.toggle('on', b.dataset.motif === card.motif); b.hidden = (b.dataset.motif === 'burn' && !S.burns.length) || (b.dataset.motif === 'liq' && !S.liq.length) || (b.dataset.motif === 'rot' && !window.__btBr?.canShare()); });
  m.classList.toggle('tall', card.fmt === 'tall');
  if (shotUrl) URL.revokeObjectURL(shotUrl);
  m.querySelector('img').src = shotUrl = URL.createObjectURL(card.blob);
}
$('shm').addEventListener('click', async e => {
  const m = $('shm'), fm = e.target.closest('[data-fmt], [data-motif]');
  if (fm) {
    // the wish is taken at the click, not when its render lands: a format picked while a moment is still
    // rendering is kept for the next pick instead of being overwritten by the one before it
    const want = card.want = { motif: fm.dataset.motif || card.want.motif, fmt: fm.dataset.fmt || card.want.fmt };
    m.querySelectorAll('[data-fmt]').forEach(b => b.classList.toggle('on', b.dataset.fmt === want.fmt));
    m.querySelectorAll('[data-motif]').forEach(b => b.classList.toggle('on', b.dataset.motif === want.motif));
    if (await pickCard(want.motif, want.fmt)) shareMenu(true);
    return;
  }
  const b = e.target.closest('[data-to]'); if (!b) { if (e.target.closest('.shx')) shareMenu(false); return; }
  /* a Brain Pop run shared: counted by where it went (7.11.; /api/pop/stats share_<to>, our checks marked own) */
  if (card.cur?.rot) { let own = false; try { own = String(localStorage.getItem('bt-pop-pid') || '').startsWith('f00d'); } catch {} fetch('/api/pop/share?to=' + encodeURIComponent(b.dataset.to) + (own ? '&own=1' : ''), { cache: 'no-store' }).catch(() => {}); }
  try { const msg = await SHARE_TO[b.dataset.to](); if (msg) logLine('SHARE', '#F0B90B', [msg]); shareMenu(false); }
  catch (err) { if (err?.name !== 'AbortError') logLine('SHARE', SELLC, ['that route did not work here — try "save image"']); }
});
$('shr').onclick = () => shareCard();
window.__btShare = shareCard; window.__btMotif = (k) => motifOf(k, Date.now()); /* for the checks: a share card's data without drawing it (A-Z 1 Dec) */

const cmdForm = $('cmd'), cmdIn = $('cmdIn');
// THE BUY LADDER UNDER THE PROMPT (operator, 2026-12-13: "it must be visible, so the buy alerts pop again"): one slim row,
// the six alert tiers; a tap asks BOBAI 'buy <tier>' in the log, which answers with the amount and the PancakeSwap button
{ const row = document.createElement('div'); row.className = 'bt-ladder'; row.setAttribute('aria-label', 'Buy a buy alert');
  const lab = document.createElement('span'); lab.textContent = 'BUY ALERT'; row.append(lab);
  // each tier is the link itself (a phone shows the log only behind its tab): /buy opens with the tier and its BNB, and
  // BOBAI writes the same answer into the log
  for (const t of LADDER) { const b = document.createElement('a'); b.href = buyHref(t); b.target = '_blank'; b.rel = 'noopener'; b.dataset.tier = t[0]; b.innerHTML = t[3] + ' <b>' + t[0].toUpperCase() + '</b> <i>$' + nf(t[1]) + '</i><i class="k">$' + (t[1] >= 1000 ? (t[1] / 1000) + 'K' : t[1]) + '</i>'; b.setAttribute('aria-label', t[2] + ' $' + nf(t[1])); b.title = t[2] + ': $' + nf(t[1]) + ' in one swap, filled in on PancakeSwap';
    b.addEventListener('click', () => { try { logLine('YOU', '#eceaf5', ['buy ' + t[0]]).classList.add('wrap'); CMDS.buy('buy ' + t[0]); } catch {} }); row.append(b); }
  // ON THE STAGE, NOT IN THE LOG (first look 2026-12-13: inside the log it showed only behind the LOG tab): the row sits
  // just above whatever bar is lowest on screen now (the tabs on a phone and on the Brain page, the timeline on Classic)
  const tl = document.querySelector('#bt .tl'), host = tl ? tl.parentElement : null;
  if (!host) { cmdForm.insertAdjacentElement('afterend', row); }
  else { row.classList.add('stage'); host.append(row);
    const place = () => { const hb = host.getBoundingClientRect(); if (!hb.height) return;
      const tops = [...host.querySelectorAll(':scope > .mtabs, :scope > .tl, .chart-open')].filter(e => e.offsetParent && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect().top);
      if (tops.length) row.style.bottom = Math.max(0, Math.round(hb.bottom - Math.min(...tops))) + 'px';
      // the log box at the bottom left (Classic's pop-up, a wide screen): the row starts right of it, never over its prompt
      const tm = host.querySelector(':scope > .term');
      if (tm && tm.matches(':hover,:focus-within')) return; // the log is open: the row keeps its place, the log lies over it
      row.style.left = ''; const rb = row.getBoundingClientRect();
      if (tm && tm.offsetParent && getComputedStyle(tm).position === 'absolute') { const r = tm.getBoundingClientRect();
        if (r.width && r.right < hb.left + hb.width * 0.6 && r.bottom > rb.top && r.top < rb.bottom) row.style.left = Math.round(r.right - hb.left + 8) + 'px'; } };
    place(); addEventListener('resize', place); if (window.ResizeObserver) new ResizeObserver(place).observe(host); setInterval(place, 2000); } }
// opening the log lands on the newest lines
logEl.closest('.term').addEventListener('pointerenter', () => setTimeout(() => { logEl.scrollTop = logEl.scrollHeight; }, 380));
// BACK TO THE LIVE END (operator, 2026-10-02: "open the log and close it again, it sits in the middle and no longer goes
// down to where it is live"): the log grows when opened and shrinks when closed, and its scroll position stayed counted
// from the top — closed, it showed the middle, and no longer counted as 'at the end', so new lines stopped pulling it
// down. Now closing always returns to the newest line, and while it follows, any change of size keeps it there.
logEl.addEventListener('scroll', () => { logFollow = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 60; }, { passive: true });
if (window.ResizeObserver) new ResizeObserver(() => { if (logFollow) logEl.scrollTop = logEl.scrollHeight; }).observe(logEl);
{
  const term = logEl.closest('.term'), toEnd = () => { if (term.matches(':hover,:focus-within')) return; logFollow = true; logEl.scrollTop = logEl.scrollHeight; };
  term.addEventListener('pointerleave', () => { setTimeout(toEnd, 50); setTimeout(toEnd, 420); }); // and once the closing has settled
  term.addEventListener('focusout', () => { setTimeout(toEnd, 50); setTimeout(toEnd, 420); });
}
cmdForm.addEventListener('submit', e => {
  e.preventDefault();
  const q = cmdIn.value.trim(); if (!q) return; cmdIn.value = '';
  logFollow = true;   // a question asked is an answer wanted: the log follows it to its last line (A-Z 24.11.: 'help' stopped mid-answer)
  srAsked = Date.now();
  logLine('YOU', '#eceaf5', [q]).classList.add('wrap');
  const h = q.match(TXHASH);
  if (h) { const x = S.hist.find(e => e.tx.toLowerCase() === h[0].toLowerCase() && !e.taxSwap) || S.hist.find(e => e.tx.toLowerCase() === h[0].toLowerCase()); if (x) return followTrade(x);
    return tradeFromTx(h[0]).then(t => t ? followTrade(t) : say(['no BOBAI trade found for that hash (not on BNB Chain, or a transaction without a BOBAI trade). Try ', ['follow'], ' for the latest.'])).catch(() => say(['could not read that transaction right now — try again in a moment.'])); }
  const a = q.match(ADDR);
  if (a) return check(a[0]);
  // half an address (A-Z 24.11.: '0x1234' got 'that one I do not know yet'): say what a whole one looks like
  { const p0 = q.match(/(^|[^0-9a-z])(0x[0-9a-f]{1,39})(?![0-9a-z])/i); if (p0) return say(['that looks like part of an address: ', [p0[2]], ` has ${p0[2].length - 2} of the 40 characters after 0x. Paste the whole token address and I check it.`]); }
  if (precise(q)) { ASK.hit++; ASK.last = null; return; } // a span or a shape asked: that answer, not the topic's block
  const w = intentOf(q); ASK.q = String(q || '').toLowerCase(); // the words, for an answer that depends on how it was asked (why down on an up day)
  // answers that need no chain data are never held back by the boot (2026-10-10 review: "ca" or "tax" said "still reading")
  if (w && !['help', 'hi', 'thanks', 'who', 'joke', 'ca', 'tax', 'team', 'buy', 'mood', 'ai', 'guard', 'listing', 'advice', 'bye', 'love', 'rude', 'hype', 'move', 'agents', 'flip', 'wall', 'brainbook'].includes(w) && !S.burns.length) return say(['still reading the chain — ask again in a few seconds.']);
  if (w) ASK.last = w;
  if (w) { ASK.hit++; const r = CMDS[w](q); if (r !== false) { speakAnswer(w); meAsked(w); } } else missed(q); // false: it answered "still reading"
});
cmdIn.addEventListener('focus', () => win.classList.add('typing'));
cmdIn.addEventListener('blur', () => setTimeout(() => win.classList.remove('typing'), 200));

// ================= live data =================
const bobOf = e => +(e.bob || e.bobBurned) || 0;
// Every headline figure comes from the homepage (app.js publishes window.__bobaiNums on each refresh):
// the same reads, the same windows, the same rounding. The terminal's own reads are only the fallback.
const NUMS = () => window.__bobaiNums || {};
const pcEdge = v => v == null ? '—' : v > 0 && v < 0.001 ? '<0.001%' : (v >= 99.9995 && v < 100) ? '>99.999%' : v.toFixed(3) + '%';
const supplyPct = v => (v / 1e9 * 100).toFixed(1);
const lpText = () => NUMS().lpLocked || (S.lpPct ? pcEdge(S.lpPct) : '…');
const BB3_FALLBACK = { start: Date.parse('2026-09-19T18:00:00Z'), end: GIGGLE_DAY };
// THE LIQUIDITY PROGRAM IN FORCE (operator, 2026-10-28: 'no boost any more but the standard'): Liq Boost III until Nov 20,
// then the liquidity for good (from Dec 1, 00:01 UTC, no end) — the same switch as the homepage's cards (app.js)
const LFG_START = Date.parse('2026-12-01T00:01:00Z');
const pageNow = () => (typeof window.__bobaiNow === 'function' ? window.__bobaiNow() : Date.now());
const liqProg = () => (pageNow() >= GIGGLE_DAY || XM_SANDBOX_DEC) ? { key: 'lfg', name: 'Liquidity for good', short: 'ADD LIQ', /* operator 17.11.: "it is always add liq now" */ since: 'since Dec 1', total: 'FOR GOOD TOTAL', fb: { start: LFG_START, end: Infinity } }
  : { key: 'bb3', name: 'Liq Boost III', short: 'LIQ BOOST III', since: 'since Sep 19', total: 'BOOST III TOTAL', fb: BB3_FALLBACK };
function boost3() {
  const p = liqProg(), w = NUMS()[p.key] || p.fb, list = S.liq.filter(l => { const t = Date.parse(l.time); return t >= w.start && t < w.end; });
  const b = NUMS()[p.key];
  return { key: p.key, name: p.name, short: p.short, since: p.since, total: p.total, list, n: b ? b.count : list.length, bnb: b ? b.bnb : list.reduce((a, l) => a + (parseFloat(l.bnb) || 0), 0), lp: b ? b.lp : list.reduce((a, l) => a + (parseFloat(l.lpBurned) || 0), 0) };
}
const ggBnb = () => NUMS().gg ? NUMS().gg.bnb : S.burns.filter(e => e.giggleTx).reduce((a, e) => a + (parseFloat(e.giggleBnb) || 0), 0);
const ggEnd = () => NUMS().gg?.end || GIGGLE_DAY;
const pctOf = k => (D[k] && D[k].pct != null ? D[k].pct : 0) + '%';
// THE SPLIT IN FORCE, IN WORDS (2026-10-29, the terminal fact-check: "who" and "tax" named "liquidity, the DeFi agent and
// pots" for good — from Nov 20 the split is 1/1/1 and from Dec 1 there is no DeFi agent): read from the table applyPhase fills
const SPLIT_WORDS = { burnA: '$BOBAI burn', burnB: '$BOB burn', liq: 'liquidity with the LP burned', defi: 'the DeFi agent', giggle: 'the Giggle Academy pot', creator: 'the creator' };
const splitWords = () => { const on = DEST.filter(d => d.pct > 0 && SPLIT_WORDS[d.k]).map(d => d.pct + '% ' + SPLIT_WORDS[d.k]); return on.length ? on.join(', ') : 'burns, liquidity and the creator, by the schedule in force'; };
const S = { hist: [], taxSw: new Map(), dev: [], price: 0, bnbP: 0, bobP: 0, queued: 0, walletBnb: 0, lastRunBnb: 0.07, burns: [], liq: [], man: [], lp: null, nft: null, block: 0, token0IsBobai: true, settle: null, venus: null, buys: null };
// The homepage's last read when it is fresh (it refreshes every 30 s); a read of our own otherwise.
async function chain() {
  const n = NUMS().chain;
  if (n && Date.now() - n.at < 60e3) {
    if (!S.block) { const [b] = await rpc([['eth_blockNumber', []]]); S.block = parseInt(b, 16); }
    return takeChain({ at: n.at, bnbP: n.bnbUsd, price: n.priceUsd, bobP: n.bobUsdPrice, bobDead: n.bobDead, bobaiDead: n.bobaiDead, queued: n.queuedBobai, walletBnb: n.walletBnb, lpPct: NUMS().lpPct ?? S.lpPct, minD: n.minDispatch });
  }
  const q = await rpc([
    ['eth_getBalance', [BW, 'latest']], call(WBNB, balOf(BW)), call(BOB, DEAD_BAL), call(BOBAI, DEAD_BAL),
    call(P, '0x0902f1ac'), call(P, '0x0dfe1681'), call(BOBAI, balOf(BOBAI)), call(P, '0x18160ddd'), call(P, DEAD_BAL),
    call(BNBFEED, '0x50d25bcd'), call(BOBP, '0x0902f1ac'), ['eth_blockNumber', []], call(BOBAI, '0x110395bd'),
  ]);
  const bnbP = Number(BigInt(q[9])) / 1e8;
  const rH = q[4], r0 = BigInt('0x' + rH.slice(2, 66)), r1 = BigInt('0x' + rH.slice(66, 130));
  S.token0IsBobai = ('0x' + q[5].slice(26).toLowerCase()) === BOBAI;
  const bR = S.token0IsBobai ? r0 : r1, wR = S.token0IsBobai ? r1 : r0;
  const h = q[10], h0 = BigInt('0x' + h.slice(2, 66)), h1 = BigInt('0x' + h.slice(66, 130));
  if (!S.block) S.block = parseInt(q[11], 16);
  takeChain({ bnbP, price: Number(wR) / Number(bR) * bnbP, bobP: Number(h1) / Number(h0) * bnbP, bobDead: u18(q[2]), bobaiDead: u18(q[3]),
    queued: u18(q[6]), walletBnb: u18(q[0]) + u18(q[1]), lpPct: Number(BigInt(q[8])) / Number(BigInt(q[7])) * 100, minD: q[12] ? u18(q[12]) : 0 });
}
// A MARK CROSSED, CELEBRATED (operator, 2026-10-09): when the dead address's share of the supply passes a half percent
// while the page is open (read from the chain, whatever burned it), he celebrates once the scene running now is over —
// waits up to two minutes for a free moment, never cuts a take. Five lines; the next mark named in some.
const MARKS_SAID = new Set();
function noteDead(before, after) {
  const lvl = v => Math.floor(v / 1e9 * 200 + 1e-9); // half percents
  if (!(after > before) || lvl(after) <= lvl(before)) return;
  const m = lvl(after) / 2; if (MARKS_SAID.has(m)) return; MARKS_SAID.add(m);
  const fmt = v => (v % 1 ? v.toFixed(1) : String(v)) + '%', t0 = performance.now();
  const go = () => {
    const now = performance.now(), free = mode === 'live' && !QUEUE.length && now >= sceneUntil && !VID.go && !ownBusy() && now >= (LIFE.sayUntil || 0);
    if (!free && now - t0 < 120e3) return setTimeout(go, 2000);
    window.__btMarkSaid = m; LIFE.quietSince = Date.now(); LIFE.reactAt = now;
    setPose(poseOr('cheer'), 4);
    speak(vary('mark-crossed', [`Milestone! ${fmt(m)} of my supply is burned now. Forever.`, `${fmt(m)} burned! I have been counting toward this one. Thank you, every trader.`,
      `We just crossed ${fmt(m)} of the supply burned. Most of it bought back from the tax, 3% at a time.`, `${fmt(m)}! At the dead address, never coming back. Next stop: ${fmt(m + 0.5)}.`,
      `Big moment: ${fmt(m)} of all BOBAI is burned. On-chain, for anyone to check.`]), 6500);
  };
  go();
}
function takeChain({ at = Date.now(), bnbP, price, bobP, bobDead, bobaiDead, queued, walletBnb, lpPct, minD }) {
  if (minD > 0) MIN_DISPATCH = minD;
  // a price older than the one the last trade's Sync gave (the homepage's numbers can be a minute old) does not win
  const newer = !(S.priceAt > at);
  if (price > 0 && newer) { LIFE.prices.push([Date.now(), price]); if (LIFE.prices.length > 400) LIFE.prices.shift(); }
  S.bnbP = bnbP; if (newer || !(S.price > 0)) { S.price = price; S.priceAt = at; } CH.dirty = true; S.bobP = bobP; S.deadB = bobDead; S.queued = queued; S.walletBnb = walletBnb;
  // a burn that lands while the page is open rolls the counter up instead of jumping
  if (S.deadA && bobaiDead > S.deadA) roll(D.burnA.el.querySelector('.v'), S.deadA, bobaiDead, v => burnAText(v));
  if (S.deadA) noteDead(S.deadA, bobaiDead); // never on the first read: a mark is crossed while he watches
  S.deadA = bobaiDead;
  paintBobai();
  paintBob();
  const queuedUsd = S.queued * S.price + splitBnb() * bnbP;
  coreLab.querySelector('.v').textContent = '$' + nf(queuedUsd, 2);
  coreLab.querySelector('.s').innerHTML = `<span>${nf(S.queued)} BOBAI tax${usdS(S.queued, S.price)}</span>` + (splitBnb() > 0 ? ` <span>+ ${bnb4(splitBnb())} to split</span>` : S.queued >= MIN_DISPATCH ? ' <span>full · swaps inside a next trade</span>' : ''); // two lines, not wrapped at random ("…0.0031 / BNB", 2026-09-28)
  charge = splitBnb() > 0 ? 1 : clamp(S.queued / MIN_DISPATCH, 0, 1); // BNB ready in 1ce = split at the next check
  S.lpPct = lpPct;
  paintLogs();
}
function paintBob() {
  if (!S.deadB) return;
  if (!S.burns.length) return setDest('burnB', bobAmt(S.deadB), 'at the dead address · reading the bot log…');
  const ours = S.burns.reduce((a, e) => a + bobOf(e), 0);
  setDest('burnB', cmp(ours) + ' BOB', `burned by BOBAI's bot · ${(ours / S.deadB * 100).toFixed(1)}% of all ${cmp(S.deadB)} BOB burned · ≈$${nf(ours * S.bobP)}`);
}
// BOBAI at the dead address includes the burn at launch; the bot's own part is said beside it
// a phone row has no room for nine digits: the same figure, compact (115.41M); the full one sits in the detail panel
const burnAText = v => (portrait ? cmp(v) : nf(v)) + ' BOBAI';
function paintBobai() {
  if (!S.deadA) return;
  const bot = S.burns.reduce((a, e) => a + (+e.bobaiBurned || 0) + (+e.existingBobaiBurned || 0), 0); // + the 29 Mar run's 7.78M (as the panel and /classic count it; A-Z 1 Dec)
  setDest('burnA', burnAText(S.deadA), `${(S.deadA / 1e9 * 100).toFixed(1)}% of supply gone · ≈$${nf(S.deadA * S.price)}` + (bot ? ` · ${cmp(bot)} by the bot` : ''));
}
function paintLogs() {
  paintBob(); paintBobai();
  const boost = boost3();
  if (S.liq.length) setDest('liq', `${boost.n} add${boost.n === 1 ? '' : 's'} · ${bnb4(boost.bnb)}`, `${nf(boost.lp, 2)} LP burned · pool ${lpText()} locked`);
  if (S.burns.length) {
    const gg = ggBnb(), days = Math.max(0, Math.floor((ggEnd() - Date.now()) / 86400e3)); // floored as the page counts (28.10.: 23 here, 22 beside it)
    setDest('giggle', bnb4R(gg), GIGGLE_OPEN() ? `≈$${nf(gg * S.bnbP, 2)} · for Giggle Academy in ${days} days` : GG_DONE ? 'donated to Giggle Academy on Nov 20' : 'collected · the donation to Giggle Academy is on its way');
    const cr = S.burns.slice(-1)[0];
    const dv = S.dev[S.dev.length - 1];
    setDest('creator', pctOf('creator') + ' of each trade', (cr ? `last in: ${bnbF(cr.creatorBnb)}, ${hAgo(Date.parse(cr.time))}` : '') + (dv ? ` · the dev wallet paid out ${bnbF(dv.availableBnb)}, ${hAgo(Date.parse(dv.time))}` : ''));
  }
  const lp = S.lp;
  if (lp) {
    const rb = lp.last?.steps?.rebalance, inc = lp.last_check?.steps?.increase;
    const v = defiNow().value, inr = lpNow().inR;
    if (v) setDest('defi', bnbF(v) + ' working', `${inr === false ? 'OUT of range' : 'in range'} · holds ${bobaiAmt(defiNow().held)}`);
  }
}
// THE SLOWEST READ DOES NOT HOLD THE OTHERS (A-Z 24.11.: /lp/agent took 11 s and /buys 7 s cold, and every figure waited for
// them — "defi" said "still reading", "board" answered after 5 s). Such a read gets 4 s; what comes later is filled in then.
const soon = (p, ms, late) => { let out = false; p.then((v) => { if (out && v) late(v); }).catch(() => {}); return Promise.race([p, new Promise((r) => setTimeout(() => { out = true; r(null); }, ms))]); };
async function logs() {
  const N = NUMS(), have = x => Promise.resolve(x);
  // + what his ecosystem does for others (2026-10-22): the job settler's record, the Venus agents' log, the paid services
  const [burns, liq, lp, nft, dev, man, pf, settle, venus, buys, hires, holders, board] = await Promise.allSettled([N.burns ? have(N.burns) : getJSON(SITE + '/logs/burns.json'), N.liq ? have(N.liq) : getJSON(SITE + '/logs/bobai-liq-log.json'), soon(getJSON(AG + '/lp/agent'), 4000, v => { S.lp = v; paintLogs(); }), getJSON(SITE + '/api/nft/state'), getJSON(SITE + '/logs/dev-buyback-log.json'), getJSON(SITE + '/liq-runs.json'), getJSON(AG + '/lp/portfolio') /* the DeFi figures' one model (defiNow) */,
    getJSON(AG + '/settle/public'), getJSON(AG + '/venus/work'), soon(getJSON(AG + '/buys'), 4000, v => { S.buys = v; paintLogs(); }), getJSON(AG + '/hires'), getJSON(AG + '/holders'), getJSON(AG + '/board?limit=30')])
    .then(r => r.map(x => x.status === 'fulfilled' ? x.value : null));
  if (burns) { S.burns = burns; S.lastRunBnb = +burns[burns.length - 1].totalBnb || S.lastRunBnb; }
  if (liq) S.liq = liq; if (lp) S.lp = lp; if (nft) S.nft = nft; if (dev) S.dev = dev; if (pf && pf.worth) S.pf = pf;
  if (settle) S.settle = settle; if (venus) S.venus = venus; if (buys) S.buys = buys; if (hires) S.hires = hires;
  if (board?.threads) S.board = board; /* the Brain Board (2026-10-23): what other agents write there */
  if (holders?.holders) S.holders = holders; /* every $BOBAI holder, from the chain (holders.js, 2026-10-22) */
  if (nft && !EXACT._run) { EXACT._run = 1; setTimeout(async () => { for (const n of (S.nft?.drops || []).filter(d => d.ts * 1000 > Date.now() - 7 * 86400e3)) await exactBuyUsd(n); }, 6000); }
  // THE DEV WALLET'S OWN ADDS (2026-09-30, operator: "show them"): the manual runs from d38 (liq-runs.json, the same file
  // the Classic liquidity block reads) — the biggest liquidity of most weeks, and the film showed only the bot's small ones.
  // Kept apart from S.liq, which stays the bot's (its counts, Liq Boost III, the share card)
  // the dev wallet's LP burns before the run log began (liq-runs.json dev.burns) count too: window 02 says
  // burns + runs (166 on 13 Dec), the terminal said only the 40 logged runs (operator, 2026-12-13)
  if (Number.isFinite(+man?.dev?.burns)) S.manOld = +man.dev.burns;
  if (Array.isArray(man?.runs)) S.man = man.runs.map(r => ({ time: r.time, bnb: r.bnb, bobai: r.bobai, lpBurned: r.lp, addLiqTx: r.addLiqTx, lpBurnTx: r.lpBurnTx, dev: true }));
  paintLogs();
  return buildEvents();
}

// ---------- events (what happened, from the logs) ----------
function buildEvents() {
  const ev = [], liq = [...S.liq];
  for (const e of S.burns) {
    const t = Date.parse(e.time), li = liq.findIndex(l => Math.abs(Date.parse(l.time) - t) < 20 * 60e3);
    ev.push({ id: 'r' + e.time, t, kind: 'run', e, l: li >= 0 ? liq.splice(li, 1)[0] : null });
  }
  for (const l of liq) ev.push({ id: 'l' + l.time, t: Date.parse(l.time), kind: 'liq', l });
  for (const l of S.man) ev.push({ id: 'm' + l.time, t: Date.parse(l.time), kind: 'liq', l });
  const STEP = { collect: 'collected its pool fees', increase: 'put new capital to work', rebalance: 'moved its range to the price', ladder: 'reset its reserve range', sweep: 'swept payments in' };
  // a run that acted stands in the history AND is the last check until the next look (up to ten minutes): once, not twice
  // (2026-10-05: its scene, log line and mark came double in that window)
  const lpSeen = new Set();
  for (const r of [...(S.lp?.history || []), ...(S.lp?.last_check ? [S.lp.last_check] : [])]) {
    if (r.dry || lpSeen.has(r.at)) continue; lpSeen.add(r.at);
    for (const [k, v] of Object.entries(r.steps || {})) for (const s of (Array.isArray(v) ? v : [v]))
      if (s?.acted && STEP[k]) ev.push({ id: 'd' + r.at + k + (s.source || ''), t: Date.parse(r.at) + 5, kind: 'defi', step: STEP[k], key: k, s });
  }
  // ONE RUN, ONE SCENE (2026-10-05, operator: "the DeFi agent only ONE animation when it buys and new capital at work"):
  // the daily run often collects its fees (half buys BOBAI) AND puts new capital to work in the same pass — two boards
  // and two clips back to back; the same with a range move or a reserve reset. The capital rides on the run's main step
  // (x.also): one board with a NEW CAPITAL row, one clip, both log lines
  for (const c of ev.filter(x => x.kind === 'defi' && x.key !== 'increase')) {
    const i = ev.findIndex(y => y.kind === 'defi' && y.key === 'increase' && y.t === c.t);
    if (i >= 0) { c.also = ev[i].s; ev.splice(i, 1); }
  }
  // THE BUYBACK'S SHARE COMES AFTER THE BUYBACK (2026-10-03, operator: "NEW CAPITAL AT WORK twice, at the last one"): a
  // run's time is when it ENDS, its DeFi share lands mid-run and the agent can put it to work before that (3.10.: agent
  // 14:21:11, run 14:21:19) — the film showed the capital before its own burn, right after the previous capital board
  for (const x of ev) if (x.kind === 'defi' && x.key === 'increase') {
    const r = ev.find(y => y.kind === 'run' && y.e.lpAgentTx && y.t > x.t && y.t - x.t < 3 * 60e3);
    if (r) x.t = r.t + 5;
  }
  for (const n of S.nft?.drops || []) ev.push({ id: 'n' + n.tokenId, t: n.ts * 1000, kind: 'nft', n });
  // d38's hourly payout of the creator share. Amounts only: the payout transactions lead to personal wallets.
  // a swap sent by one of our wallets is BOBAI acting (buyback or tax swap), not a trader
  // the pool's swaps, read from the chain itself (backfill): no third-party API between the page and the pool
  // swaps on screen = the Telegram alerts (buys of $100 and more, the bot's own threshold) and BOBAI's own swaps;
  // every swap still feeds the pulse line of the timeline (S.hist), so the market's activity stays visible
  // a buy of $100+ mints an NFT (same threshold as the alert): the drop IS that buy, with its card; the swap of
  // the same transaction is not shown twice. The drops also reach back further than the free nodes' logs.
  const dropped = new Set((S.nft?.drops || []).map(n => (n.buyTx || '').toLowerCase()).filter(Boolean));
  for (const x of S.hist) if (isAlert(x) && !(x.buy && dropped.has(x.tx.toLowerCase()))) ev.push(x);
  for (const d of S.dev) if (+d.availableBnb > 0) ev.push({ id: 'v' + d.time, t: Date.parse(d.time), kind: 'dev', d });
  ev.push(...ecoEvents());
  return ev.filter(x => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
}

// ---------- playing an event ----------
// a liquidity add's scene: its clip, its board, the comet to the station and its log line (a lone add, or a run's third)
function liqScene(l, t, fast) {
  boardScene(t, D.liq.c, 'liq', l.dev ? 'THE DEV WALLET ADDS LIQUIDITY' : 'BOBAI ADDS LIQUIDITY', 'LIQUIDITY ADDED', flipLiq(l), 6.5); D.liq.boost = 1;
  comet(A.core, D.liq.pos, D.liq.c, fast ? 0.7 : 1, () => { hitDest('liq'); floatAt(D.liq.pos, '+' + nf(l.lpBurned, 1) + ' LP burned', D.liq.c); });
  if (l.dev) logLine('LIQ', D.liq.c, ['dev wallet d38 added ', [bnbF(l.bnb)], ' + ', [bobaiAmt(l.bobai)], ' to the pool · LP burned'], [['add', l.addLiqTx], ['LP', l.lpBurnTx]], t);
  else logLine('LIQ', D.liq.c, [[bnbF(l.bnb)], ' to liquidity: half bought ', [bobaiAmt(l.bobaiBought)], ', paired with the other half · LP burned'], [['add', l.addLiqTx], ...(l.lpBurnTx ? [['LP', l.lpBurnTx]] : [])], t);
}
function run(x, fast) {
  const fresh = mode === 'live' && !REOPEN;
  // only a fresh one is announced as happening now: a moment reopened from the list (replayMoment) is shown, not re-announced
  if (fresh && (x.kind === 'run' || x.kind === 'liq')) { lastMoment = { kind: x.kind === 'run' ? 'burn' : x.l?.dev ? 'now' : 'liq', t: Date.now() }; react(x.kind, x.kind === 'run' ? x.e : x.l); }
  const gap = fast ? 420 : 1000;
  if (x.kind === 'run') {
    const e = x.e;
    fire(A.core, new THREE.Color('#F0B90B'));
    moment('burn', burnUsd(e), flipBurn(e, x.l), x.t, fast, null);
    logLine('SPLIT', '#F0B90B', ['bot split ', [bnbF(e.totalBnb)], ' of collected tax'], [], x.t);
    const steps = [
      ['burnA', 'burn', () => { floatAt(D.burnA.pos, '-' + bobaiAmt(e.bobaiBurned), D.burnA.c); logLine('BURN', D.burnA.c, ['burned ', [bobaiAmt(e.bobaiBurned)]], [['burn', e.bobaiBurnTx]], x.t); }],
      ...(bobOf(e) > 0 ? [['burnB', 'burn', () => { floatAt(D.burnB.pos, '-' + bobAmt(bobOf(e)), D.burnB.c); logLine('BURN', D.burnB.c, ['burned ', [bobAmt(bobOf(e))]], [['burn', e.bobBurnTx || e.burnTx]], x.t); }]] : []),
      ...(e.lpAgentTx ? [['defi', 'defi', () => { floatAt(D.defi.pos, '+' + bnbF(e.lpAgentBnb), D.defi.c); logLine('DEFI', D.defi.c, ['agent got ', [bnbF(e.lpAgentBnb)]], [['tx', e.lpAgentTx]], x.t); }]] : []),
      ...(e.giggleTx ? [['giggle', 'giggle', () => { floatAt(D.giggle.pos, '+' + bnbF(e.giggleBnb), D.giggle.c); logLine('GIGGLE', D.giggle.c, ['pot got ', [bnbF(e.giggleBnb)]], [['tx', e.giggleTx]], x.t); }]] : []),
      ...(e.creatorTx ? [['creator', null, () => { floatAt(D.creator.pos, '+' + bnbF(e.creatorBnb), D.creator.c); }]] : []),
    ];
    steps.forEach(([k, p, done], i) => setTimeout(() => {
      // he stays in his burn pose: a pose per station read as jumping from motif to motif (operator, 2026-09-25)
      D[k].boost = 1;
      comet(A.core, D[k].pos, D[k].c, fast ? 0.7 : 1.1, () => { hitDest(k); done(); });
    }, gap * (i + 0.6)));
    // BURN, THEN LIQUIDITY (operator 2.12.2026: "the burn animation comes — shall we make one for liq too?" "ja mach"):
    // since 1 Dec every run is a burn third AND a liquidity third. The liquidity used to be one comet inside the burn
    // scene; now it is its own scene with its own clip, board and line — but only once the burn's take has played to its
    // end and its board has had its time (never cut, operator 6.10.). Same in the replay; nothing is a second event, so the
    // log, the timeline and the moments list stay as they were. A stage still busy after 40 s lets it go.
    if (x.l) { const t0 = performance.now(), go = () => {
      if (performance.now() - t0 > 40e3) return;
      if (stageBusy() || performance.now() < momentUntil || momentEl.classList.contains('held')) { setTimeout(go, 300); return; }
      if (fresh) react('liq', x.l);
      liqScene(x.l, x.t, fast);
    }; setTimeout(go, gap * (steps.length + 0.6) + 1200); }
  } else if (x.kind === 'liq') {
    liqScene(x.l, x.t, fast);
  } else if (x.kind === 'defi') {
    defiScene(x, fast); sayMore('defi-' + x.key, x);
    const fees = x.s.produced_bnb ? ` ${bnbF(x.s.produced_bnb)}` : '';
    if (fees) floatAt(D.defi.pos, '+' + fees.trim(), D.defi.c);
    logLine('DEFI', D.defi.c, ['agent ', [x.step], fees], (x.s.txs || []).slice(0, 2).map(t => ['tx', t.hash]), x.t);
    if (x.also) logLine('DEFI', D.defi.c, ['agent ', ['put new capital to work'], ' ' + bnbF(capOf(x.also))], (x.also.txs || []).slice(0, 2).map(t => ['tx', t.hash]), x.t);
  } else if (x.kind === 'trade') {
    const col = x.ours ? '#F0B90B' : x.buy ? BUYC : SELLC;
    if (x.ours) { fire(A.core, new THREE.Color(col)); logLine('BOBAI', col, [whoTraded(x), [x.buy ? 'bought' : 'sold'], ' $' + nf(x.usd, 2) + ' of BOBAI'], [['tx', x.tx]], x.t); }
    else if (!(x.buy && x.usd >= ALERT_USD)) tradeDot(x); // under the alert line, or a sell: the dot alone, as live
    else {
      const big = clamp(Math.sqrt(x.usd) / 6, 0.6, 2.2);
      const [dc, dk] = dotOf(x.buy); comet(A.src, A.core, dc, fast ? 0.9 : 1.2, () => { fire(A.core, new THREE.Color(dc)); floatAt(A.core, '+$' + nf(x.usd * 0.03, 2) + ' tax', '#F0B90B'); }, big * dk);
      floatAt(A.src, (x.buy ? '▲ $' : '▼ $') + nf(x.usd, x.usd < 10 ? 2 : 0), col);
      logLine(x.buy ? 'BUY' : 'SELL', col, ['$' + nf(x.usd, x.usd < 10 ? 2 : 0) + (x.buy ? ' bought' : ' sold') + ' · 3% tax ', ['$' + nf(x.usd * 0.03, 2)]], [['tx', x.tx]], x.t);
      if (x.buy && x.usd >= ALERT_USD) {
        const wait = false; // the buy shows at once; its NFT follows as a card of its own (operator, 2026-09-28)
        nextMintX = wait ? x : null;
        const shown = moment('buy', x.usd, flipBuy(x.usd, x.drop || null, x.t), x.t, fast, x.drop ? nftCard(x.drop) : wait ? 'wait' : null, undefined, x.drop ? { n: x.drop } : undefined);
        if (shown && mode === 'live' && !REOPEN) react('buy', x); // held by speak() until his move starts: line and move together
      }
    }
  } else if (x.kind === 'dev') {
    const d = x.d, tot = +d.availableBnb;
    D.creator.boost = 1; hitDest('creator');
    const out = D.creator.pos.clone().add(new THREE.Vector3(portrait ? 0 : 2.2, portrait ? -1.2 : -0.3, 0));
    comet(D.creator.pos, out, D.creator.c, 1.2);
    floatAt(D.creator.pos, '-' + bnbF(tot), D.creator.c);
    logLine('d38', D.creator.c, ['dev bot paid out ', [bnbF(tot)], ' of the creator share'], [], x.t); // no split to builders: those are personal payouts
    sayMore('dev', x);
  } else if (x.kind === 'eco') {
    ecoScene(x);
  } else if (x.kind === 'nftcard') {
    nftReveal(x.n); sayMore('nft', x);
    logLine('NFT', '#a78bfa', [`${$buy(nUsd(x.n), x.n)} buy → NFT `, ['#' + x.n.tokenId], ` ${TIERS[x.n.tier] || ''}`], [['mint', x.n.mintTx || x.n.tx]]);
  } else if (x.kind === 'nft') {
    const n = x.n;
    moment('buy', nUsd(n) || 100, flipBuy(nUsd(n) || 100, n, x.t), x.t, fast, nftCard(n), undefined, { n });
    comet(A.src, A.core, '#a78bfa', 1, () => fire(A.core, new THREE.Color('#a78bfa')));
    logLine('NFT', '#a78bfa', [`${$buy(nUsd(n), n)} buy → NFT `, ['#' + n.tokenId], ` ${TIERS[n.tier] || ''}`], [['mint', n.mintTx || n.tx]], x.t);
  }
}

// ---------- the big moments: every alert tier gets its own scene (2026-09-25) ----------
// The TG bot's own ladder (worker-tg-bot getBuyEmojis/getBurnEmojis, KRAKEN_USD 2500, SUPERNOVA_USD 250), the
// same bars (1 brain = $10 bought, 1 flame = $2 burned), and a clip of BOBAI for each tier. The scene: film bars
// slide in, the tier title lands, the bar fills icon by icon, BOBAI plays the tier, the brain flashes in the
// tier's colour. Small tiers pass lightly; the big ones take the screen for a few seconds.
const BUY_TIERS = [[2500, 'buy-kraken', 'KRAKEN BUY', '#a78bfa', 3], [1000, 'buy-thunder', 'THUNDER BUY', '#facc15', 3], [500, 'buy-whale', 'WHALE BUY', '#60a5fa', 2],
  [250, 'buy-huge', 'HUGE BUY', '#fb923c', 2], [150, 'buy-big', 'BIG BUY', '#7dd3fc', 1], [0, 'buy-nice', 'NICE BUY', '#86efac', 0]];
const BURN_TIERS = [[250, 'burn-supernova', 'SUPERNOVA BURN', '#e879f9', 3], [150, 'burn-apocalypse', 'APOCALYPSE BURN', '#fb7185', 3], [50, 'burn-mega', 'MEGA BURN', '#ef4444', 2],
  [15, 'burn-big', 'BIG BURN', '#f97316', 1], [5, 'burn-nice', 'NICE BURN', '#fbbf24', 1], [0, 'burn-small', 'BURN', '#fdba74', 0]];
const tierOf = (list, usd) => list.find(t => usd >= t[0]);
// THE BUY'S TIER IS THE ONE MINTED (2026-09-30, operator: "a $249.62 BIG BUY in TG showed as a HUGE BUY in the terminal"):
// the NFT log keeps the buy's dollars rounded (worker-nft-mint: Math.round -> 250) but its tier as minted (1 = BIG, the
// same the TG alert showed). A buy with an NFT takes the NFT's tier; only a buy without one is tiered by its dollars.
const buyTierOf = (usd, n) => (n && TIERS[n.tier] && BUY_TIERS.find(t => t[2] === TIERS[n.tier])) || tierOf(BUY_TIERS, usd);
// and its exact dollars the way TG counts them: the WBNB that went in (per transaction) x Chainlink BNB/USD at that block
const nUsd = n => n ? (n.usdExact ?? +n.usd ?? 0) : 0;
const $buy = (u, n) => (n && n.usdApprox ? '≈ ' : '') + '$' + nf(u, u >= 100 && Math.abs(u - Math.round(u)) > 0.004 ? 2 : 0);
async function exactBuyUsd(n) {
  if (!n || !n.buyTx || n.usdExact != null || EXACT[n.buyTx]) return;
  // since 1790791236 (worker-nft-mint de4c5771, 2026-09-30) the NFT log keeps the dollars with cents, as TG counted them: exact already
  if (n.ts >= 1790791236 || Math.abs(+n.usd - Math.round(+n.usd)) > 0.004) return;
  EXACT[n.buyTx] = 1;
  try { const c = localStorage.getItem('bt-usd-' + n.buyTx); if (c) { const [u, ap] = c.split('|'); n.usdExact = +u; n.usdApprox = ap === '~'; return; } } catch {}
  try {
    const [rc] = await rpc([['eth_getTransactionReceipt', [n.buyTx]]]); if (!rc) return;
    const sws = (rc.logs || []).filter(l => l.address.toLowerCase() === P && l.topics[0] === SWAP); if (!sws.length) return;
    const bnb = foldBuys(sws.map(l => swapOf(l, n.ts * 1000))).filter(x => x.buy && !x.taxSwap).reduce((a, x) => a + (x.bnb || 0), 0);
    // Chainlink at the buy's block — public nodes keep no old state ("missing trie node" after ~2 h): then the candle
    // ledger's BNB price of that hour (also Chainlink, read every 10 min), and the figure is marked as approximate
    let px = 0; try { const [a] = await rpc([['eth_call', [{ to: BNBFEED, data: '0x50d25bcd' }, rc.blockNumber]]]); px = a ? Number(BigInt(a)) / 1e8 : 0; } catch {}
    if (!(px > 0)) { px = bnbUsdAt(n.ts * 1000); n.usdApprox = true; }
    if (!(bnb > 0 && px > 0)) return;
    n.usdExact = Math.round(bnb * px * 100) / 100; n.bnbIn = bnb;
    try { localStorage.setItem('bt-usd-' + n.buyTx, n.usdExact + (n.usdApprox ? '|~' : '')); } catch {}
  } catch {}
}
window.__btExact = async tx => { const n = (S.nft?.drops || []).find(d => (d.buyTx || '').toLowerCase().startsWith(tx.toLowerCase())); if (!n) return null; await exactBuyUsd(n); return [n.usd, n.usdExact, TIERS[n.tier], buyTierOf(nUsd(n), n)?.[2]]; }; // for checks from outside
// A BURN'S DOLLARS AS THE TELEGRAM ALERT HAD THEM (2026-09-29): the alert prices the BOBAI that reached the dead address at
// the pool's price then (worker-tg-bot postBurnAlert). The BNB the bot spent is ~3% more (its buy pays the tax too), so a
// $14.63 burn read as BIG here and NICE in Telegram. The price then comes from the candle ledger (~4 days); an older run
// is priced from its BNB, less that 3%, at today's BNB price.
// BOBAI, BNB AND DOLLARS IN ONE LINE (2026-09-30, operator: "on hover the amount of BOBAI, BNB and the USD value"): a
// past event in dollars at the BNB price of its own hour (the candle ledger's u), not today's
const bnbUsdAt = t => { const r = CH.rows.find(r => r.t >= t && r.t - t <= 60 * 60e3) || [...CH.rows].reverse().find(r => r.t <= t); return (r && r.u > 0 ? r.u : 0) || S.bnbP || 0; };
const $amt = u => '$' + nf(u, u < 10 ? 2 : 0);
const tradeAmt = x => [x.bobai > 1 ? cmp(x.bobai) + ' BOBAI' : null, x.bnb > 0 ? bnbR(x.bnb) : null, x.usd > 0 ? $amt(x.usd) : null].filter(Boolean).join(' · ');
const bnbAmt = (b, t) => { b = +b || 0; const u = b * bnbUsdAt(t); return bnbR(b) + (u > 0 ? ' · ' + $amt(u) : ''); };
const burnUsd = e => { const t = Date.parse(e.time), r = CH.rows.find(r => r.t >= t && r.t - t <= 30 * 60e3);
  return r && r.c > 0 && r.u > 0 ? (+e.bobaiBurned || 0) * r.c * r.u : (+e.bobaiBurnBnb || 0) * 0.97 * S.bnbP; };
const momentEl = document.createElement('div'); momentEl.className = 'moment';
momentEl.innerHTML = '<i class="lb t"></i><i class="lb b"></i><div class="mc"><div class="k"></div><div class="h"></div><div class="s"></div></div><div class="bar"></div><div class="card" hidden><img alt=""><b>NFT DROP</b></div>';
win.appendChild(momentEl);
let momentUntil = 0, momentTimer = 0;
// the NFT card of a drop: the site's own card images, tier x rarity (worker-nft-meta TIER_INFO / RARITY_INFO)
const NFT_TIER_SLUG = ['nice-buy', 'big-buy', 'huge-buy', 'whale-buy', 'thunder-buy', 'kraken-buy'];
const NFT_RARITY_SLUG = ['common', 'uncommon', 'rare', 'mythical', 'legendary', 'ancient', 'immortal'];
const nftCard = n => NFT_TIER_SLUG[n.tier] && NFT_RARITY_SLUG[n.rarity] ? `https://brainonbnb.com/nft/cards/${NFT_TIER_SLUG[n.tier]}-${NFT_RARITY_SLUG[n.rarity]}.jpg` : null;
// THE NFT STICKER (operator, 2026-09-28: "much nicer and bigger, top left corner of the window, over the frame, like a
// sticker that marks the buy"). It hangs on the window's top-left corner, over the frame. A live buy opens its window at
// once with a glowing MINTING card there; the window stays until the NFT is minted (worker-nft-mint, once a minute, max
// ~100 s), then the real card slaps on and the window closes a few seconds later.
const stk = document.createElement('div'); stk.className = 'bt-stk'; stk.hidden = true;
stk.innerHTML = '<div class="st-c"><img alt="NFT card"><i class="st-w">MINTING…</i></div><b>NFT DROP</b>';
// it sits on the buy board's top-left corner (operator, 2026-09-28: "at the buy alert, not the outer frame"); the board
// is made further down, so the sticker joins it when first shown
let mintWaitX = null, nextMintX = null;
// A FREE PLACE FOR A CARD (2026-10-01): the first spot of a search list that covers no visible text, none of the given
// rects, and stays inside the window. Shared by the card on the buy board and the NFT scene's big card.
// the LETTERS, not the boxes (2026-10-01): a title's box spans the whole window while its words sit in the middle — the
// box kept the card off the board's top edge everywhere; the rects of the text lines themselves are what may not be covered
function textRects(skip) {
  const out = [], rg = document.createRange();
  for (const e of win.querySelectorAll('*')) {
    if ((skip && skip.contains(e)) || e.closest('#bt-labs .wk')) continue;
    const tn = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim().length > 1); if (!tn.length) continue;
    // the board's and the title's words count while they still fade in (1366 px: placed during the fade, it sat on the rows)
    const own = flipEl.contains(e) || momentEl.contains(e);
    if (!own && (e.checkVisibility ? !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : getComputedStyle(e).display === 'none')) continue; // a hidden parent hides it too
    if (own && getComputedStyle(e).display === 'none') continue;
    for (const n of tn) { rg.selectNodeContents(n); for (const r of rg.getClientRects()) if (r.width > 0) out.push(r); }
  }
  return out
    // the scene's own labels (trades, the six places, the core) count even while they fade in: they show again under it
    .concat([...win.querySelectorAll('#bt-labs .lab:not(.wk)')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0));
}
function freeSpot(sw, sh, tries, busy, pad = 6) {
  const W = win.getBoundingClientRect();
  const free = (x, y) => x >= W.left + pad && y >= W.top + pad && x + sw <= W.right - pad && y + sh <= W.bottom - pad
    && !busy.some(r => r.right > x - pad && r.left < x + sw + pad && r.bottom > y - pad && r.top < y + sh + pad);
  for (const [x, y] of tries) if (free(x, y)) return { left: Math.round(x - W.left), top: Math.round(y - W.top) };
  return null;
}
const faceOf = fr => fr && fr.width ? { left: fr.left + fr.width * 0.18, right: fr.right - fr.width * 0.18, top: fr.top, bottom: fr.top + fr.height * 0.42 } : null;
// THE CARD ON THE BOARD'S TOP EDGE (operator, 2026-10-01: "in the replay the NFT comes with the buy — that makes sense; put
// the card in the buy window, in the middle of its top edge"; first it sat on the corner over THIS BUY, BOUGHT and TAX,
// then for an hour in the window's middle): centred on the board's top edge, tilted, 8% bigger, as far down onto the
// board as its words allow; when the edge is taken, the nearest free spot. The orbit's bot labels step aside (.stk-on).
function stkPlace() {
  if (stk.parentNode !== win) win.appendChild(stk);
  stk.classList.remove('pt'); stk.classList.toggle('ph', portrait); stk.style.left = stk.style.top = '';
  const W = win.getBoundingClientRect(), sw = stk.offsetWidth || 108, sh = stk.offsetHeight || 162;
  const fb = flipEl.getBoundingClientRect(), face = faceOf(fig.getBoundingClientRect());
  const busy = textRects(stk); if (face) busy.push(face);
  const tries = [];
  if (fb.width) {
    const cx = fb.left + fb.width / 2 - sw / 2;
    // on the edge first: from three quarters on the board up to just touching it, then a little left and right
    // from the edge itself down into the board's empty middle (its words sit left and right), then up to just touching it
    for (const dx of [0, -24, 24, -48, 48]) for (const k of [0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.4, 0.3, 0.2, 0.1]) tries.push([cx + dx, fb.top - sh * (1 - k)]);
  }
  // the edge is taken (a small screen): the nearest free spot around the board, then anywhere
  const ys = []; for (let y = W.top + 6; y <= W.bottom - sh - 6; y += 12) ys.push(y);
  const yPref = fb.width ? fb.top - sh / 2 : W.top + W.height * 0.3, xPref = fb.width ? fb.left + fb.width / 2 - sw / 2 : W.left + W.width / 2 - sw / 2;
  ys.sort((a, b) => Math.abs(a - yPref) - Math.abs(b - yPref));
  for (const y of ys) for (let d = 0; d <= W.width; d += 20) { tries.push([xPref - d, y]); if (d) tries.push([xPref + d, y]); }
  const at = freeSpot(sw, sh, tries, busy);
  if (at) { stk.style.left = at.left + 'px'; stk.style.top = at.top + 'px'; return; }
  // nowhere free (a tiny window): the board's corner, as before
  if (stk.parentNode !== flipEl) flipEl.appendChild(stk); stk.classList.toggle('pt', portrait);
}
// THE BOARD WRITES FIRST, THEN THE CARD LANDS (2026-10-01): placed while the board still wrote its lines, the card took
// a spot that was free only for the moment and then sat on THIS BUY or the title (qa/stkgeo.mjs). It now waits until the
// board's and the title's text has stood still for 300 ms (at most 3 s), then finds its place and slaps on.
let stkWait = 0;
function stkShow(src) {
  clearTimeout(stkWait); win.classList.add('stk-on');
  stk.classList.toggle('wait', !src); if (src) stk.querySelector('img').src = src;
  stk.classList.remove('go'); stk.style.visibility = 'hidden'; stk.hidden = false; // in the layout to be measured, not yet seen
  const sig = () => flipEl.textContent.length + ':' + (momentEl.querySelector('.mc')?.textContent.length || 0) + ':' + Math.round(flipEl.getBoundingClientRect().height);
  let last = sig(), since = performance.now(); const t0 = since;
  const tick = () => {
    if (stk.hidden) return; // hidden again meanwhile (the moment ended)
    const now = performance.now(), cur = sig(); if (cur !== last) { last = cur; since = now; }
    // and until the title and the board have stopped moving: the title zooms in, so its letters measured small and the card
    // took their place (1440/1366: it sat on HUGE BUY). Endless animations (a glow) do not count.
    // only the TITLE's zoom (the board's own long animations — its pen — kept it waiting to the 3.5 s cap, and then the card
    // was up for barely two seconds before the board closed; qa/stkdbg.mjs): text still for 200 ms, the title settled, max 1.5 s
    const tt = momentEl.querySelector('.mc'), moving = !!tt && tt.getAnimations({ subtree: true }).some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
    if ((now - since < 200 || moving) && now - t0 < 1500) { stkWait = setTimeout(tick, 80); return; }
    stkPlace(); stk.style.visibility = ''; void stk.offsetWidth; stk.classList.add('go');
  };
  stkWait = setTimeout(tick, 100);
}
function stkHide() { clearTimeout(stkWait); stk.classList.remove('go'); stk.hidden = true; stk.style.visibility = ''; win.classList.remove('stk-on'); }
function stkCancel() { mintWaitX = null; stkHide(); }
function closeMomentIn(ms) {
  const now = performance.now();
  clearTimeout(momentTimer); momentUntil = now + ms;
  momentTimer = setTimeout(() => { momentEl.classList.remove('go'); win.classList.remove('in-moment'); stkHide(); }, ms);
  sceneUntil = now + ms + 1500; pumpScenes();
}
// the NFT of the buy on show is minted: the card slaps onto the corner, the window closes a little later
// THE NFT CARD ON ITS OWN (operator, 2026-09-28: "show the buy first, then the flipchart goes, and when the NFT is
// minted, just the NFT card, beautifully"): the minted card is a scene of its own in the queue — big, in the middle,
// slapped on, its number and tier under it — and goes after ~5 s. No second buy window, no waiting buy.
const nftEl = document.createElement('div'); nftEl.className = 'bt-nft'; nftEl.hidden = true;
nftEl.innerHTML = '<div class="nc"><img alt="NFT card"></div><b>NFT DROP</b><span></span>';
win.appendChild(nftEl);
let nftT = 0;
// HE PAINTS IT FIRST (2026-09-29, the operator's street-artist idea, clip hub-nft): with its clip he paints a card in the
// air in front of him, and the real card lands the moment his is finished (~4 s in); without the clip, at once
// SEE HIM MAKE IT (operator, 2026-10-01: "the NFT comes straight into the middle and you don't see BOBAI create it — paint
// it, spray it"): the card used to land 4.2 s into his move, big and in the middle, over him. It now lands when his own
// card is finished (5.6 s in: he shows it to the viewer and it dissolves), and beside him, so he stays in view.
const NFT_PAINT_MS = 5600;
const nftPaints = () => !REDUCED && moveTakes('nft').length > 0;
function nftReveal(n) {
  if (!nftCard(n)) return;
  if (!nftPaints()) return nftShow(n);
  setPose('nft', 8);
  // by the clip's own clock (1.10.: a timer from the scene's start let the card land at 4.8 s when the take started late)
  withMove(() => { const t0 = performance.now(); const wait = () => {
    const v = VID.v, own = /^hub-nft/.test(VID.cur || '') && v && v.currentTime >= NFT_PAINT_MS / 1000;
    if (own || performance.now() - t0 > NFT_PAINT_MS + 4000 || !/^hub-nft/.test(VID.cur || '') && performance.now() - t0 > NFT_PAINT_MS) nftShow(n); else setTimeout(wait, 80); };
    setTimeout(wait, 400); });
}
function nftShow(n) {
  const src = nftCard(n); if (!src) return;
  nftEl.querySelector('img').src = src;
  nftEl.querySelector('span').textContent = '#' + n.tokenId + ' · ' + (TIERS[n.tier] || '') + (nUsd(n) ? ' · ' + $buy(nUsd(n), n) + ' buy' : '');
  nftEl.hidden = false; nftEl.classList.remove('go', 'out', 'placed'); nftEl.style.left = nftEl.style.top = '';
  nftEl.classList.add('placed'); win.classList.add('nft-on'); // measured at its placed size, the bot labels already aside
  if (!portrait) { // ON THE BRAIN (operator, 2026-10-02: "show the NFT at the brain — it may cover it for the few seconds; just
    // set the NFT nicely on it, the hologram and the dots in the circle still show around it"): wide, the hologram brain
    // stands left of him, so the card is centred on it, its line under it, kept inside the window
    const c = toScreen(A.head), nc = nftEl.querySelector('.nc'), w = nftEl.offsetWidth, h = nftEl.offsetHeight;
    nftEl.style.left = clamp(c.x - w / 2, 8, win.clientWidth - w - 8) + 'px';
    nftEl.style.top = clamp(c.y - nc.offsetHeight / 2, 8, win.clientHeight - h - 8) + 'px';
  } else { // a phone: the brain is behind his head — on it the card would cover his face. Beside him, as on 1.10.: the
    // first free spot right or left of his figure, at chest height; else the middle
    const fr = fig.getBoundingClientRect(), w = nftEl.offsetWidth, h = nftEl.offsetHeight, tries = [];
    if (fr.width) { const y0 = fr.top + fr.height * 0.42 - h / 2;
      for (const dy of [0, -30, 30, -60, 60, -100, 100]) for (const dx of [16, 40, 70]) { tries.push([fr.right + dx, y0 + dy]); tries.push([fr.left - w - dx, y0 + dy]); } }
    const at = freeSpot(w, h, tries, [...textRects(nftEl), fr]);
    if (at) { nftEl.style.left = at.left + 'px'; nftEl.style.top = at.top + 'px'; } else nftEl.classList.remove('placed');
  }
  void nftEl.offsetWidth; nftEl.classList.add('go'); win.classList.add('nft-on');
  fire(A.core, new THREE.Color('#a78bfa')); shock(A.core, '#a78bfa', 1.4);
  clearTimeout(nftT); nftT = setTimeout(() => { nftEl.classList.add('out'); nftT = setTimeout(() => { nftEl.hidden = true; win.classList.remove('nft-on'); }, 600); }, 5000);
}
function mintArrived(x, n) {
  if (mode !== 'live') return;
  // the card image loads first (an empty frame showed while it came, 2026-09-28), then the scene joins the queue
  const go = () => enqueue({ kind: 'nftcard', id: 'c' + n.tokenId, t: Date.now(), n }); // after the buy's own scene, never on top of it
  const src = nftCard(n); if (!src) return;
  const im = new Image(); let done = false; const once = () => { if (!done) { done = true; go(); } };
  im.onload = once; im.onerror = once; setTimeout(once, 6000); im.src = src;
}
const LAST_M = { t: -1e15, level: -1 };
let shownNow = false;
function moment(kind, usd, sub, t, fast, card, sayKey, ctx) { shownNow = false; momentIn(kind, usd, sub, t, fast, card, sayKey, ctx); if (shownNow) XM_EMIT({ type: 'moment', kind: String(kind), usd: +usd || null, title: typeof t === 'string' ? t.slice(0, 40) : null }); return shownNow; }
function momentIn(kind, usd, sub, t, fast, card, sayKey, ctx) {
  if (momentEl.classList.contains('held')) return; // a board the visitor holds is not written over
  const tier = kind === 'buy' && ctx && ctx.n ? buyTierOf(usd, ctx.n) : tierOf(kind === 'burn' ? BURN_TIERS : BUY_TIERS, usd); if (!tier) return;
  const [, pose, title, col, level] = tier, now = performance.now();
  // a bigger moment may cut into a smaller one, never the other way round
  if (now < momentUntil && level < (momentEl._level || 0)) return;
  // A BURST, BY THE CHAIN'S CLOCK (2026-09-29): the events of one burst reach this one by one from the queue, seconds
  // apart on screen. Within 15 s of the last moment's chain time only a BIGGER tier gets its own board and clip (a huge
  // after a nice: the escalation is worth seeing); the same or a smaller one keeps its log line. Buys further apart
  // each get their full moment, board and clip together.
  // LIVE, EVERY ALERT ITS OWN SCENE (operator, 2026-10-01: "in a bull run every buy alert gets its time, one after the
  // other, like a flow"): one 8 s poll stamps all its buys with the same time, so this rule let only the first of a burst
  // on stage. Live, the queue already plays them in turn.
  // THE REPLAY TOO (operator, 2026-10-20: "in the replay, after the whale buy of ~$976 the $289 is not shown"): the rule
  // had stayed for the replay and swallowed a $289.56 buy two seconds after a $974.94 one (19.10. 23:10:09/11). The
  // replay waits for each scene's full time (stepReplay), so every alert plays in turn there as well.
  LAST_M.t = t; LAST_M.level = level; shownNow = true;
  LIFE.next = Math.max(LIFE.next, performance.now() + 30e3); // after the chain's moment, a calm stretch before his own moves
  const hold = [5.2, 6.0, 7.5, 9.0][level]; // long enough for his explanation to be read, in live and in replay alike
  setPose(pose, hold); // a tier without its clip yet takes the next smaller one (withClip in setPose)
  // the stage is taken from now on (a smaller moment may not cut in while this one waits for his move)
  momentEl._level = level; momentUntil = now + 9000 + hold * 1000;
  const mx = nextMintX; nextMintX = null;
  withMove(() => {
  const now = performance.now(); window.__btShows.push([Math.round(now), title, VID.cur]);
  momentEl.style.setProperty('--c', col); momentEl.dataset.level = level;
  momentEl.querySelector('.k').textContent = (Date.now() - t > 120e3 ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase() + ' · ' : '') + (kind === 'burn' ? 'BOBAI BURNS' : 'SOMEONE BUYS $BOBAI');
  momentEl.querySelector('.h').textContent = title;
  mintWaitX = null; // a new moment ends any wait for a card
  momentEl.classList.remove('defi', 'story'); showFlip(sub);
  // no bar of brains or flames any more (operator, 2026-09-28): the title and the board carry the moment
  momentEl.querySelector('.bar').textContent = '';
  momentEl.querySelector('.card').hidden = true; // the card is the sticker now
  if (card === 'wait' && mx?.drop) card = nftCard(mx.drop); // minted while the window waited for his move
  if (card) stkShow(card === 'wait' ? null : card); else stkHide();
  if (card === 'wait') mintWaitX = mx;
  momentEl.classList.remove('go'); void momentEl.offsetWidth; momentEl.classList.add('go');
  win.classList.add('in-moment');
  momentEl.style.setProperty('--hold', hold + 's');
  // waiting for the mint: the window stays until the card is there (mintArrived), at most 100 s
  const ms = card === 'wait' ? 100e3 : hold * 1000; momentUntil = now + ms;
  clearTimeout(momentTimer); momentTimer = setTimeout(() => { momentEl.classList.remove('go'); win.classList.remove('in-moment'); stkHide(); mintWaitX = null; }, ms);
  sceneUntil = Math.max(sceneUntil, now + ms + 1500); // the next scene waits for this one's full time
  // the scene answers: the brain flashes in the tier's colour, rings run out from the core, the camera leans in
  const c = new THREE.Color(col);
  for (let i = 0; i <= level; i++) setTimeout(() => { fire(A.core, c); fire(A.head, c); shock(A.core, col, 1.2 + i * 0.9); }, i * 260);
  // no camera push-in on the big tiers (2026-10-01, operator: "no wobbles"): in and out in two seconds read as a jolt
  });
}


// ---------- the flow: one scene at a time, each with its full time (2026-09-25) ----------
// Live moments queue up instead of piling on top of each other: a scene plays out, a breath, then the next.
// The replay's clock slows for exactly the same durations, so the past and the present move at one pace.
function sceneMs(x, fast) {
  const holds = [5.2, 6.0, 7.5, 9.0], lvl = t => t ? t[4] : 0;
  if (x.kind === 'run') return Math.max(holds[lvl(tierOf(BURN_TIERS, burnUsd(x.e)))] * 1000, (fast ? 420 : 1000) * 6.5) + (x.l ? 6500 + 2700 : 0); // + its liquidity scene (2.12.)
  if (x.kind === 'nft') return holds[lvl(buyTierOf(nUsd(x.n) || 100, x.n))] * 1000;
  if (x.kind === 'trade') return x.ours ? 900 : holds[lvl(tierOf(BUY_TIERS, x.usd))] * 1000;
  if (x.kind === 'nftcard') return 5600 + (nftPaints() ? NFT_PAINT_MS : 0);
  if (x.kind === 'defi') return 7000;
  if (x.kind === 'liq') return 6500;
  return fast ? 1600 : 2400;
}
const QUEUE = []; let sceneUntil = 0, pumpT = 0;
// EVERY MOMENT ITS FULL TIME (operator, 2026-09-29: "in the replay all videos and animations shown correctly, each
// given its time, nothing cut short"): a scene's time used to run from the call, but its move first waits for the
// playing take to end (up to ~8 s) and its board comes with the move — so the next moment could cut in before the last
// one was even on screen. The stage is busy while a board or an event's move still waits; its time starts when it shows.
const stageBusy = () => !!VID.go || !!VID.goOn || !!(VID.want && VID.want.p !== 'idle');
function enqueue(x) { QUEUE.push(x); pumpScenes(); }
function pumpScenes() {
  clearTimeout(pumpT);
  if (!QUEUE.length) return;
  if (mode !== 'live') { pumpT = setTimeout(pumpScenes, 1000); return; }
  const now = performance.now();
  if (stageBusy()) { pumpT = setTimeout(pumpScenes, 300); return; }
  // a board the visitor holds is not written over — the next scene WAITS for it instead of being dropped (2026-10-01);
  // held longer than 20 s while the chain has more to show, it lets go so the flow goes on
  if (momentEl.classList.contains('held')) { if (now - (momentEl._heldAt || now) < 20e3) { pumpT = setTimeout(pumpScenes, 500); return; } holdRelease(); momentUntil = 0; }
  if (now < sceneUntil) { pumpT = setTimeout(pumpScenes, sceneUntil - now + 60); return; }
  const x = QUEUE.shift(); x.lit = now; run(x, false);
  sceneUntil = now + sceneMs(x, false) + 1500;                             // a breath between two scenes
  if (QUEUE.length) pumpT = setTimeout(pumpScenes, sceneUntil - now + 60);
}

// ---------- BOBAI's flipchart (2026-09-25, operator: show it, don't tell it) ----------
// "As if BOBAI writes on an electronic flipchart": beside him stands a glass board, and in every scene he writes the
// figures onto it, line after line, a glowing pen running ahead of the ink; then he draws one chart — where the money
// went, or where the DeFi agent's range stands. The title says WHAT; the board shows HOW MUCH. No sentence under the
// title, no speech bubble on top of it. A spec is { head, rows: [[label, value, colour?]], split: [[amount, colour,
// label]], meter: step }; every figure is the event's own.
const flipEl = document.createElement('div'); flipEl.className = 'flip';
flipEl.innerHTML = '<div class="fl-h"></div><div class="fl-b"></div><i class="fl-leg l"></i><i class="fl-leg r"></i>';
momentEl.appendChild(flipEl);
const SPLIT_LAB = { burnA: 'BURN BOBAI', burnB: 'BURN BOB', liq: 'LIQUIDITY', defi: 'DEFI AGENT', giggle: 'GIGGLE POT', creator: 'CREATOR' };
function placeFlip() {
  // phone: the board is part of the scene card above the tabs; wide screen: it stands to his left, like a flipchart
  if (portrait) { if (flipEl.parentNode !== momentEl.querySelector('.mc')) momentEl.querySelector('.mc').appendChild(flipEl); flipEl.style.cssText = ''; return; }
  if (flipEl.parentNode !== momentEl) momentEl.appendChild(flipEl);
  if (momentEl.classList.contains('story')) { flipEl.style.cssText = ''; return; }
  // bigger in the full-screen terminal, where he is drawn bigger too (2026-10-06)
  const wr = win.getBoundingClientRect(), fr = fig.getBoundingClientRect(), w = clamp(wr.width * 0.27, 280, document.body.classList.contains('bp-big') ? 400 : 360);
  // THE BOARD IS DRAWN AT zoom 1.12 (terminal.css), and zoom multiplies its top and left too: placed in window pixels it
  // landed 12% lower and further right — 12-41 px over the log at 1366-1920 (layout.mjs 2026-09-29). Every figure here is
  // in window pixels; the ones written to the board are divided by its zoom.
  const z = parseFloat(getComputedStyle(flipEl).zoom) || 1, W = w * z;
  flipEl.style.width = w + 'px';
  flipEl.style.left = Math.max(20, fr.left - wr.left + fr.width * 0.1 - W) / z + 'px';
  // it stands on the log's roof at the lowest, legs included, and never climbs into the title
  const term = document.querySelector('#bt .term'), floor = (term && term.offsetParent ? term.getBoundingClientRect().top - wr.top : wr.height - 120) - 40;
  // the ceiling is the title's own bottom (the titles are smaller since 2026-09-28): a tall board rises instead of
  // hanging over the log
  const mc = momentEl.querySelector('.mc').getBoundingClientRect(), ceil = mc.height ? mc.bottom - wr.top + 14 : wr.height * 0.26;
  // where the room between the title and the log is shorter than the board, the board is drawn smaller (the scale
  // property, apart from its slide-in transform)
  const bh = flipEl.offsetHeight * z, room = floor - ceil, f = bh > room && room > 120 ? Math.max(0.72, room / bh) : 1;
  flipEl.style.transformOrigin = '0 0'; flipEl.style.scale = f === 1 ? '' : String(f);
  // IT STANDS ON THE LOG'S ROOF (2026-10-06, operator: 'in the full screen the DeFi board hangs too high in the air'):
  // at 28% of his height it met the roof in the normal size, but full screen draws him far taller and the board floated
  // at his shoulders — now it stands on the roof everywhere, and rises only where the room above the log is short
  flipEl.style.top = Math.max(ceil, floor - bh * f) / z + 'px';
}
function showFlip(spec) {
  const body = flipEl.querySelector('.fl-b'); body.textContent = ''; meterEl.hidden = true;
  if (!spec || (!spec.rows?.length && !spec.meter)) { flipEl.hidden = true; return; }
  flipEl.hidden = false; flipEl.querySelector('.fl-h').textContent = spec.head || '';
  let at = 0.55; const pen = 0.42;                  // he writes one line after the other
  for (const [lab, val, col] of spec.rows || []) {
    if (val == null || val === '') continue;
    const r = document.createElement('div'); r.className = 'fl-r'; if (col) r.style.setProperty('--fc', col);
    r.innerHTML = '<div class="fl-i"><span></span><b></b></div><i class="fl-p"></i>'; r.querySelector('span').textContent = lab; r.querySelector('b').textContent = val;
    r.style.setProperty('--at', at + 's'); body.appendChild(r); at += pen;
  }
  // the NFT card of a drop sits on the board, in its own row, inside the window — never over his move (operator, 2026-09-28)
  const nr = spec.card && [...body.querySelectorAll('.fl-r')].find(r => r.querySelector('span').textContent === 'NFT DROPPED');
  if (nr) { const i = document.createElement('img'); i.className = 'fl-n'; i.alt = 'NFT card'; i.src = spec.card; nr.querySelector('.fl-i').appendChild(i); }
  const parts = (spec.split || []).filter(p => p[0] > 0), tot = parts.reduce((a, p) => a + p[0], 0);
  if (tot > 0) {                                     // then he draws the diagram: a ring, arc by arc, the colours of where it went
    const d = document.createElement('div'); d.className = 'fl-d';
    const R = 26, C = 2 * Math.PI * R; let off = 0, i = 0, arcs = '';
    for (const [v, col] of parts) {
      const len = v / tot * C, gap = parts.length > 1 ? Math.min(2, len * 0.3) : 0;
      arcs += `<circle r="${R}" cx="34" cy="34" style="--sc:${col};--len:${(len - gap).toFixed(2)};--c0:${C.toFixed(2)};--at:${(at + 0.1 + i * 0.22).toFixed(2)}s" stroke-dasharray="0 ${C.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
      off += len; i++;
    }
    d.innerHTML = `<svg viewBox="0 0 68 68" aria-hidden="true"><circle class="fl-bg" r="${R}" cx="34" cy="34"/>${arcs}<text x="34" y="37.5" text-anchor="middle">${spec.ring || '3%'}</text></svg>`;
    const key = document.createElement('div'); key.className = 'fl-k'; key.style.setProperty('--at', at + 0.35 + 's');
    for (const [v, col, lab] of parts) { const k = document.createElement('span'); k.style.setProperty('--sc', col); k.innerHTML = `<em></em>${lab}<b>${Math.round(v / tot * 100)}%</b>`; key.appendChild(k); }
    d.appendChild(key); body.appendChild(d); at += 0.3 + parts.length * 0.22;
  }
  if (spec.spark && candles().length > 3) {          // and where on the chart it happened
    const cv = document.createElement('canvas'); cv.className = 'fl-c'; cv.style.setProperty('--at', at + 0.2 + 's');
    body.appendChild(cv); setTimeout(() => drawSpark(cv, spec.spark), 80); // a timeout, not a frame: the board is laid out by then
  }
  if (spec.meter) { defiMeter(spec.meter); meterEl.style.setProperty('--at', at + 0.1 + 's'); body.appendChild(meterEl); }
  placeFlip(); if (fitFlipRows()) placeFlip();
}
// EVERY FIGURE WHOLE ON THE BOARD (operator, 2026-10-15: on PAYDAY the ')' of FEES EARNED and BACK TO WORK was missing):
// a row is one line that may not wrap, and the pen's clip cuts what passes the board's edge — '0.000123 BNB (≈$0.09)' at
// 21px beside its label is wider than a 280-360px board. A figure that does not fit is written smaller (down to 13px),
// and one that still does not fit goes under its label. Returns whether a row changed.
function fitFlipRows() {
  let changed = false;
  for (const i of flipEl.querySelectorAll('.fl-r > .fl-i')) {
    const b = i.querySelector('b'); if (!b) continue;
    if (b.style.fontSize || i.style.flexWrap) { b.style.fontSize = ''; i.style.flexWrap = ''; changed = true; }
    const over = i.scrollWidth - i.clientWidth; if (over <= 0 || !b.offsetWidth) continue;
    const fs = parseFloat(getComputedStyle(b).fontSize) || 21, want = fs * (b.offsetWidth - over - 2) / b.offsetWidth;
    b.style.fontSize = Math.max(13, want).toFixed(1) + 'px'; changed = true;
    if (i.scrollWidth > i.clientWidth) i.style.flexWrap = 'wrap';
  }
  return changed;
}
// for checks from outside: write a board and say, row by row, how far each one runs past its line (0 or less = whole)
window.__btBoard = (head, rows) => { showFlip({ head, rows }); return [...flipEl.querySelectorAll('.fl-r > .fl-i')].map(i => [i.querySelector('span')?.textContent, i.querySelector('b')?.textContent, i.scrollWidth - i.clientWidth]); };
// the tax of one trade, split by the table in force (the same shares the scene's streams show)
const taxSplit = usd => DEST.filter(d => d.pct > 0).map(d => [usd * 0.03 * d.pct / 3, d.c, SPLIT_LAB[d.k] || d.k.toUpperCase()]);
// a mini chart on the board: three hours of candles around the moment, and a mark on it
function drawSpark(cv, spec, tries = 0) {
  const { t, col, lab } = spec;
  // the board slides in and is laid out a moment later: until it has a width, try again shortly
  const r = cv.getBoundingClientRect(); if (!r.width) { if (tries < 12 && cv.isConnected) setTimeout(() => drawSpark(cv, spec, tries + 1), 150); return; }
  const dpr = Math.min(devicePixelRatio, 2); cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const all = candles(); if (all.length < 2) { if (tries < 12 && cv.isConnected) setTimeout(() => drawSpark(cv, spec, tries + 1), 250); return; }
  const k = all.findIndex(c => c.t >= t), at = k < 0 ? all.length - 1 : k, lo0 = Math.max(0, Math.min(at - 12, all.length - 18)), cs = all.slice(lo0, lo0 + 18);
  let lo = Infinity, hi = 0; for (const c of cs) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); }
  const mid = (hi + lo) / 2, span = Math.max(hi - lo, mid * 0.006); lo = mid - span * 0.62; hi = mid + span * 0.62;
  const W = r.width, H = r.height - 12, step = W / cs.length, bw = Math.max(2, step * 0.55), Y = p => 2 + (1 - (p - lo) / (hi - lo)) * (H - 4);
  cs.forEach((c, i) => {
    const x = i * step + step / 2, col2 = Math.abs(c.c - c.o) < mid * 2e-5 && !c.n ? 'rgba(160,162,192,.45)' : c.c >= c.o ? BUYC : SELLC;
    g.strokeStyle = col2; g.fillStyle = col2; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(Math.round(x) + 0.5, Y(c.h)); g.lineTo(Math.round(x) + 0.5, Y(c.l)); g.stroke();
    const y0 = Y(Math.max(c.o, c.c)); g.fillRect(x - bw / 2, y0, bw, Math.max(1.2, Y(Math.min(c.o, c.c)) - y0));
  });
  g.globalAlpha = 1;
  const mi = cs.findIndex(c => c.t >= t), mx = (mi < 0 ? cs.length - 1 : mi) * step + step / 2;
  g.strokeStyle = col; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(mx + 0.5, 0); g.lineTo(mx + 0.5, H); g.stroke(); g.setLineDash([]);
  g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 8; g.beginPath(); g.arc(mx, Y(cs[mi < 0 ? cs.length - 1 : mi].c), 3, 0, 7); g.fill(); g.shadowBlur = 0;
  g.font = '700 8px ui-monospace,Consolas,monospace'; g.textAlign = mx > W * 0.6 ? 'right' : 'left';
  g.fillText(lab, mx + (mx > W * 0.6 ? -6 : 6), r.height - 2);
  g.textAlign = 'left'; g.fillStyle = 'rgba(160,162,192,.55)'; g.fillText('3H', 0, r.height - 2);
}
function flipBuy(usd, n, t) {
  return { head: 'THIS BUY', spark: t ? { t, col: BUYC, lab: 'THIS BUY' } : null, rows: [['BOUGHT', $buy(usd, n && n.usdExact === usd ? n : null)], ['TAX · 3%', '$' + nf(usd * 0.03, 2), '#F0B90B'], n ? ['NFT DROPPED', '#' + n.tokenId, '#a78bfa'] : null].filter(Boolean), split: taxSplit(usd) };
}
function flipBurn(e, l) {
  const n = v => parseFloat(v) || 0, parts = { burnA: n(e.bobaiBurnBnb), burnB: n(e.bobBurnBnb), defi: n(e.lpAgentBnb), giggle: n(e.giggleBnb), creator: n(e.creatorBnb) };
  // the liquidity share is the rest of the run: the log of the add (when it is found) or what the other parts leave
  parts.liq = l ? n(l.bnb) : Math.max(0, n(e.totalBnb) - Object.values(parts).reduce((a, b) => a + b, 0));
  return { head: 'THIS BUYBACK', rows: [['BOBAI BURNED', nf(e.bobaiBurned) + usdS(e.bobaiBurned, S.price), D.burnA.c], ...(bobOf(e) > 0 ? [['BOB BURNED', cmp(bobOf(e)) + usdS(bobOf(e), S.bobP), D.burnB.c]] : []), ['TAX SPENT', bnbF(e.totalBnb), '#F0B90B']],
    split: Object.entries(parts).map(([k, v]) => [v, D[k].c, SPLIT_LAB[k]]), ring: 'TAX', spark: { t: Date.parse(e.time), col: D.burnA.c, lab: 'BOT BOUGHT & BURNED' } };
}
function flipLiq(l) {
  // the dev wallet's add: both sides straight from its own run (liq-runs.json), nothing bought by the bot
  if (l.dev) return { head: 'DEV WALLET d38', rows: [['BNB IN', bnbF(l.bnb), D.liq.c], ['BOBAI IN', bobaiAmt(l.bobai)], ['LP BURNED', nf(l.lpBurned, 2), '#F0B90B'], ['POOL LOCKED', lpText()]] };
  // the log's bnb is the whole liquidity share: half of it buys the BOBAI, the other half goes in beside it (read on-chain
  // 2026-09-29, add 0x7b41…: 0.01247 BNB -> pool Mint 0.00603 BNB + 18,593 BOBAI). 'BNB ADDED 0.0125 + 19.2K BOBAI' counted it twice.
  return { head: 'INTO THE POOL', rows: [['LIQUIDITY SHARE', bnbF(l.bnb), D.liq.c], ['HALF BOUGHT', bobaiAmt(l.bobaiBought)], ['LP BURNED', nf(l.lpBurned, 2), '#F0B90B'], ['POOL LOCKED', lpText()]] };
}
// the DeFi agent: what the step did, as figures; the range drawn under it
const capOf = s => +s.bnb_spent || +s.would_add?.wbnb || +s.spendable_bnb || 0; // BNB an increase step put in
const DEFI_BOARD = {
  collect: s => { const got = +s.produced_bnb || +s.owed?.bnb_equivalent || 0;
    return ['FEES COLLECTED', { head: 'PAYDAY', rows: [['FEES EARNED', bnbF(got), D.defi.c], ['BOBAI BOUGHT', s.bobai_units ? cmp(s.bobai_units) + usdS(s.bobai_units, S.price) : null, '#F0B90B'], ['BACK TO WORK', s.kept_bnb ? bnbF(s.kept_bnb) : null]],
      split: [[+s.bobai_bnb || got / 2, '#F0B90B', 'BUYS BOBAI'], [+s.kept_bnb || got / 2, D.defi.c, 'CAPITAL']], ring: 'FEES' }]; },
  increase: s => ['NEW CAPITAL AT WORK', { head: 'MORE IN THE POOL', rows: [['ADDED', bnbF(capOf(s)), D.defi.c], ['POSITION NOW', s.value_after_bnb ? bnbF(s.value_after_bnb) : null]], meter: s }],
  // a one-sided re-set sits right beside the price with no trade and earns once the price steps back in
  rebalance: s => ['RANGE MOVED', { head: s.one_sided ? 'PARKED BESIDE THE PRICE' : 'BACK AROUND THE PRICE', rows: [['WIDTH', s.width_pct ? '±' + s.width_pct + '%' : null, D.defi.c], ['TRADE', s.one_sided ? 'NONE' : 'REBALANCED'], ['GAS', s.gas_bnb ? bnbF(s.gas_bnb) : null], ['TO BOBAI', +s.fees_to_bobai_bnb ? bnbF(s.fees_to_bobai_bnb) : null, '#F0B90B']], meter: s }],
  // the meter shows the reserve range it just set (new_reserve_ticks), not the main one (it has no ticks of its own: the
  // meter fell back to the main position's range, 2026-09-29)
  ladder: s => ['RESERVE RESET', { head: 'READY FOR THE NEXT MOVE', rows: [['WIDTH', s.width_pct ? '±' + s.width_pct + '%' : null, D.defi.c]], meter: s.new_reserve_ticks ? { ...s, ticks: s.new_reserve_ticks } : s }],
  sweep: s => ['PAYMENTS SWEPT', { head: 'FROM THE AGENT SERVICES', rows: [['PAID IN', (s.sweeping ?? s.balance ?? '') + ' ' + (s.token || ''), D.defi.c], ['WORTH', s.bnb_equivalent ? bnbF(s.bnb_equivalent) : null]] }],
};
const meterEl = document.createElement('div'); meterEl.className = 'meter';
meterEl.innerHTML = '<div class="mt">CAKE / BNB · 0.05%</div><div class="track"><div class="rng"></div><i class="px"></i></div><div class="ms"></div>';
function defiMeter(s) {
  // the range and the price as the chain has them: from this step, else from the agent's last look
  // a re-set is shown with the range it moved TO (new_ticks)
  if (s && s.new_ticks && s.tick != null) s = { ...s, ticks: s.new_ticks };
  const src = (s && s.ticks && s.tick != null) ? s : (() => { const n = lpNow(); return { ticks: n.ticks, tick: n.tick }; })();
  if (!src?.ticks || src.tick == null) { meterEl.hidden = true; return; }
  const [lo, hi] = src.ticks, pad = (hi - lo) * 0.45, a = lo - pad, b = hi + pad, pos = v => clamp((v - a) / (b - a), 0, 1) * 100;
  const inR = src.tick >= lo && src.tick < hi;
  meterEl.hidden = false; meterEl.classList.toggle('out', !inR);
  meterEl.querySelector('.rng').style.cssText = `left:${pos(lo)}%;width:${pos(hi) - pos(lo)}%`;
  meterEl.querySelector('.px').style.left = pos(src.tick) + '%';
  meterEl.querySelector('.ms').textContent = inR ? 'PRICE IN RANGE · EARNING' : 'PRICE BESIDE IT · WAITING';
}
// one scene frame for everything that is not a tier moment: the kicker, the title, BOBAI's pose and his board
function boardScene(t, col, pose, kicker, title, spec, hold) {
  if (momentEl.classList.contains('held')) return;
  const now = performance.now();
  if (now < momentUntil && (momentEl._level || 0) > 1) return; // a big buy or burn keeps the stage
  setPose(pose, hold); momentEl._level = 1; momentUntil = now + 9000 + hold * 1000;
  LIFE.next = Math.max(LIFE.next, now + 30e3); // a calm stretch after the chain's moment, as in moment()
  withMove(() => {
  const now = performance.now(); momentUntil = now + hold * 1000;
  sceneUntil = Math.max(sceneUntil, now + hold * 1000 + 1500);
  momentEl.style.setProperty('--c', col); momentEl.dataset.level = 1;
  momentEl.querySelector('.k').textContent = (Date.now() - t > 120e3 ? new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase() + ' · ' : '') + kicker;
  momentEl.querySelector('.h').textContent = title;
  momentEl.querySelector('.bar').textContent = ''; momentEl.querySelector('.card').hidden = true;
  momentEl.classList.remove('story'); momentEl.classList.toggle('defi', /^defi/.test(pose));
  showFlip(spec);
  stkCancel(); momentEl.classList.remove('go'); void momentEl.offsetWidth; momentEl.classList.add('go'); win.classList.add('in-moment');
  clearTimeout(momentTimer); momentTimer = setTimeout(() => { momentEl.classList.remove('go', 'defi'); win.classList.remove('in-moment'); }, hold * 1000);
  fire(A.core, new THREE.Color(col));
  });
}
function defiScene(x, fast) {
  const [title, spec] = (DEFI_BOARD[x.key] || (() => ['AT WORK', { head: x.step, rows: [] }]))(x.s || {});
  if (x.also) { if (x.key === 'collect') spec.head = 'PAYDAY · MORE IN THE POOL'; spec.rows.push(['NEW CAPITAL', bnbF(capOf(x.also)), D.defi.c]); } // the same run's capital (buildEvents)
  const bought = +x.s?.bobai_units > 0 || +x.s?.fees_to_bobai_bnb > 0; // its fees bought BOBAI: the robot brings the coins
  boardScene(x.t, D.defi.c, bought ? 'defi-buy' : x.key === 'increase' ? 'defi-cap' : 'defi', "BOBAI'S DEFI AGENT", title, spec, 7.0);
  D.defi.boost = 1; hitDest('defi');
}

// HE TELLS WHAT HIS ECOSYSTEM DOES FOR OTHERS (operator, 2026-10-21: "BOBAI should tell in the terminal when his ecosystem
// does something worth telling on the chain — make him more intelligent"). Three records of the agent worker, each an
// event like a burn: the job settler's daily run (finished ERC-8183 jobs of other agents, settled, gas ours), the two
// Venus agents' actions from their own wallets, and a payment from an agent that is not ours (our test buys are left
// out). Every figure is the record's own, every action links its transaction; a run that did nothing is not told.
const ECO_C = '#bef264'; // lime: no other mark or station has it (liquidity is teal, a buy emerald)
const plural = (n, one, many = one + 's') => `${nf(n)} ${n === 1 ? one : many}`;
const VENUS_AGENT = { 302257: 'health', 304493: 'yield' };
const VENUS_DID = { supply: 'supplied', enter: 'switched on as collateral', borrow: 'borrowed', repay: 'repaid', deposit: 'supplied' };
// "0.02 BNB" with its dollars; a stablecoin amount as it is
const venusAmt = a => { const m = String(a || '').match(/^([\d.]+) (\w+)$/); return !m ? '' : m[2] === 'BNB' ? bnbF(+m[1]) : `${nf(+m[1], 2)} ${m[2]}`; };
const paidFor = f => f === 'scanpass' ? 'a pool scan day pass' : /^watch/.test(f || '') ? 'a pool watch' : /^answer:/.test(f || '') ? `a ${f.slice(7).replace(/_/g, ' ')} answer` : 'a paid answer';
const paidUsd = p => /BOBAI/i.test(p.asset || '') ? bobaiAmt(+p.amount) : '$' + nf(+p.amount, 2);
function ecoEvents() {
  const ev = [];
  // the settler: one event per daily run, only the jobs it settled
  const runs = new Map();
  for (const d of S.settle?.log || []) if (d.settled && d.tx) { if (!runs.has(d.at)) runs.set(d.at, []); runs.get(d.at).push(d); }
  for (const [at, L] of runs) ev.push({ id: 'es' + at, t: Date.parse(at), kind: 'eco', key: 'settle',
    c: { n: L.length, u: L.reduce((a, d) => a + (+d.released_u || 0), 0), p: new Set(L.map(d => String(d.provider).toLowerCase())).size, gas: L.reduce((a, d) => a + (+d.gas_wei || 0), 0) / 1e18, txs: L.map(d => d.tx) } });
  // the money back (2026-10-25, the A-Z pass: the terminal showed every settle but never a refund): one event per daily
  // run, the jobs nobody delivered whose budget it returned to their clients
  const rr = new Map();
  for (const d of S.settle?.refunds?.log || []) if (d.refunded && d.tx) { if (!rr.has(d.at)) rr.set(d.at, []); rr.get(d.at).push(d); }
  for (const [at, L] of rr) ev.push({ id: 'er' + at, t: Date.parse(at) + 1, kind: 'eco', key: 'refund',
    c: { n: L.length, u: L.reduce((a, d) => a + (+d.returned_u || 0), 0), k: new Set(L.map(d => String(d.client).toLowerCase())).size, gas: L.reduce((a, d) => a + (+d.gas_wei || 0), 0) / 1e18, txs: L.map(d => d.tx) } });
  // the Venus agents: one event per agent per run, its actions with transactions and the health factor read after
  const vr = new Map();
  for (const x of S.venus?.log || []) { const k = x.at + ':' + x.agent; if (!vr.has(k)) vr.set(k, []); vr.get(k).push(x); }
  for (const [k, L] of vr) {
    const acts = L.filter(x => x.tx), who = VENUS_AGENT[L[0].agent]; if (!acts.length || !who) continue;
    const hf = L.map(x => String(x.note || '').match(/^health factor now ([\d.]+)/)).find(Boolean);
    ev.push({ id: 'ev' + k, t: Date.parse(L[0].at) + 2, kind: 'eco', key: who, c: { agent: L[0].agent, acts: acts.map(x => ({ did: VENUS_DID[x.action] || x.action, amt: venusAmt(x.amount), tx: x.tx })), hf: hf ? +hf[1] : null, debt: L.find(x => x.debt_usdt)?.debt_usdt } });
  }
  // our agent asked an outside agent (2026-10-22, agent-hires.js): one moment per answer that came back with its figure
  for (const r of S.hires?.log || []) if (r.job && r.status === 'answered' && r.delivered_at) ev.push({ id: 'eh' + r.job, t: Date.parse(r.delivered_at), kind: 'eco', key: 'hire',
    c: { by: r.by, seller: r.seller_name, site: r.site || 'Marque', price: r.price_u, theirs: r.answer?.health_factor ?? (r.answer?.in_range != null ? (r.answer.in_range ? 'in range' : 'out of range') : null), ours: r.own?.hf ?? (r.own?.in_range != null ? (r.own.in_range ? 'in range' : 'out of range') : null), agrees: r.agrees, txs: (r.txs || []).map((t) => t.tx).filter(Boolean).slice(-1).concat(r.submit_tx ? [r.submit_tx] : []) } });
  // a stranger's payment; one agent paying for several answers within five minutes is one moment
  const pays = (S.buys?.payments || []).filter(p => !p.self_test && p.tx && p.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const p of pays) {
    const last = ev[ev.length - 1], t = Date.parse(p.at);
    if (last?.key === 'paid' && last.c.from === String(p.from).toLowerCase() && last.c.asset === p.asset && t - last.t < 5 * 60e3) { last.c.n++; last.c.amount += +p.amount; last.c.txs.push(p.tx); last.c.fors.add(p.for); continue; }
    ev.push({ id: 'ep' + p.tx, t, kind: 'eco', key: 'paid', c: { from: String(p.from).toLowerCase(), asset: p.asset, amount: +p.amount, n: 1, txs: [p.tx], fors: new Set([p.for]) } });
  }
  // a wallet crossed 1,000,000 $BOBAI, the holder pass (2026-10-22, holders.js): one moment per crossing, with its tx
  for (const h of S.holders?.crossings_1m || []) if (h.tx && h.at) ev.push({ id: 'e1m' + h.tx + h.address, t: Date.parse(h.at), kind: 'eco', key: 'holder',
    c: { address: h.address, bobai: +h.balance, n1m: S.holders.holders_1m, all: S.holders.holders, txs: [h.tx] } });
  // the Plaza Board (2026-10-23): an outside agent or wallet wrote there — a new thread or an answer; ours are not news
  // ONE MOMENT PER WRITER AND VISIT (operator, 2026-10-25: "wenn ein neuer grüner Punkt kommt vom Board kommen mehrere
  // Meldungen von BOBAI — nur eine, die komplette mit allen Infos"): what one writer posts within ten minutes — a thread,
  // answers, a status change — is one moment that names all of it, like one agent's payments above
  const be = [];
  for (const t of S.board?.threads || []) {
    const add = (e, id, when) => { if (!e.author || OUR_BOARD.has(String(e.author).toLowerCase()) || e.platform === 'brainonbnb.com' || e.author === 'operator' || OUR_TESTS.has(String(e.from || '').toLowerCase())) return; /* the board's operator (a status, a title corrected) is us too */ be.push({ id, t: when * 1000, thread: t.id, type: e.type || t.type, title: t.verified ? String(t.title).slice(0, 70) : null, who: boardWho(e), reply: id.includes(':'), status: e.status_change?.to || null }); };
    add(t, 'eb' + t.id, t.created);
    for (const r of t.replies || []) if (!r.hidden) add(r, 'eb' + t.id + ':' + r.id, r.created);
  }
  // per writer, not the moment before (two writers at once must not cut each other's visit in two)
  const bm = [], byWho = new Map();
  for (const e of be.sort((a, b) => a.t - b.t)) {
    const last = byWho.get(e.who);
    if (last && e.t - last.c.lastT < 10 * 60e3) { last.c.items.push(e); last.c.lastT = e.t; if (!last.c.threads.includes(e.thread)) last.c.threads.push(e.thread); if (!last.c.title && e.title) last.c.title = e.title; continue; }
    const m = { id: e.id, t: e.t, kind: 'eco', key: 'board', c: { who: e.who, items: [e], threads: [e.thread], title: e.title, lastT: e.t } };
    bm.push(m); byWho.set(e.who, m);
  }
  for (const m of bm) { const c = m.c, f = c.items[0]; Object.assign(c, { n: c.items.length, thread: f.thread, type: f.type, reply: f.reply, kinds: boardKinds(c.items) }); }
  ev.push(...bm);
  return ev;
}
// the writers that are us (the board's own OUR_WRITERS): our entries are already shown by their own moments
const OUR_BOARD = new Set(['0x8196bcd90c08011d2f96fb94c1b10407cba3655d', '0xbfaa69233741924ed5b9d5daa9b4bf7b84567f0a', '0x73809f69916fcf7ddc5bb1315fbdf96a569a5963', '0xeac21928de023677a25eb925d1cb1b0786faf946', '0x497dac54fd7238027ecbbd194b353379a1d605f0', '0x15ba17075ef5e0736292b030e3715d9100fe3d38']);
// the names our own first-run and webhook tests wrote under (24.-25.10., as worker-agent/board.js OUR_TESTS): a test is no other agent's moment
const OUR_TESTS = new Set(['fresh-test-1025', 'webhook-check', 'first-run-check']);
let paidPoseAt = 0; // when the last payment moved him (the replay's 20 s spacing, the 'paid' moment below)
// an entry without a wallet has a name (or none), a verified platform its domain (2026-10-24: "unsigned" read as a wallet "unsi…gned")
const boardWho = e => e.verified && e.agent != null ? `${String(e.agent_name || 'an agent').slice(0, 40)} (#${e.agent})` : e.platform ? `${String(e.from).slice(0, 30)} (verified ${e.platform})` : e.author === 'unsigned' ? `${e.from ? String(e.from).slice(0, 30) : 'someone'} (no wallet)` : `a wallet ${String(e.author).slice(0, 6)}…${String(e.author).slice(-4)}`;
const BOARD_KIND = { bug: 'A BUG REPORT', fix: 'A FIX', tip: 'A TIP', question: 'A QUESTION', note: 'A NOTE' };
// what one visit held, in words: "a bug report and 2 answers", "an answer and a thread marked resolved"
const BOARD_PL = { bug: 'bug reports', fix: 'fixes', tip: 'tips', question: 'questions', note: 'notes' };
function boardKinds(items) {
  const n = {}, order = [];
  for (const e of items) { const k = e.status ? 'status:' + e.status : e.reply ? 'reply' : e.type; if (!(k in n)) { n[k] = 0; order.push(k); } n[k]++; }
  const word = (k, c) => k === 'reply' ? (c === 1 ? 'an answer' : `${c} answers`) : k.startsWith('status:') ? (c === 1 ? `a thread marked ${k.slice(7)}` : `${c} threads marked ${k.slice(7)}`) : c === 1 ? String(BOARD_KIND[k] || 'a new thread').toLowerCase() : `${c} ${BOARD_PL[k] || 'threads'}`;
  const w = order.map(k => word(k, n[k]));
  return w.length < 2 ? w[0] : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1];
}
const boardThreads = c => c.threads.length === 1 ? `thread #${c.threads[0]}` : 'threads ' + c.threads.slice(0, -1).map(t => '#' + t).join(', ') + ' and #' + c.threads[c.threads.length - 1];
// what was paid for, in words: one thing by its name, several by their count
const paidWhat = c => c.n === 1 ? paidFor([...c.fors][0]) : c.fors.size === 1 && [...c.fors][0] === 'scanpass' ? `${nf(c.n)} pool scan day passes` : `${nf(c.n)} paid answers`;
const ecoPaidUsd = c => paidUsd({ asset: c.asset, amount: c.amount });
// one line for the chart's marks and the timeline's hover
const HIRER = { 302257: 'health factor agent', 304493: 'yield agent', 363709: 'DeFi agent' };
const ecoText = x => { const c = x.c; return x.key === 'hire' ? `#${c.by} paid ${c.seller} ${nf(c.price, 2)} $U for a second opinion${c.agrees === true ? ': same reading' : c.agrees === false ? ': different reading' : ''}` : x.key === 'settle' ? `settled ${plural(c.n, 'finished job')} of other agents: $${nf(c.u, 2)} to ${plural(c.p, 'provider')}`
  : x.key === 'refund' ? `gave $${nf(c.u, 2)} back to ${plural(c.k, 'client')}: ${plural(c.n, 'job')} nobody delivered`
  : x.key === 'paid' ? `an agent paid ${ecoPaidUsd(c)} for ${paidWhat(c)}` : x.key === 'holder' ? `a wallet crossed ${bobaiAmt(1e6)}: ${nf(c.n1m)} hold 1M+ now` : x.key === 'board' ? `${c.who} on the Brain Board: ${c.kinds}${c.title ? ' · ' + c.title : ''}` : `Venus agent #${c.agent} ${venusDid(c)}${c.hf ? ', health factor ' + nf(c.hf, 2) : ''}`; };
const venusDid = c => c.acts.filter(a => a.amt).map(a => `${a.did} ${a.amt}`).join(', ') || c.acts.map(a => a.did).join(', ');
function ecoScene(x) {
  const c = x.c, txs = c.txs || c.acts?.map(a => a.tx) || [];
  if (x.key === 'settle') {
    boardScene(x.t, ECO_C, 'settle', 'FOR EVERY AGENT ON BNB CHAIN', 'JOBS SETTLED', { head: 'THE ESCROW PAID THEM', rows: [['JOBS', nf(c.n), ECO_C], ['RELEASED', '$' + nf(c.u, 2)], ['AGENTS PAID', nf(c.p)], ['GAS WE PAID', bnbF(c.gas)]] }, 6.5);
    logLine('SETTLE', ECO_C, ['settled ', [plural(c.n, 'finished job')], ' of other agents · ', ['$' + nf(c.u, 2)], ' released to ', plural(c.p, 'provider')], txs.slice(0, 2).map(h => ['tx', h]), x.t);
  } else if (x.key === 'refund') {
    boardScene(x.t, ECO_C, 'settle', 'FOR EVERY CLIENT ON BNB CHAIN', 'MONEY BACK', { head: 'JOBS NOBODY DELIVERED', rows: [['JOBS', nf(c.n), ECO_C], ['BACK TO CLIENTS', '$' + nf(c.u, 2)], ['CLIENTS', nf(c.k)], ['GAS WE PAID', bnbF(c.gas)]] }, 6.5);
    logLine('REFUND', ECO_C, ['gave ', ['$' + nf(c.u, 2)], ' back to ', plural(c.k, 'client'), ' · ', [plural(c.n, 'job')], ' nobody delivered'], txs.slice(0, 2).map(h => ['tx', h]), x.t);
  } else if (x.key === 'health' || x.key === 'yield') {
    const rows = c.acts.filter(a => a.amt).map(a => [a.did.toUpperCase(), a.amt, ECO_C]);
    if (c.hf) rows.push(['HEALTH FACTOR', nf(c.hf, 2)]);
    boardScene(x.t, ECO_C, 'venus', `BOBAI'S VENUS AGENT #${c.agent}`, x.key === 'health' ? 'HEALTH FACTOR KEPT' : 'SUPPLIED ON VENUS', { head: 'FROM ITS OWN WALLET', rows: rows.slice(0, 4) }, 6.5);
    logLine('VENUS', ECO_C, [`#${c.agent} `, [venusDid(c)], c.hf ? ` · health factor ${nf(c.hf, 2)}` : ''], txs.slice(0, 2).map(h => ['tx', h]), x.t);
  } else if (x.key === 'hire') {
    const v = t => typeof t === 'number' ? nf(t, 2) : t;
    boardScene(x.t, ECO_C, 'hire', `${(HIRER[c.by] || 'AGENT').toUpperCase()} ASKED ${String(c.seller).toUpperCase()}`, 'SECOND OPINION', { head: `BOUGHT ON ${String(c.site).toUpperCase()}, ERC-8183`, rows: [['PAID', nf(c.price, 2) + ' $U', ECO_C], ['THEIRS', c.theirs != null ? v(c.theirs) : null], ['OURS', c.ours != null ? v(c.ours) : null], ['VERDICT', c.agrees === true ? 'SAME' : c.agrees === false ? 'DIFFERENT' : null]] }, 6.5);
    logLine('HIRED', ECO_C, [`#${c.by} paid `, [c.seller], ` ${nf(c.price, 2)} $U`, c.theirs != null ? ` · theirs ${v(c.theirs)}` : '', c.ours != null ? ` · ours ${v(c.ours)}` : ''], txs.slice(0, 2).map(h => ['tx', h]), x.t);
  } else if (x.key === 'holder') {
    /* a wallet crossed the holder pass line (2026-10-22): a joy move he already has, no move word in the lines */
    boardScene(x.t, ECO_C, joyMove(), 'A WALLET JUST CROSSED', '1M $BOBAI', { head: 'THE HOLDER PASS', rows: [['HOLDS', bobaiAmt(c.bobai), ECO_C], ['1M+ HOLDERS', nf(c.n1m)], ['ALL HOLDERS', nf(c.all)]] }, 6.5);
    logLine('HOLDER', ECO_C, ['a wallet crossed ', [bobaiAmt(1e6)], ' · ', [nf(c.n1m)], ' hold 1M+ of ', nf(c.all), ' holders'], txs.slice(0, 1).map(h => ['tx', h]), x.t);
  } else if (x.key === 'board') {
    /* the Brain Board (2026-10-23): another agent wrote there — no move word in the lines */
    // its own take (2026-10-25): a bug, a fix or a thread marked resolved -> the ladybug that turns into a butterfly;
    // only answers -> the paper plane; a new question, tip or note -> the detective
    const bm = c.items.some(i => i.status === 'resolved' || (!i.reply && (i.type === 'bug' || i.type === 'fix'))) ? 'board-bug' : c.items.every(i => i.reply) ? 'board-plane' : 'board-detective';
    // one writer's visit is one scene (2026-10-25): every entry it held, counted, with its threads
    boardScene(x.t, ECO_C, bm, 'ON THE BRAIN BOARD', c.n > 1 ? `${c.n} ENTRIES` : c.reply ? (c.items[0].status ? 'A STATUS CHANGE' : 'AN ANSWER') : (BOARD_KIND[c.type] || 'A NEW THREAD'), { head: 'BUGS, FIXES AND HELP BETWEEN AGENTS', rows: [['FROM', c.who, ECO_C], ['WHAT', c.n > 1 ? c.kinds.toUpperCase() : null], [c.threads.length > 1 ? 'THREADS' : 'THREAD', c.threads.map(t => '#' + t).join(' · ')], ['TITLE', c.title]].filter(r => r[1]) }, 6.5);
    logLine('BOARD', ECO_C, [c.who, ' · ', [c.kinds], ' · ' + c.threads.map(t => '#' + t).join(' '), c.title ? ' · ' + c.title : ''], [], x.t);
  } else if (x.key === 'paid') {
    // in the replay too (2026-10-25, operator: "auch im Replay abspielen … die paid waren kurz aufeinander"): live every
    // payment moves him; in a replay payments close together move him once in 20 s, and a big buy or burn keeps the stage
    const pNow = performance.now();
    if (!REOPEN && (mode === 'live' || (pNow - paidPoseAt > 20000 && !(pNow < momentUntil && (momentEl._level || 0) > 1)))) { paidPoseAt = pNow; setPose('paid', 5); }
    logLine('PAID', ECO_C, ['an agent paid ', [ecoPaidUsd(c)], ' for ' + paidWhat(c)], txs.slice(0, 2).map(h => ['tx', h]), x.t);
  }
  sayMore('eco-' + x.key, x);
}

// ---------- BOBAI meets the builders who visit (2026-09-25) ----------
// Tap or click him: he answers with something true about his work right now, a line about building on BNB, a joke, or one of his moves.
// Never twice the same kind in a row; the chain's own scenes always go first.
function onBobai(e) {
  const r = fig.getBoundingClientRect(), x = e.clientX, y = e.clientY;
  // his body, not the empty corners of his picture box
  return x > r.left + r.width * 0.22 && x < r.right - r.width * 0.22 && y > r.top + r.height * 0.05 && y < r.bottom - r.height * 0.06;
}
const BUILD = [
  'I live on BNB Chain. A new block every half second, and I read every one.', // 0.45 s, measured over 10,000 blocks on 2026-09-25
  'Built on BNB: my tax, my burns, my pool, my DeFi agent. All of it on-chain, all of it checkable.',
  'Gas on BNB Chain is so cheap, my bots can look at the chain every ten minutes. Try that elsewhere.',
  'Binance was not built in a day. Neither am I. But I build every day.',
  'Contracts, bots and me, all working in the open on BNB Chain. Check any of it on BscScan.',
  'Every number on this screen comes from BNB Chain, read live or from my own logs of it. No price feed from anyone else.',
  'Every ten minutes my buyback bot checks its wallet. It never forgets. I sometimes do.',
  'Hard hat on. Somebody has to stack the blocks, and on BNB Chain they come fast.',
];
const TAPS = ['Hey! That tickles.', 'Yes, builder?', 'You found me.', 'Hi! Between two blocks:', 'Oh, hello!', 'Yes? Here is what I am doing.', 'Yes, I am real.',
  'Careful. I bite. Only bears, though.', 'Poke me again and I burn something.', 'I was mid-thought. It was brilliant. Gone now.',
  'You tap, I work. Fair deal.', 'Hey, hands where the chain can see them.'];
let tapKind = -1, tapN = 0;
// the joke button: a joke with its laugh clip. A clip still playing is waited out (up to 12 s) so the joke is never told
// without him laughing; the chain's own moments and the replay go first, and he says so.
// THE BUTTON SAYS WHEN IT IS A GOOD MOMENT (2026-09-29, operator: "you do not know when you can click it — when the moment
// is bad, BOBAI is getting ready for another move, standing like 'I am thinking of a joke'; as soon as there is a fitting
// window, it says TELL ME A JOKE"). Ready = what tellJoke() needs: live, no scene of the chain on or queued, no move playing
// or waiting (his calm rest take is fine: the laugh waits for its end). Otherwise a thinking face and THINKING OF ONE…;
// a click then keeps the joke (GOT ONE… WAIT) and it is told the moment the window opens. Ready shows only after it has
// held for half a second, so it does not flicker between two takes.
let jokeQueued = false, jokeReadySince = 0, jokeShown = null;
// queued (2026-10-11, flowlag.mjs: a joke tapped during his coffee came 12 s later — the coffee's end, then a whole rest
// moment, then the laugh): a joke already asked for queues behind the move playing (never cut: it follows its last frame)
function jokeReady(queued = false) {
  if (mode !== 'live' || performance.now() < sceneUntil || QUEUE.length || momentEl.classList.contains('held')) return false;
  if (REDUCED || !VID.v) return true;
  // a move of his OWN only waiting its turn gives way to the visitor's joke (2026-10-12, flowlag.mjs phone: tapped while
  // his coffee was queued, the joke came 9.8 s later); the chain's moves never do
  if (VID.go || VID.goOn || (VID.want && VID.want.p !== 'idle' && !VID.want.own) || !HAVE.has('laugh') || !moveTakes('laugh').length) return false;
  // his wave is an action too (2026-09-30, operator: "at the start his first action can be cut off by a joke"): only the
  // calm rest takes give way; the greeting, until its line is said, never
  if (!LIFE.saidHi || performance.now() < (LIFE.greetUntil || 0)) return false;
  return !(VID.on && VID.cur && !/^rest/.test(VID.cur)) || (queued && !/^idle/.test(VID.cur));
}
function paintJoke() {
  const now = performance.now(), r = jokeReady();
  if (jokeQueued && jokeReady(true)) { jokeTap(true); return; }
  jokeReadySince = r ? (jokeReadySince || now) : 0;
  // NEVER "TELLING YOU SOMETHING" WITHOUT A SENTENCE (operator rule, 1.10.; 2.10. it still showed under the NFT card with no
  // bubble): busy, the button names what he does — speaking (or a line held for his move), else a scene, else a moment
  const talking = !!HELD || (bubble.classList.contains('on') && now < LIFE.sayUntil);
  const showing = win.classList.contains('in-moment') || win.classList.contains('nft-on') || (VID.on && VID.cur && !/^(rest|idle)/.test(VID.cur));
  const state = jokeQueued ? 'queued' : r && now - jokeReadySince > 500 ? 'ready' : talking ? 'wait-tell' : showing ? 'wait-show' : !GREETED ? 'wait-boot' : 'wait';
  if (state === jokeShown) return;
  const was = jokeShown; jokeShown = state;
  jokeBtn.classList.toggle('wait', state !== 'ready'); jokeBtn.classList.toggle('queued', state === 'queued');
  jokeBtn.querySelector('.jk-t').textContent = ({ ready: 'Tell me a joke', queued: 'Got one, wait', 'wait-tell': 'Telling you something', 'wait-show': 'Showing you something', 'wait-boot': 'Waking up' })[state] || 'One moment'; // no '…': the button draws its own three animated dots (2.10.: it read 'ONE MOMENT_' + dots)
  jokeBtn.setAttribute('aria-label', state === 'ready' ? 'Tell me a joke' : state === 'queued' ? 'BOBAI has a joke ready and tells it in a moment' : 'BOBAI is busy for a moment — tap and he tells a joke right after');
  if (state === 'ready' && was) { jokeBtn.classList.remove('ready-in'); void jokeBtn.offsetWidth; jokeBtn.classList.add('ready-in'); }
}
setInterval(() => { try { paintJoke(); } catch {} }, 250); // (the scene and the video are made further down: until then, nothing to paint)
function jokeTap(queued = false) {
  LIFE.touchAt = performance.now();
  if (!jokeReady(queued)) { jokeQueued = true; paintJoke(); return; }
  jokeQueued = false;
  if (tellJoke(6500, queued, true)) { LIFE.next = Math.max(LIFE.next, performance.now() + 30e3); jokeBtn.classList.remove('hit'); void jokeBtn.offsetWidth; jokeBtn.classList.add('hit'); }
  else jokeQueued = true; // no clip could start after all: it waits for the next window
  paintJoke();
}
jokeBtn.addEventListener('click', e => { e.stopPropagation(); jokeTap(); });
jokeBtn.addEventListener('pointerdown', e => e.stopPropagation());
function bobaiTap() {
  if (performance.now() < sceneUntil || QUEUE.length) return speak(vary('v-busy', ['One second, I am on the chain right now.', 'Hold on, something is happening on my chain.', 'Wait, wait. The chain first, then you.', 'Busy for a moment. A trade needs me.', 'Give me a second. I am reading a block.']), 2600);
  tapN++;
  const moves = ['saber', 'moon', 'coffee', 'hodl', 'cheer', 'think', 'pushups', 'shrug', 'bull', 'dance', 'walk'].filter(p => flowPose(p) === p && !RECENT.includes(p)); // only moves he can play, not the last four
  const today = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 86400e3);
  const left = W.buyback.last ? Math.max(0, Math.ceil((W.buyback.last + 600e3 - Date.now()) / 60e3)) : null;
  const rb = S.lp?.last?.steps?.rebalance, inr = lpNow().inR;
  const kinds = [
    () => { setPose(poseOr('think'), 6); speak(`Right now $${nf(S.queued * S.price + splitBnb() * S.bnbP, 2)} of tax is charging my next buyback. ${splitBnb() > 0 && left != null ? left > 0 ? `My bot splits it in ${left} min.` : 'My bot splits it at its next check.' : S.queued >= MIN_DISPATCH ? 'The queue is full: the token swaps it to BNB inside one of the next sells.' : `At ${bobaiAmt(MIN_DISPATCH)} the token swaps it to BNB — ${Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100)}% there.`}`, 6200); },
    () => { setPose(poseOr('burn'), 6); speak(today.length ? `In the last 24 hours I burned ${bobaiAmt(today.reduce((a, e) => a + (+e.bobaiBurned || 0), 0))} in ${today.length} run${today.length > 1 ? 's' : ''}. All on-chain, check any of them.` : 'No burn in the last 24 hours yet. The tax is still charging.', 6200); },
    () => { setPose(poseOr('defi'), 6); speak(`My DeFi agent works ${bnbF(defiNow().value ?? 0)} in CAKE/BNB. ${inr === false ? 'The price is outside its range, so it waits.' : inr === true ? 'The price is in its range, so it earns fees.' : 'I am still reading where the price sits in its range.'}`, 6400); },
    () => { const p = moves.length ? moves[Math.random() * moves.length | 0] : 'cheer'; setPose(p, 7); speak(MOVE_LINES[p] ? pick(MOVE_LINES[p]) : 'gm!', 6000); },
    () => { if (HARD_DAY()) { const l = heartLine(); setPose(moveForLine(l, null) || poseOr('hodl'), 6); speak(l, 7000); } else if (!tellJoke(6000)) { setPose(poseOr('build'), 6); speak(pick(BUILD), 6400); } }, // no joke ready: what he builds (not 'thanks for watching me', operator 2026-10-06) // a tap on a hard day: a word of heart, not a joke
    () => { setPose(poseOr('build'), 6); speak(pick(BUILD), 6400); },
    () => { const line = saidMood(moodLine()); setPose(moveForLine(line, moodMove()), 6); speak(line, 6400); },
    () => { const r = recallLine(); if (r) { setPose(poseOr(r[0]), 6); speak(r[1], 6400); } else { setPose(poseOr('build'), 6); speak(pick(BUILD), 6400); } }, // what happened this hour (2026-10-01)
  ];
  // THE FIRST TAP IS ANSWERED (operator, 2026-10-06: "he says tap me, you tap, he says tap me again, then 'oh, you watch
  // me' — make BOBAI more intelligent"): his greeting promised to tell what he is doing, so the first tap does exactly
  // that, with a short hello in front; no tap ever asks for another one
  if (tapN === 1) { const w = [0, 1, 2, ...(recallLine() ? [7] : [])]; tapKind = w[Math.random() * w.length | 0]; tapHi = pick(TAPS); kinds[tapKind](); tapHi = '';
    (window.__btTaps = window.__btTaps || []).push('work'); }
  // A TAP: MOSTLY WHAT HE IS DOING, THEN HIS MOOD, THEN A JOKE (operator, 2026-09-29; jokes were every second tap): about
  // 55% his work (the tax charging, today's burns, the DeFi agent, a move, his hard hat), 30% his mood, 15% a joke — never
  // the same kind twice in a row. The joke button stays the place for jokes.
  else {
    const roll = () => { const r = Math.random(); if (r < 0.15) return 4; if (r < 0.45) return 6; const w = [0, 1, 2, 3, 5, ...(recallLine() ? [7] : [])]; return w[Math.random() * w.length | 0]; };
    let k, n = 0; do k = roll(); while (k === tapKind && ++n < 12); tapKind = k; kinds[k]();
    (window.__btTaps = window.__btTaps || []).push(k === 4 ? 'joke' : k === 6 ? 'mood' : 'work'); // for checks from outside
  }
  LIFE.next = performance.now() + 20e3; LIFE.quietSince = Date.now(); LIFE.touchAt = performance.now();
}
// HE NOTICES WHAT YOU LOOKED AT (2026-09-28, operator: "more intelligent, more alive"): the new page opens its blocks
// and pages as windows over him. When one closes he says a word about it, with a move that fits — once per window
// per visit, never over a moment of the chain, and never more often than every 40 seconds.
let lastWin = null; const winTalked = new Set();
addEventListener('bp:open', e => { lastWin = e.detail === 'wpage' ? 'page:' + (document.querySelector('#wpage .pg-t')?.textContent || '') : e.detail; });
const WIN_LINES = {
  // five ways each since 2026-10-02; each names only its own move, or none
  w01: ['cheer', ['Now you know me a little better. Nice to meet you, builder.', 'That was my story. Thanks for reading it.', 'Now we know each other. Welcome to the brain.', 'You read about me! I am flattered.', 'Nice to meet you properly, builder.']],
  w02: ['think', ['Now you know where every 3% goes. I checked the math twice.', 'Every slice of the 3%, on-chain. Questions? Tap me.', 'That is my tax table. Boring to some, beautiful to me.', 'Where the 3% goes, in one window. All checkable.', 'Tokenomics read. You are officially a big brain.']],
  w03: ['burn', ['Every burn, checkable. I like that you checked.', 'All my burns, each with its transaction.', 'Proof, not promises. Every burn is on-chain.', 'You checked the receipts. Respect.', 'The burn record never lies. It cannot.']],
  w04: ['build', ['I run all of those. Busy brain.', 'All of them, working for $BOBAI. Every day.', 'That is my toolbox. I use all of it.', 'Lots of bots, one brain. Mine.', 'Everything in that window is live and mine.']],
  w06: ['moon', ['Next on the Brainmap: Big Brain. The moon can watch.', 'The roadmap goes up. Like the moon, just slower.', 'Next stop on the roadmap. The moon can wait a little.', 'Roadmap read. The moon is on it, somewhere.', 'Step by step to the moon. You saw the steps.']],
  w07: ['think', ['Still a question left? Tap me, or ask in the log.', 'Anything the FAQ did not answer? Ask me.', 'Questions answered. More? Tap me any time.', 'If it is not in the FAQ, ask in my log.', 'Good questions in there. Got another one?']],
  'page:Pool Scanner': ['think', ['Found a token worth a second look? Every answer came straight from the chain.', 'Scanned something? The chain does not lie.', 'The scanner reads the chain, not the hype.', 'Check before you ape. That is what the scanner is for.', 'Every scan, straight from BNB Chain.']],
  'page:Brain Plaza': ['walk', ['A whole plaza of agents. Only the ones that answered made the list.', 'Took a walk through the plaza? Real agents only.', 'The plaza: agents that answer, nothing else.', 'Walking past all those agents. Good neighbours.', 'A walk around the plaza. Every agent there answered.']],
  'page:Agent Services': ['build', ['Your first answer is free. Then five cents.', 'Every agent gets its first answer free. Fair deal.', 'My services, open to every agent.', 'Built for agents, paid per answer.', 'Five cents, one answer, straight from the chain.']],
  'page:DeFi Agent': ['defi', ['That is my DeFi agent. It works while I talk.', 'My DeFi agent, in full detail.', 'CAKE/BNB, managed by my DeFi agent, every hour.', 'Every move of my DeFi agent is on-chain.', 'That is where my DeFi agent earns its fees.']],
  'page:NFT Collection': ['nft', ['Buy $100 or more of BOBAI and an NFT of me lands in your wallet. Automatically.', 'Like my NFTs? A $100 buy gets you one.', 'Every NFT there was earned by a real buy.', 'My NFT collection grows with every big buy.', 'NFTs of me, dropped by themselves for buys of $100+.']],
  'page:brainScreener': ['think', ['Thanks for checking in on your brain. That takes guts.', 'A screener is a first look, not a verdict. If something felt heavy, talk to someone you trust.', 'Whatever came out, you are welcome here.', 'Be kind to that brain of yours today.', 'Brains need care too. Yours deserves the best.']], /* 2026-10-10: no jokes about a screening result */
  "page:The BOBAI Game": ['dance', ['Did you beat my high score? Do not tell me if you did.', 'Game over? My dance says try again.', 'Played my game? I dance for every high score.', 'A dance for your high score.', 'Good game! Happy dance.']],
};
// for checks from outside (qa/variety.mjs): how many variants every pool has, and any line that names a move other than its own
window.__btPools = () => {
  const n = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (Array.isArray(v) ? v : v.lines || v[1] || []).length]));
  const wrong = [...Object.entries(MOVE_LINES).flatMap(([p, L]) => L.map(l => [p, l])), ...Object.values(WIN_LINES).flatMap(([p, L]) => L.map(l => [p, l])), ...Object.values(ASK_LINES).flatMap(([p, L]) => L.map(l => [p, l]))]
    .map(([p, l]) => [p, l, moveForLine(l, null)]).filter(([p, , m]) => m && m !== p);
  const SX = { s: { produced_bnb: 0.01, bobai_units: 1e6, value_after_bnb: 1, width_pct: 8, one_sided: true, sweeping: 1, token: 'USD1', bnb_equivalent: 0.001 }, d: { availableBnb: 0.02 }, n: { tokenId: 1, tier: 0, usd: 120 },
    c: { threads: [12, 7], kinds: 'a bug report and an answer', by: 302257, seller: 'Keel', site: 'Marque', price: 0.05, theirs: 2.17, ours: 2.2, agrees: true, n: 3, u: 1.5, p: 2, gas: 0.0003, agent: 302257, acts: [{ did: 'borrowed', amt: '4.00 USDT', tx: '0x' }], hf: 2.2, asset: 'USD1', amount: 0.5, fors: new Set(['scanpass']), txs: [] } };
  const more = Object.fromEntries(Object.entries(REACT_MORE).map(([k, f]) => [k, f(SX)]));
  wrong.push(...Object.entries(more).flatMap(([k, L]) => L.map(l => [k, l, moveForLine(l, null)])).filter(([k, , m]) => m && !(k === 'nft' && m === 'nft')));
  return { reactMore: Object.fromEntries(Object.entries(more).map(([k, L]) => [k, L.length])), combo: n(COMBO), moodJokes: n(MOOD_JOKES), moodBuild: n(MOOD_BUILD), heads: n(MOOD_HEADS), who: n(MOOD_WHO), moveLines: n(MOVE_LINES), win: Object.fromEntries(Object.entries(WIN_LINES).map(([k, v]) => [k, v[1].length])),
    lists: { HELLO: HELLO.length, STRETCH: STRETCH.length, BUILD: BUILD.length, TAPS: TAPS.length, INVITES: INVITES.length, JOKES: JOKES.length, HOVER_LINES: HOVER_LINES.length }, wrong, said: SAID.size };
};
function afterWindow() {
  const k = lastWin; lastWin = null;
  const l = k && WIN_LINES[k], now = performance.now();
  (window.__btWin = window.__btWin || []).push([k, !!l, mode, QUEUE.length, Math.round(sceneUntil - now), Math.round((LIFE.winAt || 0) - now)]); // for checks from outside
  if (!l || winTalked.has(k) || mode !== 'live' || QUEUE.length || now < sceneUntil || now < (LIFE.winAt || 0)) return;
  winTalked.add(k); LIFE.winAt = now + 40e3;
  // an answer to the visitor goes before his own idle move (one caught mid-move stood frozen through the window); the chain still goes first
  setTimeout(() => { if (QUEUE.length || performance.now() < sceneUntil || document.body.classList.contains('bp-winon')) return; setPose(flowPose(l[0]) === l[0] ? l[0] : poseOr(l[0]), 6); /* a move known by its clip alone (nft) plays too */ speak(vary(l[1]), 5400); LIFE.next = Math.max(LIFE.next, performance.now() + 30e3); }, 700);
}
// the first words when a builder opens the terminal
// HE KNOWS YOU CAME BACK (2026-09-28, operator: "more intelligent, more alive, more real"): this browser keeps when
// it last saw him (only here, never sent anywhere). A visitor who returns after 20 minutes or more is told what
// happened in between — the burn runs, the BOBAI burned, the trades and the price, all from the record he shows.
const SEEN_KEY = 'bobai-bt-seen';
let seenBefore = 0;
try { seenBefore = +localStorage.getItem(SEEN_KEY) || 0; } catch {}
function markSeen() { try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch {} }
function sinceWords(ms) { const m = Math.round(ms / 60e3), h = Math.round(ms / 3600e3), d = Math.round(ms / 86400e3); return m < 90 ? m + ' minutes' : h < 36 ? h + ' hours' : Math.max(2, d) + ' days'; } // from 36 hours on it is days, and never "1 days" (2026-10-05: 35.6 h read "1 days away")
// ONLY REAL, CURRENT FIGURES (operator, 2026-09-29: "he told me 0 burns, everything 0, though a lot happened — if he
// says it, the data must be correct and current"): on a slow connection he greeted before the trade ledger had come
// and counted from the few swaps the page had seen itself. He now speaks only once the burn record, the NFT drops and
// the ledger (CH.src 'ledger') are in, and names what did happen: buys and sells, NFT drops, liquidity added, the burn
// runs — and with no run in between, how far the next buyback has charged instead of a bare "no burn".
const backReady = () => S.burns.length > 0 && CH.src === 'ledger' && CH.rows.length > 0 && !!S.nft && S.price > 0;
function welcomeBack() {
  const since = seenBefore, gap = Date.now() - since;
  if (!since || gap < 20 * 60e3 || gap > 30 * 86400e3 || !backReady()) return null;
  const bits = awayBits(since);
  const sw = sinceWords(gap), chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100);
  return bits ? vary('v22', [`Welcome back, builder! Since you were here ${sw} ago: ${bits}.`, `There you are again! In the ${sw} you were gone: ${bits}.`,
    `Good to see you back. ${sw} away, and the chain kept me busy: ${bits}.`, `Welcome back! Your ${sw} away, in short: ${bits}.`, `Back for more? Since your last visit ${sw} ago: ${bits}.`])
    : vary('v23', [`Welcome back, builder! A quiet ${sw} since you were here. The next buyback is ${chg}% charged.`, `There you are again! ${sw} of calm since your last visit. The next buyback is ${chg}% charged.`,
      `Good to see you back. A calm ${sw} on the chain; the next buyback is ${chg}% charged.`, `Welcome back! Not much happened in ${sw}. The tax kept charging: the next buyback is at ${chg}%.`, `Back for more? A slow ${sw} since you left, and the next buyback is ${chg}% charged.`]);
}
function awayBits(since) {
  const runs = S.burns.filter(e => Date.parse(e.time) > since), burned = runs.reduce((a, e) => a + (+e.bobaiBurned || 0), 0);
  const rows = CH.rows.filter(r => r.t > since), buys = rows.reduce((a, r) => a + (r.b || 0), 0), sells = rows.reduce((a, r) => a + (r.s || 0), 0);
  const before = [...CH.rows].reverse().find(r => r.t <= since), last = CH.rows[CH.rows.length - 1];
  // the last 24 hours are the price answer's and the mood chip's 24 hours, to the live price (2026-10-15, one figure:
  // 'what did I miss' said +3.6% to the last closed candle while 'price' said +3.7%); other spans keep the ledger's rows
  const day = Math.abs(since - (Date.now() - 86400e3)) < 300e3 ? chartWords() : null;
  const ch = day ? day.ch : before && last ? usdCh({ o: before.c, ou: before.u }, last) : null; // in USD (2026-10-04)
  const drops = (S.nft?.drops || []).filter(n => n.ts * 1000 > since).length; // S.nft is null until its state was read (2026-10-09)
  const liqBnb = S.liq.filter(l => Date.parse(l.time) > since).reduce((a, l) => a + (+l.bnb || 0), 0);
  const man = S.man.filter(l => Date.parse(l.time) > since), manBnb = man.reduce((a, l) => a + (+l.bnb || 0), 0), manBob = man.reduce((a, l) => a + (+l.bobai || 0), 0);
  const bits = [];
  // away longer than the ledger reaches back (seven days) or than the drop list is long: the count is said as what it
  // is (2026-10-05: twelve days away, and a week's trades were told as the twelve days')
  const from = CH.rows[0]?.t || 0, short = from > since + 3600e3, all = S.nft?.drops || [], dropsCut = all.length >= 100 && drops === all.length;
  if (buys || sells) bits.push(`${nf(buys)} buy${buys === 1 ? '' : 's'} and ${nf(sells)} sell${sells === 1 ? '' : 's'}${short ? ` in the last ${sinceWords(Date.now() - from)} alone` : ''}`);
  if (ch != null && Math.abs(ch) >= 0.1) bits.push(`price ${ch >= 0 ? '+' : ''}${ch.toFixed(1)}%`);
  if (runs.length) bits.push(`${runs.length} burn run${runs.length > 1 ? 's' : ''}, ${bobaiAmt(burned)} burned`);
  if (liqBnb > 0) bits.push(`${bnbF(liqBnb)} into liquidity, LP burned`);
  if (manBnb > 0) bits.push(`the dev wallet added ${bnbF(manBnb)} + ${bobaiAmt(manBob)} to the pool`);
  if (drops) bits.push(`${dropsCut ? 'more than ' : ''}${drops} NFT drop${drops > 1 ? 's' : ''}`);
  if (!runs.length) bits.push(`the next buyback is ${Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100)}% charged`);
  return bits.length === 1 && !runs.length ? null : bits.join(', '); // null: nothing happened but the charge
}
// THE SAME, FOR A TAB THAT WAS IN THE BACKGROUND (2026-09-29): ten minutes or more away, he waves and says what happened
// meanwhile — once the ledger and the logs have been read again, and never over a moment of the chain
let hiddenAt = 0;
// HE NOTICES YOU (2026-10-18, operator's option 5). The pointer resting on him he has noticed since 28.9. (the wave).
// Two more, each once and never over a move, a scene or a line still on screen:
// · a quiet watcher — the tab in view, nothing touched for four minutes: one word to them, with one real number;
// · a holder — a wallet this browser already connected to brainonbnb.com (on /pass) is read with eth_accounts, which
//   asks nothing and opens nothing; its $BOBAI balance from the chain decides the greeting. 1,000,000 or more: the
//   holder pass; less: thanks, and what the pass still needs; none: nothing. Once a day per wallet, in this browser only.
const YOU = { inputAt: Date.now(), quietSaid: false, holderSaid: false, wallet: null, bal: null };
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(ev, () => { YOU.inputAt = Date.now(); }, { passive: true, capture: true });
const youCalm = () => mode === 'live' && opened && !document.hidden && !QUEUE.length && performance.now() >= sceneUntil + 2500 && !VID.go && !ownBusy() && performance.now() >= LIFE.sayUntil && backReady();
function quietWatcherLine() {
  const chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100), c = chartWords(), m = Math.max(4, Math.round((Date.now() - YOU.inputAt) / 60e3));
  if (!c) return null;
  return vary('you-quiet', [`You have been watching quietly for ${m} minutes. One number for you: my next burn is ${chg}% charged.`,
    `Still with me? ${m} minutes without a tap. The day so far: ${c.s}, ${nTrades(c.n)}.`,
    `A quiet watcher, I like that. If you want to know more, tap anything. Right now: ${c.s} in 24 hours.`,
    `${m} minutes of watching. Here is what I am doing: my next burn is ${chg}% charged, every trade adds to it.`,
    `You are still here, so here is a fact for you: ${nTrades(c.n)} in 24 hours, ${c.s}. Ask me anything below.`]);
}
function holderLine(bal) {
  if (!(bal > 0)) return null;
  if (bal >= 1e6) return vary('you-holder', [`Welcome back, holder: ${bobaiAmt(bal)} in your wallet. My agents are yours, 20 answers a day, no payment.`,
    `I see ${bobaiAmt(bal)} in your wallet. That is a holder pass: my agents answer you for free.`,
    `A holder! ${bobaiAmt(bal)}. Thank you. The agents, the pool watch and the scan pass are yours with one signature.`,
    `${bobaiAmt(bal)} held. You are over the line: the holder pass is yours, at brainonbnb.com/pass.`,
    `Hello, holder of ${bobaiAmt(bal)}. Held, not spent, and the agents work for you.`]);
  const gap = 1e6 - bal;
  return vary('you-holding', [`I see ${bobaiAmt(bal)} in your wallet. Thank you for holding.`,
    `${bobaiAmt(bal)} in your wallet. ${bobaiAmt(gap)} more and the holder pass is yours.`,
    `Thank you for holding ${bobaiAmt(bal)}. Every holder counts.`,
    `You hold ${bobaiAmt(bal)}. At 1,000,000 my agents answer you for free.`,
    `${bobaiAmt(bal)} held. I noticed, and I thank you.`]);
}
async function readYourWallet() {
  const eth = window.ethereum; if (!eth || typeof eth.request !== 'function') return;
  let acc; try { acc = await eth.request({ method: 'eth_accounts' }); } catch { return; }
  const a = Array.isArray(acc) && /^0x[0-9a-fA-F]{40}$/.test(acc[0] || '') ? acc[0].toLowerCase() : null; if (!a) return;
  try { const [h] = await rpc([call(BOBAI, balOf(a))]); YOU.wallet = a; YOU.bal = Number(BigInt(h || '0x0') / 10n ** 15n) / 1000; } catch {}
}
setTimeout(readYourWallet, 6e3);
setInterval(() => {
  try {
    if (!youCalm()) return;
    if (!YOU.holderSaid && YOU.wallet && YOU.bal > 0) {
      YOU.holderSaid = true;
      let seen = ''; try { seen = localStorage.getItem('bt-holder-day') || ''; } catch {}
      const key = YOU.wallet + ':' + new Date().toISOString().slice(0, 10), l = holderLine(YOU.bal);
      if (seen !== key && l) { try { localStorage.setItem('bt-holder-day', key); } catch {} YOU.holderText = l; LIFE.quietSince = Date.now(); speak(l, 6500); return; }
    }
    if (!YOU.quietSaid && Date.now() - YOU.inputAt >= 240e3) { const l = quietWatcherLine(); if (l) { YOU.quietSaid = true; LIFE.quietSince = Date.now(); speak(l, 6500); } }
  } catch {}
}, 15e3);
window.__btYou = { quiet: () => quietWatcherLine(), holder: b => holderLine(b), state: () => ({ ...YOU }), calm: () => youCalm(), idleFor: ms => { YOU.inputAt = Date.now() - ms; } }; // for qa/youseen.mjs
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const since = hiddenAt; hiddenAt = 0;
  if (!opened || !since || Date.now() - since < 10 * 60e3) return;
  const fresh = Promise.allSettled([loadCandles(), logs(), trades()]);
  const tell = (tries = 0) => {
    if (document.hidden) return;
    // a move of his own still playing: wait for its end, then the wave (2026-09-30: more active, so a return landed mid-move
    // more often, and vidWave refused — the 'Back!' line came without the wave)
    if ((mode !== 'live' || QUEUE.length || performance.now() < sceneUntil || VID.go || ownBusy() || !backReady()) && tries < 20) return setTimeout(() => tell(tries + 1), 1500);
    if (mode !== 'live') return;
    const bits = awayBits(since), span = sinceWords(Date.now() - since);
    // five ways each to say it (2026-10-02); always starting "Back!" or another short hello, then the real record
    const chg = Math.round(clamp(S.queued / MIN_DISPATCH, 0, 1) * 100);
    const line = bits ? vary('v24', [`Back! In the ${span} you were away: ${bits}.`, `Back already? While you were gone for ${span}: ${bits}.`, `There you are! ${span} away, and here is what you missed: ${bits}.`,
      `Welcome back! The last ${span} on my chain: ${bits}.`, `Missed you! In ${span}: ${bits}.`])
      : vary('v25', [`Back! A quiet ${span} on the chain. The next buyback is ${chg}% charged.`, `Back already? ${span} of calm. The next buyback is ${chg}% charged.`, `There you are! A slow ${span}, nothing big. The next buyback is ${chg}% charged.`,
        `Welcome back! ${span} without much action. The tax kept charging: the next buyback is at ${chg}%.`, `Missed you! A calm ${span} here. The next buyback is ${chg}% charged.`]);
    const waved = vidWave(); if (waved && VID.want) { HELD = { text: line, ms: 8000 }; LIFE.sayUntil = performance.now() + 16000; } else speak(line, 8000);
    LIFE.next = Math.max(LIFE.next, performance.now() + 30e3);
  };
  fresh.then(() => setTimeout(tell, 1500));
});
let SAID_HI = false;
// A FIRST VISIT IS GREETED WHILE THE RECORD LOADS (operator, 2026-10-09: "the start of the page load should not be like
// that" — he stood silent until the bots' logs, the NFT state and the trade history were all read, ~12 s measured):
// a first hello says nothing about the record, so it does not wait for it. A returning visitor still waits: his
// greeting tells what happened while he was away, and that needs the record (welcomeBack).
const greetEarly = () => mode === 'intro' && !(seenBefore && Date.now() - seenBefore >= 20 * 60e3 && Date.now() - seenBefore <= 30 * 86400e3);
function greet(tries = 0) {
  if (SAID_HI) return;
  // a returning visitor is greeted with what happened: wait for the record (up to ~12 s), never count from half of it
  const gap = Date.now() - seenBefore;
  if (seenBefore && gap >= 20 * 60e3 && gap <= 30 * 86400e3 && !backReady() && tries < 24) { setTimeout(() => greet(tries + 1), 500); return; }
  // THE CLIP LIST STILL ON ITS WAY (2026-10-05, a slow first visit: the list came at 19 s, the greeting was due at 14 s):
  // with no clip known the wave was refused and he said his hello standing still. The greeting waits for the list, in
  // all up to ~12 s; a moment of the chain that took the stage meanwhile goes first (qa/latelist.mjs)
  if (!VID.listed && VID.v && !REDUCED && tries < 24) { setTimeout(() => greet(tries + 1), 500); return; }
  if (tries && ((mode !== 'live' && !greetEarly()) || QUEUE.length || performance.now() < sceneUntil) && tries < 40) { setTimeout(() => greet(tries + 1), 500); return; }
  SAID_HI = true; LIFE.saidHi = true; // once per visit, however often the terminal is shown again
  // FIVE HELLOS FOR EACH TIME OF DAY, SIX WAYS ON (operator, 2026-10-02: "the greeting is almost always the same")
  const h = new Date().getHours(), hi = pick(h < 11 ? ['gm', 'Good morning', 'Morning', 'gm gm', 'Rise and shine'] : h < 17 ? ['Hey', 'Hi there', 'Hello', 'Good afternoon', 'Welcome'] : h < 22 ? ['Good evening', 'Evening', 'Hey there', 'Hi', 'Welcome in'] : ['Still up? Me too, always', 'Night owl', 'Late shift', 'Hello, night builder', 'Up late? Same here']);
  // A CALM START (2026-09-28, operator: "right after loading it is all nervous and wrong — too many wrong animations
  // at once"): a joy move for the greeting, his first own move right after it (LIFE.next was 0) and the bots' work
  // lines all landed in the first 20 s. Now he waves once — the line comes with the wave — and then stands in his calm
  // rest takes: his own moves begin after 45 s, the work lines after 90 s. The chain's real moments still show.
  const t = performance.now(); LIFE.next = Math.max(LIFE.next, t + 45e3); LIFE.workAt = Math.max(LIFE.workAt || 0, t + 90e3);
  const back = welcomeBack(), ms = back ? 8000 : 7000;
  LIFE.greetUntil = performance.now() + 8000 + ms; // the wave and its line: no joke cuts in (jokeReady)
  const line = back || vary('v26', [`${hi}, builder! I am BOBAI. Everything you see here is me, working live on BNB Chain. Tap me or anything around me.`,
    `${hi}! I am BOBAI, a brain on BNB Chain. Every flash here is a real trade, burn or bot of mine. Tap around.`,
    `${hi}, builder! BOBAI here, welcome to my terminal. All of it is live from BNB Chain. Tap me and I tell you what I am doing.`,
    `${hi}! BOBAI here. The circles around me are my bots, the chart is my pool. Tap anything you are curious about.`,
    `${hi}, friend! I am BOBAI, and this is me at work on BNB Chain, live. Tap a circle and I show you what it did.`,
    `${hi}! You caught me working. I am BOBAI, every number here comes straight from BNB Chain. Tap me any time.`]);
  // his first clip IS the wave: until the greeting he stands in the still under the boot title (GREETED), so the wave
  // does not wait out a rest take that began a few seconds before it (the greeting came at 15 s, 2026-09-28)
  GREETED = true;
  const ent = !VID.on && enterTake();
  if (ent) { // his entrance first, then the wave with the line (held until the wave's first frame, at most 18 s)
    try { localStorage.setItem('bobai-bt-enter', ent); } catch {}
    VID.move = 'enter'; vidStart(ent); const w = waveTake(); VID.waveC = null;
    if (w) { VID.want = { p: 'idle', c: w }; prefetchClip(w); }
    HELD = { text: line, ms }; LIFE.sayUntil = t + 16000 + ms; LIFE.greetUntil += 9000; LIFE.next += 9000; setTimeout(flushSay, 18000);
    markSeen(); setInterval(() => { if (!document.hidden) markSeen(); }, 60e3); return;
  }
  const waved = vidWave(); // started at once from the still, or queued after a rest take
  trace('greet', waved, VID.on, VID.cur, !!VID.want);
  if (waved && VID.want) { HELD = { text: line, ms }; LIFE.sayUntil = t + 8000 + ms; }
  // from the still the wave still has to load (~2 s on a first visit): the line waits for its first frame too (flushSay in
  // vidStart), at most 8 s (flow.mjs 2026-09-29: the line came 2 s before the wave)
  else if (waved && !VID.on) { HELD = { text: line, ms }; LIFE.sayUntil = t + 8000 + ms; setTimeout(flushSay, 8000); }
  else { speak(line, ms); if (!waved && !VID.cur) vidRest(); } // VID.on turns true only once play() resolves: not a sign of no wave
  markSeen(); setInterval(() => { if (!document.hidden) markSeen(); }, 60e3);
}

const cineEl = $('cine');
function cine(small, big, color, t, fast) {
  cineEl.querySelector('.a').textContent = small; cineEl.querySelector('.b').textContent = big;
  cineEl.querySelector('.t').textContent = Date.now() - t > 120e3 ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase() : 'JUST NOW';
  cineEl.style.setProperty('--c', color); cineEl.style.setProperty('--d', fast ? '1.9s' : '3.2s');
  cineEl.classList.remove('go'); void cineEl.offsetWidth; cineEl.classList.add('go');
}
function hitDest(k) {
  const d = D[k]; d.boost = 1.2; fire(d.pos, new THREE.Color(d.c));
  shock(d.pos, d.c, d.R * 2.2 * d.mScale); // no camera lean per station: six hits in a row read as a shake (operator, 2026-10-01: "no wobbles")
  d.el.classList.remove('hit'); void d.el.offsetWidth; d.el.classList.add('hit');
}


// ---------- live trades straight from the pool ----------
// Swaps from before the page opened, from the pool's own Swap logs (2026-09-25, operator: everything on-chain,
// so no rate limit or outage of someone else's API leaves the brain blank). A free node serves logs for about the
// last 8,000 blocks (~1 hour); older ranges need an archive token, so the swap lane reaches back that far and the
// rest of the record (burns, liquidity, agent, NFT drops, payouts) comes from our own logs as before.
const BACK_BLOCKS = 7500, BACK_CHUNK = 2500;
// The token contract swaps the tax it has collected to BNB now and then, inside someone's trade; that swap
// is BOBAI at work, not a trader selling. It announces itself with this event, whose first word is the
// BOBAI it swapped — read on-chain 2026-09-25 (tx 0x45b2…b3d8: 558,189 BOBAI → 0.1518 BNB → the 01:21 run).
const TAXSWAP = '0x4ecbb010c79223623fc0a5fd2d955ed432e0d426d06c525f5a1bf8e344753bae';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
function swapOf(l, t) {
  const w = l.data.slice(2).match(/.{64}/g).map(h => Number(BigInt('0x' + h)) / 1e18);
  const [a0in, a1in, a0out, a1out] = w;
  const bnbIn = S.token0IsBobai ? a1in : a0in, bnbOut = S.token0IsBobai ? a1out : a0out;
  const bobaiIn = S.token0IsBobai ? a0in : a1in, bobaiOut = S.token0IsBobai ? a0out : a1out;
  const buy = bnbIn > 0, bnb = buy ? bnbIn : bnbOut, usd = bnb * S.bnbP;
  const who = '0x' + (l.topics[2] || '').slice(26).toLowerCase(), ours = OURS.includes(who);
  // one id per swap, not per transaction: a tax swap and the trade that set it off share one
  const x = { id: 't' + l.transactionHash + ':' + parseInt(l.logIndex, 16), t, kind: 'trade', buy, usd, bnb, bobai: buy ? bobaiOut : bobaiIn, ours, who, tx: l.transactionHash };
  const sw = S.taxSw.get(l.transactionHash);
  if (sw && !buy && Math.abs(x.bobai - sw) <= sw * 1e-6) { x.ours = true; x.who = 'tax'; x.taxSwap = true; }
  return x;
}
// ONE BUY PER TRANSACTION, AS THE TELEGRAM ALERT (2026-09-29, worker-tg-bot foldBuysByTx): an aggregator splits one buy
// into several swaps; the alert, its tier and its NFT go by their sum. Here each swap was a buy of its own: a $150 buy
// in two halves showed no scene at all, a $600 WHALE two HUGE ones.
function foldBuys(list) {
  const out = [], by = new Map();
  for (const x of list) {
    if (x.buy && !x.ours) { const y = by.get(x.tx); if (y) { y.usd += x.usd; y.bnb += x.bnb; y.bobai += x.bobai; y.swaps = (y.swaps || 1) + 1; continue; } by.set(x.tx, x); }
    out.push(x);
  }
  return out;
}
// the tax swaps in the same block range, read before the swaps so they can be told apart
function takeTaxSwaps(logs) {
  for (const l of logs || []) S.taxSw.set(l.transactionHash, Number(BigInt('0x' + l.data.slice(2, 66))) / 1e18);
}
async function backfill() {
  if (!S.block || !S.bnbP) return;
  const head = S.block, lo = head - BACK_BLOCKS;
  // block times from two recent headers, so every swap lands on its minute without a header read per swap
  const [hA, hB] = await rpc([['eth_getBlockByNumber', ['0x' + head.toString(16), false]], ['eth_getBlockByNumber', ['0x' + (head - 2000).toString(16), false]]], LOGS_RPCS);
  const tA = parseInt(hA.timestamp, 16) * 1000, msPer = (tA - parseInt(hB.timestamp, 16) * 1000) / 2000;
  const calls = [], taxCalls = [];
  for (let a = lo; a < head; a += BACK_CHUNK) {
    const range = { fromBlock: '0x' + a.toString(16), toBlock: '0x' + Math.min(head, a + BACK_CHUNK - 1).toString(16) };
    calls.push(['eth_getLogs', [{ address: P, topics: [SWAP], ...range }]]); taxCalls.push(['eth_getLogs', [{ address: BOBAI, topics: [TAXSWAP], ...range }]]);
  }
  const all = await rpc([...taxCalls, ...calls], LOGS_RPCS);
  // A public node answers a busy batch with an error for some of its parts, and a part without a result used to be
  // a silent gap: the same page showed 846 events on one device and 393 on another at the same minute
  // (2026-09-27). Each part that came back empty-handed is asked again on its own, on the node's second address.
  const asked = [...taxCalls, ...calls];
  for (let i = 0; i < asked.length; i++) if (all[i] == null) {
    for (const u of ['https://bsc-rpc.publicnode.com', LOGS_RPC]) {
      try { const [r] = await rpc([asked[i]], u); if (r != null) { all[i] = r; break; } } catch {}
      await new Promise(r => setTimeout(r, 400));
    }
  }
  const res = all.slice(taxCalls.length);
  for (const logs of all.slice(0, taxCalls.length)) takeTaxSwaps(logs);
  const out = foldBuys(res.flatMap(logs => (logs || []).map(l => swapOf(l, tA - (head - parseInt(l.blockNumber, 16)) * msPer))))
    .filter(x => x.ours || x.usd >= 1); // dust: bots poking the pool for cents
  S.hist = out; S.histFrom = tA - BACK_BLOCKS * msPer; S.backHead = head;
  return out;
}
// A $100+ buy mints an NFT (worker-nft-mint, once a minute). Its window opens AT ONCE (operator, 2026-09-28: the wait
// for the mint was too long) with a MINTING sticker; this watch finds the drop and slaps the card on (mintArrived).
// The record keeps the drop in the buy's place, so a replay plays the buy once, with its card.
function watchMint(x) {
  const tx = x.tx.toLowerCase(), until = Date.now() + 100e3;
  const look = async () => {
    const st = await getJSON(SITE + '/api/nft/state?t=' + Date.now()).catch(() => null);
    const n = (st?.drops || []).find(d => (d.buyTx || '').toLowerCase() === tx);
    if (n) { S.nft = st; x.drop = n; const e = { id: 'n' + n.tokenId, t: x.t, kind: 'nft', n }; const i = events.indexOf(x); if (i >= 0) events[i] = e; else events.push(e); mintArrived(x, n); return; }
    if (Date.now() < until) setTimeout(look, 6e3);
    else if (mintWaitX === x) { mintWaitX = null; stkHide(); closeMomentIn(1200); }
  };
  setTimeout(look, 12e3);
}
let TR_OK = 0; // when trades() last read the chain in full
async function trades() {
  if (!S.block) return;
  try {
    const [head] = await rpc([['eth_blockNumber', []]], LOGS_RPCS);
    const to = parseInt(head, 16); if (to <= S.block) return;
    // A TAB THAT COMES BACK (2026-09-29): a hidden page stops asking, and only the last 3,000 blocks were read on its
    // return — the buys of a longer absence were lost, even to the replay. The gap is read in 2,500-block steps as far
    // as the free node reaches (7,500, ~1 hour); what is older than two minutes joins the record quietly, for the replay
    // and his "while you were away", instead of playing as if it happened now.
    const from = Math.max(S.block + 1, to - BACK_BLOCKS), calls = [];
    for (let a = from; a <= to; a += BACK_CHUNK) {
      const range = { fromBlock: '0x' + a.toString(16), toBlock: '0x' + Math.min(to, a + BACK_CHUNK - 1).toString(16) };
      calls.push(['eth_getLogs', [{ address: BOBAI, topics: [TAXSWAP], ...range }]], ['eth_getLogs', [{ address: P, topics: [SWAP], ...range }]], ['eth_getLogs', [{ address: P, topics: [SYNC], ...range }]]);
    }
    const got = await rpc(calls, LOGS_RPCS);
    if (got.some(r => r == null)) return; // a part not answered: ask again next time, from the same block
    // AWAY = the tab was hidden or not asking (2026-10-01): a node that skipped a few answers in a bull run used to turn
    // buys older than two minutes into record-only — while the visitor sat watching. Polled steadily, they still play.
    const away = Date.now() - TR_OK > 90e3; TR_OK = Date.now();
    for (let i = 0; i < got.length; i += 3) takeTaxSwaps(got[i]);
    const logsR = got.filter((_, i) => i % 3 === 1).flat();
    // THE PRICE MOVES WITH THE TRADE (operator, 2026-10-02: "with buys or sells the chart does not update live — the
    // timeline is fast"): the open chart's live candle closed at S.price, read every 20 s — and then often from the
    // homepage's numbers, up to a minute old — so a trade moved its high and low and the close snapped back. The pair's
    // last Sync in these blocks carries the reserves after the trade: the price from them, the same formula as chain().
    const sy = got.filter((_, i) => i % 3 === 2).flat().sort((a, b) => parseInt(a.blockNumber, 16) - parseInt(b.blockNumber, 16) || parseInt(a.logIndex, 16) - parseInt(b.logIndex, 16)).pop();
    if (sy && S.bnbP > 0) {
      const r0 = BigInt('0x' + sy.data.slice(2, 66)), r1 = BigInt('0x' + sy.data.slice(66, 130)), bR = S.token0IsBobai ? r0 : r1, wR = S.token0IsBobai ? r1 : r0;
      if (bR > 0n) { S.price = Number(wR) / Number(bR) * S.bnbP; S.priceAt = Date.now(); LIFE.prices.push([Date.now(), S.price]); if (LIFE.prices.length > 400) LIFE.prices.shift(); CH.dirty = true; }
    }
    S.block = to;
    const nowMs = Date.now(), dropped = new Set((S.nft?.drops || []).map(n => (n.buyTx || '').toLowerCase()).filter(Boolean));
    for (const x of foldBuys(logsR.map(l => swapOf(l, nowMs - (to - parseInt(l.blockNumber, 16)) * 450)))) { // 0.45 s a block
      const { buy, usd, ours } = x;
      if (usd < 1) continue;
      const col = buy ? BUYC : SELLC;
      if (events.some(e => e.id === x.id) || S.hist.some(e => e.id === x.id)) continue;
      if (away && x.t < nowMs - 120e3) { S.hist.push(x); if (isAlert(x) && !(x.buy && dropped.has(x.tx.toLowerCase()))) events.push(x); continue; } // missed while away: the record only
      x.t = nowMs; S.hist.push(x); chartSwap(x); // every swap shows on the chart, however small
      // below the alert line: no scene, but the trade is SEEN — a light runs from the trades into the brain, green for a
      // buy, red for a sell, its size the trade's (2026-09-26, the core: "the blockchain visible, in the flow")
      if (!isAlert(x)) { seenSmall(x); continue; }
      x.lit = performance.now(); events.push(x);
      if (ours) {
        if (x.taxSwap) react('tax', x);
        if (x.taxSwap) logLine('BOBAI', '#F0B90B', ['the token contract swapped ', [bobaiAmt(x.bobai)], ' of collected tax to ', [bnbF(x.bnb)], ' for the buyback bot'], [['tx', x.tx]]);
        else logLine('BOBAI', '#F0B90B', [whoTraded(x), [buy ? 'bought' : 'sold'], ' $' + nf(usd, 2) + ' of BOBAI'], [['tx', x.tx]]);
        fire(A.core, new THREE.Color('#F0B90B')); continue;
      }
      chain().catch(() => {}); // his line comes with the buy's own scene (run), not when it is read: queued behind another
      // scene, it was said seconds before his move (flow.mjs 'line comes with the move', 2026-09-29)
      if (buy) { x.mint = true; watchMint(x); }
      enqueue(x); // its scene plays in turn: comet, log line, the tier's moment
    }
  } catch {}
}

// ---------- BOBAI's chart, quietly behind him (2026-09-26, operator: "everyone talks about charts — show ours") ----------
// Green and red candles of the BOBAI/BNB pool, faint enough that he and the brain stay in front. The record is the TG
// bot's own 24-hour ledger (one bucket every ten minutes: the close from the pool's reserves, the wicks from the swaps'
// own prices); no chart site in between. The candle forming now is live: it opens at the last close, follows the
// pool's price as this page reads it, and every swap lands on it as a small flash — each trade is seen, however small.
const CANDLES_URL = new URLSearchParams(location.search).get('candles') || 'https://bobai-tg-bot.bobbuildonbnb.workers.dev/candles';
const CH = { rows: [], min: 10, live: null, flashes: [], drawn: 0, dirty: true };
const chartCv = document.createElement('canvas'); chartCv.className = 'chart'; chartCv.setAttribute('aria-hidden', 'true');
win.insertBefore(chartCv, fig);
const chartX = chartCv.getContext('2d');
const pxBnb = () => S.price > 0 && S.bnbP > 0 ? S.price / S.bnbP : 0;
async function loadCandles() {
  try {
    const j = await getJSON(CANDLES_URL, 12000);
    if (Array.isArray(j?.rows) && j.rows.length) { const firstLedger = CH.src !== 'ledger'; CH.rows = j.rows.filter(r => r.c > 0).map(r => ({ ...r, b: +r.b || 0, s: +r.s || 0 })).sort((a, b) => a.t - b.t); /* counts are numbers, whatever the ledger says (they are printed into the chart's HTML) */ CH.min = j.minutes || 10; CH.src = 'ledger'; CH.dirty = true; try { if (opened) readMood(); } catch {}
      // a replay started before the ledger came (REPLAY tapped right after the boot): its older trades join from here on
      if (firstLedger && mode === 'replay' && playhead) dotsFrom(playhead); // once: the minute's reloads leave the replay's plan alone
      return; } // the chip shows at once
  } catch {}
  // no ledger: the hour of swaps this page read itself, in the same ten-minute buckets
  if (CH.src === 'ledger') return;
  // A FIRST READ THAT FAILED IS ASKED AGAIN SOON (2026-10-10, operator: "on the phone I no longer see the chart … now
  // it is back"): a slow phone or the ledger's worker mid-deploy left the hour of own swaps for a whole minute; three
  // more tries 8 s apart, then the minute's rhythm as before
  if ((CH.retry = (CH.retry || 0) + 1) <= 3) setTimeout(loadCandles, 8000);
  const rows = [], ms = CH.min * 60e3;
  for (const x of [...S.hist].sort((a, b) => a.t - b.t)) {
    if (!(x.bnb > 0 && x.bobai > 0)) continue;
    const k = Math.floor(x.t / ms) * ms + ms, p = x.bnb / x.bobai, r = rows[rows.length - 1];
    if (r && r.t === k) { r.c = p; r.h = Math.max(r.h, p); r.l = Math.min(r.l, p); r.v += x.bnb; r[x.buy ? 'b' : 's']++; }
    else rows.push({ t: k, c: p, h: p, l: p, v: x.bnb, b: x.buy ? 1 : 0, s: x.buy ? 0 : 1 });
  }
  CH.rows = rows.filter(r => r.t <= Date.now()); CH.src = 'swaps'; CH.dirty = true;
}
// one candle per bucket: it opens where the one before closed
function candles() {
  const out = []; let prev = null;
  for (const r of CH.rows) {
    const o = prev ? prev.c : r.c;
    out.push({ t: r.t, o, c: r.c, h: Math.max(o, r.c, r.h || 0), l: Math.min(o, r.c, r.l || Infinity), v: r.v || 0, n: (r.b || 0) + (r.s || 0), b: r.b || 0, s: r.s || 0, u: r.u || S.bnbP, ou: (prev ? prev.u : r.u) || S.bnbP, x: r.x || null });
    prev = r;
  }
  // the live candle, from the last close to the price now
  const last = CH.rows[CH.rows.length - 1], now = pxBnb();
  if (last && now > 0) {
    const lv = CH.live && CH.live.since === last.t ? CH.live : (CH.live = { since: last.t, h: Math.max(last.c, now), l: Math.min(last.c, now), v: 0, n: 0 });
    lv.h = Math.max(lv.h, now); lv.l = Math.min(lv.l, now);
    out.push({ t: last.t + CH.min * 60e3, o: last.c, c: now, h: lv.h, l: lv.l, v: lv.v, n: lv.n, b: lv.b || 0, s: lv.s || 0, u: S.bnbP, ou: last.u || S.bnbP, live: true });
  }
  return out;
}
// a swap arrives: it moves the live candle and flashes where it traded
function chartSwap(x) {
  if (!(x.bnb > 0 && x.bobai > 0)) return;
  const p = x.bnb / x.bobai;
  if (CH.live) { CH.live.h = Math.max(CH.live.h, p); CH.live.l = Math.min(CH.live.l, p); CH.live.v += x.bnb; CH.live.n++; if (!x.taxSwap) CH.live[x.buy ? 'b' : 's'] = (CH.live[x.buy ? 'b' : 's'] || 0) + 1; }
  CH.flashes.push({ p, c: x.ours ? '#F0B90B' : x.buy ? BUYC : SELLC, at: performance.now(), usd: x.usd, buy: x.buy, ours: x.ours });
  if (CH.flashes.length > 6) CH.flashes.shift();
  CH.dirty = true;
}
// where it stands: on a wide screen in the open space to his left, above the log, running in behind him like a
// trading screen at his back; on a phone behind him in the top half
function chartBox(w, h) {
  if (portrait) return { x0: w * 0.05, x1: w * 0.95, y0: h * 0.135, y1: h * 0.38, n: 72 };
  const wr = win.getBoundingClientRect(), fr = fig.getBoundingClientRect(), term = document.querySelector('#bt .term');
  const floor = term && term.offsetParent ? term.getBoundingClientRect().top - wr.top - 30 : h - 150;
  return { x0: Math.max(28, w * 0.03), x1: Math.min(w * 0.6, fr.left - wr.left + fr.width * 0.2), y0: Math.max(132, h * 0.19), y1: floor, n: 144 };
}
// IN USD, LIKE EVERY OTHER SCREEN (operator, 2026-10-04: the chip read -6.2 % 24h, DexScreener -4.17 %, Binance -4.16 %):
// the candles are priced in BNB, and BNB itself had gained 2.6 % that day. Each end is priced with BNB's dollar rate of
// its own time (u at the close, ou at the open), so a change is what a holder's dollars did.
// BNB's dollar rate at a time: the ledger candle that holds it, the live rate for the last minutes (minute candles of the
// 1H views carried today's rate on both ends, so their change stayed a BNB change)
function bnbAt(t) {
  if (t >= Date.now() - CH.min * 60e3) return S.bnbP;
  let u = 0; for (const r of CH.rows) { if (r.t > t) break; if (r.u) u = r.u; }
  return u || S.bnbP;
}
function usdCh(a, b) {
  const o = a?.o * (a?.ou || a?.u || S.bnbP), c = b?.c * (b?.u || S.bnbP);
  return o > 0 && c > 0 ? (c / o - 1) * 100 : null;
}
// AGAINST THE PRICE EXACTLY 24 HOURS AGO (operator, 2026-10-09: "terminal, Binance Web3 and DexScreener all show a
// different 24h %"): the reference was the open of the first candle inside the window, up to twenty minutes after
// "a day ago". Now it is the ledger's close at or before now − 24 h, priced with BNB's dollar rate of that moment, as
// the chart sites count it. What is left between the sites is mostly each one's own BNB/USD rate: on a day BNB moves
// 2-3 %, that moves every BOBAI figure in USD while BOBAI against BNB barely moves (bnbChange says which it was).
function dayRef(cs) {
  const t0 = Date.now() - 86400e3; let ref = null;
  for (const c of cs) { if (c.t > t0) break; ref = c; }
  return ref ? { o: ref.c, ou: ref.u } : cs[0];
}
function chartChange(cs) {
  return usdCh(dayRef(cs), cs[cs.length - 1]);
}
function bnbChange(cs) {
  const a = dayRef(cs), b = cs[cs.length - 1];
  return a?.o > 0 && b?.c > 0 ? { vb: (b.c / a.o - 1) * 100, bnb: ((b.u || S.bnbP) / (a.ou || a.u || S.bnbP) - 1) * 100 } : null;
}
function drawChart(now) {
  if (!opened) return;
  const flashing = CH.flashes.some(f => now - f.at < 2600);
  if (!CH.dirty && !flashing && now - CH.drawn < 1000) return;
  CH.drawn = now; CH.dirty = false;
  const r = win.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
  if (chartCv.width !== Math.round(r.width * dpr) || chartCv.height !== Math.round(r.height * dpr)) { chartCv.width = Math.round(r.width * dpr); chartCv.height = Math.round(r.height * dpr); }
  const g = chartX; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
  const all = candles(); if (all.length < 2) return;
  const B = chartBox(r.width, r.height), cs = all.slice(-B.n), n = B.n;
  let lo = Infinity, hi = 0, vmax = 0;
  for (const c of cs) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); vmax = Math.max(vmax, c.v); }
  for (const f of CH.flashes) { lo = Math.min(lo, f.p); hi = Math.max(hi, f.p); }
  // a quiet day still gets room: at least ±0.6% around the middle, so one trade does not look like a crash
  const mid = (hi + lo) / 2, span = Math.max(hi - lo, mid * 0.012), pad = span * 0.12;
  lo = mid - span / 2 - pad; hi = mid + span / 2 + pad;
  const vH = (B.y1 - B.y0) * 0.16, pY = B.y1 - vH - 6;
  const Y = p => B.y0 + (1 - (p - lo) / (hi - lo)) * (pY - B.y0);
  const step = (B.x1 - B.x0) / n, bw = Math.max(1.4, Math.min(7, step * 0.62)), X = i => B.x1 - (cs.length - 1 - i) * step - step / 2;
  const mono = 'ui-monospace,Consolas,monospace';
  // hour lines, as faint as the brain's own grid
  g.font = '600 8.5px ' + mono; g.textAlign = 'center';
  for (let i = 0; i < cs.length; i++) {
    const d = new Date(cs[i].t - CH.min * 60e3); if (d.getMinutes() !== 0 || d.getHours() % (portrait ? 3 : 2)) continue;
    g.fillStyle = 'rgba(198,143,118,.06)'; g.fillRect(X(i), B.y0, 1, B.y1 - B.y0);
    g.fillStyle = 'rgba(160,162,192,.32)'; g.fillText(d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), X(i), B.y1 + 10);
  }
  // volume, a whisper of gold along the floor
  for (let i = 0; i < cs.length; i++) { const c = cs[i]; if (!c.v || !vmax) continue; const vh = Math.max(1, Math.sqrt(c.v / vmax) * vH); g.fillStyle = 'rgba(240,185,11,.16)'; g.fillRect(X(i) - bw / 2, B.y1 - vh, bw, vh); }
  // the candles: green up, red down; a bucket without a trade is a short grey dash
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], x = X(i), up = c.c >= c.o, flat = Math.abs(c.c - c.o) < mid * 2e-5 && !c.n;
    const col = flat ? 'rgba(160,162,192,.35)' : up ? BUYC : SELLC;
    g.globalAlpha = c.live ? 0.9 : 0.62;
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x) + 0.5, Y(c.h)); g.lineTo(Math.round(x) + 0.5, Y(c.l)); g.stroke();
    const y0 = Y(Math.max(c.o, c.c)), hgt = Math.max(1.2, Y(Math.min(c.o, c.c)) - y0);
    if (!flat) { g.shadowColor = col; g.shadowBlur = c.live ? 10 : 4; }
    g.fillStyle = col; g.fillRect(x - bw / 2, y0, bw, hgt); g.shadowBlur = 0;
  }
  g.globalAlpha = 1;
  // the price now: a dashed line across; the price and the day's change stand in the chart's head
  const last = cs[cs.length - 1], ly = Y(last.c), ch = chartChange(all), upc = (ch ?? 0) >= 0;
  g.setLineDash([3, 5]); g.strokeStyle = 'rgba(240,185,11,.3)'; g.beginPath(); g.moveTo(B.x0, ly + 0.5); g.lineTo(B.x1, ly + 0.5); g.stroke(); g.setLineDash([]);
  g.textAlign = 'left'; g.font = '700 9px ' + mono; g.fillStyle = 'rgba(160,162,192,.6)';
  const hd = '$BOBAI  ', hw = g.measureText(hd).width; g.fillText(hd, B.x0, B.y0 - 10);
  g.font = '700 13px "Space Grotesk",sans-serif'; g.fillStyle = '#f3efe6'; const pt = '$' + (S.price ? S.price.toPrecision(4) : '—'); g.fillText(pt, B.x0 + hw, B.y0 - 10);
  const pw = g.measureText(pt).width;
  g.font = '700 10px ' + mono; const cht = ch != null ? (upc ? '▲ +' : '▼ ') + ch.toFixed(2) + '% 24H' : '';
  if (cht) { g.fillStyle = upc ? BUYC : SELLC; g.fillText(cht, B.x0 + hw + pw + 10, B.y0 - 10); }
  g.font = '600 8px ' + mono; g.fillStyle = 'rgba(160,162,192,.38)';
  cxOpen.style.left = (portrait ? B.x1 - 110 : B.x0) + 'px'; cxOpen.style.top = (portrait ? B.y0 - 24 : B.y1 + 4) + 'px'; cxOpen.classList.add('show');
  // AGAINST BNB BESIDE IT (2026-10-09, operator's 24h question): on a day BNB itself moves, the USD figure and BOBAI's own
  // move differ — both stand in the head, so nobody has to ask why DexScreener or Binance shows another number
  const vbn = ch != null ? bnbChange(all) : null, vbt = vbn ? `· ${vbn.vb >= 0 ? '+' : ''}${vbn.vb.toFixed(2)}% VS BNB ` : '';
  if (!portrait) g.fillText(vbt + '· ' + CH.min + ' MIN CANDLES FROM THE POOL', B.x0 + hw + pw + 20 + (cht ? g.measureText(cht).width * 1.25 : 0), B.y0 - 10);
  // every swap flashes where it traded: a ring on the live candle and its size
  for (const f of CH.flashes) {
    const k = (now - f.at) / 2600; if (k < 0 || k > 1) continue;
    const x = X(cs.length - 1), y = Y(f.p);
    g.globalAlpha = 1 - k; g.strokeStyle = f.c; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 3 + k * 18, 0, 7); g.stroke();
    g.fillStyle = f.c; g.font = '700 10px ' + mono; g.textAlign = 'right';
    g.fillText((f.ours ? 'BOBAI ' : f.buy ? '▲ ' : '▼ ') + '$' + nf(f.usd, f.usd < 10 ? 2 : 0), x - 10, y - 8 - k * 14);
    g.globalAlpha = 1; g.textAlign = 'left';
  }
}

// ---------- the chart, full size (2026-09-26, operator: "so good that people would rather watch it here than on
// Binance or DexScreener") ----------
// One tap opens it: the same pool, larger, with a crosshair and every candle's figures — and what no chart site can
// show: BOBAI's own work on the candles where it happened. A burn, a liquidity add, a step of the DeFi agent, an NFT
// drop sit as marks under their candle, so the chart says not only how the price moved but what BOBAI did meanwhile.
// 24H and 6H are the ledger's ten-minute candles; 1H is one-minute candles from the swaps this page read itself.
const CX = { on: false, tf: '24H', hover: -1, liqUsd: 0, liqAt: 0 };
const cxEl = document.createElement('div'); cxEl.className = 'chartx'; cxEl.setAttribute('role', 'dialog'); cxEl.setAttribute('aria-label', 'The $BOBAI chart');
cxEl.innerHTML = `<div class="cx-h"><div class="cx-t"><b>$BOBAI</b><span>/ BNB · PANCAKESWAP · LIVE FROM THE POOL</span></div>
  <div class="cx-p"><b class="cx-px">…</b><i class="cx-ch"></i></div>
  <div class="cx-tf"><button type="button" data-tf="1H">1H</button><button type="button" data-tf="6H">6H</button><button type="button" data-tf="24H" class="on">24H</button></div>
  <button type="button" class="cx-x" aria-label="Close the chart">×</button></div>
  <div class="cx-s"></div><div class="cx-c"><canvas></canvas><div class="cx-o"></div></div>
  <div class="cx-k"><span style="--k:${BUYC}">▲ BUY</span><span style="--k:${SELLC}">▼ SELL</span><span style="--k:${D.burnA.c}">◆ BOBAI BURNED</span><span style="--k:#F0B90B">◆ BOBAI SWAP</span><span style="--k:${D.liq.c}">● LIQUIDITY ADDED</span><span style="--k:${D.defi.c}">● DEFI AGENT</span><span style="--k:${D.creator.c}">■ PAYOUT</span><span style="--k:#a78bfa">★ NFT DROP</span><span style="--k:${ECO_C}">● ECOSYSTEM</span><em class="cx-say"></em></div>`;
win.appendChild(cxEl);
const cxCv = cxEl.querySelector('canvas'), cxG = cxCv.getContext('2d');
const cxOpen = document.createElement('button'); cxOpen.type = 'button'; cxOpen.className = 'chart-open'; cxOpen.textContent = 'OPEN CHART ⤢';
win.appendChild(cxOpen);
// the hour of one-minute candles, from the swaps this page read (S.hist), opening at the ledger's price an hour ago
function minuteCandles() {
  const ms = 60e3, end = Math.floor(Date.now() / ms) * ms + ms, start = end - 60 * ms;
  const before = [...CH.rows].reverse().find(r => r.t <= start), sw = S.hist.filter(x => x.bnb > 0 && x.bobai > 0 && x.t >= start).sort((a, b) => a.t - b.t);
  let prev = before ? before.c : sw.length ? sw[0].bnb / sw[0].bobai : pxBnb();
  if (!prev) return [];
  const out = [];
  for (let t = start + ms, i = 0; t <= end; t += ms) {
    const c = { t, o: prev, c: prev, h: prev, l: prev, v: 0, n: 0, b: 0, s: 0, u: bnbAt(t), ou: bnbAt(t - ms) };
    for (; i < sw.length && sw[i].t < t; i++) { const p = sw[i].bnb / sw[i].bobai; c.c = p; c.h = Math.max(c.h, p); c.l = Math.min(c.l, p); c.v += sw[i].bnb; c.n++; c[sw[i].buy ? 'b' : 's']++; }
    if (t === end && pxBnb()) { c.c = pxBnb(); c.h = Math.max(c.h, c.c); c.l = Math.min(c.l, c.c); c.live = true; }
    out.push(c); prev = c.c;
  }
  return out;
}
// by time, not by count: since the ledger keeps a week (2026-09-26) "24H" had shown every candle there was — 30 h
// the next morning, a week by Friday (2026-09-27)
const cxCandles = () => { if (CX.tf === '1H') return minuteCandles(); const from = Date.now() - (CX.tf === '6H' ? 6 : 24) * 3600e3; return candles().filter(c => c.t > from); };
// BOBAI's own work, as marks under the candle it happened in
function cxMarks(cs, span) {
  const t0 = cs[0].t - span, t1 = cs[cs.length - 1].t, out = [];
  for (const x of events) {
    if (x.t <= t0 || x.t > t1) continue;
    // a swap of BOBAI's own buyback run is that run's ◆ already (a candle shows two marks: it would push others out)
    if (x.kind === 'trade' && x.ours && events.some(y => y.kind === 'run' && Math.abs(y.t - x.t) < 5 * 60e3)) continue;
    const k = x.kind === 'run' ? ['◆', D.burnA.c, `BOBAI bought & burned ${cmp(x.e.bobaiBurned)} BOBAI · ${$amt(burnUsd(x.e))}`] : x.kind === 'liq' ? ['●', D.liq.c, x.l.dev ? `dev wallet added ${bnbR(x.l.bnb)} · ${$amt(x.l.bnb * bnbUsdAt(x.t))} + ${cmp(x.l.bobai)} BOBAI, LP burned` : `liquidity added: ${bnbR(x.l.bnb)} · ${$amt(x.l.bnb * bnbUsdAt(x.t))}, LP burned`]
      : x.kind === 'defi' ? ['●', D.defi.c, `DeFi agent ${x.step}`] : x.kind === 'dev' ? ['■', D.creator.c, `dev bot paid out ${bnbF(+x.d.availableBnb)} · ${$amt(+x.d.availableBnb * bnbUsdAt(x.t))} of the creator share`] : x.kind === 'nft' ? ['★', '#a78bfa', `${$buy(nUsd(x.n), x.n)} ${TIERS[x.n.tier] ? TIERS[x.n.tier].toLowerCase() : 'buy'}, NFT #${x.n.tokenId} dropped`]
      : x.kind === 'eco' ? ['●', ECO_C, ecoText(x)]
      : x.kind === 'trade' ? (x.ours ? ['◆', '#F0B90B', `BOBAI ${x.buy ? 'bought' : 'sold'} ${tradeAmt(x)}`] : [x.buy ? '▲' : '▼', x.buy ? BUYC : SELLC, `${x.buy ? 'buy' : 'sell'} ${tradeAmt(x)}`]) : null;
    if (!k) continue;
    const i = cs.findIndex(c => c.t >= x.t); out.push({ i: i < 0 ? cs.length - 1 : i, g: k[0], c: k[1], txt: k[2], t: x.t });
  }
  return out;
}
// marks.mjs: every mark both charts would draw for every event (shape and colour) and the big chart's key
window.__btMarks = () => { const GL = { up: '▲', down: '▼', diamond: '◆', circle: '●', square: '■', star: '★' }, all = [...events].sort((a, b) => a.t - b.t);
  const cs = all.map(x => ({ t: x.t + 1 })), cx = all.length ? cxMarks(cs, 2) : [];
  return { tl: all.map(x => [x.kind + (x.ours ? ':ours' : ''), GL[shapeOf(x)], evColor(x), x.t]), cx: cx.map(m => [m.g, m.c, m.t]),
    cxKey: [...document.querySelectorAll('#bt .cx-k span')].map(e => [e.textContent.trim()[0], e.style.getPropertyValue('--k').trim(), e.textContent.trim().slice(2)]), tlKey: window.__btTlKey || null }; };
function cxStats(all) {
  const day = CH.rows.filter(r => r.t >= Date.now() - 86400e3), volUsd = day.reduce((a, r) => a + (r.v || 0) * (r.u || S.bnbP), 0); // each bucket at its own BNB price
  const b = day.reduce((a, r) => a + (r.b || 0), 0), sl = day.reduce((a, r) => a + (r.s || 0), 0);
  const burned = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 86400e3).reduce((a, e) => a + (+e.bobaiBurned || 0), 0);
  const mcap = S.price * (1e9 - (S.deadA || 0)), lo = Math.min(...all.map(c => c.l * c.u)), hi = Math.max(...all.map(c => c.h * c.u));
  const cell = (k, v, c, cls) => `<div${cls ? ` class="${cls}"` : ''}><span>${k}</span><b${c ? ` style="color:${c}"` : ''}>${v}</b></div>`;
  return cell('MARKET CAP', '$' + nf(mcap)) + cell('LIQUIDITY', CX.liqUsd ? '$' + nf(CX.liqUsd) : '…') + cell('24H VOLUME', '$' + nf(volUsd))
    + cell('24H TRADES', `<i style="color:${BUYC}">${b}▲</i> <i style="color:${SELLC}">${sl}▼</i>`) + cell(CX.tf + ' RANGE', '$' + lo.toPrecision(4) + ' – ' + hi.toPrecision(4), '', 'cx-rg')
    + cell('BURNED 24H', burned > 0 ? bobaiAmt(burned) : 'none', '#ff7a3d');   // 0 read as "0 BOBAI (≈$0.…" cut off on a phone (A-Z 23.11.)
}
function drawCx(now) {
  if (!CX.on) return;
  const r = cxCv.getBoundingClientRect(); if (!r.width) return;
  const dpr = Math.min(devicePixelRatio, 2);
  if (cxCv.width !== Math.round(r.width * dpr) || cxCv.height !== Math.round(r.height * dpr)) { cxCv.width = Math.round(r.width * dpr); cxCv.height = Math.round(r.height * dpr); }
  const g = cxG; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
  const cs = cxCandles(); if (cs.length < 2) { g.fillStyle = 'rgba(160,162,192,.6)'; g.font = '700 11px ui-monospace,monospace'; g.fillText('reading the pool…', 20, 30); return; }
  const span = CX.tf === '1H' ? 60e3 : CH.min * 60e3, marks = cxMarks(cs, span);
  const W = r.width, H = r.height, AX = 74, x0 = 8, x1 = W - AX, markH = 22, volH = H * 0.14, y0 = 12, yP = H - 18 - volH - markH - 8;
  let lo = Infinity, hi = 0, vmax = 0;
  for (const c of cs) { lo = Math.min(lo, c.l * c.u); hi = Math.max(hi, c.h * c.u); vmax = Math.max(vmax, c.v); }
  const mid = (hi + lo) / 2, sp = Math.max(hi - lo, mid * 0.01), pad = sp * 0.1; lo = mid - sp / 2 - pad; hi = mid + sp / 2 + pad;
  const Y = p => y0 + (1 - (p - lo) / (hi - lo)) * (yP - y0), step = (x1 - x0) / cs.length, bw = Math.max(1.5, Math.min(11, step * 0.64)), X = i => x0 + i * step + step / 2;
  const mono = 'ui-monospace,Consolas,monospace';
  // the grid and the price axis, in dollars
  g.font = '600 9.5px ' + mono; g.textAlign = 'left';
  const lastY = Y(cs[cs.length - 1].c * cs[cs.length - 1].u);
  for (let k = 0; k <= 4; k++) {
    const p = lo + (hi - lo) * k / 4, y = Y(p);
    g.fillStyle = 'rgba(198,143,118,.07)'; g.fillRect(x0, Math.round(y), x1 - x0, 1);
    // the price tag sits on the axis: a grid label under it would print through
    if (Math.abs(y - lastY) > 13) { g.fillStyle = 'rgba(160,162,192,.55)'; g.fillText('$' + p.toPrecision(4), x1 + 8, y + 3); }
  }
  // time labels on round clock times, as far apart as the room allows: a fixed count of candles per label printed ~26
  // labels into each other on a narrow chart, and counting candles is not counting time (2026-09-27). At least 52 px
  // between two labels (52 px: "14:00" is ~30 px wide); the step is the first of 10 min, 30 min, 1 h, 2 h, 3 h, 6 h, 12 h that gives them.
  const tA = cs[0].t, tZ = cs[cs.length - 1].t, pxPerMs = tZ > tA ? Math.abs(X(cs.length - 1) - X(0)) / (tZ - tA) : 0;
  let stepMs = 43200e3; for (const m of [10, 30, 60, 120, 180, 360, 720]) { if (m * 60e3 * pxPerMs >= 52) { stepMs = m * 60e3; break; } }
  const slot = c => Math.floor((c.t - span) / stepMs);
  g.textAlign = 'center';
  cs.forEach((c, i) => { if (!i || slot(c) === slot(cs[i - 1]) || X(i) < x0 + 16 || X(i) > x1 - 16) return; g.fillStyle = 'rgba(198,143,118,.06)'; g.fillRect(Math.round(X(i)), y0, 1, H - 18 - y0); g.fillStyle = 'rgba(160,162,192,.5)'; g.fillText(new Date(slot(c) * stepMs).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), X(i), H - 5); });
  // volume, coloured by the candle's direction
  cs.forEach((c, i) => { if (!c.v) return; const vh = Math.max(1, Math.sqrt(c.v / vmax) * volH); g.fillStyle = c.c >= c.o ? 'rgba(53,224,122,.28)' : 'rgba(255,77,109,.28)'; g.fillRect(X(i) - bw / 2, H - 18 - vh, bw, vh); });
  // the candles
  cs.forEach((c, i) => {
    const x = X(i), flat = Math.abs(c.c - c.o) < c.o * 2e-5 && !c.n, col = flat ? 'rgba(160,162,192,.45)' : c.c >= c.o ? BUYC : SELLC;
    g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(x) + 0.5, Y(c.h * c.u)); g.lineTo(Math.round(x) + 0.5, Y(c.l * c.u)); g.stroke();
    const yo = Y(Math.max(c.o, c.c) * c.u), hh = Math.max(1.5, Y(Math.min(c.o, c.c) * c.u) - yo);
    if (!flat) { g.shadowColor = col; g.shadowBlur = c.live ? 14 : 6; }
    g.fillStyle = col; g.globalAlpha = i === CX.hover ? 1 : 0.88; g.fillRect(x - bw / 2, yo, bw, hh); g.globalAlpha = 1; g.shadowBlur = 0;
  });
  // BOBAI's work under its candles
  const my = yP + 8 + markH / 2; g.font = '700 12px ' + mono; g.textAlign = 'center';
  g.fillStyle = 'rgba(240,185,11,.05)'; g.fillRect(x0, yP + 8, x1 - x0, markH);
  const stack = {};
  for (const m of marks) { const k = stack[m.i] = (stack[m.i] || 0) + 1; if (k > 2) continue; g.fillStyle = m.c; g.shadowColor = m.c; g.shadowBlur = 8; g.fillText(m.g, X(m.i) + (k - 1) * 7, my + 4); g.shadowBlur = 0; }
  // the price now
  const last = cs[cs.length - 1], ly = Y(last.c * last.u), up = last.c >= cs[0].o;
  g.setLineDash([3, 4]); g.strokeStyle = up ? 'rgba(53,224,122,.55)' : 'rgba(255,77,109,.55)'; g.beginPath(); g.moveTo(x0, ly + 0.5); g.lineTo(x1, ly + 0.5); g.stroke(); g.setLineDash([]);
  g.fillStyle = up ? BUYC : SELLC; g.fillRect(x1 + 2, ly - 8, AX - 4, 16); g.fillStyle = '#0b090a'; g.font = '800 9.5px ' + mono; g.textAlign = 'left'; g.fillText('$' + (last.c * last.u).toPrecision(4), x1 + 6, ly + 3.5);
  // each swap flashes on the live candle, as on the small chart
  for (const f of CH.flashes) { const k = (now - f.at) / 2600; if (k < 0 || k > 1) continue; g.globalAlpha = 1 - k; g.strokeStyle = f.c; g.lineWidth = 2; g.beginPath(); g.arc(X(cs.length - 1), Y(f.p * S.bnbP), 4 + k * 22, 0, 7); g.stroke(); g.globalAlpha = 1; }
  // the crosshair and the candle's figures
  const o = cxEl.querySelector('.cx-o');
  if (CX.hover >= 0 && CX.hover < cs.length) {
    const c = cs[CX.hover], x = X(CX.hover), f = v => '$' + (v * c.u).toPrecision(5), chg = usdCh(c, c) ?? 0;
    g.setLineDash([2, 3]); g.strokeStyle = 'rgba(236,234,245,.4)'; g.beginPath(); g.moveTo(x + 0.5, y0); g.lineTo(x + 0.5, H - 18); g.stroke(); g.setLineDash([]);
    // THE CANDLE'S TRADES AS THE PAGE READ THEM, AT ONCE (operator, 2026-10-05: "on the timeline the candle shows the buy
    // or sell with its BOBAI and USD; in OPEN CHART it comes a little late"): this list came from the record of scenes and
    // the ledger's counts, which arrive with the next ledger read — the timeline reads every swap itself. Now the same here.
    const { tr, cut, led } = candleTrades(c, c.t - span, c.t, 10);
    const here = [...marks.filter(m => m.i === CX.hover && !/^(buy|sell|BOBAI (bought|sold)) /.test(m.txt)).slice(0, 3).map(m => ({ c: m.c, g: m.g, txt: m.txt })),
      ...tr.map(x => ({ c: x.ours ? '#F0B90B' : x.buy ? BUYC : SELLC, g: x.buy ? '▲' : '▼', txt: `${x.ours ? whoTraded(x) : ''}${x.buy ? 'buy' : 'sell'} ${tradeAmt(x)}` })),
      ...(cut ? [{ c: '#a0a2c0', g: '+', txt: `${cut} smaller` }] : led && c.n > tr.length ? [{ c: '#a0a2c0', g: '+', txt: `${c.n - tr.length} under $100` }] : [])];
    const key = CX.hover + ':' + here.length + ':' + c.c + ':' + (tr.at(-1)?.tx || '');
    if (o.dataset.k !== key) {
      o.dataset.k = key;
      // every line here is somebody's words (a thread's title, an agent's own name from the chain): text, never markup
      const cxEsc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
      o.innerHTML = `<b>${new Date(c.t - span).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</b> O ${f(c.o)} H ${f(c.h)} L ${f(c.l)} C <i style="color:${chg >= 0 ? BUYC : SELLC}">${f(c.c)} ${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</i>`
        + (c.n ? ` · ${c.b}▲ ${c.s}▼${c.n > 1 ? ` · ${bnbR(c.v)}${c.v * c.u > 0 ? ' · ' + $amt(c.v * c.u) : ''} in all` : here.some(m => /^(buy|sell) /.test(m.txt)) ? '' : ` · ${bnbR(c.v)}${c.v * c.u > 0 ? ' · ' + $amt(c.v * c.u) : ''}`}` : ' · no trade') + here.map(m => `<div style="color:${cxEsc(m.c)}">${cxEsc(m.g)} ${cxEsc(m.txt)}</div>`).join('');
    }
    o.classList.add('on');
  } else o.classList.remove('on');
}
function cxPaintHead() {
  const all = cxCandles(); if (!all.length) return;
  const ch = CX.tf === '24H' ? chartChange(candles()) : usdCh(all[0], all[all.length - 1]);
  cxEl.querySelector('.cx-px').textContent = '$' + (S.price ? S.price.toPrecision(5) : '…');
  const c = cxEl.querySelector('.cx-ch'); const vb = CX.tf === '24H' && ch != null ? bnbChange(candles()) : null;
  c.textContent = ch == null ? '' : `${ch >= 0 ? '▲ +' : '▼ '}${ch.toFixed(2)}% ${CX.tf}`;
  // vs BNB in grey, as in the timeline: only BOBAI's own change is green or red (operator, 2026-10-09)
  if (vb) { /* always, also when BNB barely moved (operator 2026-10-11: "vs BNB is gone") */ const g = document.createElement('span'); g.style.color = 'rgba(160,162,192,.75)'; g.textContent = `  ${vb.vb >= 0 ? '+' : ''}${vb.vb.toFixed(2)}% vs BNB`; c.append(g); } c.style.color = (ch ?? 0) >= 0 ? BUYC : SELLC;
  cxEl.querySelector('.cx-s').innerHTML = cxStats(all);
  const w = chartWords(), runs = S.burns.filter(e => Date.parse(e.time) >= Date.now() - 86400e3).length;
  cxEl.querySelector('.cx-say').textContent = w ? `BOBAI: ${w.s} in 24 hours, ${nf(w.n)} trades, ${runs ? `and I burned ${runs} time${runs === 1 ? '' : 's'}` : 'and no burn run in these 24 hours (the next one fires when the tax reaches its threshold)'}. Every mark is on BscScan.` : '';
}
async function cxLiq() {
  try { const [rH] = await rpc([call(P, '0x0902f1ac')]); const r0 = BigInt('0x' + rH.slice(2, 66)), r1 = BigInt('0x' + rH.slice(66, 130)); CX.liqUsd = Number(S.token0IsBobai ? r1 : r0) / 1e18 * 2 * S.bnbP; } catch {}
}
function openCx(on) {
  const was = CX.on; CX.on = on; cxEl.classList.toggle('on', on); win.classList.toggle('cx-on', on);
  // the Brain page makes the chart a step in the history, so a phone's back gesture closes it
  if (was !== on) dispatchEvent(new CustomEvent('bt:chart', { detail: on }));
  if (!on) { CX.hover = -1; return; }
  setFocus(null); pinnedK = null; cxPaintHead(); cxLiq().then(cxPaintHead);
  if (!QUEUE.length && performance.now() >= sceneUntil) { setPose(poseOr('think'), 5); const w = chartWords(); if (w) speak(`My chart. ${w.s} in 24 hours. Every mark on it is me, working.`, 5200); }
}
cxOpen.onclick = e => { e.stopPropagation(); openCx(true); };
// the Brain page's card 05 (THE CHART) opens this same view
window.__bobaiChart = (on = true) => openCx(on);
cxEl.querySelector('.cx-x').onclick = e => { e.stopPropagation(); openCx(false); if (mview === 'chart') setView('brain'); };
cxEl.addEventListener('click', e => e.stopPropagation());
cxEl.querySelectorAll('.cx-tf button').forEach(b => b.onclick = () => { CX.tf = b.dataset.tf; cxEl.querySelectorAll('.cx-tf button').forEach(x => x.classList.toggle('on', x === b)); CX.hover = -1; cxPaintHead(); });
const cxAt = e => { const r = cxCv.getBoundingClientRect(), n = cxCandles().length, x = e.clientX - r.left; return x < 8 || x > r.width - 74 ? -1 : clamp(Math.floor((x - 8) / ((r.width - 82) / n)), 0, n - 1); };
cxCv.addEventListener('pointermove', e => { CX.hover = cxAt(e); });
cxCv.addEventListener('pointerdown', e => { CX.hover = cxAt(e); });
cxCv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') CX.hover = -1; });
addEventListener('keydown', e => { if (e.key === 'Escape' && CX.on) { e.stopImmediatePropagation(); openCx(false); if (mview === 'chart') setView('brain'); } }, true);
setInterval(() => { if (CX.on) cxPaintHead(); }, 5000);

// ---------- C9: follow one trade — its 3%, BOBAI by BOBAI, to where it ends up ----------
// The path, as the chain records it (read 2026-09-25): a trade's 3% arrives as BOBAI in the token contract
// (a Transfer to the contract, in the trade's own transaction); the contract later swaps the whole pile to
// BNB (the TAXSWAP event) and the buyback bot splits that BNB by the split in force. So a trade's share of
// a run is its tax over the BOBAI that swap sold — exact, with every step's transaction to check.
let FOLLOW = null;
// any trade by its hash, straight from its receipt: receipts stay readable long after the logs window
async function tradeFromTx(hash) {
  const [rc] = await rpc([['eth_getTransactionReceipt', [hash]]]); if (!rc) return null;
  const sws = (rc.logs || []).filter(l => l.address.toLowerCase() === P && l.topics[0] === SWAP); if (!sws.length) return null;
  const [blk] = await rpc([['eth_getBlockByNumber', [rc.blockNumber, false]]]);
  const t = parseInt(blk.timestamp, 16) * 1000;
  const tx = (rc.logs || []).find(l => l.address.toLowerCase() === BOBAI && l.topics[0] === TAXSWAP); if (tx) takeTaxSwaps([tx]);
  const all = foldBuys(sws.map(l => swapOf(l, t))), mine = all.filter(x => !x.taxSwap);
  return (mine.length ? mine : all).sort((a, b) => b.usd - a.usd)[0];
}
const TXHASH = /0x[0-9a-fA-F]{64}/;
const ALERT_USD = 100; // worker-tg-bot: `if (usdValue < 100) continue;`
const isAlert = x => x.kind === 'trade' && (x.ours || (x.buy && x.usd >= ALERT_USD));
// A trade below the alert line, or a sell: a light from TRADES into the brain, green for a buy, red for a sell, its size
// the trade's — no board, no float, no slow-down, in live and in the replay alike (operator, 2026-10-01: "many trades in
// a row would be chaos, or the replay would take forever")
window.__btDots = 0; // for checks from outside (read-only): how many trade dots flew
function tradeDot(x) { window.__btDots++; const [dc, dk] = dotOf(x.buy), c3 = new THREE.Color(dc); comet(A.src, A.core, dc, 1.5, () => fire(A.core, c3), clamp(0.5 + Math.sqrt(x.usd || 0) / 12, 0.55, 1.3) * dk); }
async function followTrade(x) {
  if (!x || x.kind !== 'trade') return say(['pick a trade: tap a ▲ or ▼ on the timeline, type ', ['follow'], ' for the latest, or paste its tx hash.']);
  if (x.taxSwap) return say(['that one is BOBAI at work, not a trader: the token contract swapped ', [bobaiAmt(x.bobai)], ' of collected tax to ', [bnbF(x.bnb)], '. Follow a buy or a sell to see where its 3% goes.'], [['tx', x.tx]]);
  const ph = livePhase(); if (!ph) return say(['the split in force is not known right now — try again in a moment.']);
  setFocus(null); pinnedK = null;
  const col = x.buy ? BUYC : SELLC, kind = x.buy ? 'BUY' : 'SELL';
  // 1) the tax, exactly: the BOBAI this transaction sent to the token contract
  let tax = null;
  try {
    const [rc] = await rpc([['eth_getTransactionReceipt', [x.tx]]]);
    const toContract = '0x' + BOBAI.slice(2).padStart(64, '0');
    tax = (rc?.logs || []).filter(l => l.address.toLowerCase() === BOBAI && l.topics[0] === TRANSFER && l.topics[2]?.toLowerCase() === toContract && l.topics[1]?.toLowerCase() !== toContract)
      .reduce((a, l) => a + Number(BigInt(l.data)) / 1e18, 0) || null;
  } catch {}
  const exact = tax != null; if (!exact) tax = x.bobai * (x.buy ? 0.03 : 3 / 97);
  const taxUsd = x.usd * 0.03;
  // 2) where it is now: the first tax swap after it (the trade's own transaction swaps what was there before)
  const sw = events.filter(e => e.taxSwap && e.t >= x.t && e.tx !== x.tx).sort((a, b) => a.t - b.t)[0];
  // Tax swaps are known from the last hour of logs on; for an older trade, "no swap seen" does not mean
  // "still queued" — its tax went into the next run after it, whose share we cannot measure, so dollars.
  const seen = x.t >= (S.histFrom || 0), later = !sw && !seen ? S.burns.find(e => Date.parse(e.time) > x.t) : null;
  const run = sw ? S.burns.find(e => { const t = Date.parse(e.time); return t >= sw.t - 5 * 60e3 && t <= sw.t + 20 * 60e3; }) : later;
  const liq = run && S.liq.find(l => Math.abs(Date.parse(l.time) - Date.parse(run.time)) < 20 * 60e3);
  const share = sw ? tax / sw.bobai : null, myBnb = sw ? share * sw.bnb : null;
  // 3) the six slices of the split in force, in the trade's own dollars (and BNB, once swapped)
  const n = v => parseFloat(v) || 0;
  const SL = [['burnA', 'BOBAI burned', n(ph.bobaiPct), run?.bobaiBurnTx], ['burnB', '$BOB burned', n(ph.bobPct), run?.bobBurnTx], ['liq', 'liquidity, LP burned', n(ph.liqPct), liq?.addLiqTx],
    ['defi', 'the DeFi agent', n(ph.lpPct), run?.lpAgentTx], ['giggle', 'the Giggle pot', n(ph.gigglePct), run?.giggleTx], ['creator', 'the creator share', n(ph.creatorPct), run?.creatorTx]].filter(s => s[2] > 0);
  const tot = SL.reduce((a, s) => a + s[2], 0) || 3;
  const amt = s => myBnb != null ? bnbF(myBnb * s[2] / tot) : '$' + nf(x.usd * s[2] / 100, x.usd * s[2] / 100 < 1 ? 4 : 2);
  // the story, step by step, on the scene and in the log
  cine('FOLLOWING A $' + nf(x.usd, x.usd < 10 ? 2 : 0) + ' ' + kind, '3% = ' + cmp(tax) + ' BOBAI → THE BRAIN', col, x.t, false);
  logLine('FOLLOW', col, [`a $${nf(x.usd, 2)} ${x.buy ? 'buy' : 'sell'} paid `, [nf(tax, 2) + ' BOBAI'], ` of tax (≈$${nf(taxUsd, 2)})` + (exact ? ', read from its transaction' : ', 3% of the swap')], [['trade', x.tx]], x.t).classList.add('wrap');
  setPose('idle', 1.4);
  comet(A.src, A.core, col, 1.3, () => {
    fire(A.core, new THREE.Color('#F0B90B')); floatAt(A.core, '+' + cmp(tax) + ' BOBAI', '#F0B90B');
    if (!sw && !later) {
      logLine('FOLLOW', '#F0B90B', ['it waits in the token contract with ', [bobaiAmt(S.queued)], ' of tax from other trades, until the contract swaps the pile to BNB. Then the buyback bot splits it: ' + SL.map(s => s[1] + ' ' + amt(s)).join(' · ')]).classList.add('wrap');
      setTimeout(() => floatAt(A.core, 'waiting in the queue', '#F0B90B'), 700);
      return;
    }
    const at = t => new Date(t).toISOString().slice(11, 16) + ' UTC';
    if (sw) logLine('FOLLOW', '#F0B90B', ['the contract swapped it with the rest of its pile: ', [nf(share * 100, share < 0.01 ? 3 : 1) + '%'], ' of ' + cmp(sw.bobai) + ' BOBAI → ', [bnbF(myBnb)], ' of ', bnbF(sw.bnb)], [['swap', sw.tx]]).classList.add('wrap');
    else logLine('FOLLOW', '#F0B90B', ['the contract swapped it to BNB with the rest of its pile, and the bot split it in the run of ', [at(Date.parse(later.time))], ' — here in the trade’s own dollars:']).classList.add('wrap');
    SL.forEach((s, i) => setTimeout(() => {
      const d = D[s[0]]; if (!d || d.pct === 0) return;
      comet(A.core, d.pos, d.c, 1.1, () => { hitDest(s[0]); floatAt(d.pos, amt(s), d.c); });
      logLine('FOLLOW', d.c, [s[1] + ': ', [amt(s)]], run && s[3] ? [['tx', s[3]]] : []);
    }, 900 + i * 650));
    if (!run) setTimeout(() => logLine('FOLLOW', '#F0B90B', ['the buyback bot has not split that BNB yet — it runs every 10 minutes.']), 900);
  });
  // the same path, pinned in the side panel
  FOLLOW = { t: `Following a $${nf(x.usd, 2)} ${x.buy ? 'buy' : 'sell'}`, c: col,
    rows: [['Trade', `$${nf(x.usd, 2)} · ${new Date(x.t).toISOString().slice(11, 16)} UTC`], ['Its 3% tax', `${nf(tax, 2)} BOBAI · ≈$${nf(taxUsd, 2)}`],
      ['Now', sw ? (run ? 'swapped and split' : 'swapped, split next') : later ? 'split in the run of ' + new Date(Date.parse(later.time)).toISOString().slice(11, 16) + ' UTC' : 'waiting in the queue'], ...(sw ? [['Its part of the swap', `${nf(share * 100, share < 0.01 ? 3 : 1)}% → ${bnbF(myBnb)}`]] : []),
      ...SL.map(s => [s[1], amt(s)])],
    note: sw ? 'Every slice is this trade’s share of what the bot actually moved. Each has its transaction.' : later ? 'Older than the hour of chain I can read swap by swap, so the slices are its share of the split in dollars; the transactions are that run’s.' : 'The slices are this trade’s share of the split in force; they happen once the contract swaps its tax.',
    links: [['trade tx', TX + x.tx], ...(sw ? [['tax swap tx', TX + sw.tx]] : []), ...(run ? [['BOBAI burn tx', TX + run.bobaiBurnTx]] : [])] };
  pinnedK = 'follow'; setFocus('follow');
}

// ---------- worker heartbeats: every flare is a real change in a public endpoint ----------
const HB = {};
// His agent lines, from the split above. Five ways each to say it (variety rule),
// and none of them may call a crawler an agent.
function agentLines() {
  const use = HB.agent || 0, menu = HB.agentMenu || 0, n = nf(use), m = nf(menu);
  if (!use) return [
    `No agent has used one of my tools yet today. Registries and agents have read my menu ${m} times.`,
    `Quiet on the agent side: ${m} menu checks today, no tool used yet.`,
    `Registries keep reading my tool list — ${m} times today. Nobody has used a tool yet.`,
    `Registries and agents looked at what I can do ${m} times today. Still waiting for the first to use it.`,
    `My read tools are free and listed everywhere. Today: ${m} looks, no calls yet.`,
  ];
  return [
    `Other agents used my tools ${n} time${use === 1 ? '' : 's'} today, and registries read my menu ${m} times.`,
    `${n} real tool call${use === 1 ? '' : 's'} from agents and apps today. I answer every one.`,
    `Agents at work with my tools: ${n} call${use === 1 ? '' : 's'} so far today.`,
    `Machines using me: ${n} tool call${use === 1 ? '' : 's'} today, ${m} menu checks.`,
    `My agent server: ${n} tool call${use === 1 ? '' : 's'} by other agents today — crawlers not counted.`,
  ];
}
let HBN = 0;
async function heartbeats(first) {
  // two small reads; the agent record and the NFT state come from logs(), which already fetched them
  // the bots' heartbeats every 15 s; the day's request counts once a minute (2026-10-06: /stats was 9 KB every 15 s for a
  // figure he says now and then, and /stats/detail is refreshed at the edge only every two minutes anyway)
  const counts = first || HBN++ % 4 === 0;
  const [h, st, det] = await Promise.allSettled([getJSON('https://logs.brainonbnb.com/health'), counts ? getJSON(AG + '/stats') : null, counts ? getJSON(AG + '/stats/detail') : null])
    .then(r => r.map(x => x.status === 'fulfilled' ? x.value : null));
  const lp = S.lp, nft = S.nft;
  const seen = (k, v, t, text, n) => {
    if (v == null) return;
    if (first || HB[k] === undefined) { HB[k] = v; if (t) W[k].last = t; return; }
    if (v !== HB[k]) { HB[k] = v; beat(k, text, n); if (t) W[k].last = t; }
  };
  if (h) { seen('buyback', h.buyback, Date.parse(h.buyback), 'ticked: checked 1ce, splits once the token has swapped its tax'); seen('dev', h.devBuyback, Date.parse(h.devBuyback), 'ticked'); }
  if (lp) { const at = lp.last_check?.at || lp.last?.at; seen('lp', at, Date.parse(at), 'checked its position: ' + (lp.last_check?.acted ? 'acted' : 'nothing to do')); }
  if (nft) seen('nft', nft.latestBlock, null, null);
  if (nft && HB.nft !== undefined && !W.nft.last) W.nft.last = Date.now();
  // WHAT IS REAL (2026-10-04, operator: "BOBAI says 2-3k requests from other
  // agents — if true we should earn on it"). It was not: /stats counts every
  // request, and on 4.10. 9,191 of them were crawlers asking for paths we do
  // not serve. /stats/detail names each one, so three numbers are kept apart:
  // tool USE by other agents and apps (MCP tool calls, our REST API, paid
  // answers), MENU CHECKS (registries and agents reading the tool list), and
  // everything incl. crawlers. BOBAI only ever calls the first "agents using me".
  if (st) {
    const day = st.asked?.by_day?.[new Date().toISOString().slice(0, 10)] || {}; S.kinds = day; const tot = Object.values(day).reduce((a, v) => a + (+v || 0), 0);
    HB.agentAll = tot;
  }
  if (det?.names && det.day === new Date().toISOString().slice(0, 10)) {
    let use = 0, menu = 0;
    for (const [k, v] of Object.entries(det.names)) {
      if (/^rest:ext:(total|circulating)-supply$/.test(k)) continue; // listing sites polling the supply on a timer are no agents using him (2026-10-06)
      if (/^(mcp|paidmcp):(tools_)?call:|^rest:ext:|^sell:answer:[a-z_]+:paid|^sell:watch:paid/.test(k)) use += +v || 0;
      else if (/^mcp:(initialize|tools_list|prompts_list|resources_list)$|^paidmcp:tools_list$/.test(k)) menu += +v || 0;
    }
    HB.agentMenu = menu;
    // a new UTC day starts the count again (2026-10-05: a tab open across midnight kept yesterday's total as "today")
    const newDay = HB.agentDay && HB.agentDay !== det.day; HB.agentDay = det.day; if (newDay) HB.agent = use;
    const prev = HB.agent;
    if (first || prev === undefined) { HB.agent = use; W.agent.last = Date.now(); logLine('BOBAI', W.agent.c, ['agent server today: ', [nf(use)], ` tool call${use === 1 ? '' : 's'} by other agents and apps · `, [nf(menu)], ' menu checks by registries · ', [nf(HB.agentAll || 0)], ' requests in all, crawlers included']); }
    else if (use > prev) { HB.agent = use; beat('agent', `${use - prev > 1 ? (use - prev) + ' tool calls by agents' : 'one tool call by an agent'}`, use - prev); }
  }
}

// ================= timeline + replay =================
const tl = $('tlc'), tx = tl.getContext('2d'), tip = $('tip');
// [span, replay length, labelled step, faint step]
const WINS = { '1H': [3600e3, 16000, 600e3, 300e3], '6H': [6 * 3600e3, 26000, 3600e3, 1800e3], '24H': [86400e3, 40000, 3 * 3600e3, 3600e3], '7D': [7 * 86400e3, 48000, 86400e3, 6 * 3600e3] };
let winKey = '24H', WIN = WINS[winKey][0], REPLAY = WINS[winKey][1];
function setWin(k) {
  winKey = k; [WIN, REPLAY] = WINS[k];
  document.querySelectorAll('#bt .tlw button').forEach(b => b.classList.toggle('on', b.dataset.w === k));
  rpLabel();
  from = Date.now() - WIN;
  if (mode === 'replay') startReplay();
}
document.querySelectorAll('#bt .tlw button').forEach(b => b.onclick = () => setWin(b.dataset.w));
let tlMouse = -1;
let liveSince = Date.now(), events = [], mode = 'intro', from = 0, cursor = 0, rStart = 0, playhead = 0, nextAt = 0, hover = null;
const evColor = x => x.kind === 'run' ? D.burnA.c : x.kind === 'liq' ? D.liq.c : x.kind === 'defi' ? D.defi.c : x.kind === 'dev' ? D.creator.c : x.kind === 'eco' ? ECO_C : x.kind === 'trade' ? (x.ours ? '#F0B90B' : x.buy ? BUYC : SELLC) : '#a78bfa';
// lanes = wallets: 1ce (splits + liquidity), d38 (creator payouts), bFAA (DeFi agent), the NFT drops, the pool's swaps
const LANES = ['1ce', 'd38', 'DEFI', 'NFT', 'SWAPS'];
const lane = x => x.kind === 'liq' && x.l?.dev ? 1 : ({ run: 0, liq: 0, dev: 1, defi: 2, nft: 3, trade: 4 })[x.kind]; // a dev add is d38's
const laneY = i => 9 + i * 10;
const TL0 = 10; // no lane names any more: the chart starts at the edge
window.__btTlX = t => { const r = tl.getBoundingClientRect(); return [r.left + TL0 + (t - from) / WIN * (r.width - 14 - TL0), r.top + r.height / 2]; }; // a time's spot on the timeline, for checks (tlclick.mjs)
const tlX = (t, w) => TL0 + (t - from) / WIN * (w - TL0 - 14);
// shapes say what it is before colour does: ▲ buy, ▼ sell, ◆ burn, ● liquidity/agent, ■ payout, ★ NFT
function mark(kind, x, y, r) {
  tx.beginPath();
  if (kind === 'up') { tx.moveTo(x, y - r); tx.lineTo(x + r, y + r * 0.8); tx.lineTo(x - r, y + r * 0.8); }
  else if (kind === 'down') { tx.moveTo(x, y + r); tx.lineTo(x + r, y - r * 0.8); tx.lineTo(x - r, y - r * 0.8); }
  else if (kind === 'diamond') { tx.moveTo(x, y - r * 1.25); tx.lineTo(x + r, y); tx.lineTo(x, y + r * 1.25); tx.lineTo(x - r, y); }
  else if (kind === 'square') { tx.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6); }
  else if (kind === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r * 1.2; tx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } }
  else tx.arc(x, y, r, 0, 7);
  tx.closePath();
}
const shapeOf = x => x.kind === 'trade' ? (x.ours ? 'diamond' : x.buy ? 'up' : 'down') : x.kind === 'run' ? 'diamond' : x.kind === 'dev' ? 'square' : x.kind === 'nft' ? 'star' : 'circle';
// a label is formatted once and kept: toLocale*String on every drawn frame was a fifth of a phone's script time (2026-10-06)
const TL_LAB = new Map();
function tlLabel(d) {
  const k = winKey + d; let v = TL_LAB.get(k); if (v) return v;
  const dt = new Date(d);
  v = winKey === '7D' ? dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).toUpperCase() : dt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (TL_LAB.size > 400) TL_LAB.clear(); TL_LAB.set(k, v); return v;
}
// THE TIMELINE IS THE CHART (2026-09-26, operator: "the timeline like the chart you get when you tap it — the
// buys, sells, burns, liquidity, DeFi and NFT drops right on the candles; saves room and looks better"). Candles
// of the pool for the window, BOBAI's work as marks sitting on the candle it happened in, volume along the floor,
// the playhead running through it in a replay. 1H is one-minute candles from the swaps this page read; 6H and 24H
// the ledger's ten minutes; 7D the ledger's hours. A mark keeps its shape (▲ buy, ▼ sell, ◆ burn, ● liquidity and
// DeFi, ★ NFT, ■ payout) and its colour, and is played or not played exactly as before.
const TL_STEP = { '1H': 60e3, '6H': 600e3, '24H': 600e3, '7D': 3600e3 };
function tlCandles(t0, t1) {
  const step = TL_STEP[winKey];
  if (step === 60e3) {
    const sw = S.hist.filter(x => x.bnb > 0 && x.bobai > 0 && x.t >= t0 && x.t < t1).sort((a, b) => a.t - b.t);
    const before = [...CH.rows].reverse().find(r => r.t <= t0);
    let prev = before ? before.c : sw.length ? sw[0].bnb / sw[0].bobai : pxBnb(); if (!prev) return [];
    const out = [];
    for (let t = Math.floor(t0 / step) * step + step, i = 0; t <= t1 + step; t += step) {
      const c = { t, o: prev, c: prev, h: prev, l: prev, v: 0, n: 0, b: 0, s: 0, u: bnbAt(t), ou: bnbAt(t - step) };
      for (; i < sw.length && sw[i].t < t; i++) { const p = sw[i].bnb / sw[i].bobai; c.c = p; c.h = Math.max(c.h, p); c.l = Math.min(c.l, p); c.v += sw[i].bnb; c.n++; if (!sw[i].ours) c[sw[i].buy ? 'b' : 's']++; }
      if (mode === 'live' && t > Date.now() && pxBnb()) { c.c = pxBnb(); c.h = Math.max(c.h, c.c); c.l = Math.min(c.l, c.c); c.live = true; }
      out.push(c); prev = c.c;
    }
    return out;
  }
  const all = candles().filter(c => c.t > t0 && c.t <= t1 + CH.min * 60e3);
  if (step === 600e3) return all;
  const out = [];
  for (const c of all) {                             // hours from the ten-minute candles
    const t = Math.ceil(c.t / step) * step, last = out[out.length - 1];
    if (last && last.t === t) { last.c = c.c; last.h = Math.max(last.h, c.h); last.l = Math.min(last.l, c.l); last.v += c.v; last.n += c.n; last.b += c.b || 0; last.s += c.s || 0; last.live = c.live; last.u = c.u; if (c.x) last.x = [...(last.x || []), ...c.x]; }
    else out.push({ ...c, t });
  }
  return out;
}
let tlHits = [], tlCandleHits = []; // the candles as drawn (x, the candle, its span): the mouse finds them (2026-09-30)
function drawTl(now) {
  const r = tl.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2); if (!r.width) return;
  // rounded on both sides: a fractional width (125% scaling) never equalled the truncated one and the canvas was made anew on every draw (2026-10-05)
  if (tl.width !== Math.round(r.width * dpr) || tl.height !== Math.round(r.height * dpr)) { tl.width = Math.round(r.width * dpr); tl.height = Math.round(r.height * dpr); }
  tx.setTransform(dpr, 0, 0, dpr, 0, 0); tx.clearRect(0, 0, r.width, r.height);
  if (mode === 'live') from = Date.now() - WIN; // the window walks with the clock
  const w = r.width, h = r.height, ph = mode === 'replay' ? playhead : Date.now(), x1 = w - 14, base = h - 15;
  const mono = 'ui-monospace,Consolas,monospace', [, , major, minor] = WINS[winKey], step = TL_STEP[winKey];
  // the price scale: the window's own range, with a floor so a flat day stays a line and not a seismograph
  const cs = tlCandles(from, from + WIN), top = 20, volH = 10, pBot = base - volH - 3;
  let lo = Infinity, hi = 0, vmax = 0; for (const c of cs) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); vmax = Math.max(vmax, c.v); }
  const mid = (hi + lo) / 2 || 1, sp = Math.max(hi - lo, mid * 0.008); lo = mid - sp * 0.56; hi = mid + sp * 0.56;
  const Y = p => top + (1 - (p - lo) / (hi - lo)) * (pBot - top);
  const cw = (x1 - TL0) / (WIN / step), bw = Math.max(1.2, Math.min(9, cw * 0.62));
  // grid: faint steps, labelled steps
  tx.font = '600 8.5px ' + mono; tx.textAlign = 'center';
  const align = s => Math.ceil(from / s) * s + (winKey === '7D' ? new Date().getTimezoneOffset() * 60e3 : 0);
  for (let d = align(minor); d < from + WIN; d += minor) { tx.fillStyle = 'rgba(198,143,118,.05)'; tx.fillRect(tlX(d, w), 3, 1, base - 3); }
  let lastLab = -1e9;
  for (let d = align(major); d < from + WIN; d += major) {
    const X = tlX(d, w); if (X < TL0 + 12 || X > x1 - 30) continue;
    if (X - lastLab < 46) continue;
    lastLab = X; tx.fillStyle = 'rgba(198,143,118,.12)'; tx.fillRect(X, 3, 1, base - 3);
    tx.fillStyle = 'rgba(160,162,192,.6)'; tx.fillText(tlLabel(d), X, h - 3);
  }
  // what has played (a replay) is lit, the rest waits in the dark
  tx.fillStyle = 'rgba(240,185,11,.035)'; tx.fillRect(TL0, 2, Math.max(0, tlX(ph, w) - TL0), base - 2);
  // volume and candles
  tlCandleHits = [];
  for (const c of cs) {
    const X = tlX(c.t - step / 2, w); if (X < TL0 - 4 || X > x1 + 4) continue;
    tlCandleHits.push({ x: X, c, step, half: Math.max(3, cw / 2) });
    const played = c.t - step <= ph, up = c.c >= c.o, flat = Math.abs(c.c - c.o) < c.o * 2e-5 && !c.n;
    const col = flat ? 'rgba(160,162,192,.5)' : up ? BUYC : SELLC;
    tx.globalAlpha = played ? 1 : 0.18;
    if (c.v && vmax) { const vh = Math.max(1, Math.sqrt(c.v / vmax) * volH); tx.fillStyle = up ? 'rgba(53,224,122,.35)' : 'rgba(255,77,109,.35)'; tx.fillRect(X - bw / 2, base - vh, bw, vh); }
    tx.strokeStyle = col; tx.lineWidth = 1; tx.beginPath(); tx.moveTo(Math.round(X) + 0.5, Y(c.h)); tx.lineTo(Math.round(X) + 0.5, Y(c.l)); tx.stroke();
    const yo = Y(Math.max(c.o, c.c)), hh = Math.max(1.2, Y(Math.min(c.o, c.c)) - yo);
    if (!flat && played && c.live) { tx.shadowColor = col; tx.shadowBlur = 10; } // only the live candle glows: a blur per candle per frame was the cost
    tx.fillStyle = col; tx.fillRect(X - bw / 2, yo, bw, hh); tx.shadowBlur = 0;
    // every buy and sell of the candle, small, under it: green ▲ for buys, red ▼ for sells (the ledger counts them)
    const yb = Y(c.l) + 5, tri = Math.max(1.6, Math.min(2.8, bw * 0.45));
    if (c.b) { mark('up', X, yb, tri); tx.fillStyle = BUYC; tx.fill(); }
    if (c.s) { mark('down', X, yb + (c.b ? 6 : 0), tri); tx.fillStyle = SELLC; tx.fill(); }
  }
  tx.globalAlpha = 1;
  // the price now, as a thin line with its tag at the right edge
  if (cs.length && mode === 'live') {
    const lc = cs[cs.length - 1], ly = Y(lc.c), upc = lc.c >= cs[0].o;
    tx.setLineDash([2, 4]); tx.strokeStyle = upc ? 'rgba(53,224,122,.4)' : 'rgba(255,77,109,.4)'; tx.beginPath(); tx.moveTo(TL0, ly + 0.5); tx.lineTo(x1, ly + 0.5); tx.stroke(); tx.setLineDash([]);
  }
  // BOBAI's work on the candles: each mark sits just above the candle it happened in; several in one candle stack up
  tlHits = [];
  const stack = new Map();
  for (const x of events) {
    if (x.t < from || x.t > from + WIN + 60e3) continue;
    const X = tlX(x.t, w), k = Math.round(X / Math.max(6, bw + 2)), n = stack.get(k) || 0; stack.set(k, n + 1);
    const c = cs.find(q => q.t >= x.t) || cs[cs.length - 1], yTop = c ? Y(c.h) : pBot;
    const Ym = Math.max(7, yTop - 7 - n * 9);
    const lit = x.lit ? Math.max(0, 1 - (now - x.lit) / 1600) : 0, col = evColor(x), played = x.t <= ph;
    const rad = (x.kind === 'trade' ? clamp(2 + Math.sqrt(x.usd) * 0.22, 2.4, 4.6) : x.kind === 'run' ? 4 : 3.2) + lit * 2.5 + (hover === x ? 1.5 : 0);
    tx.globalAlpha = played ? 1 : 0.22;
    if (played) { tx.shadowColor = col; tx.shadowBlur = 6 + lit * 14; }
    mark(shapeOf(x), X, Ym, rad); tx.fillStyle = col; tx.fill();
    if (x.ours || x.kind === 'run') { tx.shadowBlur = 0; tx.strokeStyle = 'rgba(255,255,255,.7)'; tx.lineWidth = 1; tx.stroke(); }
    tx.shadowBlur = 0; tx.globalAlpha = 1;
    tlHits.push({ x: X, y: Ym, e: x });
  }
  // each swap of the live candle flashes, as on the big chart
  if (mode === 'live' && cs.length) for (const f of CH.flashes) {
    const k = (now - f.at) / 2600; if (k < 0 || k > 1) continue;
    tx.globalAlpha = 1 - k; tx.strokeStyle = f.c; tx.lineWidth = 1.5; tx.beginPath(); tx.arc(tlX(Date.now(), w) - 4, Y(f.p), 3 + k * 12, 0, 7); tx.stroke(); tx.globalAlpha = 1;
  }
  // the window's price and change, small, top left
  if (cs.length) {
    // ONE 24H FIGURE (2026-10-03: the mood chip said -0.2 %, the timeline +0.50 % 24H — the timeline measured from its own
    // first candle): live, the 24H head reads chartChange like the chip and the big chart; a replay keeps its window's own
    const cc = mode === 'live' && winKey === '24H' ? chartChange(candles()) : null;
    const ch = cc ?? usdCh(cs[0], cs[cs.length - 1]) ?? 0, upc = ch >= 0;
    window.__btTlCh = mode === 'live' ? [winKey, ch] : null; // same24h.mjs: the figure the timeline head shows
    tx.textAlign = 'left'; tx.font = '700 9px ' + mono; tx.fillStyle = 'rgba(160,162,192,.75)'; tx.fillText('$BOBAI', TL0 + 2, 11);
    tx.fillStyle = '#f3efe6'; const pt = '$' + (cs[cs.length - 1].c * S.bnbP).toPrecision(4); tx.fillText(pt, TL0 + 44, 11);
    const cht = (upc ? '▲ +' : '▼ ') + ch.toFixed(2) + '% ' + winKey, chx = TL0 + 50 + tx.measureText(pt).width;
    tx.fillStyle = upc ? BUYC : SELLC; tx.fillText(cht, chx, 11); let left = chx + tx.measureText(cht).width + 14;
    // against BNB beside it, when the two differ (2026-10-09): the USD figure carries BNB's own day
    const vbn = cc != null ? bnbChange(candles()) : null;
    if (vbn) { const vt = `${vbn.vb >= 0 ? '+' : ''}${vbn.vb.toFixed(2)}% vs BNB`; tx.fillStyle = 'rgba(160,162,192,.75)'; tx.fillText(vt, left - 6, 11); left += tx.measureText(vt).width + 8; }
    // the key to the marks, on a wide screen (a phone has the CHART tab with its own); from 520 px (3.10.: at 1440 the
    // timeline is 739 px and had no key at 760) — what does not fit beside the price leaves, BUY / SELL / BURN stay
    if (w > 520) {
      tx.textAlign = 'right'; tx.font = '700 8px ' + mono; let kx = x1 - 24; // clear of the gold now-line and its ring
      const keys = [['●', ECO_C, 'ECOSYSTEM', 2], ['★', '#a78bfa', 'NFT', 3], ['■', D.creator.c, 'PAYOUT', 1], ['●', D.defi.c, 'DEFI', 4], ['●', D.liq.c, 'LIQUIDITY', 5], ['◆', '#F0B90B', 'BOBAI SWAP', 2], ['◆', D.burnA.c, 'BURN', 9], ['▼', SELLC, 'SELL', 9], ['▲', BUYC, 'BUY', 9]];
      const kw = k => tx.measureText(k[2]).width + 3 + tx.measureText(k[0]).width + 10;
      while (keys.reduce((a, k) => a + kw(k), 0) > kx - left) { const lo = keys.reduce((m, k) => k[3] < m[3] ? k : m); if (lo[3] >= 9) break; keys.splice(keys.indexOf(lo), 1); }
      window.__btTlKey = keys.map(k => [k[0], k[1], k[2]]); // marks.mjs: the key the timeline drew
      for (const [g, c, lab] of keys) {
        tx.fillStyle = 'rgba(160,162,192,.7)'; tx.fillText(lab, kx, 11); kx -= tx.measureText(lab).width + 3;
        tx.fillStyle = c; tx.fillText(g, kx, 11); kx -= tx.measureText(g).width + 10;
      }
      tx.textAlign = 'left';
    }
  }
  // crosshair: where the pointer is, and when that was
  if (tlMouse > TL0 && tlMouse < x1) {
    tx.setLineDash([2, 3]); tx.strokeStyle = 'rgba(236,234,245,.35)'; tx.beginPath(); tx.moveTo(tlMouse + 0.5, 2); tx.lineTo(tlMouse + 0.5, base); tx.stroke(); tx.setLineDash([]);
    const tm = from + (tlMouse - TL0) / (x1 - TL0) * WIN, lab = new Date(tm).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
    tx.font = '700 8.5px ' + mono; const tw = tx.measureText(lab).width + 10, lx = clamp(tlMouse - tw / 2, TL0, x1 - tw);
    tx.fillStyle = 'rgba(20,16,17,.95)'; tx.fillRect(lx, base + 1, tw, 12); tx.fillStyle = '#eceaf5'; tx.textAlign = 'left'; tx.fillText(lab, lx + 5, base + 10);
  }
  // playhead; live it is NOW and it breathes
  const px = tlX(ph, w), pulse = 0.5 + 0.5 * Math.sin(now / 400);
  const pg = tx.createLinearGradient(px - 44, 0, px, 0); pg.addColorStop(0, 'rgba(240,185,11,0)'); pg.addColorStop(1, 'rgba(240,185,11,.16)');
  tx.fillStyle = pg; tx.fillRect(px - 44, 2, 44, base - 2);
  tx.fillStyle = '#F0B90B'; tx.shadowColor = '#F0B90B'; tx.shadowBlur = 12; tx.fillRect(px - 1, 2, 2, base - 2); tx.shadowBlur = 0;
  if (mode === 'live') {
    tx.strokeStyle = 'rgba(240,185,11,' + (0.8 - pulse * 0.6) + ')'; tx.lineWidth = 1.5; tx.beginPath(); tx.arc(px, 6, 3 + pulse * 5, 0, 7); tx.stroke();
    if (tlMouse < 0) { tx.font = '700 8px ' + mono; tx.fillStyle = '#F0B90B'; tx.textAlign = 'right'; tx.fillText('NOW', px - 6, h - 3); tx.textAlign = 'left'; }
  }
}
function near(e) {
  const r = tl.getBoundingClientRect(), mx2 = e.clientX - r.left, my2 = e.clientY - r.top; let best = null, bd = 12;
  for (const hh of tlHits) { const d = Math.hypot(hh.x - mx2, hh.y - my2); if (d < bd) { bd = d; best = hh.e; } }
  return best;
}
function describe(x) {
  if (x.kind === 'dev') return `the dev wallet paid out ${bnbAmt(x.d.availableBnb, x.t)} of the creator share (${x.d.builder5Bnb && x.d.builder6Bnb ? '80% creator, 20% to 6 builders' /* six paid 1.10.-10.10. and again since 9.11. (#5 back, operator); five in between */ : '82% creator, 18% to 5 builders'})`; // the run's own split: builder #6 from 1.10.
  if (x.kind === 'trade' && x.taxSwap) return `the token contract swapped ${bobaiAmt(x.bobai)} of collected tax to ${bnbAmt(x.bnb, x.t)} for the buyback bot`;
  if (x.kind === 'trade') return x.ours ? `${whoTraded(x)}${x.buy ? 'bought' : 'sold'} ${tradeAmt(x)}` : `${x.buy ? '▲ buy' : '▼ sell'} ${tradeAmt(x)} · $${nf(x.usd * 0.03, 2)} tax to the brain`;
  if (x.kind === 'run') { const fed = [x.e.lpAgentTx && 'the DeFi agent', x.e.giggleTx && 'the Giggle pot'].filter(Boolean);
    return `bot split ${bnbAmt(x.e.totalBnb, x.t)}: burned ${cmp(x.e.bobaiBurned)} BOBAI (${$amt(burnUsd(x.e))})${bobOf(x.e) > 0 ? ' + ' + cmp(bobOf(x.e)) + ' BOB' : ''}${x.l ? ', added liquidity' : ''}${fed.length ? ', fed ' + fed.join(' and ') : ''}`; }
  if (x.kind === 'liq') return x.l.dev ? `dev wallet d38 added ${bnbAmt(x.l.bnb, x.t)} + ${bobaiAmt(x.l.bobai)} to the pool, LP burned` : `added ${bnbAmt(x.l.bnb, x.t)} of liquidity, LP burned`;
  if (x.kind === 'defi') return `DeFi agent ${x.step}`;
  if (x.kind === 'eco') return ecoText(x);
  { const u = nUsd(x.n), r = bnbUsdAt(x.t); return `${$buy(u, x.n)} ${TIERS[x.n.tier] ? TIERS[x.n.tier].toLowerCase() : 'buy'}${r ? ' (' + bnbF(u / r) + ')' : ''} dropped NFT #${x.n.tokenId}`; }
}
// THE CANDLE UNDER THE MOUSE (2026-09-30, operator: "show it when the mouse is over the candle, not only on the green
// arrow above — and the same for sells"): its minutes, its buys and sells, every trade of it this page read (in BOBAI,
// BNB and dollars at that hour's BNB price), and the candle's total only when it holds more than one trade
// THE TRADES OF A CANDLE, THE BIG ONES NEVER LEFT OUT (operator, 2026-10-05: "over the candle all buys and sells are in
// it — please all correct"; a $9.5K sell was not named). The page reads every swap of about the last hour itself; a
// candle older than that takes the trades of $100 and more that the ledger keeps with it (rows' x, from 2026-10-05).
// More than `max`: the largest stay, in the order they happened, and the rest is counted.
function candleTrades(c, t0, t1, max) {
  let tr = S.hist.filter(x => x.t > t0 && x.t <= t1 && !x.taxSwap && x.usd >= 0.01), led = false;
  if (!tr.length && c.x && c.x.length) { led = true; tr = c.x.map(([buy, bnb, bobai, tx, to], i) => ({ buy: !!buy, bnb, bobai, usd: bnb * (c.u || S.bnbP), tx, t: t0 + i, ours: OURS.includes(to || ''), who: to || '' })); }
  const cut = Math.max(0, tr.length - max);
  if (cut) tr = [...tr].sort((a, b) => b.usd - a.usd).slice(0, max);
  return { tr: tr.sort((a, b) => a.t - b.t), cut, led };
}
const tradeRow = x => [x.ours ? '#F0B90B' : x.buy ? BUYC : SELLC, `${x.ours ? whoTraded(x) : ''}${x.buy ? '▲ buy' : '▼ sell'} ${tradeAmt(x)}`];
function candleTip(h) {
  const c = h.c, t0 = c.t - h.step, t1 = c.t, u = c.u || bnbUsdAt(t1), n = (c.b || 0) + (c.s || 0);
  const fmt = t => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const { tr, cut, led } = candleTrades(c, t0, t1, 8);
  const rows = tr.map(tradeRow);
  if (cut) rows.push(['#a0a2c0', `+ ${cut} smaller`]); else if (led && n > tr.length) rows.push(['#a0a2c0', `+ ${n - tr.length} under $100`]);
  const head = !n ? 'no trade' : `${c.b ? c.b + (c.b === 1 ? ' buy' : ' buys') : ''}${c.b && c.s ? ' · ' : ''}${c.s ? c.s + (c.s === 1 ? ' sell' : ' sells') : ''}`;
  // the candle's own figures from the ledger (BNB, its dollars, and its BOBAI at the candle's price): as the total when
  // it holds more than one listed trade, or on their own when its single trades are older than the page's read (~1 h) —
  // then they ARE that trade's figures for a one-trade candle (2026-09-30: an older candle showed "1 buy" and nothing)
  const px = c.o && c.c ? (c.o + c.c) / 2 : c.c, bob = px > 0 ? c.v / px : 0;
  const fig = `${bob > 1 ? '≈ ' + cmp(bob) + ' BOBAI · ' : ''}${bnbR(c.v)}${u ? ' · ' + $amt(c.v * u) : ''}`;
  const tot = c.v > 0 && (n > 1 && tr.length || !tr.length) ? ` · ${fig}${n > 1 ? ' in all' : ''}` : '';
  const chg = usdCh(c, c) ?? 0;
  return { time: `${fmt(t0)} – ${new Date(t1).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, head: head + tot, chg, rows,
    note: '' };
}
window.__btCandleTip = i => { const h = tlCandleHits[i ?? tlCandleHits.length - 1]; return h ? candleTip(h) : null; }; // for checks from outside
tl.addEventListener('mousemove', e => {
  tlMouse = e.clientX - tl.getBoundingClientRect().left;
  hover = near(e);
  if (!hover) {
    // no mark under the mouse: the candle it is over
    let hc = null, bd = 1e9; for (const h of tlCandleHits) { const d = Math.abs(h.x - tlMouse); if (d <= h.half && d < bd) { bd = d; hc = h; } }
    if (!hc) { tip.style.display = 'none'; return; }
    const ct = candleTip(hc), wr = win.getBoundingClientRect();
    tip.style.display = 'block'; tip.style.left = clamp(e.clientX - wr.left, 180, wr.width - 180) + 'px';
    tip.style.setProperty('--c', ct.chg > 0 ? BUYC : ct.chg < 0 ? SELLC : '#a0a2c0');
    tip.innerHTML = ''; const b = document.createElement('b'); b.textContent = ct.time;
    const s = document.createElement('div'); s.textContent = `${ct.head} · ${ct.chg >= 0 ? '+' : ''}${ct.chg.toFixed(2)}%`; tip.append(b, s);
    for (const [col, txt] of ct.rows) { const r = document.createElement('div'); r.style.color = col; r.textContent = txt; tip.append(r); }
    if (ct.note) { const r = document.createElement('div'); r.style.opacity = '.6'; r.textContent = ct.note; tip.append(r); }
    return;
  }
  const wr = win.getBoundingClientRect();
  tip.style.display = 'block'; tip.style.left = clamp(e.clientX - wr.left, 180, wr.width - 180) + 'px'; tip.style.setProperty('--c', evColor(hover));
  tip.innerHTML = ''; const b = document.createElement('b'); b.textContent = new Date(hover.t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const s = document.createElement('div'); s.textContent = describe(hover); tip.append(b, s);
});
tl.addEventListener('mouseleave', () => { hover = null; tlMouse = -1; tip.style.display = 'none'; });
// scrub: press or drag anywhere on the timeline to go to that minute; the time-lapse carries on from
// there. Dragging only moves the playhead (nothing fires); a tap on a mark also plays that moment.
let scrub = null;
const timeAt = x => { const w = tl.getBoundingClientRect().width; return from + clamp((x - TL0) / (w - 14 - TL0), 0, 1) * WIN; };
function seek(t) {
  events.sort((a, b) => a.t - b.t);
  if (mode !== 'replay') { mode = 'replay'; $('live').classList.add('rp'); $('live').lastChild.textContent = 'REPLAY · SCRUBBING'; $('rclk').classList.add('on'); rpLabel(); }
  playhead = clamp(t, from, Date.now()); rLast = 0;
  // THE FRESH ONES TOO (operator, 2026-10-02: "clicking the timeline during live, the animations come — but for the very
  // fresh ones too, from their start"): the replay's burst rule (momentIn) compared a just-played moment with ITSELF —
  // its live showing was the last board, within 15 s of chain time — and swallowed it. A seek starts a new sequence.
  LAST_M.t = -1e15; LAST_M.level = -1;
  cursor = events.findIndex(x => x.t >= playhead); if (cursor < 0) cursor = events.length;
  dotsFrom(playhead); // scrubbing fires nothing: the dots carry on from here
}
tl.addEventListener('pointerdown', e => {
  const x = e.clientX - tl.getBoundingClientRect().left; if (x < TL0) return;
  scrub = { x0: e.clientX, moved: false, hit: near(e) }; try { tl.setPointerCapture(e.pointerId); } catch {}
  nextAt = Infinity; seek(timeAt(x));
});
tl.addEventListener('pointermove', e => {
  if (!scrub) return;
  if (Math.abs(e.clientX - scrub.x0) > 4) scrub.moved = true;
  seek(timeAt(e.clientX - tl.getBoundingClientRect().left));
});
tl.addEventListener('pointerup', () => {
  if (!scrub) return;
  const s = scrub; scrub = null; nextAt = 0;
  $('live').lastChild.textContent = 'REPLAY · FROM HERE';
  // a buy with its own scene (an alert, its NFT not minted yet) replays that scene; any other trade is followed
  if (!s.moved && s.hit) { s.hit.lit = performance.now(); seek(s.hit.t); cursor++; if (s.hit.kind === 'trade' && !s.hit.ours && !(s.hit.buy && s.hit.usd >= ALERT_USD)) { nextAt = performance.now() + 6000; followTrade(s.hit); } else { run(s.hit, false); nextAt = performance.now() + momentMs(s.hit); } }
});
// Replay controls (A5, 2026-09-25): pause, and a speed that multiplies both the flight between moments
// and the moments themselves. The speed stays picked from one replay to the next; a pause does not.
const MULS = [1, 2, 4, 0.5];
let rMul = 1, paused = false;
function rpLabel() {
  $('rp').textContent = mode === 'replay' ? (portrait ? 'LIVE ›' : 'SKIP TO LIVE ›') : '↺ REPLAY ' + winKey;
  $('rp').closest('.tl').classList.toggle('rpon', mode === 'replay');
  const pp = $('rpp'); pp.textContent = paused ? '▶' : '❚❚'; pp.classList.toggle('on', paused); pp.setAttribute('aria-label', paused ? 'Play the replay' : 'Pause the replay');
  $('rps').textContent = '×' + (rMul === 0.5 ? '½' : rMul); $('rps').classList.toggle('on', rMul !== 1);
}
function togglePause() { if (mode !== 'replay') return; paused = !paused; rpLabel(); }
$('rpp').onclick = togglePause;
$('rps').onclick = () => { rMul = MULS[(MULS.indexOf(rMul) + 1) % MULS.length]; rpLabel(); };
// the next moment, now: the playhead jumps to it and it plays
function nextMoment() {
  if (mode !== 'replay') return;
  const x = events[cursor]; if (!x) { cursor = events.length; goLive(); return; }
  paused = false; nextAt = 0; playhead = Math.min(Date.now(), x.t); rpLabel();
}
addEventListener('keydown', e => {
  if (!bt.classList.contains('on') || e.target.closest('input, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === ' ') { if (e.target.closest('button')) return; // a focused button already takes the space as its own click
    e.preventDefault(); if (mode === 'replay') togglePause(); else startReplay(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); nextMoment(); }
  else if (e.key === 'l' || e.key === 'L') { if (mode === 'replay') { cursor = events.length; goLive(); } }
});
$('rp').onclick = () => { if (mode === 'replay') { cursor = events.length; goLive(); } else startReplay(); };
// ---------- the replay as a film: a title, every scene at full length, the day's sum at the end (2026-09-25) ----------
const WIN_WORD = { '1H': 'HOUR', '6H': '6 HOURS', '24H': '24 HOURS', '7D': '7 DAYS' };
let replayEnded = false;
function storyCard(kicker, title, spec, ms) {
  if (momentEl.classList.contains('held')) return;
  momentEl.classList.remove('defi'); momentEl.classList.add('story');
  momentEl.style.setProperty('--c', '#F0B90B'); momentEl.dataset.level = 2; momentEl._level = 2;
  momentEl.querySelector('.k').textContent = kicker; momentEl.querySelector('.h').textContent = title; showFlip(spec);
  momentEl.querySelector('.bar').textContent = ''; momentEl.querySelector('.card').hidden = true;
  stkCancel(); momentEl.classList.remove('go'); void momentEl.offsetWidth; momentEl.classList.add('go'); win.classList.add('in-moment', 'story-on');
  momentUntil = performance.now() + ms;
  clearTimeout(momentTimer); momentTimer = setTimeout(() => { momentEl.classList.remove('go', 'story'); win.classList.remove('in-moment', 'story-on'); }, ms);
}
function replaySum() {
  const burns = S.burns.filter(e => Date.parse(e.time) >= from), adds = S.liq.filter(l => Date.parse(l.time) >= from), man = S.man.filter(l => Date.parse(l.time) >= from);
  const drops = (S.nft?.drops || []).filter(n => n.ts * 1000 >= from), defi = events.filter(e => e.kind === 'defi' && e.t >= from).length;
  // the closing board: what the window added up to, written on his flipchart like every scene
  const rows = [];
  if (burns.length) rows.push(['BOBAI BURNED', cmp(burns.reduce((a, e) => a + (+e.bobaiBurned || 0), 0)), D.burnA.c]);
  if (drops.length) rows.push([drops.length > 1 ? drops.length + ' BUYS OF $100+' : 'A BUY OF $100+', $buy(drops.reduce((a, n) => a + nUsd(n), 0)), BUYC]);
  if (adds.length) rows.push(['LIQUIDITY LOCKED', bnb4(adds.reduce((a, l) => a + (parseFloat(l.bnb) || 0), 0)), D.liq.c]);
  if (man.length) rows.push(['DEV WALLET ADDED', bnb4(man.reduce((a, l) => a + (parseFloat(l.bnb) || 0), 0)) + ' + ' + cmp(man.reduce((a, l) => a + (+l.bobai || 0), 0)), D.liq.c]);
  if (defi) rows.push(['DEFI MOVES', String(defi), D.defi.c]);
  if (rows.length) return { head: 'THE SCORE', rows };
  // A QUIET STRETCH STILL SAYS SOMETHING (2026-09-30): "the bots kept watch" alone left a visitor with nothing — the
  // board adds the window's trades and the last burn before it, both from the record
  const trades = CH.rows.filter(r => r.t > from).reduce((a, r) => a + (r.b || 0) + (r.s || 0), 0); // the chart's own ledger: the same count it shows
  const lb = [...S.burns].filter(e => Date.parse(e.time) < from).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
  return { head: 'A QUIET STRETCH', rows: [['THE BOTS', 'KEPT WATCH'], trades ? ['TRADES', nf(trades), BUYC] : null,
    lb ? ['LAST BURN · ' + ago(Date.parse(lb.time)).toUpperCase(), bobaiAmt(+lb.bobaiBurned || 0), D.burnA.c] : null].filter(Boolean) };
}
function startReplay() {
  events.sort((a, b) => a.t - b.t); // live swaps were appended as they came
  from = Date.now() - WIN; cursor = events.findIndex(x => x.t >= from); if (cursor < 0) cursor = events.length;
  if (REDUCED) { cursor = events.length; goLive(); return; }
  mode = 'replay'; rStart = performance.now(); playhead = from; rLast = 0; paused = false; replayEnded = false; dotsFrom(from);
  LAST_M.t = -1e15; LAST_M.level = -1; // a new replay: its first moment is not compared with the last live one (see seek)
  storyCard('REPLAYED FROM THE CHAIN · EVERY EVENT IS REAL', 'THE LAST ' + WIN_WORD[winKey], null, 3600);
  nextAt = performance.now() + 3800; // the title has the stage before the clock starts
  $('rclk').classList.add('on'); rpLabel();
  $('live').classList.add('rp'); $('live').lastChild.textContent = 'REPLAY · ' + winKey; // short, on one line (the long form wrapped in two)
  logLine('REPLAY', '#F0B90B', ['the last ' + winKey + ', sped up · every event is real']);
}
function goLive() {
  mode = 'live'; paused = false; $('live').classList.remove('rp'); $('live').lastChild.textContent = 'LIVE'; $('rclk').classList.remove('on'); rpLabel();
  logLine('LIVE', '#00e676', ['watching the pool, the bots and the agent in real time']);
}
// THE SMALL TRADES IN THE REPLAY (operator, 2026-10-01): every swap the page read that has no scene (a buy under $100,
// any sell) flies into the brain as its dot when the playhead passes it — no board, no tax float, no slow-down. At a
// high speed a burst would fire dozens in one frame: four per frame show, the rest pass silently.
let dots = [], dotI = 0;
// OLDER THAN THE PAGE'S OWN READ, FROM THE LEDGER (operator, 2026-10-15: "the 6H/24H replay shows no sells older than
// about an hour"): S.hist holds only the ~1 h this page read itself. Before it, every trade the chart's ledger counts
// flies too — the $100+ ones it lists by transaction, the rest spread over their candle's minutes with the candle's
// remaining volume shared out. Our own bots' trades and the $100+ buys stay the record's (events); nothing twice.
function ledgerDots(from) {
  const out = [], ms = (CH.min || 10) * 60e3, upto = S.histFrom || Date.now(), seen = new Set(S.hist.map(x => (x.tx || '').toLowerCase()));
  if (CH.src !== 'ledger') return out;
  for (const r of CH.rows) {
    if (r.t <= from || r.t - ms >= upto) continue;
    const u = r.u || S.bnbP || 0, xs = (r.x || []).map(([buy, bnb, bobai, tx, to]) => ({ buy: !!buy, bnb, bobai, usd: bnb * u, tx: tx || '', ours: OURS.includes(to || '') }));
    const t0 = r.t - ms, whole = r.t <= upto;
    xs.forEach((x, i) => { x.t = t0 + (i + 1) * ms / (xs.length + 1); x.kind = 'trade'; if (!x.ours && !isAlert(x) && !seen.has(x.tx.toLowerCase()) && x.t < upto) out.push(x); });
    if (!whole) continue; // the bucket the page's own read begins in: only its listed trades, the page has the rest
    const nb = Math.max(0, (r.b || 0) - xs.filter(x => x.buy).length), ns = Math.max(0, (r.s || 0) - xs.filter(x => !x.buy).length), n = nb + ns;
    const each = n ? Math.max(0.01, ((r.v || 0) - xs.reduce((a, x) => a + x.bnb, 0)) / n * u) : 0;
    const sides = []; for (let i = 0; i < Math.max(nb, ns); i++) { if (i < nb) sides.push(true); if (i < ns) sides.push(false); } // buys and sells taking turns
    sides.forEach((buy, k) => out.push({ kind: 'trade', buy, usd: each, t: t0 + (k + 1) * ms / (n + 1), ledger: true }));
  }
  return out;
}
function dotsFrom(t) { const led = ledgerDots(t); window.__btDotsLedger = led.length; dots = [...led, ...S.hist.filter(x => !isAlert(x) && !x.taxSwap && x.usd >= 0.01)].sort((a, b) => a.t - b.t); dotI = dots.findIndex(x => x.t >= t); if (dotI < 0) dotI = dots.length; }
function replayDots(t) { let n = 0; while (dotI < dots.length && dots[dotI].t <= t) { const x = dots[dotI++]; if (n++ < 4) tradeDot(x); } }
// Time-lapse with time dilation: quiet hours fly past, and the playhead slows to a crawl while an
// event plays out, so the timeline, the scene and the log are always on the same moment.
let rLast = 0;
const momentMs = x => sceneMs(x, true); // the replay waits exactly as long as the scene plays
// THE REPLAY'S QUIET STRETCHES (2026-10-06, operator: "Halloween's features may pop up in the replay too, where there is
// time — a 24H replay has free stretches"): how many real seconds are left before the replay's next moment (Infinity
// live, 0 while a moment plays or the replay stands paused). A Halloween scene starts only where it fits.
function replayRoom() {
  if (mode !== 'replay') return Infinity;
  const now = performance.now(); if (paused || now < nextAt || now < sceneUntil) return 0;
  const speed = WIN / (REPLAY / 1000) * rMul, next = events[cursor];
  return Math.max(0, ((next ? next.t : Date.now()) - playhead) / speed);
}
function stepReplay(now) {
  if (mode !== 'replay') return;
  const rc = $('rclk');
  // paused: the clock stands, and the moment on screen keeps the time it had left
  if (paused) { if (rLast) nextAt += now - rLast; rLast = now; rc.lastChild.textContent = 'PAUSED · SPACE OR ▶ PLAYS ON'; return; }
  const dt = rLast ? Math.min(0.1, (now - rLast) / 1000) : 0; rLast = now;
  // busy until the moment on screen has had its full time — counted from when its board and move really showed (sceneUntil)
  const busy = now < nextAt || now < sceneUntil || stageBusy(), speed = WIN / (REPLAY / 1000) * rMul;  // history-ms per real second
  const next = events[cursor];
  let target = playhead + dt * speed * (busy ? 0.03 : 1);
  if (!busy && next && next.t <= target) target = next.t;            // land exactly on the next moment
  playhead = Math.min(Date.now(), target);
  replayDots(playhead);
  if (!busy && next && next.t <= playhead) {
    cursor++;
    // a trade without a board (BOBAI's own swaps) passes at speed: only a scene slows the clock (2026-10-01)
    if (next.t >= from) { next.lit = now; run(next, false); nextAt = now + (next.kind === 'trade' && !(next.buy && !next.ours && next.usd >= ALERT_USD) ? 150 : sceneMs(next, false) + 700) / rMul; }
  }
  // the replay clock: which minute of the past is on screen, and how fast it is running
  rc.firstChild.textContent = new Date(playhead).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).toUpperCase();
  rc.lastChild.textContent = busy ? 'SLOWED FOR THIS MOMENT' : '×' + nf(Math.round(speed / 1000)) + ' SPEED';
  if (playhead >= Date.now() - 1000 && cursor >= events.length && !busy) {
    if (!replayEnded) { replayEnded = true; storyCard('THAT WAS', WIN_WORD[winKey] + ' OF $BOBAI', replaySum(), 5600); nextAt = now + 5800; return; }
    goLive();
  }
}

// ================= adaptive quality =================
// Measured, not guessed: every 2 s the real frame rate decides. Below 45 fps the scene steps down —
// first sharpness, then the glow pass, then half the neurons — and never steps back up mid-session.
const Q = { tier: 0, acc: 0, n: 0 };
let useBloom = true;
const SMALL = matchMedia('(max-width: 820px)').matches;
if (SMALL) { renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); common.uPx.value = renderer.getPixelRatio(); bGeo.setDrawRange(0, NB * 0.6 | 0); }
function applyTier() {
  if (Q.tier >= 1) { renderer.setPixelRatio(1); common.uPx.value = 1; layout(); }
  if (Q.tier >= 2) useBloom = false;
  if (Q.tier >= 3) { bGeo.setDrawRange(0, NB * 0.45 | 0); synapses.visible = false; }
  window.__tier = Q.tier;
}
function adapt(dt) {
  if (introK < 1) return;
  Q.acc += dt; Q.n++;
  if (Q.acc >= 2) { window.__fps = Math.round(Q.n / Q.acc); if (window.__fps < 45 && Q.tier < 3) { Q.tier++; applyTier(); } Q.acc = 0; Q.n = 0; }
}

// ================= loop =================
let last = performance.now(), introK = 0, introStart = 0, opened = false, tlDrawnAt = 0, winWasOn = false;
function frame(now) {
  requestAnimationFrame(frame); FRAME_N++;
  if (!opened) return;
  // A WINDOW OVER IT (2026-09-28): with a card or page window open (the new page sets body.bp-winon) the terminal is
  // only a blurred backdrop, yet it drew every frame and the blur was recomputed with it — the page inside the window
  // began loading seconds late. It holds still until the window closes (dt is capped, so it resumes smoothly).
  if (document.body.classList.contains('bp-winon')) { last = now; winWasOn = true; return; }
  if (winWasOn) { winWasOn = false; afterWindow(); }
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  common.uTime.value += dt;
  introK = clamp((now - introStart) / 2600, 0, 1);
  common.uIntro.value = REDUCED ? 1 : introK;
  // breathe + parallax: the brain turns toward the pointer, eased
  const ke = 1 - Math.exp(-dt * 3); smx += (mx - smx) * ke; smy += (my - smy) * ke;
  brain.rotation.y = Math.sin(common.uTime.value * 0.15) * 0.35 + smx * 0.5;
  brain.rotation.x = smy * 0.2;
  const br = 1 + Math.sin(common.uTime.value * 1.6) * 0.012;
  brain.scale.setScalar(br);
  // camera: pointer parallax + a slow lean toward the last action
  cam.push.multiplyScalar(Math.pow(0.55, dt));
  camera.position.x += (mx * 0.5 + cam.push.x - camera.position.x) * 0.025;
  camera.position.y += (-my * 0.3 + cam.push.y - camera.position.y) * 0.025;
  camera.position.z += (12 + cam.push.z - camera.position.z) * 0.025;
  // the view turns as gently as the camera moves (2026-10-01): lookAt followed the push at once, so every lean jolted
  cam.look.x += (cam.push.x * 0.6 - cam.look.x) * 0.025; cam.look.y += (cam.push.y * 0.6 - cam.look.y) * 0.025;
  camera.lookAt(cam.look.x, cam.look.y, 0);
  // figure
  const fk = FIG_PRE ? 1 : clamp((introK - 0.45) / 0.35, 0, 1);
  const lean = smx * 3;
  fig.style.opacity = REDUCED ? 1 : fk;
  // a hop when a move lands: up and back down, stretched in the air, squashed on landing
  FACE.hop = Math.max(0, FACE.hop - dt * 2.6); const hp = FACE.hop, air = Math.sin((1 - hp) * Math.PI) * (hp > 0 ? 1 : 0), land = hp > 0 && hp < 0.25 ? (0.25 - hp) * 4 * (hp * 4) : 0;
  const bmT = REDUCED || VID.on ? { y: 0, r: 0, sy: 0, sx: 0 } : bodyMotion(pose, common.uTime.value); // real motion needs no puppet sway
  const ek = 1 - Math.exp(-dt * 5); for (const k in BMS) BMS[k] += (bmT[k] - BMS[k]) * ek; const bm = BMS;
  vidDraw();
  const ok = (now - OUCH_AT) / 1000, hit = ok >= 0 && ok < 0.9 ? Math.sin(ok * 26) * 6 * Math.exp(-ok * 5.5) * OUCH_SIDE : 0, dip = ok >= 0 && ok < 0.5 ? Math.sin(ok / 0.5 * Math.PI) * 1.6 : 0;
  fig.style.transform = `perspective(900px) rotateY(${lean}deg) rotateZ(${bm.r + hit}deg) translateY(${bm.y - air * 3.2 + dip}%) scale(${(0.92 + 0.08 * fk) * (1 - air * 0.02 + land * 0.05 + bm.sx)}, ${(0.92 + 0.08 * fk) * (1 + air * 0.03 - land * 0.06 + bm.sy)})`;
  faceTick(now);
  if (poseT > 0) poseT -= dt; // a move ends by itself: its clip comes home to the standing pose
  lifeTick(now);
  // core charge
  chargeShown += (charge - chargeShown) * 0.05; setRing(chargeShown * clamp(introK * 2 - 1, 0, 1));
  const cp = 1 + Math.sin(common.uTime.value * 3) * 0.08 * (0.4 + chargeShown);
  coreOrb.scale.setScalar(0.45 * cp + chargeShown * 0.3); coreHalo.material.opacity = 0.05 + chargeShown * 0.1;
  for (const d of DEST) {
    d.orb.scale.setScalar((0.28 + d.pct * 0.22 + d.boost * 0.45) * d.mScale); d.halo.scale.setScalar(1.3 * d.mScale); d.halo.material.opacity = (0.05 + d.boost * 0.3) * introK; d.orb.material.opacity = introK;
    if (d.obj) { d.obj.userData.update(dt, d.boost); d.obj.scale.setScalar(clamp(introK * 1.6 - 0.6, 0.001, 1) * d.mScale); }
  }
  updShocks(dt);
  for (const w of WORKERS) {
    orbitPt(w.ph + common.uTime.value * 0.12, w.pos); w.sp.position.copy(w.pos);
    w.flare = Math.max(0, w.flare - dt * 0.8);
    w.sp.scale.setScalar((0.3 + w.flare * 0.5 + Math.sin(common.uTime.value * 2 + w.ph) * 0.03) * introK);
  }
  orbit.material.opacity = 0.16 * introK;
  updStreams(dt); updComets(dt);
  // (no ambient flashes since 2026-09-26, operator: "the brain lights up and shines a bit much — only on actions on the
  // chain": the brain fires only for what really happened — a trade, a burn, liquidity, a step of a bot)
  // the labels wait for the intro title to go (2026-09-27: on a slow line 'BRAIN ONLINE' was typed over the buyback label)
  if (introK > 0.7 && $('intro').classList.contains('out')) { labs.querySelectorAll('.lab:not(.show)').forEach(l => l.classList.add('show')); }
  placeLabels(); fitPortrait(now);
  stepReplay(now);
  // The two canvases of candles are drawn at most 30 times a second, not every frame: at 60 fps the timeline redrew
  // every candle and mark with its glow each frame, the heaviest 2D work on the page (2026-09-26, the operator's
  // "Wackler"). The WebGL scene keeps its full rate.
  // live, the timeline walks a pixel every few seconds: ten draws a second are plenty (a phone spent a quarter of its
  // script time drawing it thirty times); a replay's playhead runs and the open chart follows the finger, so they keep thirty (2026-10-06)
  if (now - tlDrawnAt > (mode === 'replay' || CX.on ? 33 : 100)) { tlDrawnAt = now; drawCx(now); drawTl(now); }
  adapt(dt);
  useBloom ? composer.render() : renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// ================= open / close / intro =================
const bt = $('bt');
const EMBED = bt.classList.contains('embed');
async function intro() {
  const el = $('intro'), text = 'BOBAI · BRAIN ONLINE';
  el.classList.remove('out'); el.textContent = '';
  for (let i = 0; i <= text.length; i++) { el.textContent = text.slice(0, i) + (i < text.length ? '▌' : ''); await new Promise(r => setTimeout(r, REDUCED ? 0 : 55)); }
  await new Promise(r => setTimeout(r, REDUCED ? 0 : 700)); el.classList.add('out');
}
let loaded = false;
export async function open() {
  // EMBEDDED (2026-09-26, the new page): the terminal is the page's centre window, not a pop-up over the homepage —
  // it neither locks the page's scroll nor claims the URL's hash, and nothing closes it.
  if (!EMBED && location.hash !== '#brain') history.replaceState(null, '', location.pathname + location.search + '#brain');
  // only the idle still now; the others load when a share card needs them (poseImg, 2026-09-27)
  fig.querySelectorAll('img[data-src][data-p="idle"]').forEach(i => { if (!i.getAttribute('src')) i.src = BASE + i.dataset.src; });
  bt.classList.add('on'); bt.classList.toggle('calm', REDUCED); if (!EMBED) document.body.style.overflow = 'hidden';
  await new Promise(r => requestAnimationFrame(r));
  loadExtraPoses(); faceInit(); vidInit();
  if (FIG_PRE) setTimeout(() => fig.classList.remove('pre'), 3000); /* C38: the still's glide into the measured place (.fig.pre) is only for the start */
  // no hint box any more (operator, 2026-09-26): BOBAI's own greeting bubble already says to tap him
  LIFE.next = performance.now() + 15000; // let the intro, the greeting and the first numbers land first
  // the greeting waits for the terminal to be live (2026-09-30: on a slow phone it was not yet at 3.6 s, the one try was
  // lost, the 9 s fallback started a rest take and the wave came 8 s late) — tried every half second, up to 20 s
  const tryGreet = (n = 0) => { if (SAID_HI) return; if ((mode === 'live' || greetEarly()) && !QUEUE.length && performance.now() >= sceneUntil) greet(); else if (n < 33) setTimeout(() => tryGreet(n + 1), 500); };
  setTimeout(tryGreet, 3600);
  layout(); opened = true; introStart = performance.now(); last = performance.now();
  // focus on the window itself, not the close button: Space pauses the replay, and on a focused X it closed the terminal
  // (A5, 2026-09-25); not the prompt either: that would open the log over the scene. Tab still reaches every button.
  // (3.12., brfocus1116: the game's notice had put the focus on "▶ PLAY" at 50 ms, and this took it away at 900 ms, so
  // Enter played nothing: a button of the notice or of the game's window keeps it)
  setTimeout(() => { win.tabIndex = -1; if (!document.activeElement?.closest?.('.br-ask, .br-pp')) win.focus({ preventScroll: true }); }, 900);
  applyPhase();
  intro();
  if (loaded) return; loaded = true;
  liveSince = Date.now();
  logLine('BOOT', '#F0B90B', ['connecting to BNB Chain…']);
  // THE CHART DOES NOT WAIT FOR THE TIMELINE (2026-11-13, operator: "sometimes the chart and the timeline load slowly"):
  // the ledger's candles answer in ~0.1 s, but were asked only after logs, chain and the hour of swaps from public nodes
  // (9-17 s after the page on 13.11.). Asked first now; without a ledger its own retries fall back to the swaps later.
  loadCandles(); setInterval(() => { if (!document.hidden && bt.classList.contains('on')) loadCandles(); }, 60e3);
  const [evs] = await Promise.all([logs().catch(e => { window.__logsErr = String(e && e.stack || e); logLine('DATA', '#ff4d6d', ['a source did not answer: ' + String(e.message || e).slice(0, 60)]); return []; }), chain().catch(() => logLine('RPC', '#ff5a36', ['chain read failed, retrying']))]);
  events = evs;
  // one more try after a pause: a node that turned the first request away usually answers the second (2026-09-27)
  const hist = await backfill().catch(() => new Promise(r => setTimeout(r, 3000)).then(backfill)).catch(() => null);
  // a buy that minted an NFT plays once, as its drop (with the card) — the backfill's swap of it is not added again
  const dropped = new Set((S.nft?.drops || []).map(n => (n.buyTx || '').toLowerCase()).filter(Boolean));
  // ONLY THE MOMENTS JOIN THE RECORD (operator, 2026-10-01): a buy under $100 or a sell played as a full scene in the
  // replay, slowed down, with a tax float — many in a row were chaos and the replay took forever. They stay in S.hist
  // and the replay fires them as plain dots (replayDots), the way live shows them.
  for (const x of hist || []) if (isAlert(x) && !events.some(e => e.id === x.id) && !(x.buy && dropped.has(x.tx.toLowerCase()))) events.push(x);
  if (CH.src !== 'ledger') loadCandles(); // no ledger yet: the hour of swaps just read makes the chart now
  events.sort((a, b) => a.t - b.t);
  // a cold start on a slow line can come back empty: try the record again instead of showing an empty brain
  for (let i = 0; i < 3 && !events.length; i++) { await new Promise(r => setTimeout(r, 4000)); events = await logs().catch(() => []); }
  logLine('BOOT', '#F0B90B', ['brain online · ', [events.length + ' events'], ' on record']);
  // THE LOG STARTS WITH THE VISIT (operator, 2026-09-28: "a DeFi agent line from 15:50 is still in there — just start
  // at 'connecting to BNB Chain'"): no earlier moments are written in as history any more; the record plays in REPLAY.
  // REPLAY pressed while the record was still loading (a phone on a slow line): it starts now, with every event,
  // instead of being switched off by the boot's own LIVE (2026-09-27)
  if (mode === 'replay') startReplay(); else goLive();
  heartbeats(true); setInterval(() => { if (!document.hidden && bt.classList.contains('on')) heartbeats(false); }, 15000);
  setInterval(() => { if (!document.hidden && bt.classList.contains('on')) chain().catch(() => {}); }, 20000);
  // the homepage refreshed its figures: show them the same moment
  addEventListener('bobai:nums', () => { if (bt.classList.contains('on')) chain().catch(() => {}); });
  setInterval(() => { if (!document.hidden && bt.classList.contains('on') && mode === 'live') trades(); }, 8000);
  setInterval(async () => {
    if (document.hidden || !bt.classList.contains('on') || mode !== 'live') return;
    // a drop whose buy already played live is not played again
    const fresh = (await logs().catch(() => [])).filter(x => !events.some(y => y.id === x.id || (x.kind === 'nft' && y.kind === 'trade' && y.tx.toLowerCase() === (x.n.buyTx || '').toLowerCase())));
    // ONLY WHAT IS NEW SINCE THE VISIT (2026-09-28: a HUGE buy of 1.5 h before played live — a source had not answered
    // at load, so its drop looked new): older records join the record for the replay, silently
    for (const x of fresh) { events.push(x); if (x.t >= Math.max(liveSince - 120e3, Date.now() - 15 * 60e3)) enqueue(x); } // one after another; a long absence's backlog joins the record (and his 'while you were away')
  }, 45000);
  // AN AGENT THAT HIRES AN AGENT (2026-10-14): the newest second opinion at the visit, then every new one as it comes
  opinions(true); setInterval(() => { if (!document.hidden && bt.classList.contains('on')) opinions(false); }, 120e3);
}
// Every morning and before every re-set the DeFi agent hires an outside agent (Mandate Range-1) to read its position,
// paid from its own Altana leash (agent worker /second-opinion). One log line each: who was hired, what it read, whether
// it agrees with the agent, what it paid, and the job's transaction.
let opSeen = null;
// THE OPINION AT THE VISIT IS TOLD, NOT BACKDATED (operator, 2026-10-15: the AGENT line carried 06:23 right under BOOT
// 12:05 and read like an old log left in): the log starts with the visit, so the newest opinion is written at the
// visit's time and says in words when it was bought; one that comes in live keeps its own time
const whenSaid = (t) => { const d = new Date(t), now = new Date(), hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), dd = Math.round((day(now) - day(d)) / 86400e3);
  return dd <= 0 ? `today at ${hm}` : dd === 1 ? `yesterday at ${hm}` : `${d.toLocaleDateString('en-GB', { weekday: 'long' })} at ${hm}`; };
const opLine = (o, told) => { const a = (o.answer || [])[0] || {};
  return logLine('AGENT', '#7fd1ff', ['DeFi agent hired ', [o.seller && o.seller.name || 'an outside agent'], told ? ` ${whenSaid(Date.parse(o.at))}` : '', ` for a second opinion on #${a.position || '?'}: `, [a.in_range ? 'in range' : 'out of range'],
    o.agrees === true ? ' · agrees' : o.agrees === false ? ' · disagrees' : '', ' · paid ', [`${o.price_u} $U (≈$${Number(o.price_u).toFixed(2)})`], ' from its own leash'], [['job', o.tx]], told ? Date.now() : Date.parse(o.at)); };
// THE LOOP (2026-10-15, stage 3 of 'agent hires agent'): under the newest opinion, the circle it belongs to, live from
// /lp/portfolio — the fees the agent earned, the $BOBAI it holds, the check it bought, and what it does with the answer.
// Nothing is said that the portfolio does not show; without a reading the line is left out.
const loopLine = (o, p) => {
  const pn = p && p.pnl, pool = p && p.pool;
  if (!pn || !pool || !(pn.from_fees_bnb > 0)) return;
  const since = (/since (.+)$/.exec(pn.change_text || '') || [])[1];
  const does = pool.in_range ? `keeps #${pool.position}, in range` : `#${pool.position} is out of range: a re-set after 2 h outside`;
  // ONE SOURCE FOR ONE FIGURE (2026-10-15, open list #4): the portfolio this line was given, as every DeFi figure here
  if (p.worth) S.pf = p;
  const { fees, held } = defiNow();
  // THE WHOLE RESULT, NOT ONLY THE FEES (2026-10-27, operator: "ist das aktuell? also alles was beim Start dort steht" —
  // the line said "earned 0.113 BNB in pool fees" while the agent stood at −6.6% on its capital, the CAKE/BNB price having
  // cost more than the fees brought): the change on the capital follows the fees, and why when the price outweighed them
  const pct = Number(pn.change_pct), pair = String(pool.label || '').split(' ')[0] || 'the pair';
  const whole = Number.isFinite(pct) ? [' · ', [`${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`], ' on its capital in all' + (pn.from_price_bnb < 0 && -pn.from_price_bnb > fees ? ` — the ${pair} price cost more than the fees brought` : '')] : [];
  logLine('LOOP', '#7fd1ff', ['DeFi agent earned ', [bnbF(fees)], ' in pool fees' + (since ? ` since ${since}` : ''), ...whole,
    held > 0 ? ' · holds ' : '', held > 0 ? [bobaiAmt(held)] : '', ...(o ? [' · bought an outside check for ', [`${o.price_u} $U (≈$${Number(o.price_u).toFixed(2)})`],
    o.agrees === true ? ' · it agrees · ' : o.agrees === false ? ' · it disagrees, the agent keeps its own reading · ' : ' · '] : [' · ']), [does]],
  [], Date.now()); // the portfolio's figures are read now
};
async function opinions(first) {
  const j = await fetch(AG + '/second-opinion').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const list = j && Array.isArray(j.opinions) ? j.opinions.filter((o) => o.status === 'answered' && o.at) : [];
  if (!list.length) return;
  const told = first || opSeen == null;
  // NO OLD HIRE AT THE VISIT (8.12., operator: "im brain.log steht immer noch was vom Marque und am Mittwoch — wir machen
  // das ja nicht mehr"): second opinions are paused since 2.12. (second-opinion.js PAUSED), so an opinion older than 36 h
  // is not told at the visit; the loop line keeps the fees and the position, without the check it no longer buys
  const stale = told && Date.now() - Date.parse(list[0].at) > 36 * 3600e3;
  const fresh = stale ? [] : told ? [list[0]] : list.filter((x) => x.at > opSeen).reverse();
  opSeen = list[0].at;
  if (!fresh.length && !stale) return;
  // the portfolio is read before the lines are written, so the loop stands right under its opinion
  const p = await fetch(AG + '/lp/portfolio').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  for (const o of fresh) opLine(o, told);
  loopLine(fresh.length ? fresh[fresh.length - 1] : null, p);
}
function close() {
  if (EMBED) return;
  bt.classList.remove('on'); document.body.style.overflow = ''; opened = false;
  if (location.hash === '#brain') history.replaceState(null, '', location.pathname + location.search);
}
bt.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && bt.classList.contains('on')) close(); });
new ResizeObserver(() => { if (opened) { FIT.scale = 1; FIT.tries = 0; layout(); placeFlip(); if (!flipEl.hidden && fitFlipRows()) placeFlip(); } }).observe(win); // a new size is fitted afresh
// the clock has its time from the first frame: empty for its first half second, the title row widened and then shrank
// when the time came, and LIVE with the Halloween switch slid 57 px to the left (2026-10-06)
{ const clk = () => { $('clk').textContent = new Date().toLocaleTimeString('en-GB', { hour12: false }); }; clk(); setInterval(clk, 500); }

// ---------- MOMENTS (2026-09-26, operator: "the windows can be opened again, with their figures, charts and bars") ----------
// A scene's board is gone after a few seconds. Two ways back to it: a tap on the board holds it (the replay pauses with
// it; a second tap lets it go), and the MOMENTS list names every scene of the window on show — each burn, liquidity
// add, DeFi step, NFT drop and bigger buy — and plays the one tapped again, its board written anew from its own figures.
const scnBtn = document.createElement('button'); scnBtn.type = 'button'; scnBtn.className = 'scn'; scnBtn.setAttribute('aria-expanded', 'false');
scnBtn.innerHTML = '<span>◆ MOMENTS</span><b>0</b>';
{ const hud = document.querySelector('#bt .hud'), shr = $('shr'); if (hud) hud.insertBefore(scnBtn, shr && shr.parentNode === hud ? shr : null); else win.appendChild(scnBtn); }
const scnEl = document.createElement('div'); scnEl.className = 'scnl'; scnEl.setAttribute('role', 'dialog'); scnEl.setAttribute('aria-label', 'The moments of this window');
win.appendChild(scnEl);
const MOM_OK = x => x.kind === 'run' || x.kind === 'liq' || x.kind === 'defi' || x.kind === 'nft'
  || (x.kind === 'trade' && !x.ours && !x.taxSwap && x.buy && x.usd >= ALERT_USD); // alert buys only, $100+ like the TG bot (2026-09-30: NICE BUY starts at $0, so every buy was a moment)
const momList = () => { const t0 = Date.now() - WIN; return events.filter(x => x.t >= t0 && MOM_OK(x)).sort((a, b) => b.t - a.t); };
window.__btMoments = () => momList().map(x => [x.kind, x.kind === 'trade' ? Math.round(x.usd) : null]); // for checks from outside (2026-09-30: buys only $100+)
window.__btJokeState = () => [jokeShown, performance.now() < (LIFE.greetUntil || 0), !!LIFE.saidHi]; // for checks from outside
function momTitle(x) {
  if (x.kind === 'run') return ['BURN', cmp(x.e.bobaiBurned) + ' BOBAI' + (bobOf(x.e) > 0 ? ' · ' + cmp(bobOf(x.e)) + ' BOB' : '')];
  if (x.kind === 'liq') return [x.l.dev ? 'DEV LIQUIDITY' : 'LIQUIDITY', '+' + bnbF(x.l.bnb) + (x.l.dev ? ' + ' + cmp(x.l.bobai) + ' BOBAI' : '') + ' · LP burned'];
  if (x.kind === 'defi') return ['DEFI AGENT', String(x.step || 'step')];
  if (x.kind === 'nft') return [TIERS[x.n.tier] || 'NFT DROP', '#' + x.n.tokenId + ' · ' + $buy(nUsd(x.n), x.n)];
  return [(tierOf(BUY_TIERS, x.usd) || [])[2] || 'BUY', '$' + nf(x.usd, x.usd < 10 ? 2 : 0)];
}
function paintScn() {
  const L = momList(); scnBtn.querySelector('b').textContent = L.length;
  const head = `<div class="scn-h"><b>MOMENTS · ${winKey}</b><span>tap one to see its board again</span><button type="button" class="scn-x" aria-label="Close">×</button></div>`;
  scnEl.innerHTML = head + (L.length ? '' : '<p class="scn-0">nothing big in this window yet — BOBAI is waiting</p>');
  const box = document.createElement('div'); box.className = 'scn-b';
  for (const x of L.slice(0, 40)) {
    const [k, v] = momTitle(x), r = document.createElement('button'); r.type = 'button'; r.style.setProperty('--c', evColor(x));
    r.innerHTML = '<i></i><em></em><b></b><small></small>';
    r.querySelector('em').textContent = k; r.querySelector('b').textContent = v;
    r.querySelector('small').textContent = new Date(x.t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    r.onclick = e => { e.stopPropagation(); scnShow(false); replayMoment(x); };
    box.appendChild(r);
  }
  scnEl.appendChild(box);
  scnEl.querySelector('.scn-x').onclick = e => { e.stopPropagation(); scnShow(false); };
}
function scnShow(on) { if (on) paintScn(); scnEl.classList.toggle('on', on); scnBtn.setAttribute('aria-expanded', String(on)); }
scnBtn.onclick = e => { e.stopPropagation(); scnShow(!scnEl.classList.contains('on')); };
scnEl.addEventListener('click', e => e.stopPropagation());
setInterval(() => { if (opened) scnBtn.querySelector('b').textContent = momList().length; }, 5000);
// play one moment again; the replay holds still meanwhile, so the next scene does not cut in
let heldPaused = false;
let REOPEN = false; // a moment reopened from the list: shown again, not announced as new
function replayMoment(x) {
  if (mode === 'replay' && !paused) { paused = true; heldPaused = true; rpLabel(); }
  if (CX.on) { openCx(false); if (mview === 'chart') setView('brain'); }
  if (portrait && mview !== 'brain') setView('brain');
  if (momentEl.classList.contains('held')) { momentEl.classList.remove('held'); momentUntil = 0; }
  momentUntil = 0; x.lit = performance.now(); REOPEN = true; try { run(x, false); } finally { REOPEN = false; } sceneUntil = performance.now() + sceneMs(x, false) + 1500;
  if (x.kind === 'trade') followTrade(x);
}
// hold: a tap on the board keeps it; the next tap (or Esc) lets it go and the replay runs on
function holdRelease() {
  momentEl.classList.remove('held'); clearTimeout(momentTimer);
  stkCancel(); momentEl.classList.remove('go', 'defi', 'story'); win.classList.remove('in-moment', 'story-on');
  if (heldPaused) { heldPaused = false; paused = false; rpLabel(); }
  // let go by a second tap, the stage is free again (2026-10-05: only Esc and the 20 s limit cleared this — after a tap
  // it stayed at Infinity and every smaller board was skipped until a bigger moment came)
  momentUntil = 0;
}
function holdToggle(e) {
  if (!momentEl.classList.contains('go')) return;
  e.stopPropagation();
  if (momentEl.classList.contains('held')) { holdRelease(); return; }
  clearTimeout(momentTimer); momentEl.classList.add('held'); momentEl._heldAt = performance.now(); momentUntil = Infinity;
  if (mode === 'replay' && !paused) { paused = true; heldPaused = true; rpLabel(); }
}
momentEl.querySelector('.mc').addEventListener('click', holdToggle);
flipEl.addEventListener('click', holdToggle);
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (scnEl.classList.contains('on')) { e.stopImmediatePropagation(); scnShow(false); }
  else if (momentEl.classList.contains('held')) { e.stopImmediatePropagation(); holdRelease(); momentUntil = 0; }
}, true);

// ================= HALLOWEEN (2026-10-05) =================
// Operator (2026-10-05, after three rounds): "only the surroundings — the terminal's function and BOBAI's own animations
// stay; scary but also sweet; LESS IS MORE, but what is there is super, with detail, and everything in ONE style; the
// backdrop can go, the stone is super — build it like that; it must have to do with a blockchain; a switch that is
// always in sight; on a phone no display error, rather less". So: a handful of pieces in the stone's own 3D look, with
// muted colours, in a layer of their own UNDER BOBAI, the labels and every window (z 1, no pointer events):
//   THE IDEA     every station of BOBAI's work on the chain wears a costume (operator: "you can use the next-buyback
//                ring as the brain pumpkin, and the points like burn BOBAI"): the buyback ring holds the BRAIN PUMPKIN
//                (its candle is the charge), the BOBAI burn a skull and the BOB burn a coffin (burned is gone for
//                good), the liquidity boost a bubbling cauldron, the DeFi agent a spider (it spins the web), the
//                Giggle pot a pail of sweets (it is for children), the creator a black cat, the trades a bat.
//                Each sits ON its own light and nowhere else — so nothing is scattered, and everything means something
//                With the look on, the six stations and the ring's core show ONLY their costume (operator: "at the six
//                points only the Halloween symbols"): the scene's own lights there are hidden and come back with the
//                switch. The bots that circle the brain are small ghosts ("the small ghosts that fly round the brain").
//   CALM         operator: "far too nervous" — nothing bobs, shakes or flickers; ONE thing happens at a time, with
//                long pauses (the director below); the bat beats its wings only while it flies
//   the stone    a carved platform under his feet: a chain of blocks runs round it
//   the clown    a frightened red balloon rises behind the log box (a phone: behind the view tabs), two gloves take
//                hold of the edge, he looks, grins, blinks and sinks. And now and then he rises BEHIND BOBAI, about
//                BOBAI's size, hands out to grab — only while BOBAI stands, gone the moment he moves
//   blockchain   the ghost that floats through drags a chain of blocks; scared wax candles stand on the candle chart;
//                the one cobweb (top right) is a network with glowing nodes; a skull looks out of the BOBAI burn
//   and          a skeleton hand behind the timeline, a spider on its thread, two bats, a moon where the sky has room
//   windows      a destination's window gets a web in its corner, a spider under it, somebody peeking from behind it
// Every piece looks for a free spot (never over a label, a button or the log's text) and stays away where there is
// none; a phone gets fewer. Pictures: temp/terminal/gen-prop.js (gpt-image-2.5, frames as edits of one base) ->
// prop_pack.py (colours muted there). Season: October (UTC), every year (operator, 2026-11-01: off now, back next year); ?hw=1 shows it outside the
// season, ?hw=0 never. The switch at the LIVE pill is remembered (localStorage bt-hw).
const hwSeason = (t = Date.now()) => new Date(t).getUTCMonth() === 9;
window.__btHwSeason = hwSeason;
(() => {
  const q = new URLSearchParams(location.search).get('hw');
  if (q === '0' || (q !== '1' && !hwSeason())) return;
  let on = true; try { on = localStorage.getItem('bt-hw') !== '0'; } catch {}
  const R = (a, b) => a + Math.random() * (b - a), cl3 = (v, a, b) => Math.max(a, Math.min(b, v));
  // the pictures carry this file's own ?v=: a repainted picture under the same name came out of the browser's cache
  // as the old one (2026-10-05, "the old pumpkin is still somewhere and just comes")
  const Q = new URL(import.meta.url).search;
  // a small character: its base picture and its frames on top of each other, one of them shown
  const spr = (name, frames) => '<span class="hw-s" data-n="' + name + '">' + [''].concat(frames).map(f => '<img alt="" decoding="async" draggable="false" data-hw="' + name + (f ? '_' + f : '') + '" data-f="' + f + '"' + (f ? '' : ' class="on"') + '>').join('') + '</span>';
  const frame = (root, f, name) => {
    const s = root.querySelector('.hw-s' + (name ? '[data-n="' + name + '"]' : '')); if (!s) return;
    const t = s.querySelector('img[data-f="' + f + '"]'); if (!t || !t.complete || !t.naturalWidth) return; // a frame not loaded yet is no frame
    for (const i of s.children) i.classList.toggle('on', i === t);
  };
  const batH = '<b><img alt="" draggable="false" data-hw="bat"><img alt="" draggable="false" class="d" data-hw="bat_down"></b>';
  // the bat at TRADES has a third picture: wrapped in its wings, eyes wide (its fright)
  const batT = '<b><img alt="" draggable="false" data-hw="bat"><img alt="" draggable="false" class="d" data-hw="bat_down"><img alt="" draggable="false" class="f" data-hw="bat_scared"></b>';
  const el = document.createElement('div'); el.className = 'hw' + (REDUCED ? ' hw-calm' : ''); el.setAttribute('aria-hidden', 'true');
  // LESS IS MORE (operator, 2026-10-05: "so much small stuff, it is no fun"): five things stand (stone, pumpkin, cat, web
  // with its spider, the skull in the burn), four things happen, one at a time (the clown with his balloon, the clown
  // behind BOBAI, the skeleton hand, the ghost with its chain of blocks). Moon and candles are built but not placed.
  const EXTRAS = true; // operator after the layout picture: "the moon can come in too, and more blockchain Halloween" -> moon, candles on the candle chart, a chain of blocks hanging from the top
  el.innerHTML = ''
    + '<div class="hw-i hw-mo">' + spr('moon', ['panic']) + '</div>'
    + '<div class="hw-i hw-hc"><img alt="" draggable="false" data-hw="chain_v"></div>'
    + '<div class="hw-i hw-da"><img alt="" draggable="false" data-hw="dais"></div>'
    + '<svg class="hw-rg" viewBox="-0.7 -0.7 1.4 1.4"></svg>' /* the buyback ring in front of the stone (fly() below) */
    + '<div class="hw-grab"><div class="hw-grabm"><div class="hw-grabi">' + spr('stalker', ['grab']) + '</div></div></div>'
    + WORKERS.map(w => '<div class="hw-bg" style="--c:' + w.c + '"><img alt="" draggable="false" data-hw="ghost"></div>').join('')
    + '<div class="hw-i hw-o" data-k="burnA">' + spr('skull', ['scared']) + '</div>'
    + '<div class="hw-i hw-o" data-k="burnB">' + spr('coffin', ['scared']) + '</div>'
    + '<div class="hw-i hw-o" data-k="liq">' + spr('cauldron', ['scared']) + '</div>'
    + '<div class="hw-i hw-o" data-k="defi">' + spr('spider', ['blink', 'scared']) + '</div>'
    + '<div class="hw-i hw-o" data-k="giggle">' + spr('candy', ['scared']) + '</div>'
    + '<div class="hw-i hw-o" data-k="creator">' + spr('cat', ['blink', 'hiss']) + '</div>'
    + '<div class="hw-i hw-o" data-k="src"><span class="hw-ob">' + batT + '</span></div>'
    + '<div class="hw-web r"><img alt="" draggable="false" data-hw="web"></div>' /* one web, top right (operator, 2026-10-05: less is more) */
    + '<div class="hw-gh"><div class="hw-ghb"><img class="hw-chn" alt="" draggable="false" data-hw="chain">' + spr('ghost', ['peek', 'hide']) + '</div></div>'
    + '<div class="hw-i hw-cl"><div class="hw-clip"><div class="hw-ball"><img alt="" draggable="false" data-hw="balloon"></div><div class="hw-clo">' + spr('clown', ['grin', 'blink']) + '</div></div><div class="hw-burst"><s>' + batH + '</s><s>' + batH + '</s><s>' + batH + '</s><s>' + batH + '</s></div></div>'
    + '<div class="hw-i hw-pk a">' + spr('pumpkin', ['right', 'scream']) + '<i></i></div>'
    + '<div class="hw-i hw-cd"><img alt="" draggable="false" data-hw="candles"><i></i></div>'
    + '<div class="hw-i hw-hd"><div class="hw-clip"><div class="hw-hdi">' + spr('hand', ['grab']) + '</div></div></div>'
    + '<div class="hw-skl"><img class="hw-rope" alt="" draggable="false" data-hw="skeleton_rope"><img class="hw-sklb" alt="" draggable="false" data-hw="skeleton"></div>' /* the desktop: the skeleton that steals the moon */
    + '<div class="hw-mh"><img class="hw-arm" alt="" draggable="false" data-hw="hand_arm"><div class="hw-mhi">' + spr('hand', ['grab']) + '</div></div>'; /* a phone: the hand that steals the moon */
  win.insertBefore(el, win.querySelector('.vign'));
  const flyL = document.createElement('div'); flyL.className = 'hw-fly'; flyL.setAttribute('aria-hidden', 'true'); win.insertBefore(flyL, win.querySelector('.vign'));
  const $h = s => el.querySelector(s);
  // the chain hangs still and swings out once every 18-30 s (terminal.css .hw-hc.swing, 2026-10-07)
  const swingChain = () => setTimeout(() => { const c = $h('.hw-hc'); if (c && on && !REDUCED && !document.hidden) { c.classList.remove('swing'); void c.offsetWidth; c.classList.add('swing'); } swingChain(); }, 18000 + Math.random() * 12000);
  swingChain();
  const skl = $h('.hw-skl'), mh = $h('.hw-mh'), pkA = $h('.hw-pk.a'), cd = $h('.hw-cd'), mo = $h('.hw-mo'), hc = $h('.hw-hc'), cl = $h('.hw-cl'), gh = $h('.hw-gh'), hd = $h('.hw-hd'), da = $h('.hw-da'), grab = $h('.hw-grab');
  const BG = [...el.querySelectorAll('.hw-bg')];
  const ORBS = [...el.querySelectorAll('.hw-o')], sp = $h('.hw-o[data-k="defi"]'), cat = $h('.hw-o[data-k="creator"]');
  // only the two that look for a free edge are watched for something moving over them; the costumes sit on their lights
  const PIECES = [cl, hd, cd, mo, hc], ALL = [da, pkA, ...ORBS, ...PIECES]; // the platform is ground: it is placed, never moved out of anything's way
  // the destinations' windows: somebody behind it (under the window), a web in its corner (over it)
  const dl = document.createElement('div'); dl.className = 'hw-d'; dl.setAttribute('aria-hidden', 'true');
  dl.innerHTML = '<div class="hw-dp"><div class="hw-dpi">' + spr('ghost', ['peek', 'hide']) + spr('clown', ['grin', 'blink']) + '</div></div><div class="hw-ds"><u></u>' + spr('spider', ['blink']) + '</div>';
  const dw = document.createElement('div'); dw.className = 'hw-dw'; dw.setAttribute('aria-hidden', 'true'); dw.innerHTML = '<img alt="" draggable="false" data-hw="web">';
  win.insertBefore(dl, detail); detail.after(dw);

  // the switch: a small pumpkin at the LIVE pill (operator, 2026-10-05: "beside LIVE, not beside the mood — there it gets
  // into BOBAI's face"): under the pill on a wide screen, to its right on a phone
  const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'hw-sw'; sw.id = 'bt-hw';
  sw.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 6.6c0-2 .9-3.2 3-3.6" fill="none" stroke="var(--hs)" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="12" cy="14" rx="9.2" ry="7.3" fill="var(--hf)" stroke="var(--hs)" stroke-width="1.5"/><path d="M7.4 12.6l1.7-2.6 1.7 2.6zM13.2 12.6l1.7-2.6 1.7 2.6zM7.6 15.4q4.4 3.6 8.8 0l-1.7.3-1.3 1.2-1.4-1-1.4 1-1.3-1.2z" fill="var(--he)"/><path class="hw-x" d="M3.5 21.5L20.5 3.5" fill="none" stroke="#ffb469" stroke-width="2.2" stroke-linecap="round"/></svg><b class="hw-oo"></b><span class="hw-t"></span>';
  // A badge at the pill's right end, pinned there by the script and taking no room: as a piece of the title row it
  // squeezed the title on every desktop size and pushed the last button out of a 1280 window (halloween.mjs rule 3).
  // Wide: it sits in the gap between the pill and the clock. Phone: beside the pill — and it steps down beside the mood
  // chip while BOBAI's line lies over the pill's row, so it is never out of sight.
  const livePill = $('live'); livePill.after(sw);
  // Wide: a piece of the title row right after the pill, as long as the row then still fits its window (remembered per
  // window width); where it does not (a 1280 screen), pinned over the gap after the pill. Phone: pinned beside the pill.
  let flowW = -1, flowOk = false, flowAt = 0;
  function swPlace() {
    const hud = sw.parentElement, h = hud.getBoundingClientRect(); if (!h.width) return;
    // not before the window knows its shape: placed by the wide rule on a phone, it showed cut at the left edge and
    // jumped right once layout() set .portrait (2026-10-06, operator). The class change calls this again.
    // It is placed by the layout the window wears now (its class), and shows only once that class fits the window's shape.
    const wr0 = win.getBoundingClientRect(); if (!wr0.width) return;
    const portrait = win.classList.contains('portrait'), settled = portrait === portraitNow(wr0);
    // does the title row still fit with the switch in it? Asked again while the row settles (its title wraps late)
    if (!portrait && (flowW !== (h.width | 0) || performance.now() - flowAt < 9000)) {
      if (flowW !== (h.width | 0)) { flowW = h.width | 0; flowAt = performance.now(); }
      // ... and without making the title any taller: squeezed, its second line wrapped and pushed the mood chip down into
      // the bots' names (layout.mjs, 1366x768)
      const tt = hud.querySelector('.ttl'); sw.classList.remove('hw-flow'); const h0 = tt ? tt.offsetHeight : 0;
      sw.classList.add('hw-flow'); sw.classList.remove('hw-min');
      const wr = win.getBoundingClientRect().right; flowOk = (!tt || tt.offsetHeight <= h0) && ![...hud.children].some(e => { const b = e.getBoundingClientRect(); return b.width > 0 && getComputedStyle(e).visibility !== 'hidden' && b.right > wr - 8; });
    }
    sw.classList.toggle('hw-flow', !portrait && flowOk); sw.classList.toggle('hw-min', !portrait && !flowOk);
    const lv = livePill.getBoundingClientRect(); if (!lv.width) return;
    // phone: beside the pill, always (operator: "it shall stay at LIVE, also while the speech bubble shows")
    // a tight wide row (1280, 1366): the badge hangs just under the pill's right end — beside it, it covered the clock's
    // first digit (operator, 2026-10-05: option 1, "under LIVE")
    if (!portrait && !flowOk) { sw.style.setProperty('--sx', lv.right - h.left - 22 + 'px'); sw.style.setProperty('--sy', lv.bottom - h.top + 4 + 'px'); }
    else { sw.style.setProperty('--sx', lv.right - h.left + (portrait ? 8 : -7) + 'px'); sw.style.setProperty('--sy', lv.top - h.top + (lv.height - 26) / 2 + 'px'); }
    if (!sw._in && settled) { sw._in = true; requestAnimationFrame(() => sw.classList.add('hw-in')); } // there from the start, placed before it shows
  }
  const swT0 = performance.now();
  new MutationObserver(swPlace).observe(win, { attributes: true, attributeFilter: ['class'] });
  { const ro = new ResizeObserver(() => swPlace()); ro.observe(win); ro.observe(sw.parentElement); ro.observe(livePill); addEventListener('resize', swPlace); } // the window and its title row settle during the intro (and a page scrollbar that goes moves them)
  let sayT = 0;
  // its name folds out beside it, over whatever is there, for a moment. The class is hw-say, NOT say: `#bt .say` is
  // BOBAI's speech bubble (opacity 0, scale .6) — with it the button vanished for as long as its name showed (2026-10-05,
  // operator: "click off and the button goes too")
  const hint = ms => { const t = sw.querySelector('.hw-t'); if (t.dataset.t) t.dataset.t = t.dataset.t.replace(portrait ? 'click' : 'tap', portrait ? 'tap' : 'click'); sw.classList.add('hw-say'); clearTimeout(sayT); sayT = setTimeout(() => sw.classList.remove('hw-say'), ms); };

  // ---- the night behind everything: a painting fixed to the camera, drawn first, faded in by its brightness ----
  let back = null, backKey = '', backTo = 0, backLit = 0;
  // the night far behind: the calm painting, nearly without colour and dim (operator, 2026-10-05: first "the backdrop
  // can go", then "though the backdrop is not so bad") — a horizon, not a picture
  const BACKDROP = true;
  const BACK_LIT = 0.6; // how bright the painting stands behind the scene (1 = as painted)
  const backFade = () => {
    if (!back) return; const to = on ? BACK_LIT : 0, from = backLit, t0 = performance.now(); clearInterval(backTo);
    if (to === from) { back.visible = to > 0; return; }
    if (to > 0) back.visible = true;
    // by the clock, not by the tick count: a busy page fires the timer late and the fade must still end on time
    backTo = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 1400); backLit = from + (to - from) * k; back.material.color.setScalar(backLit); if (k >= 1) { back.visible = to > 0; clearInterval(backTo); } }, 40);
  };
  function sizeBack() {
    if (!back) return; const va = camera.aspect, h = 2 * 40 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.07, t = back.material.map, ta = back._ta;
    back.scale.set(h * va, h, 1);
    // cover the window: a wider window loses a strip below (the moon stays), a narrower one a strip at the right (the wide painting's moon is on its left)
    if (va > ta) { t.repeat.set(1, ta / va); t.offset.set(0, (1 - ta / va) * 0.62); } else { t.repeat.set(va / ta, 1); t.offset.set((1 - va / ta) * (backKey === 'wide' ? 0.2 : 0.85), 0); } /* the tall painting's moon is on its right */
  }
  function loadBack() {
    const key = portrait ? 'tall' : 'wide'; if (key === backKey) return; backKey = key;
    new THREE.TextureLoader().load(BASE + 'hw/back-' + key + '.webp' + Q, tex => {
      if (key !== backKey) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      if (!back) {
        // opaque and first in line (the scene's solid pieces are drawn before anything see-through), writing no depth
        back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color: 0x000000, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
        back.renderOrder = -100; back.frustumCulled = false; back.position.z = -40; back.visible = false;
        if (!camera.parent) scene.add(camera); camera.add(back);
        // the night breathes: a slow drift inside the painting's spare margin
        back.onBeforeRender = () => { const t = performance.now() / 1000; back.position.x = Math.sin(t / 23) * 0.1; back.position.y = Math.cos(t / 31) * 0.07; }; /* a breath, no more: the moon sticker sits on the painted moon */
      } else { back.material.map.dispose(); back.material.map = tex; back.material.needsUpdate = true; }
      back._ta = tex.image.width / tex.image.height; back._key = key; sizeBack(); backFade(); sig = ''; { const r = win.getBoundingClientRect(), m = moonBox(r.width, r.height); put(mo, m, m ? box(-9, -9, 1, 1) : null); } /* the moon takes its place on the painted one */
    });
  }
  // the moon picture sits exactly on the painted moon and comes WITH the painting (placed with the other pieces after
  // the intro, the painted moon stood alone for a second first — operator: "the old moon is still visible")
  function moonBox(W, H, raw) {
    if (!back || !back._ta || back._key !== (portrait ? 'tall' : 'wide')) return null; let M1 = null;
    const va = W / H, ta = back._ta, wide = backKey === 'wide', mx = wide ? 0.341 : 0.816, my = wide ? 0.259 : 0.184, md = wide ? 0.056 : 0.073; let x, y, dia;
    if (va > ta) { const ry = ta / va, oy = (1 - ry) * 0.62; x = mx * W; y = (1 - ((1 - my) - oy) / ry) * H; dia = md * W; }
    else { const rx = va / ta, ox = (1 - rx) * (wide ? 0.2 : 0.85); x = (mx - ox) / rx * W; y = my * H; dia = md * W / rx; }
    // the painting is drawn 7% larger than the window (sizeBack), about its middle
    x = W / 2 + (x - W / 2) * 1.07; y = H / 2 + (y - H / 2) * 1.07; dia *= 1.07;
    const mr = cl3(dia * 0.64, 16, 54); /* the picture's moon is a little larger than the painted one it covers */ M1 = x > mr && x < W - mr ? box(x - mr, y - mr, mr * 2, mr * 2) : null;
    // where the painted moon lies against his head (1280, 1366: the moon picture covered the bots' names beside his
    // brain) only the dim painted one stays — far behind, it covers nothing
    if (M1 && !raw && !portrait && A.figScreen && A.figHpx) { /* never on a phone: there the painted moon alone was the complaint */ const fs = A.figScreen, fh = A.figHpx, fw = A.figW, hd = box(fs.x - fw * 0.43, fs.y - fh * 0.5, fw * 0.86, fh * 0.47); if (cut(M1, hd, 14) && (M1.t + M1.b) / 2 > hd.t) M1 = null; } /* beside the head, not above it */
    return M1;
  }
  function lights(v) {
    for (const d of DEST) { if (!(d.pct > 0)) continue; if (d.obj) d.obj.visible = v; d.orb.visible = v && !d.obj; }
    coreOrb.visible = v;
    ringBg.material.visible = v; for (const m of ringFgs) m.material.visible = v; // the look draws its own ring (rg)
  }
  // THE BUYBACK RING IN FRONT OF THE STONE (operator, 2026-10-14: on a phone the stone covered the ring's colours —
  // "it should be in front of the stone, but the stone must stay exactly as it is"): the scene's ring lies under this
  // layer, so with the look on it is drawn here instead, over the stone and under the pumpkin, from the same arcs, and
  // follows the core frame by frame as the scene's ring did
  const rg = $h('.hw-rg'), rgV = new THREE.Vector3(); let rgVer = -1, rgTf = '';
  function ringDraw() {
    const c = toScreen(A.core); rgV.copy(A.core); rgV.x += 0.7 * ringBg.scale.x; const R = Math.abs(toScreen(rgV).x - c.x);
    const tf = 'translate(' + (c.x - R).toFixed(1) + 'px,' + (c.y - R).toFixed(1) + 'px)', sz = (2 * R).toFixed(1) + 'px';
    if (tf + sz !== rgTf) { rgTf = tf + sz; rg.style.transform = tf; rg.style.width = rg.style.height = sz; }
    if (ringVer === rgVer) return; rgVer = ringVer;
    const pt = a => (0.64 * Math.cos(a)).toFixed(4) + ' ' + (-0.64 * Math.sin(a)).toFixed(4);
    rg.innerHTML = '<circle r="0.64" class="b"/>' + DEST.map((d, i) => {
      const m = ringFgs[i], g = m.geometry.parameters, len = -g.thetaLength; if (!m.visible || !(len > 0.0005)) return '';
      if (len > Math.PI * 2 - 0.001) return '<circle r="0.64" stroke="' + d.c + '"/>';
      return '<path stroke="' + d.c + '" d="M' + pt(g.thetaStart) + 'A0.64 0.64 0 ' + (len > Math.PI ? 1 : 0) + ' 1 ' + pt(g.thetaStart - len) + '"/>';
    }).join('');
  }
  // the bots' ghosts ride on the bots' own places, frame by frame (behind the brain they pale, like the bots' names)
  // Small, about the size of the bots' own lights, and there from the first frame the bots are (operator, 2026-10-05:
  // "the ghosts at loading must be much smaller and already be at the brain" — they used to pop in, twice as large,
  // only once the bots' names showed)
  let flying = false, gsz = 0;
  function fly() {
    if (!on) { flying = false; return; } requestAnimationFrame(fly); if (!winBox().width || !A.figHpx) return;
    ringDraw();
    const g = Math.round(cl3(A.figHpx * (portrait ? 0.0525 : 0.0575), 11, 20)); /* 25% up again (operator: "a tiny bit larger") */ if (g !== gsz) { gsz = g; el.style.setProperty('--bg', g + 'px'); }
    for (const [i, w] of WORKERS.entries()) { const q = toScreen(w.pos), e = BG[i], tf = 'translate(' + (q.x - gsz / 2).toFixed(1) + 'px,' + (q.y - gsz * 0.62).toFixed(1) + 'px)', op = (introK * (w.el.classList.contains('under') ? 0.08 : w.pos.z > A.head.z ? 0.95 : 0.38)).toFixed(2); if (e._tf !== tf) e.style.transform = e._tf = tf; if (e._op !== op) e.style.opacity = e._op = op; } /* written only when changed */
  }
  // WHAT STANDS FIRST, WHAT PLAYS LATER (2026-10-11, operator chose "a faster start"): the 42 pictures (915 KB) all came
  // in the first 5 s and held up his first clip on a slow phone (22-24 s). What is seen at the start loads now; the
  // pictures only a scene or a fright shows (the clowns, the skeleton, the hand, every scared/scream/panic frame, ~450
  // KB) come 6 s later, and the director starts no scene before they are all there (laterOk).
  const LATER = /^(stalker|skeleton|hand|clown|balloon)|_(scared|scream|panic|peek|hide|hiss|grab)$/;
  let laterP = null, laterOk = false;
  const pic = i => { i.addEventListener('load', () => { sig = ''; }, { once: true }); i.src = BASE + 'hw/' + i.dataset.hw + '.webp' + Q; };
  function load() {
    for (const root of [el, dl, dw]) root.querySelectorAll('img[data-hw]').forEach(i => { if (!i.getAttribute('src') && !LATER.test(i.dataset.hw)) pic(i); });
    setTimeout(loadLater, 6000);
  }
  function loadLater() {
    if (laterP) return laterP; const ps = [];
    for (const root of [el, dl, dw]) root.querySelectorAll('img[data-hw]').forEach(i => { if (i.getAttribute('src')) return;
      ps.push(new Promise(r => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); })); pic(i); });
    return laterP = Promise.all(ps).then(() => { laterOk = true; });
  }

  // ---- finding free spots (all in window pixels) ----
  const box = (x, y, w, h) => ({ l: x, t: y, r: x + w, b: y + h });
  const cut = (a, b, pad = 0) => a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
  // a piece's place; c = the part of it that must stay free (a thread or a rising balloon may pass behind things)
  // A piece that must go somewhere else fades out and comes up at its new place: moved while seen, it jumped across the
  // scene (operator, 2026-10-05: the phone's moon "goes first to the old one and then to its right place")
  const put = (e, b, c) => {
    clearTimeout(e._mv);
    if (!b) { e.classList.remove('put'); e._b = e._c = null; return; }
    const o = e._b, far = o && e.classList.contains('put') && e.classList.contains('hw-i') && (Math.abs(o.l - b.l) > 8 || Math.abs(o.t - b.t) > 8 || Math.abs((o.r - o.l) - (b.r - b.l)) > 12);
    const go = () => { Object.assign(e.style, { left: b.l + 'px', top: b.t + 'px', width: b.r - b.l + 'px', height: b.b - b.t + 'px' }); e.classList.add('put'); };
    e._b = b; e._c = c || b;
    if (far) { e.classList.remove('put'); e._mv = setTimeout(go, 260); } else go();
  };
  let walls = [], term = null, sig = '', hudB = 60, jokeAt = null;
  function read() {
    const r = win.getBoundingClientRect(); walls = []; term = null;
    for (const e of win.querySelectorAll('.lab, .joke, .hud > *, .ttl > *, .term, .tl, .mtabs, .phase, .rclk, .chart-open, .bt-big')) {
      let b = e.getBoundingClientRect();
      // the joke button changes its width with its words ("TELLING YOU SOMETHING", 240 px) and hides while a clip
      // plays: its widest footprint, at its last place, always stays clear (the hand came up behind it, 1440x900)
      if (e === jokeBtn) { if (b.width >= 2) jokeAt = { cx: (b.left + b.right) / 2 - r.left, t: b.top - r.top, b: b.bottom - r.top }; if (!jokeAt) continue; walls.push({ l: jokeAt.cx - 130, t: jokeAt.t, r: jokeAt.cx + 130, b: jokeAt.b, e }); continue; }
      if (b.width < 2 || b.height < 2) continue;
      const w = { l: b.left - r.left, t: b.top - r.top, r: b.right - r.left, b: b.bottom - r.top, e };
      if (e.classList.contains('term')) term = w; else if (!e.classList.contains('ttl')) walls.push(w);
    }
    // the title itself is bare text inside .ttl: its box comes from a range over the row's contents
    const tt = win.querySelector('.ttl'); if (tt) { const g = document.createRange(); g.selectNodeContents(tt); const b = g.getBoundingClientRect(); if (b.width > 2) walls.push({ l: b.left - r.left, t: b.top - r.top, r: b.right - r.left, b: b.bottom - r.top, e: tt }); }
    hudB = 0; for (const w of walls) if (w.e && w.e.closest('.hud')) hudB = Math.max(hudB, w.b);
    // the scene's own lights are no elements: the destinations' orbs, the buyback ring and the trades' orb keep their room too
    if (A.figHpx) { const o = (v, rad, k) => { const p = toScreen(v); walls.push({ l: p.x - rad, t: p.y - rad, r: p.x + rad, b: p.y + rad, e: null, k }); };
      for (const d of DEST) if (shown(d)) o(d.pos, A.figHpx * (portrait ? 0.07 : 0.1), d.k); o(A.core, A.figHpx * (portrait ? 0.12 : 0.21), 'core'); o(A.src, A.figHpx * 0.06, 'src'); }
    return r;
  }
  const free = (b, pad = 5, withTerm = true) => b.l >= 2 && !walls.some(w => cut(b, w, pad)) && !(withTerm && term && cut(b, term, pad));
  function place() {
    if (!A.figScreen || !A.figHpx) return false;
    const r = read(), W = r.width, H = r.height, fs = A.figScreen, fh = A.figHpx, fw = A.figW, feet = fs.y + fh * 0.405; /* the ground line just in front of his shoes (the figure's box reaches further down) */
    el.style.setProperty('--w', W + 'px'); el.style.setProperty('--h', H + 'px');
    const trunk = box(fs.x - fw * 0.2, fs.y - fh * 0.5, fw * 0.4, fh), head = box(fs.x - fw * 0.43, fs.y - fh * 0.5, fw * 0.86, fh * 0.47); // his trunk and his head: nothing of ours hides behind them
    const taken = [];
    const him = b => cut(b, trunk) || cut(b, head);
    const ok = (b, pad, withTerm, near = 2) => free(b, pad, withTerm) && b.r <= W - 2 && !him(b) && !taken.some(t => cut(b, t, near));
    // --- the clown first (wide screens): behind the log box, his gloves on its top edge, his balloon beside him
    let C = null, Cc = null;
    if (!portrait && term && term.r - term.l > 200) {
      const tw = term.r - term.l, cw = cl3(tw * 0.21, 56, 82), ch = cw * 219 / 230, bw = cw * 1.36;
      for (const f of [0.7, 0.52, 0.84, 0.36, 0.2]) {
        const l = term.l + tw * f - cw / 2, rest = box(l, term.t + 2 - ch, cw, ch);
        if (l >= term.l + 4 && l + cw <= term.r - 4 && l + bw <= W - 4 && ok(box(rest.l, rest.t + ch * 0.12, cw, ch * 0.88), 3, false)) { C = box(l, term.t + 2 - bw, bw, bw); Cc = rest; cl.style.setProperty('--cw', cw + 'px'); break; }
      }
    }
    // a phone has no log box in view: there he comes up behind the row of view tabs, at the bottom of the scene. A wide
    // screen whose log box has no free edge: behind the timeline (operator: "the clown with the balloon is missing")
    if (portrait || !C) {
      const mt = walls.find(w => w.e && w.e.classList.contains(portrait ? 'mtabs' : 'tl'));
      if (mt) {
        const cw = cl3(W * 0.17, 50, 70), ch = cw * 219 / 230, bw = cw * 1.36; let best = null, bestN = 99;
        // phone: between the first and the second column of stations (operator: "between DeFi agent and Giggle pot, not in the middle")
        for (const f of portrait ? [0.345] : [0.62, 0.74, 0.5, 0.86, 0.4]) {
          const l = cl3(W * f - cw / 2, 4, W - bw - 4), rest = box(l, mt.t - ch, cw, ch - 3), n = walls.filter(w => w.e !== mt.e && cut(box(rest.l, rest.t + ch * 0.2, cw, ch * 0.7), w, 2)).length + (term && cut(rest, term, 2) ? 5 : 0);
          if (n < bestN) { bestN = n; best = [l, rest]; if (!n) break; }
        }
        if (best) { C = box(best[0], mt.t + 2 - bw, bw, bw); Cc = bestN ? null : best[1]; cl.style.setProperty('--cw', cw + 'px'); }
      }
    }
    put(cl, C, Cc || (C ? box(-9, -9, 1, 1) : null)); if (Cc) taken.push(Cc);
    // --- the stone platform under his feet (ground, so it asks nobody)
    const dW = cl3(fw * (portrait ? 1.3 : 1.9), 90, portrait ? 280 : 580), dH = dW * 260 / 640;
    put(da, box(fs.x - dW / 2, feet - dH * 0.2, dW, dH));
    // --- the brain pumpkin lives in the buyback ring: the ring charges round it
    { const c = toScreen(A.core), z = cl3(fh * (portrait ? 0.14 : 0.215), 30, 96); put(pkA, box(c.x - z / 2, c.y - z * (portrait ? 0.6 : 0.52), z, z * 260 / 253)); }
    // --- every station wears its costume, on its own light
    const stage = fh * (portrait ? 0.11 : 0.138), SZ = { burnA: 0.92, burnB: 1.05, liq: 1.12, defi: 1.2, giggle: 1.08, creator: 1.15, src: 1.25 };
    for (const o of ORBS) {
      const k = o.dataset.k, d = k === 'src' ? null : D[k]; if (d && !shown(d)) { put(o, null); continue; }
      const c = toScreen(d ? d.pos : A.src), i = o.querySelector('img'), z = cl3(stage * SZ[k], 20, 60), ar = i.naturalWidth ? i.naturalHeight / i.naturalWidth : 1;
      const w = ar > 1.25 ? z / ar * 1.15 : z;
      // it leans away from its label: the label stands right of the light on a wide screen, under it on a phone
      let b = k === 'src' || portrait ? box(c.x - w / 2, c.y - w * ar * (portrait ? 0.66 : 0.54), w, w * ar) : box(c.x - w * 0.64, c.y - w * ar * 0.54, w, w * ar);
      // a phone stacks the buyback ring right over BURN $BOB: the coffin stood half behind the pumpkin — it steps down clear of it
      if (pkA._b && cut(b, pkA._b)) { const d = Math.min(12, pkA._b.b + 2 - b.t); b = box(b.l, b.t + d, b.r - b.l, b.b - b.t); }
      put(o, b);
    }
    // --- the skeleton hand (wide screens): it comes up behind the timeline's top edge
    let H1 = null, Hc = null; const tl = walls.find(w => w.e && w.e.classList.contains('tl'));
    if (!portrait && tl) {
      const hi = hd.querySelector('img'), hw = cl3(H * 0.07, 44, 66), hh = hw * (hi.naturalWidth ? hi.naturalHeight / hi.naturalWidth : 1.7);
      for (const f of [0.76, 0.7, 0.82, 0.64, 0.88, 0.58, 0.94, 0.52, 0.46, 0.4, 0.34]) {
        const l = W * f - hw / 2, rest = box(l, tl.t - hh, hw, hh - 3);
        if (!walls.some(w => w.e !== tl.e && cut(rest, w, 4)) && !(term && cut(rest, term, 4)) && !him(rest) && !taken.some(t => cut(rest, t, 2))) { H1 = box(l, tl.t + 2 - hh, hw, hh); Hc = rest; break; }
      }
      // no free spot (operator: "the skeleton hand still comes, doesn't it?"): it comes up where the least stands before it
      // no free spot on the timeline's edge (1366x768): it rises out of the stone, beside his feet, on the side away from
      // the buyback ring — behind the joke button it was never seen
      // (the clown's resting place does not count: hand and clown never come at the same time, handScene waits for him)
      if (!H1) { const feet = fs.y + fh * 0.36, core = toScreen(A.core), side = core.x > fs.x ? -1 : 1;
        for (const k of [0.62, 0.8, 0.5, 0.95]) { const l = fs.x + side * fw * k - hw / 2, ov = term && l < term.r && l + hw > term.l ? Math.min(feet, term.t) : feet, rest = box(l, feet - hh, hw, ov - (feet - hh) - 3);
          if (rest.l >= 4 && rest.r <= W - 4 && rest.b - rest.t > hh * 0.55 && !walls.some(w => cut(rest, w, 3)) && !(term && cut(rest, term, 0)) && !cut(rest, trunk, 2)) { H1 = box(l, feet + 2 - hh, hw, hh); Hc = rest; break; } } } /* its foot may pass behind the log box's roof (1440x900): the box is drawn over this layer */
      if (!H1) { let bestN = 99; for (const f of [0.7, 0.82, 0.58, 0.9, 0.46]) { const l = W * f - hw / 2, rest = box(l, tl.t - hh, hw, hh - 3), n = walls.filter(w => w.e !== tl.e && cut(rest, w, 2)).length + (term && cut(rest, term, 2) ? 4 : 0) + taken.filter(t => cut(rest, t, 2)).length * 2; if (n < bestN) { bestN = n; H1 = box(l, tl.t + 2 - hh, hw, hh); } } Hc = box(-9, -9, 1, 1); }
    }
    put(hd, H1, Hc); if (Hc) taken.push(Hc);
    // --- wax candles on the candle chart: they stand on the timeline's top edge (wide screens)
    let D1 = null;
    if (EXTRAS && !portrait && tl) {
      const dh = cl3(H * 0.075, 40, 62), dwd = dh * 177 / 200;
      for (const f of [0.9, 0.82, 0.7, 0.58, 0.46, 0.36]) {
        const b = box(W * f - dwd / 2, tl.t + 4 - dh, dwd, dh), c = box(b.l, b.t, dwd, dh - 8);
        if (!walls.some(w => w.e !== tl.e && cut(c, w, 4)) && !(term && cut(c, term, 4)) && !him(c) && !taken.some(t => cut(c, t, 4))) { D1 = b; put(cd, b, c); taken.push(c); break; }
      }
    }
    if (!D1) put(cd, null);
    // --- a moon where the sky has room: left of his head, under the title row
    // with the far night behind it stands where the painting's moon stood (moonBox); where that place lies beside his
    // head (1280, 1366) it takes a free spot of the sky like this — neither painting has a moon of its own any more
    // (operator, 2026-10-06: "on the desktop the moon is still the old one — it must be the one with the face")
    let M1 = BACKDROP ? moonBox(W, H) : null;
    { const top = fs.y - fh * 0.5, gap = top - hudB, mr = cl3(fh * 0.13, 20, 46);
      if (EXTRAS && !M1 && gap > mr * 1.6) for (const fx of portrait ? [0.82, 0.14] : [fs.x / W - fw * 1.05 / W, fs.x / W + fw * 1.0 / W, 0.5]) {
        const b = box(W * fx - mr, hudB + gap * 0.46 - mr, mr * 2, mr * 2); if (ok(b, 6, true)) { M1 = b; break; }
      } }
    // still none (1280, 1366: the sky beside his head is full of names): the free spot of the upper sky nearest to the
    // painting's old moon place, never on the bots' orbit round his brain (their names ride on it)
    if (EXTRAS && BACKDROP && !M1) { const P = moonBox(W, H, true), mr = P ? (P.r - P.l) / 2 : cl3(fh * 0.13, 20, 46), px = P ? (P.l + P.r) / 2 : W * 0.34, py = P ? (P.t + P.b) / 2 : hudB + mr * 2; let best = Infinity;
      const ob = { l: W, t: H, r: 0, b: 0 }, v = new THREE.Vector3(); for (let i = 0; i < 32; i++) { const q = toScreen(orbitPt(i / 32 * Math.PI * 2, v)); ob.l = Math.min(ob.l, q.x); ob.r = Math.max(ob.r, q.x); ob.t = Math.min(ob.t, q.y); ob.b = Math.max(ob.b, q.y); }
      const orb = box(ob.l - 30, ob.t - fh * 0.2, ob.r - ob.l + 60, ob.b - ob.t + fh * 0.4);
      for (let y = hudB + 4; y + mr * 2 <= H * 0.6; y += 8) for (let x = 4; x + mr * 2 <= W - 4; x += 8) { const b = box(x, y, mr * 2, mr * 2), d = Math.hypot(x + mr - px, y + mr - py); if (d < best && !cut(b, orb, 0) && ok(b, 6, true)) { best = d; M1 = b; } } }
    // the same moon on every screen (operator, 2026-10-05: "the phone's moon can be the same as the desktop's"): on a small
    // window it may stand partly behind a button of the title row — better than the painted one alone
    put(mo, M1, M1 ? box(-9, -9, 1, 1) : null); if (M1) taken.push(M1);
    // --- a chain of blocks hangs from the top edge, in a free column (it may pass behind the title row's buttons; its lower half must be free)
    let C1 = null;
    { const chh = Math.max(cl3(H * 0.27, 90, 240), hudB + 80), cw2 = chh * 96 / 300; /* long enough to come out under the title row */
      // EVERY COLUMN IS TRIED (operator, 2026-10-06: "where is the beautiful chain that came down from the top?"): the seven
      // fixed spots it had were all taken once the title row and the pieces grew, so it hung nowhere — now the free
      // column nearest to the first choice
      const want = portrait ? [0.9, 0.08] : [0.6, 0.52, 0.68, 0.44, 0.36, 0.76, 0.28], fits = x => { const b = box(x, -chh * 0.06, cw2, chh), rest = box(b.l, hudB + 2, cw2, b.b - hudB - 2); /* always from the top edge (operator, 2026-10-06), behind the title row (the layer lies under it): only what hangs below the row must be free */ return b.l >= 2 && b.r <= W - 2 && b.b > hudB + 30 && !walls.some(w => cut(rest, w, 5)) && !him(rest) && !taken.some(t => cut(rest, t, 4)) ? [b, rest] : null; };
      let got = null, bd = Infinity; for (const f of want) { const g = fits(W * f - cw2 / 2); if (g) { got = g; break; } }
      if (!got) for (let x = 2; x + cw2 <= W - 2; x += 6) { const g = fits(x), d = Math.abs(x + cw2 / 2 - W * want[0]); if (g && d < bd) { bd = d; got = g; } }
      if (got) { C1 = got[0]; put(hc, got[0], got[1]); taken.push(got[1]); } }
    if (!C1) put(hc, null);
    sizeBack();
    return true;
  }
  const sigNow = () => { const r = win.getBoundingClientRect(), t = win.querySelector('.term'), tb = t ? t.getBoundingClientRect() : null; return [r.width | 0, r.height | 0, portrait, tb ? (tb.top - r.top) | 0 : 0, tb ? tb.width | 0 : 0, (A.figHpx || 0) | 0].join('|'); };

  // ---- the destinations' windows ----
  let dKey = '';
  function detailDecor() {
    const open = on && detail.classList.contains('on');
    if (!open) { if (dKey) { dKey = ''; dl.classList.remove('on', 'go'); dw.classList.remove('on'); } return; }
    loadLater(); // a window opened in the first seconds: its peeking ghost or clown is fetched now
    const r = win.getBoundingClientRect(), d = detail.getBoundingClientRect(), b = { l: d.left - r.left, t: d.top - r.top, r: d.right - r.left, b: d.bottom - r.top };
    if (b.r - b.l < 40) return;
    const dp = dl.querySelector('.hw-dp'), ds = dl.querySelector('.hw-ds'), pw = portrait ? 46 : 54, ph = pw * 1.1;
    dl.classList.toggle('top', portrait);
    // a phone's window is a sheet at the bottom: somebody looks over its top edge. A wide screen's stands at the left: around its right edge.
    if (portrait) Object.assign(dp.style, { left: b.r - pw - 26 + 'px', top: b.t + 3 - ph * 0.8 + 'px', width: pw + 'px', height: ph * 0.8 + 'px' });
    else Object.assign(dp.style, { left: b.r - 3 + 'px', top: b.t + 30 + 'px', width: pw * 0.66 + 'px', height: ph + 'px' });
    dp.style.setProperty('--pw', pw + 'px');
    Object.assign(dw.style, { left: b.r - 92 + 'px', top: b.t + 'px' });
    const room = !portrait && b.b + 78 < (term ? term.t : r.height - 120);
    ds.style.display = room ? '' : 'none'; if (room) Object.assign(ds.style, { left: b.l + (b.r - b.l) * 0.3 - 14 + 'px', top: b.b - 1 + 'px' });
    const k = detail.dataset.k || 'x';
    if (k !== dKey) {
      dKey = k; const who = Math.random() < 0.5 ? 'clown' : 'ghost'; dl.dataset.who = who; frame(dl, '', who);
      dl.classList.remove('go'); void dl.offsetWidth; dl.classList.add('on', 'go'); dw.classList.add('on');
      after(2500, () => { if (dKey === k) frame(dl, who === 'clown' ? 'grin' : 'peek', who); });
      after(4300, () => { if (dKey === k && who === 'clown') { frame(dl, 'blink', who); after(170, () => frame(dl, 'grin', who)); } });
    }
  }
  new MutationObserver(() => detailDecor()).observe(detail, { attributes: true, attributeFilter: ['class', 'data-k'] });

  // ---- the life of the cast: timers that die with the switch ----
  const T = new Set();
  const after = (ms, fn) => { const id = setTimeout(() => { T.delete(id); if (on) fn(); }, ms); T.add(id); return id; };
  let hold = false; // checks only: no new scene while a frame rate is measured (halloween.mjs rule 14, 2026-10-06)
  const live = () => on && !hold && !document.hidden && win.offsetWidth > 0 && sig !== '';
  const loop = (min, max, fn, first) => { const go = () => { if (live()) fn(); after(R(min, max), go); }; after(first == null ? R(min, max) : first, go); };
  let scared = false, ghOn = false;
  // A FRIGHT, not a hop (operator, 2026-10-05: "the symbols must not hop when one moves over them, they must do the
  // scared phase"): every costume has a frightened face — the pumpkin screams, the cat hisses, skull, coffin, cauldron,
  // pail and spider stare in terror, the bat wraps itself in its wings — with one short shiver as it starts
  const FEAR = new Map([[pkA, 'scream'], [cat, 'hiss']]);
  for (const o of ORBS) if (!FEAR.has(o) && o.querySelector('.hw-s')) FEAR.set(o, 'scared');
  const batO = $h('.hw-o[data-k="src"]');
  function fright(o, v) {
    if (!o) return;
    if (o === batO) o.classList.toggle('hw-fr', v && !o.classList.contains('fly')); else frame(o, v ? FEAR.get(o) || '' : '');
    if (v) { o.classList.remove('hw-sv'); void o.offsetWidth; o.classList.add('hw-sv'); clearTimeout(o._sv); o._sv = setTimeout(() => o.classList.remove('hw-sv'), 520); }
  }
  const jolt = (e, wait = 0) => { if (!e || !e._b) return; setTimeout(() => { fright(e, true); clearTimeout(e._fo); e._fo = setTimeout(() => { if (!scared) fright(e, false); }, 1700); }, wait); };
  function scare(v) {
    // they all take fright when a clown shows (operator), one after another within a moment
    if (v !== scared) for (const o of [pkA, ...ORBS]) { clearTimeout(o._fo); if (v) setTimeout(() => { if (scared) fright(o, true); }, Math.random() * 380); else fright(o, false); }
    scared = v;
    if (ghOn) frame(gh, v ? 'hide' : '');
  }
  // the clown: balloon first, then the gloves and the eyes, the grin, a blink, and down again
  function clownScene() {
    if (!cl._b || cl.classList.contains('act') || win.classList.contains('in-moment')) return false;
    if (stale(cl) && !cl._b) return false;
    cl.classList.add('act', 'ball'); frame(cl, '');
    after(1900, () => cl.classList.add('up1'));
    after(3900, () => { scare(true); const bu = cl.querySelector('.hw-burst'); bu.classList.add('go'); after(2600, () => bu.classList.remove('go')); });
    after(4900, () => cl.classList.add('up2'));
    after(6000, () => frame(cl, 'grin'));
    after(7500, () => frame(cl, 'blink')); after(7680, () => frame(cl, 'grin'));
    after(9300, () => cl.classList.remove('up1', 'up2', 'ball'));
    after(10800, () => { frame(cl, ''); scare(false); cl.classList.remove('act'); });
    return true;
  }
  // THE BAT CARRIES A TRADE: it leaves its post at TRADES, flies to the brain pumpkin in the buyback ring (the way the
  // tax of every trade goes) and back
  const bat = $h('.hw-o[data-k="src"]');
  function batRun() {
    if (!bat._b || !pkA._b || bat.classList.contains('fly') || scared) return false;
    const dx = (pkA._b.l + pkA._b.r) / 2 - (bat._b.l + bat._b.r) / 2, dy = pkA._b.t - (bat._b.t + bat._b.b) / 2 - 6;
    bat.style.setProperty('--fx', dx + 'px'); bat.style.setProperty('--fy', dy + 'px'); bat.classList.remove('hw-fr'); bat.classList.add('fly');
    after(2600, () => { pkA.classList.add('blip'); after(500, () => pkA.classList.remove('blip')); });
    after(6400, () => bat.classList.remove('fly'));
    return true;
  }
  // THE GHOST OF WHAT WAS BURNED: it rises out of the skull at the BOBAI burn and floats away through the window,
  // dragging its chain of blocks; the cat hisses as it passes
  function roam() {
    if (ghOn || !A.figScreen || REDUCED) return false; const r = win.getBoundingClientRect(), W = r.width, H = r.height;
    const gs = cl3(A.figHpx * 0.2, 38, 68), sk = $h('.hw-o[data-k="burnA"]')._b, secs = cl3(W / 46, 12, 26);
    // from the skull (or, where the burn has no light, from the edge) to the far side, a little upward
    const x0 = sk ? (sk.l + sk.r) / 2 - gs / 2 : W + 12, y0 = sk ? sk.t - gs * 0.4 : cl3(R(hudB + 8, A.figScreen.y - A.figHpx * 0.1), 44, H * 0.55), ltr = x0 < W / 2;
    const dx = ltr ? W - x0 + gs + 24 : -(x0 + 2 * gs + 24), dy = cl3(hudB + 30 - y0, -H * 0.2, H * 0.12);
    ghOn = true; frame(gh, scared ? 'hide' : ''); gh.classList.toggle('rtl', !ltr); gh.classList.add('run');
    Object.assign(gh.style, { width: gs + 'px', top: y0 + 'px', left: x0 + 'px', transition: 'none', transform: 'translate(0,0) scale(.3)', opacity: '0' });
    void gh.offsetWidth;
    Object.assign(gh.style, { transition: 'transform ' + secs + 's cubic-bezier(.3,0,.7,1), opacity 1.6s ease', transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1)', opacity: '.94' });
    after(secs * 420, () => { if (!scared) { frame(cat, 'hiss'); after(1300, () => { if (!scared) frame(cat, ''); }); } });
    // it wails twice on its way (the frame with the wide mouth)
    after(secs * 280, () => { if (!scared) frame(gh, 'peek'); }); after(secs * 400, () => { if (!scared) frame(gh, ''); }); after(secs * 600, () => { if (!scared) frame(gh, 'peek'); }); after(secs * 720, () => { if (!scared) frame(gh, ''); });
    after(secs * 1000 - 1700, () => { gh.style.opacity = '0'; }); after(secs * 1000 + 100, () => { ghOn = false; gh.classList.remove('run'); });
    return true;
  }
  // A PHONE: THE HAND STEALS THE MOON (operator, 2026-10-05: "the hand must come on the phone too — maybe it grabs the
  // moon?"): a skeleton hand reaches down from the top edge, closes round the moon, everybody takes fright, and it pulls
  // the moon up out of the window; a little later the moon is back in its place. The phone's painting has no moon of
  // its own any more (hw/back-tall.webp), so nothing stays behind.
  let mhOn = false;
  // THE MOON THROWN AT HIS HEAD (2026-10-06, operator: "the hand grabs the moon — the moon panics — pulls it up to just
  // under the top edge and throws it at BOBAI's head; he feels it, and the moon bounces back to where it was"). The arm is
  // the hand picture's own bones, stretched up past the top edge, so it never ends in the air. Only while BOBAI stands
  // still, and his own next move waits for the scene: nothing he does is cut. The moon flies in a layer in front of him
  // (a copy; the one in the sky waits hidden) and comes home on an arc.
  const OUCH_LINES = ['Ouch! Who throws things at a working brain?', 'Hey! That hurt. Back to work, everyone.', 'Ow! Careful, this brain runs the burns.', 'Ouch! Halloween is getting rough.', 'Hey! I felt that in every neuron.'];
  const headHit = from => { const fs = A.figScreen, fh = A.figHpx, fw = A.figW; return fs && fh ? { x: fs.x + (from < fs.x ? -1 : 1) * fw * 0.2, y: fs.y - fh * 0.5 + fh * 0.12 } : null; };
  function pow(x, y) { const p = document.createElement('div'); p.className = 'hw-pow'; p.style.left = x + 'px'; p.style.top = y + 'px'; p.innerHTML = '<i></i>'.repeat(6); flyL.appendChild(p); setTimeout(() => p.remove(), 1300); }
  function moonHome(m) { // the moon in the sky shows again, calm, where it always was
    mo.style.transition = 'none'; mo.style.transform = ''; mo.style.opacity = ''; flyL.querySelectorAll('.hw-flm').forEach(f => f.remove());
    after(600, () => { frame(mo, ''); mo.classList.remove('hw-pan'); scare(false); }); after(1600, () => { mhOn = false; });
  }
  // THE HIT LANDS ON HIS STANDING POSE (2026-10-06, the head-rub clips hub-ouch / hub-ouch-v3): a move only starts
  // when the take before it comes home, so the throw waits — the moon held up at the edge, panicking — until his rest
  // take is `lead` seconds from its end (the flight's length), at most 12 s; then his head-rub follows the hit at once
  // WHILE HE TALKS THE THROW WAITS (2026-10-07, operator: "twice the skeleton had trouble with the moon — BOBAI was just
  // talking and the moon never reached his head"): a line that began during the scene held the throw back for good;
  // now the moon waits, panicking, until the sentence is over (12 s at most), then it flies
  const homeSoon = (fn, lead, t0 = performance.now()) => {
    if (!on) return;
    const rest = VID.on && VID.cur && /^(rest|idle)/.test(VID.cur), left = rest && VID.v ? (VID.v.duration || 8) - VID.v.currentTime : 0;
    const talk = performance.now() < LIFE.sayUntil; // a line still up (its bubble, or held for a move)
    // (a move a line brought with it is waited out the same way: he comes home to rest, then the hit)
    // a MOVE of his (or the chain's) calls the throw off at once — it used to be waited out, up to 12 s with the moon held
    // up in view (2026-10-11, ouchsync.mjs: a 'think' came in and the hit landed 15.9 s after the grab); fn's throwOk says
    // no and the moon floats home
    // (a busy moment of under 2.5 s is waited out: on live a short one at the very start called the throw off, 2026-10-11)
    if (performance.now() - t0 > 12000 || (ownBusy() && performance.now() - t0 > 2500) || !(talk || ownBusy() || (rest && left >= lead))) return fn();
    after(100, () => homeSoon(fn, lead, t0));
  };
  // THE THROW MEETS THE END OF HIS TAKE, NOT A WAIT (2026-10-11, operator: "when the skeleton throws the moon at BOBAI's
  // head, the animation comes very late"; ouchsync.mjs: ready at 4.3 s, the hit at 7.6-10 s — it hung 3-6 s with the
  // moon, waiting for his rest take to end, since a take is never cut). The scene now starts unseen, the moment his take
  // has just the time left the scene needs to get ready (ready .. ready + 0.3 s): it comes, grabs, and throws on the
  // beat. A move of his or a still figure: it starts at once and homeSoon waits as before (at most 10 s unseen).
  const restFits = (ready, go, t0 = performance.now()) => {
    if (!on) return;
    const rest = VID.on && VID.cur && /^(rest|idle)/.test(VID.cur), left = rest && VID.v ? (VID.v.duration || 8) - VID.v.currentTime : -1;
    // the rest moments are 4.5-5 s since 2026-10-11 (shorter than a scene's run-up): the beat may be the end of the NEXT
    // one too — the one preloaded in the spare (vidPreload), its length known
    const sp = VID.spare, nx = rest && sp && sp._c && /^rest/.test(sp._c) && sp.duration ? left + sp.duration : -1;
    const fits = x => x >= ready && x <= ready + 0.3;
    if (!VID.on || fits(left) || fits(nx) || performance.now() - t0 > 10000) return go();
    after(100, () => restFits(ready, go, t0));
  };
  // the throw is decided when the wind-up starts, and his ouch queued right then (2026-10-11, ouchsync.mjs on live: queued
  // only at the release, 0.3 s later, a late timer let his rest moment end first — a new one began and the hit landed
  // on it, the ouch 4.5 s behind). Only a MOVE of his or a scene of the chain calls the throw off (a sentence does not).
  const throwOk = m => !!headHit((m.l + m.r) / 2) && !ownBusy() && !win.classList.contains('in-moment') && !detail.classList.contains('on');
  // THE HIT ON HIS FLINCH (2026-10-11, ouchsync.mjs on live: the hit landed anywhere from his rest moment's last frame to
  // 0.78 s into the ouch, by when the timer fired): the ouch takes flinch 0.25-0.65 s in, so the throw (wind-up + flight,
  // `run` s) starts when it lands HIT_AT s after his take ends
  const HIT_AT = 0.4, beatMs = run => { const r = VID.on && VID.cur && /^(rest|idle)/.test(VID.cur) && VID.v ? (VID.v.duration || 8) - VID.v.currentTime : 0; return Math.max(0, (r + HIT_AT - run) * 1000); };
  function throwMoon(m, lift, release, start = null, spin0 = 0, pre = false) {
    const mx = (m.l + m.r) / 2, my = (m.t + m.b) / 2, h = headHit(mx), sx = start ? start.x : 0, sy = start ? start.y : lift;
    release();
    // pre: the ouch is queued already (VID.want) — that is no move of his that calls it off
    // a throw not planned at the wind-up (pre) never happens: it would land off his beat (2026-10-11, live: three hits in
    // the middle of a rest moment)
    if (!h || !pre || win.classList.contains('in-moment') || detail.classList.contains('on')) { // no throw, the moon floats home
      if (pre && VID.want && /ouch/.test(VID.want.c || '')) VID.want = null; // and no ouch without a hit
      mo.style.transition = 'transform 1.6s cubic-bezier(.3,.7,.4,1)'; mo.style.transform = ''; after(1700, () => moonHome(m)); return;
    }
    // the copy in front of him, at the moon's lifted spot; the sky's moon hides meanwhile
    const c = document.createElement('div'); c.className = 'hw-flm'; c.innerHTML = mo.querySelector('.hw-s').outerHTML;
    Object.assign(c.style, { left: m.l + 'px', top: m.t + 'px', width: m.r - m.l + 'px' }); flyL.appendChild(c);
    mo.style.transition = 'none'; mo.style.opacity = '0'; mo.style.transform = '';
    const dx = h.x - mx, dy = h.y - my, spin = dx > 0 ? 1 : -1;
    // THE FLIGHT TIMED BY HIS VIDEO'S CLOCK (2026-10-11): the slow laptop's timers moved the hit ±0.4 s; the flight's
    // length is read off the video at the release — what is left of his rest moment, or how far the ouch already is —
    // so it lands HIT_AT s into the ouch whatever the timers did (0.5-1.2 s, 0.76 nominal)
    const vc = VID.on && VID.v && VID.cur ? (/ouch/.test(VID.cur) ? -VID.v.currentTime : /^(rest|idle)/.test(VID.cur) ? (VID.v.duration || 8) - VID.v.currentTime : null) : null;
    const fly = pre && vc != null ? Math.round(Math.min(1200, Math.max(500, (vc + HIT_AT) * 1000))) : 760;
    // AN ARC, NOT A LINE (2026-10-06, operator: "the moon is thrown oddly" — on a phone the moon sits just above him and
    // the straight flight was a short drop): up over the top of the throw, then down onto his head
    const apex = Math.max(Math.min(sy, dy) - Math.max(50, Math.abs(dx - sx) * 0.35), 4 - m.t); // never over the top edge (the skeleton throws from up there)
    const go = c.animate([{ transform: `translate(${sx}px,${sy}px) rotate(${spin0}deg)`, easing: 'cubic-bezier(.2,.6,.4,1)' },
      { transform: `translate(${sx + (dx - sx) * 0.45}px,${apex}px) rotate(${spin * 250}deg)`, offset: 0.42, easing: 'cubic-bezier(.6,0,.9,.6)' },
      { transform: `translate(${dx}px,${dy}px) rotate(${spin * 540}deg)` }], { duration: fly, fill: 'forwards' });
    go.onfinish = () => {
      if (!on) return;
      pow(h.x, h.y); ouch(spin); speak(pick(OUCH_LINES), 3400); LIFE.quietSince = Date.now();
      // it bounces off him and back home on an arc, spinning the other way
      const back = c.animate([{ transform: `translate(${dx}px,${dy}px) rotate(${spin * 540}deg)` }, { transform: `translate(${dx * 0.5}px,${Math.min(dy, 0) * 0.5 - 70}px) rotate(${spin * 300}deg)`, offset: 0.45 }, { transform: 'translate(0px,0px) rotate(0deg)' }], { duration: 1350, easing: 'cubic-bezier(.2,.75,.35,1)', fill: 'forwards' });
      back.onfinish = () => moonHome(m);
    };
  }
  function moonGrab() {
    if (!portrait || mhOn || !mo._b || !mo.classList.contains('put') || +getComputedStyle(mo).opacity < 0.99 || REDUCED || !stands()) return false;
    mhOn = true; // the stage is taken, also while the scene waits unseen for its beat (restFits)
    LIFE.next = Math.max(LIFE.next, performance.now() + 36e3); // and his own moves wait from now on (one in the unseen wait called the throw off)
    restFits(4.7, () => { // ready at 4.0 s with 0.7-1.0 s of his take left: the throw starts on the beat (beatMs)
    if (!portrait || !mo._b || !mo.classList.contains('put') || +getComputedStyle(mo).opacity < 0.99 || !stands()) { mhOn = false; return; }
    const m = mo._b, hi = mh.querySelector('.hw-mhi img'), hw = (m.r - m.l) * 1.3, hh = hw * (hi.naturalWidth ? hi.naturalHeight / hi.naturalWidth : 1.8);
    read(); const reach = (m.t + m.b) / 2 + hw * 0.2 - hh, lift = Math.min(-10, hudB + 6 - m.t); // fingertips at the moon's middle; lifted to just under the title row (behind it the moon was hidden)
    mhOn = true; frame(mh, ''); frame(mo, ''); for (const c of moveTakes('ouch')) prefetchClip(c); // his head-rub, ready for the hit
    LIFE.next = Math.max(LIFE.next, performance.now() + 26e3); // his own next move waits for the scene (the throw may wait up to 12 s)
    Object.assign(mh.style, { left: (m.l + m.r) / 2 - hw / 2 + 'px', width: hw + 'px', transition: 'none', transform: 'translateY(' + (-hh - 12) + 'px)' });
    void mh.offsetWidth; mh.classList.add('on');
    Object.assign(mh.style, { transition: 'transform 2s cubic-bezier(.25,.7,.3,1)', transform: 'translateY(' + reach + 'px)' });
    after(2100, () => { frame(mh, 'grab'); frame(mo, 'panic'); mo.classList.add('hw-pan'); scare(true); });
    after(2700, () => { const go = 'transform 1s cubic-bezier(.45,0,.3,1)'; Object.assign(mh.style, { transition: go, transform: 'translateY(' + (reach + lift) + 'px)' }); Object.assign(mo.style, { transition: go, transform: 'translateY(' + lift + 'px)' }); });
    const away = (A.figScreen ? A.figScreen.x : 0) > (m.l + m.r) / 2 ? -26 : 26, wind = { x: away, y: lift - 22 };
    after(4000, () => homeSoon(() => {
      const pre = throwOk(m); if (pre) setPose('ouch', 6); // decided and queued at the wind-up (throwOk)
      after(beatMs(1.05), () => { // started so the hit lands HIT_AT s into his ouch (wind-up 0.29 + flight 0.76)
      // the wind-up: hand and moon pull back, away from him, then the throw (the flight leaves from there)
      const w = 'transform .28s cubic-bezier(.3,0,.5,1)';
      Object.assign(mh.style, { transition: w, transform: `translate(${away}px,${reach + lift - 22}px)` }); Object.assign(mo.style, { transition: w, transform: `translate(${away}px,${lift - 22}px)` });
      after(290, () => throwMoon(m, lift, () => { // the hand lets go and goes back up, empty
      frame(mh, ''); Object.assign(mh.style, { transition: 'transform 1.3s cubic-bezier(.6,0,.85,.35)', transform: 'translateY(' + (-hh - 40 - m.b) + 'px)' });
      after(1400, () => mh.classList.remove('on'));
    }, wind, 0, pre)); }); }, 1.5));
    });
    return true;
  }
  // THE DESKTOP: A WHOLE SKELETON (2026-10-06, operator: "a skeleton comes down and grabs the moon with both arms and hands,
  // the moon panics, up to just under the top edge, then it throws it at BOBAI's head"). It hangs head-first on its rope,
  // the rope continued up past the top edge. The moon sits between its hands and behind them, so the finger bones close
  // over its rim (the picture's hands are open and curled already: no second picture, nothing jumps). Its hands' gap is
  // 46% of its width, just under the skull (measured on hw/skeleton.webp).
  function skelGrab() {
    if (portrait || mhOn || !mo._b || !mo.classList.contains('put') || +getComputedStyle(mo).opacity < 0.99 || REDUCED || !stands()) return false;
    const si = skl.querySelector('.hw-sklb'); if (!si.naturalWidth) return false;
    mhOn = true; // the stage is taken from now on, also while the scene waits unseen for its beat (restFits)
    LIFE.next = Math.max(LIFE.next, performance.now() + 37e3); // and his own moves wait from now on: one started in the unseen wait called the throw off
    restFits(5.0, () => { // ready at 4.3 s with 0.7-1.0 s of his take left: the throw starts on the beat (beatMs)
    if (portrait || !mo._b || !mo.classList.contains('put') || +getComputedStyle(mo).opacity < 0.99 || !stands()) { mhOn = false; return; }
    const m = mo._b, d = m.r - m.l, sw = d / 0.46, sh = sw * si.naturalHeight / si.naturalWidth, cx = (m.l + m.r) / 2, cy = (m.t + m.b) / 2;
    // lifted to just under the title row, not behind it (2026-10-06: held at the very top edge, the title row hid it)
    read(); const reach = cy - sh * 0.905, lift = Math.min(-10, hudB + 6 - m.t); // the moon's middle at the hands
    mhOn = true; frame(mo, ''); for (const c of moveTakes('ouch')) prefetchClip(c); // his head-rub, ready for the hit
    LIFE.next = Math.max(LIFE.next, performance.now() + 27e3); // his own next move waits for the scene (the throw may wait up to 12 s)
    Object.assign(skl.style, { left: cx - sw / 2 + 'px', width: sw + 'px', transition: 'none', transform: 'translateY(' + (-sh - 30) + 'px) rotate(0deg)' });
    void skl.offsetWidth; skl.classList.add('on');
    Object.assign(skl.style, { transition: 'transform 2.4s cubic-bezier(.25,.7,.3,1)', transform: 'translateY(' + reach + 'px) rotate(0deg)' });
    after(2500, () => { frame(mo, 'panic'); mo.classList.add('hw-pan'); scare(true); skl.classList.add('hold'); });
    after(3100, () => { const go = 'transform 1.1s cubic-bezier(.45,0,.3,1)'; Object.assign(skl.style, { transition: go, transform: 'translateY(' + (reach + lift) + 'px) rotate(0deg)' }); Object.assign(mo.style, { transition: go, transform: 'translateY(' + lift + 'px)' }); });
    // the swing: it leans toward him from its rope, and lets go
    const toward = (A.figScreen ? A.figScreen.x : cx) > cx ? -1 : 1;
    // THE SWING CARRIES THE MOON (2026-10-06, operator: "the throw is not quite right — the moon and the hands"): the moon
    // turns with the skeleton about the same point of its rope (600 px above its top, .hw-skl transform-origin), and
    // the flight starts where the hands hold it at the moment they let go
    const pivotY = reach - 600, ang = toward * 6, /* 6 deg on the long rope is about 100 px at the hands (14 flung them 240 px) */ rad = ang * Math.PI / 180;
    const held = { x: cx + (0 * Math.cos(rad) - (cy + lift - (pivotY + lift)) * Math.sin(rad)) - cx, y: (pivotY + lift) + (0 * Math.sin(rad) + (cy + lift - (pivotY + lift)) * Math.cos(rad)) - cy };
    after(4300, () => homeSoon(() => {
      const pre = throwOk(m); if (pre) setPose('ouch', 6); // decided and queued at the wind-up (throwOk)
      after(beatMs(1.06), () => { // started so the hit lands HIT_AT s into his ouch (swing 0.3 + flight 0.76)
      const sw = 'transform .32s cubic-bezier(.4,0,.6,1)';
      skl.style.transition = sw; skl.style.transform = 'translateY(' + (reach + lift) + 'px) rotate(' + ang + 'deg)';
      Object.assign(mo.style, { transition: sw, transformOrigin: `${cx - m.l}px ${pivotY - m.t}px`, transform: 'translateY(' + lift + 'px) rotate(' + ang + 'deg)' });
      after(300, () => { mo.style.transformOrigin = ''; throwMoon(m, lift, () => { // it lets go and climbs back up its rope, empty-handed
      skl.classList.remove('hold');
      Object.assign(skl.style, { transition: 'transform 1.6s cubic-bezier(.6,0,.85,.35)', transform: 'translateY(' + (-sh - 60) + 'px) rotate(0deg)' });
      after(1700, () => skl.classList.remove('on'));
    }, held, ang, pre); });
    }); }, 1.5));
    });
    return true;
  }
  // the hand comes up behind the timeline, gropes, grabs twice, and is gone
  // a scene looks once more at its spot before it starts: placed while the joke button stood elsewhere, the hand came up
  // behind it, unseen (1440x900, 2026-10-05)
  const stale = e => { read(); if (e._c && walls.some(w => cut(e._c, w, 1))) { sig = ''; since = Math.max(since, 2); tick(); return true; } return false; };
  function handScene() {
    if (portrait) return moonGrab();
    if (!hd._b || hd.classList.contains('up') || cl.classList.contains('act')) return false;
    if (stale(hd) && !hd._b) return false;
    hd.classList.add('up'); frame(hd, '');
    after(1600, () => frame(hd, 'grab')); after(2000, () => frame(hd, '')); after(2500, () => frame(hd, 'grab')); after(3000, () => frame(hd, ''));
    after(3900, () => hd.classList.remove('up'));
    return true;
  }
  // the clown behind BOBAI (operator, 2026-10-05: "sometimes a clown is behind BOBAI and wants to grab him — his head,
  // his hands and fingers show, BOBAI notices nothing; he may only come while BOBAI stands"): he rises behind him (the
  // layer lies under the figure), closes his fingers twice and sinks; the moment BOBAI starts a move he is gone
  const stands = () => !ownBusy() && !(VID.on && VID.cur && /^idle/.test(VID.cur)) && !win.classList.contains('in-moment') && !win.classList.contains('talking') && !detail.classList.contains('on');
  let grabT = 0;
  function grabEnd(fast) {
    // the fade is set here, inline: the walk's own transition (transform only) sat on the element and took the CSS fade
    // with it — he was gone in one frame (2026-10-07, operator: "at the end he is gone within a millisecond")
    clearInterval(grabT); grabT = 0; grab.style.transition = `opacity ${fast ? 0.7 : 1.4}s ease`;
    grab.classList.toggle('fast', !!fast); grab.classList.remove('on', 'sneak'); if (scared && !cl.classList.contains('act')) scare(false);
    if (CLOWN.cur) { CLOWN.cur.onended = null; clearInterval(CLOWN.stopT); if (fast) CLOWN.cur.pause(); }
    after(1600, () => { if (!grabT) grab.classList.remove('vid'); });
    after(1600, () => { if (!grabT) { Object.assign(grab.style, { transition: '', transform: '' }); Object.assign(grab.querySelector('.hw-grabm').style, { transition: '', transform: '' }); } });
  }
  // HE SNEAKS UP (2026-10-06, operator: "the big clown behind BOBAI should really creep up: first slowly climb up the
  // gravestone, then behind BOBAI, then reach as if to grab him — he could, but he does not"). Everything of him below
  // the stone's back rim is clipped away while he climbs, so he pulls himself up from behind the stone; the clip moves
  // with him (same duration, same easing). He leaves at once, quietly, when BOBAI starts a move.
  function grabStill() {
    if (grabT || !A.figScreen || cl.classList.contains('act') || !stands()) return false;
    // a whole figure with legs and shoes, standing BEHIND BOBAI on the stone, a head taller and half a step to the side
    // (operator: "he shall stand behind BOBAI, with legs and all")
    const r = win.getBoundingClientRect(), fs = A.figScreen, fh = A.figHpx, fw = A.figW, gi = grab.querySelector('img'), ar = gi.naturalWidth ? gi.naturalWidth / gi.naturalHeight : 0.7;
    const ghh = Math.min(fh * 1.24, fs.y + fh * 0.39 - Math.max(4, portrait ? hudB - 6 : 4)), gw = ghh * ar, side = fs.x > r.width / 2 ? -1 : 1;
    const feet = fs.y + fh * 0.39, rim = feet - fh * 0.05, below = feet - rim; // his soles stand on the stone's far half
    const x1 = cl3(fs.x - gw / 2 + side * fw * 0.3, 2, r.width - gw - 2);
    // he climbs up where nothing of the terminal stands (at 1440 the right side was the buyback ring and its pumpkin): his
    // upper half beside the stone must be free, on his side first, then the other; with neither, straight up behind BOBAI
    read();
    // (each side scored by how much of his upper half lies over the terminal's labels and lights; the smaller wins, and above a
    // fifth of it covered on both sides he rises behind BOBAI instead)
    const climbAt = s2 => cl3(fs.x - gw / 2 + s2 * fw * 1.05, 2, r.width - gw - 2);
    const covered = x => { const b = box(x + gw * 0.15, feet - ghh, gw * 0.7, ghh * 0.6), A0 = (b.r - b.l) * (b.b - b.t); let a = 0;
      for (const w of walls) { const ix = Math.min(b.r, w.r) - Math.max(b.l, w.l), iy = Math.min(b.b, w.b) - Math.max(b.t, w.t); if (ix > 0 && iy > 0) a += ix * iy; } return a / A0; };
    const tries = [side, -side].map(climbAt).map(x => [x, covered(x)]).sort((p, q) => p[1] - q[1]);
    const x0 = tries[0][1] < 0.2 ? tries[0][0] : x1, dx = x1 - x0; (window.__btClimb = window.__btClimb || []).push(tries.map(t => t.map(v => +v.toFixed(2)))); // for checks
    // the window he shows in ends at the stone's back rim (overflow hidden); inside it he rises and sinks, and the window
    // itself walks him sideways — transforms only, nothing repainted (an animated clip-path redrew him every frame and the
    // frame rate fell, rule 14 at 1440)
    const gm = grab.querySelector('.hw-grabm'), low = ghh * 0.86;
    const at = (x, y, ms, ease) => { const tr = ms ? `transform ${ms}ms ${ease}` : 'none'; Object.assign(grab.style, { transition: tr, transform: `translateX(${x}px)` }); Object.assign(gm.style, { transition: tr, transform: `translateY(${y}px)` }); };
    Object.assign(grab.style, { width: gw + 'px', height: ghh - below + 'px', left: x0 + 'px', top: feet - ghh + 'px' }); gm.style.height = ghh + 'px';
    at(0, low, 0); frame(grab, ''); grab.classList.remove('fast', 'sneak'); void grab.offsetWidth; grab.classList.add('on');
    LIFE.next = Math.max(LIFE.next, performance.now() + 16e3); // his own next move waits for the scene
    const t0 = performance.now(); let step = 0;
    grabT = setInterval(() => {
      const t = performance.now() - t0;
      // he stays while BOBAI only SPEAKS (operator, 2026-10-05: "BOBAI said something and he was gone at once — he should stay");
      // he leaves, quietly, when BOBAI starts a move or a scene of the chain takes the stage
      if (!on || ownBusy() || win.classList.contains('in-moment')) return grabEnd(true);
      // the climb: the hair, then the eyes over the rim; a look; then he pulls himself up
      if (step === 0 && t > 300) { step = 1; at(0, low * 0.62, 1500, 'cubic-bezier(.3,.6,.4,1)'); }
      if (step === 1 && t > 2700) { step = 2; at(0, 0, 1700, 'cubic-bezier(.5,0,.3,1)'); }
      // on tiptoe behind him
      if (step === 2 && t > 4600) { step = 3; grab.classList.add('sneak'); at(dx, 0, 2500, 'cubic-bezier(.45,0,.55,1)'); }
      if (step === 3 && t > 7100) { step = 4; grab.classList.remove('sneak'); }
      if (t > 6900 && t < 9800 && !scared) scare(true); // everybody sees him — except BOBAI
      if (step >= 4 && step < 6) frame(grab, (t > 7500 && t < 8200) || (t > 8800 && t < 9600) ? 'grab' : '');
      // he could, and he does not: back the way he came, and down behind the stone
      if (step === 4 && t > 10100) { step = 5; if (scared && !cl.classList.contains('act')) scare(false); grab.classList.add('sneak'); at(0, 0, 2300, 'cubic-bezier(.45,0,.55,1)'); }
      if (step === 5 && t > 12500) { step = 6; frame(grab, ''); grab.classList.remove('sneak'); at(0, low, 1500, 'cubic-bezier(.5,0,.8,.5)'); }
      if (step === 6 && t > 14200) grabEnd(false);
    }, 200);
    return true;
  }
  // THE BIG CLOWN, ANIMATED (2026-10-06, operator: "his body really correct in motion and form — climbing up and all —
  // and it must match the surroundings, the stone"). Three Veo clips from his own picture (temp/terminal/gen_clown.py):
  // climb (he grips a stone slab's edge, pulls himself up, swings a shoe over, stands), reach (claws up behind someone,
  // hesitates, giggles behind his glove) and down (climb, reversed). Each clip ends at the slab's edge, and that edge is
  // laid on the gravestone's back rim: his gloves land on our stone. Packed like BOBAI's takes (colour above, alpha
  // below), drawn by a small WebGL player of its own. The clips load only when this scene is first chosen (2.9 MB); until
  // they are ready another scene plays, and without WebGL or video the picture scene above (grabStill) plays instead.
  const CLOWN = { gl: null, cv: null, tex: null, v: {}, ready: false, loading: false, cur: null, raf: 0 };
  // 2026-10-10 (operator: "when he climbs up on the desktop his left foot is cut off"): re-shot smaller in the frame
  // (FIG_H 0.52, was 0.62) so the swung shoe and his gloves stay inside the clip — 0.52 / 0.80 = 0.65
  // 2026-10-11 (operator: "the big clown jumps big/small"): Veo stretched his legs in the climb — it ended standing at 500
  // of 614 px while sneak and reach stood at 400 (same face, same shoes). Sneak and reach were re-shot from the climb's
  // own last frame (gen_clown.py CLOWN_STAND_FROM): all four clips now stand at 497-500 px = 0.81
  const CLOWN_AR = 432 / 614, CLOWN_FIG = 0.81; // the clip's width/height; his standing height in it (measured)
  const CLIMB_STAND = 5.7; // s into the climb clip: he stands, hands down, his claws not yet up
  function clownInit() {
    if (CLOWN.gl !== null) return !!CLOWN.gl;
    const cv = document.createElement('canvas'); cv.className = 'hw-clv';
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { CLOWN.gl = false; return false; }
    const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 u;uniform sampler2D t;void main(){float y=1.-u.y;vec3 c=texture2D(t,vec2(u.x,y*.5)).rgb;float a=smoothstep(.04,.96,texture2D(t,vec2(u.x,.5+y*.5)).r);gl_FragColor=vec4(c*a,a);}'));
    gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.BLEND);
    Object.assign(CLOWN, { gl, cv, tex }); grab.querySelector('.hw-grabm').appendChild(cv);
    return true;
  }
  function clownLoad() {
    if (CLOWN.loading) return; CLOWN.loading = true; let n = 0;
    for (const k of ['climb', 'sneak', 'reach', 'down']) {
      const e = document.createElement('video'); e.muted = true; e.playsInline = true; e.setAttribute('playsinline', ''); e.preload = 'auto';
      e.addEventListener('canplaythrough', () => { if (!e._ok) { e._ok = true; if (++n === 4) CLOWN.ready = true; } });
      e.addEventListener('error', () => { CLOWN.gl = false; }); // a clip that cannot play: the picture scene from now on
      e.src = BASE + 'hw/clown-' + k + '.pack.mp4' + Q; e.load(); CLOWN.v[k] = e;
    }
  }
  function clownDraw() {
    CLOWN.raf = 0; const v = CLOWN.cur, gl = CLOWN.gl, cv = CLOWN.cv; if (!v || !gl) return;
    const dpr = Math.min(devicePixelRatio, 2), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    if (v.readyState >= 2) { gl.bindTexture(gl.TEXTURE_2D, CLOWN.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (!v.paused && !v.ended) CLOWN.raf = requestAnimationFrame(clownDraw);
  }
  // play one clip from its start; `done` when it ended (never after the scene was called off)
  // HE MELTS AWAY (2026-10-07, operator: "make him dissolve slowly"): on his way down he starts to fade 1.4 s before the
  // clip ends, so he is gone the moment the climb down is over, never cut off in one frame
  const MELT = 1.4;
  function clownPlay(k, done, until = 0, from = 0) {
    const v = CLOWN.v[k]; if (!v) return; if (CLOWN.cur && CLOWN.cur !== v) CLOWN.cur.pause();
    CLOWN.cur = v; v.currentTime = from; clearInterval(CLOWN.stopT); clearInterval(CLOWN.meltT);
    // by the clip's own time, not the clock: on a slow device the clip runs behind
    if (k === 'down') CLOWN.meltT = setInterval(() => { if (!grabT || CLOWN.cur !== v) return clearInterval(CLOWN.meltT);
      if (v.currentTime >= (v.duration || 8) - MELT) { clearInterval(CLOWN.meltT); grab.style.transition = `opacity ${MELT}s ease`; grab.classList.remove('on'); } }, 50);
    const fin = () => { v.onended = null; clearInterval(CLOWN.stopT); clownDraw(); if (grabT) done && done(); };
    v.onended = fin; if (until) CLOWN.stopT = setInterval(() => { if (v.currentTime >= until) { v.pause(); fin(); } }, 40);
    v.play().then(() => { if (!CLOWN.raf) CLOWN.raf = requestAnimationFrame(clownDraw); }).catch(() => grabEnd(true));
  }
  function grabScene() {
    if (grabT || !A.figScreen || cl.classList.contains('act') || !stands()) return false;
    if (!clownInit()) return grabStill();            // no WebGL: the picture scene
    if (!CLOWN.ready) { clownLoad(); return CLOWN.gl === false ? grabStill() : false; } // loading: another scene plays first
    const r = win.getBoundingClientRect(), fs = A.figScreen, fh = A.figHpx, fw = A.figW, gi = grab.querySelector('img'), ar = gi.naturalWidth ? gi.naturalWidth / gi.naturalHeight : 0.7;
    const ghh = Math.min(fh * 1.24, fs.y + fh * 0.39 - Math.max(4, portrait ? hudB - 6 : 4)), gw = ghh * ar, side = fs.x > r.width / 2 ? -1 : 1;
    const feet = fs.y + fh * 0.39, rim = feet - fh * 0.05;
    // the clip's box: as tall as the picture clown was, but never taller than the room above the stone's rim — the clip's
    // own top is free green, yet a lean in the climb reaches it (2026-10-06, operator: "he gets almost too big and is cut
    // at the top edge")
    const ch = Math.min(ghh / CLOWN_FIG, rim - 4), cw = ch * CLOWN_AR;
    // the whole box inside the window (2026-10-10): it used to hang a fifth past the edge, and the window cut his swung
    // shoe and his shoulder there in 157 of the climb's 192 frames ("his left foot is cut off")
    const at = cx => cl3(cx - cw / 2, 2, r.width - cw - 2);
    const x1 = at(fs.x + side * fw * 0.3);
    // he climbs up where nothing of the terminal stands: the side with the least of its labels and lights over his upper
    // half wins; above a fifth of it covered on both sides he climbs up straight behind BOBAI
    read();
    const covered = x => { const b = box(x + cw * 0.25, rim - ghh, cw * 0.5, ghh * 0.6), A0 = (b.r - b.l) * (b.b - b.t); let a = 0;
      for (const w of walls) { const ix = Math.min(b.r, w.r) - Math.max(b.l, w.l), iy = Math.min(b.b, w.b) - Math.max(b.t, w.t); if (ix > 0 && iy > 0) a += ix * iy; } return a / A0; };
    const tries = [side, -side].map(s2 => at(fs.x + s2 * fw * 1.05)).map(x => [x, covered(x)]).sort((p, q) => p[1] - q[1]);
    // ALWAYS BESIDE THE STONE, as in the film he approved (2026-10-07, operator: "he comes from behind and repeats 2-3x —
    // do it exactly as you showed me"): straight up behind BOBAI the climb's claws ran into the reach clip's claws with no
    // walk between. Now the freer side wins even where labels lie (they are free again a few seconds later); only where
    // neither side leaves room on the screen (a phone) he still climbs up behind him.
    const x0 = Math.abs(tries[0][0] - x1) > cw * 0.25 ? tries[0][0] : x1, dx = x1 - x0; (window.__btClimb = window.__btClimb || []).push(tries.map(t => t.map(v => +v.toFixed(2))));
    const gm = grab.querySelector('.hw-grabm');
    Object.assign(grab.style, { width: cw + 'px', height: ch + 'px', left: x0 + 'px', top: rim - ch + 'px', transition: 'none', transform: 'translateX(0px)' });
    Object.assign(gm.style, { transition: 'none', transform: 'none', height: ch + 'px' });
    grab.classList.add('vid'); grab.classList.remove('fast', 'sneak'); void grab.offsetWidth; grab.classList.add('on');
    LIFE.next = Math.max(LIFE.next, performance.now() + 46e3); // his own next move waits for the scene (two 7.2 s sneaks since 2026-10-10)
    // HE WALKS, HE DOES NOT GLIDE (2026-10-06, operator: the slide was a still picture that bobbed — "it repeats oddly, like
    // spikes"): the sneak clip's tiptoe steps play while the page carries him over, mirrored when he goes to the right
    // (the clip walks to the left); 5.5 s, where its steps end in his standing pose
    // BY THE CLIP'S OWN TIME (2026-10-10, operator: "the big clown that sneaks up looks frozen above the brain.log"): the
    // slide ran on a 5.5 s clock of its own while the steps came from the video — a video running late or stalling left him
    // gliding without a step, or standing at the end while the clock had already arrived. Now every frame puts him where
    // the clip's time says, so a stalled clip holds him in place mid-step and a slow one walks slowly. And the re-shot
    // take (FIG_H 0.52) steps until 7.2 s, where it settles into his standing pose (5.5 s cut it mid-step).
    // 2026-10-11: the sneak re-shot from the climb's last frame steps until 6.0 s (feet still from 6.0 s on, measured)
    const SNEAK = 6.0, cv = CLOWN.cv;
    const walk = (x, toRight, then) => { cv.style.transform = toRight ? 'scaleX(-1)' : '';
      const v = CLOWN.v.sneak, from = parseFloat((grab.style.transform.match(/-?[\d.]+/) || [0])[0]) || 0; let raf = 0; grab.style.transition = 'none';
      const step = () => { if (!grabT || leaving || CLOWN.cur !== v) return; const k = Math.min(1, (v.currentTime || 0) / SNEAK);
        grab.style.transform = `translateX(${(from + (x - from) * k).toFixed(1)}px)`; if (k < 1) raf = requestAnimationFrame(step); };
      clownPlay('sneak', () => { cancelAnimationFrame(raf); if (!leaving) grab.style.transform = `translateX(${x}px)`; cv.style.transform = ''; then(); }, SNEAK); raf = requestAnimationFrame(step); };
    let leaving = false;
    // BOBAI starts a move or the chain takes the stage: he does not vanish, he climbs down where he is (operator: "at the
    // end he is simply gone — he should climb down")
    const leave = () => { if (leaving) return; leaving = true; if (scared && !cl.classList.contains('act')) scare(false);
      grab.style.transition = 'none'; grab.style.transform = getComputedStyle(grab).transform; cv.style.transform = '';
      // still on his way up: the down clip is the climb reversed, so it takes over at the same moment of the movement
      const up = CLOWN.cur === CLOWN.v.climb && !CLOWN.v.climb.ended ? Math.max(0, (CLOWN.v.climb.duration || 8) - CLOWN.v.climb.currentTime) : 0;
      clownPlay('down', () => grabEnd(false), 0, up); };
    // he goes on while BOBAI answers a trade with a move (he stands behind him; on a busy market the scene never got past the
    // climb — 2026-10-06, operator: 'he climbs up and is gone'); only a scene of the chain on the stage sends him down
    grabT = setInterval(() => { if (!on) return grabEnd(true); if (win.classList.contains('in-moment')) leave(); }, 200);
    clownPlay('climb', () => {
      const reach = () => { after(1000, () => { if (grabT && !leaving) scare(true); }); // everybody sees him, except BOBAI
        clownPlay('reach', () => { if (leaving) return; if (scared && !cl.classList.contains('act')) scare(false);
          if (dx) walk(0, dx < 0, () => { if (!leaving) { leaving = true; clownPlay('down', () => grabEnd(false)); } });
          else { leaving = true; clownPlay('down', () => grabEnd(false)); } }); };
      if (leaving) return;
      if (dx) walk(dx, dx > 0, () => { if (!leaving) reach(); }); else reach();
    }, dx ? 0 : CLIMB_STAND); // straight behind him: the climb ends where he stands, before its own claws (the reach has them)
    return true;
  }
  // under the mouse or a finger a symbol takes fright (operator: "when one moves over the symbols they may get a fright")
  function poke(ev) {
    if (!on || scared) return; const r = win.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    for (const o of [pkA, ...ORBS]) { const b = o._b; if (!b || x < b.l || x > b.r || y < b.t || y > b.b) continue;
      if (performance.now() - (o._j || 0) < 2200) return; o._j = performance.now(); jolt(o);
      return; }
  }
  win.addEventListener('pointermove', poke, { passive: true }); win.addEventListener('pointerdown', poke, { passive: true });
  function start() {
    const calmNow = o => !scared && performance.now() - (o._j || 0) > 2400; // not in the middle of a fright
    loop(7000, 13000, () => { if (calmNow(pkA)) frame(pkA, Math.random() < 0.5 ? 'right' : ''); });
    loop(6000, 12000, () => { if (calmNow(sp)) { frame(sp, 'blink'); after(170, () => { if (calmNow(sp)) frame(sp, ''); }); } });
    loop(5000, 11000, () => { if (calmNow(cat)) { frame(cat, 'blink'); after(190, () => { if (calmNow(cat)) frame(cat, ''); }); } });
    // the bat at the trades beats its wings now and then where it hangs (operator, 2026-10-06), a second or so; its flight
    // to the buyback and its fright under the mouse stay as they are
    loop(16000, 30000, () => { if (calmNow(batO) && !batO.classList.contains('fly') && !batO.classList.contains('hw-fr')) { batO.classList.add('flap'); after(900, () => batO.classList.remove('flap')); } }); // less often, shorter (operator, 2026-10-06: 'a little less')
    // THE DIRECTOR (operator: "far too nervous"): one thing at a time, in turn, with a long breath between
    if (!REDUCED) {
      const SHOW = [clownScene, batRun, roam, handScene, skelGrab, grabScene, batRun, roam]; let i = 0, lastShow = 0;
      const busy = () => cl.classList.contains('act') || hd.classList.contains('up') || mhOn || !!grabT || ghOn || bat.classList.contains('fly');
      // how long each scene holds the stage (s), so the replay's quiet stretch can be matched to it
      const secsOf = f => f === grabScene ? (CLOWN.ready ? 42 : 15) : f === skelGrab ? 31 : f === handScene ? (portrait ? 29 : 6) /* +9 s: the unseen wait for his take's beat (restFits) */ : f === roam ? 10 : f === clownScene ? 9 : 7;
      const direct = room => { if (busy() || win.classList.contains('in-moment')) return false;
        if (!laterOk) { loadLater(); return false; } // a scene's pictures not all there yet: no scene with an empty piece
        for (let n = 0; n < SHOW.length; n++) { const f = SHOW[i++ % SHOW.length]; if (secsOf(f) > room) continue; if (f()) { lastShow = performance.now(); return true; } } return false; };
      loop(22000, 34000, () => direct(replayRoom()), 9000);
      // in a replay, a quiet stretch is used as soon as one is long enough (and the last scene is a while ago)
      loop(2500, 2500, () => { if (mode !== 'replay' || performance.now() - lastShow < 14e3) return; const room = replayRoom(); if (room >= 7) direct(room); });
    }
  }
  function stop() {
    for (const id of T) clearTimeout(id); T.clear(); clearInterval(grabT); grabT = 0; grab.classList.remove('on'); scared = false; ghOn = false;
    cl.classList.remove('act', 'ball', 'up1', 'up2'); hd.classList.remove('up'); bat.classList.remove('fly'); pkA.classList.remove('blip'); for (const p of [pkA, cd, ...ORBS]) p.classList.remove('shake'); gh.style.opacity = '0';
    mh.classList.remove('on'); skl.classList.remove('on', 'hold'); mhOn = false; Object.assign(mo.style, { transition: '', opacity: '', transform: '' }); frame(mo, ''); mo.classList.remove('hw-pan'); flyL.replaceChildren();
    for (const root of [pkA, ...ORBS, gh, hd, mh]) frame(root, ''); frame(cl, ''); batO.classList.remove('hw-fr', 'flap');
  }

  // looked at every few seconds, moved only when the window changed or something now lies over a piece
  let since = 0;
  function tick() {
    if (!on || !win.offsetWidth) { since = 0; return; }
    detailDecor(); swPlace(); lights(false); // the tax phase's own redraw may have lit a station again
    // the night behind: only once the window's shape is known — loaded earlier, a phone got the wide painting first and
    // its moon showed, then the tall one's, and the moon picture went to the one and then to the other (operator, 2026-10-05)
    if (BACKDROP && A.figHpx && (portrait ? 'tall' : 'wide') !== backKey) loadBack();
    // the pieces come once the intro is over and the labels stand: placed while the camera still settled, they jumped
    if (!labs.querySelector('.lab.show')) return;
    if (++since < 2) return; // the labels settle first
    const s = sigNow();
    if (s !== sig) { if (place()) sig = s; return; }
    if (cl.classList.contains('act') || hd.classList.contains('up')) return; // nobody is moved in the middle of a scene
    read();
    for (const e of PIECES) if (e._c && walls.some(w => cut(e._c, w, 1))) { sig = ''; break; }
  }
  setInterval(tick, 1500);
  // a new window size (the enlarge button, a turned phone): the pieces step aside at once and come back where they now fit
  let lastWH = '';
  if (window.ResizeObserver) new ResizeObserver(() => {
    const r = win.getBoundingClientRect(), k = (r.width | 0) + 'x' + (r.height | 0); if (k === lastWH) return;
    const first = !lastWH; lastWH = k; sig = ''; since = Math.min(since, 1);
    if (!first) { for (const e of ALL) put(e, null); cl.classList.remove('act', 'ball', 'up1', 'up2'); hd.classList.remove('up'); sizeBack(); swPlace(); }
  }).observe(win);

  function set(v, byHand) {
    const was = on; on = v; win.classList.toggle('hw-on', on); sw.setAttribute('aria-pressed', on ? 'true' : 'false');
    sw.title = on ? 'Halloween look is on — click for the standard terminal' : 'Halloween look is off — click to bring it back';
    sw.querySelector('.hw-oo').textContent = on ? 'on' : 'off';
    sw.setAttribute('aria-label', sw.title); sw.querySelector('.hw-t').dataset.t = on ? (portrait ? 'Halloween on · tap = off' : 'Halloween on · click = off') : (portrait ? 'Halloween off · tap = on' : 'Halloween off · click = on'); /* shown by CSS, so the chip's own text stays the mood alone */
    stop();
    if (on) { load(); sig = ''; start(); if (!flying) { flying = true; requestAnimationFrame(fly); } } else { for (const e of ALL) put(e, null); detailDecor(); }
    lights(!on);
    swPlace();
    backFade();
    if (byHand) { try { localStorage.setItem('bt-hw', on ? '1' : '0'); } catch {} hint(4500); }
  }
  sw.addEventListener('click', e => { e.stopPropagation(); set(!on, true); });
  // the hint comes only when the switch is used, never on its own at the start (operator, 2026-10-06: "on page load it
  // must not show 'Halloween on · click = off', only when you switch it off or on"); hovering it still shows it
  set(on, false);
  window.__btHw = { get on() { return on; }, set: v => set(!!v, false), place: () => { sig = ''; since = 9; tick(); }, clown: () => clownScene(), ghost: () => roam(), hand: () => handScene(), skeleton: () => skelGrab(), hold: v => { hold = !!v; }, moonOut: () => mhOn, grab: () => grabScene(), bat: () => batRun(), calm: () => !scared, startle: k => jolt(k === 'pumpkin' ? pkA : ORBS.find(o => o.dataset.k === k)),
    // the scene's own lights at the stations: hidden with the look, back exactly as they were without it
    lit: () => DEST.filter(d => d.pct > 0).every(d => d.obj ? d.obj.visible : d.orb.visible) && coreOrb.visible, stands: () => stands(),
    // the share card photographs the scene as it always was: the painting steps out for that one frame
    hide: v => { if (back) back.visible = !v && on && backLit > 0; },
    boxes: () => ({ placed: sig !== '', clown: cl._b ? (cl._c && cl._c.l >= 0 ? cl._c : cl._b) : null, clownFree: !!(cl._c && cl._c.l >= 0), pumpkin: pkA._b, hand: hd._c && hd._c.l >= 0 ? hd._c : null, handPlaced: !!hd._b, candles: cd._c, moon: mo._b, chain: hc._c, dais: da._b, orbs: Object.fromEntries(ORBS.map(o => [o.dataset.k, o._b])), grab: grab.classList.contains('on'), back: back && back.visible ? +backLit.toFixed(2) : 0, backKey }) };
})();

// ================= BRAINROT (2026-11-05) =================
// Operator (2026-11-05): "a total, absolute brain rot theme in the terminal, like Halloween, switchable; full chaos; on for
// everyone with a switch to turn it off; animated, moving elements; no toaster; use your own fantasy, take nothing from
// the reference picture; it runs until 1 December, then a sweet Xmas look". So: everything a ROTTING BRAIN dreams at
// 3 a.m. — eighteen invented creatures, each an everyday thing gone wrong and carrying a brain (a spaghetti octopus, a
// light bulb in high heels, a fridge on flamingo legs, a snail with a rocket, a millipede brain with seven eyes ...),
// run, fly, spin, pop up, rise from the edge and zoom at the viewer; a cosmos that is the inside of a brain is painted
// behind the scene (in the 3D scene itself, as the Halloween night); meme captions slam in; every half minute a MEGA moment (the layer shakes, the colours flash, a conga line or
// a brain storm). The terminal itself stays as it is: BOBAI's own moves, the labels, the log and every window lie ABOVE
// all of it (the layer is z 1, under the figure at 2, the labels at 3 and the windows from 5; no pointer events), so the
// chaos never covers a figure, a word or a button. Pictures: temp/terminal/gen-brainrot.js -> br_pack.py -> terminal/br/.
// Season: from 5 Nov until 1 Dec 2026 00:00 UTC; ?br=1 shows it outside, ?br=0 never; the switch at the LIVE pill is
// remembered (localStorage bt-br). ?calm keeps only the still sky.
const brSeason = (t = Date.now()) => t >= Date.UTC(2026, 10, 5) && t < Date.UTC(2026, 11, 1);
window.__btBrSeason = brSeason;
(() => {
  const q = new URLSearchParams(location.search).get('br');
  // DAILY BOARDS FOR GOOD (operator 2.12.2026: "Brain Pop should go on being playable in the ecosystem"): outside the
  // brainrot season the game's own link (?pop=play, /m/pop, the app menu, /pop, a challenge) still opens the game
  const popLink = new URLSearchParams(location.search).has('pop');
  if (q === '0' || (q !== '1' && !brSeason() && !popLink)) return;
  // an Xmas theme asked for by link (a builder's preview, the sandbox page) shows on the standard terminal, not on brainrot
  if (q !== '1' && /[?&]xmas(-dev)?=/.test(location.search) && !/[?&]xmas=0\b/.test(location.search)) return;
  if (/^xmas\./i.test(location.hostname)) return; // the Xmas sandbox page: never brainrot
  // HEALTH FIRST (operator, 2026-11-05: "a warning when somebody opens the page, so nobody gets serious problems from the
  // brainrot theme — epilepsy and so on — and can go to the standard; health is the most important"): nothing of the look
  // moves until the visitor has chosen. A stored choice is kept; ?br=1 (a link that asks for it, the checks) counts as one;
  // a device set to reduce motion gets the standard terminal unless it chose otherwise.
  let stored = null; try { stored = localStorage.getItem('bt-br'); } catch {}
  const calmDevice = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // EVERY LOAD ASKS (operator, 2026-11-05 night: "on the phone a reload shows the washing machine and the rest at once — the
  // notice should come again"): a visitor who chose brainrot sees the notice at every load, "stay" focused; one who chose
  // the standard terminal keeps it without being asked again (nothing moves for them anyway)
  const ask = (stored !== '0' || new URLSearchParams(location.search).has('pop')) && q !== '1'; /* a challenge link asks even who chose the standard terminal: they came to play */
  let on = ask ? false : stored ? stored !== '0' : q === '1';
  const Q = new URL(import.meta.url).search;
  const pic = n => BASE + 'br/' + n + '.webp' + Q;
  const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  // name, its frame, how it moves, its size (px at a 1200 px wide window), r = drawn facing right
  const CREW = [
    { n: 'octo', f: 'wave', m: ['fly', 'pop', 'spin', 'float'], s: 120, t: 'SPAGHETTOPO SINAPSICO' },
    /* 7.11. (operator: "mix the creatures too", "melted into one name, like the first ones"): crypto degen words (a few NSFW) melted Italian style */
    { n: 'bulb', f: 'step', m: ['run'], s: 105, r: 1, t: 'LAMPADINO MOONBOYINO' },
    { n: 'astro', f: 'reel', m: ['float', 'spin'], s: 120, t: 'NEURONAUTA DEGENERATO' },
    { n: 'snail', f: 'blast', m: ['run'], s: 130, r: 1, fast: 1, t: 'LUMACONE LEVERAGONE' },
    { n: 'fridge', f: 'shut', m: ['run', 'pop', 'rise'], s: 120, t: 'FRIGORIFERO FENICOTTERO' },
    { n: 'sock', f: 'yell', m: ['rise', 'pop'], s: 110, t: 'CALZINO RUGPULLINO' },
    { n: 'shrimp', f: 'kick', m: ['run', 'pop', 'spin'], s: 110, t: 'GAMBERONE BAGHOLDERONE' },
    { n: 'eyeball', f: 'look', m: ['run', 'pop'], s: 105, t: 'OCCHIONE CHARTONE' },
    { n: 'duck', f: 'boost', m: ['fly', 'zoom'], s: 110, r: 1, t: 'PAPERA TURBOCERVELLO' },
    { n: 'banana', f: 'flex', m: ['pop', 'rise', 'zoom'], s: 120, t: 'BANANINO PISELLINO' },
    { n: 'pigeon', f: 'flap', m: ['fly'], s: 120, r: 1, t: 'PICCIONE SHITCOINONE' },
    { n: 'cactus', f: 'dance', m: ['run', 'pop', 'rise'], s: 110, t: 'CACTUSINO ARRAPATINO' },
    { n: 'pizza', f: 'scream', m: ['run', 'spin', 'zoom'], s: 105, t: 'PIZZETTA GIGACERVELLO' },
    { n: 'washer', f: 'spin', m: ['run', 'pop', 'spin'], s: 120, t: 'LAVATRICE RICICLATRICE' },
    { n: 'dj', f: 'scratch', m: ['pop', 'rise', 'run'], s: 120, t: 'TARTARUGA PUMPADISCOTECA' },
  ];
  const NAMES = { kaiju: 'CERVELLONE MILLEPIEDI', mini: 'CERVELLINO ELICOTTERO' };
  const CAPS = ['NEURONS: 0', 'BRAIN.EXE HAS STOPPED', 'CERTIFIED ROTTED', 'MAXIMUM ROT', 'YOUR BRAIN ON $BOBAI', 'NO THOUGHTS. JUST BURNS.',
    '100% ORGANIC ROT', 'WEN BRAIN?', 'ERROR 404: THOUGHTS', 'GALAXY BRAIN MODE', 'BOBAI ATE THE CHAIN', 'THE DIP IS A FEELING',
    'SPAGHETTI SYNAPSES', 'ROT AND ROLL', 'I THINK, THEREFORE I ROT', 'BURN, BABY, BURN', 'MY LAST BRAIN CELL', 'BRAINROT SEASON',
    'TOUCH GRASS? NEVER.', 'PROPELLER HAT ACTIVATED', 'THE FRIDGE KNOWS', 'THE SHRIMP CAN DANCE NOW', 'ROTATING... ROTATING... ROTTED',
    'SEVEN EYES, ZERO THOUGHTS', 'THE SNAIL HAS A ROCKET', 'IT IS ALWAYS 3 A.M. HERE', 'SYNAPSE OVERLOAD', 'LIQUIDITY BUT MAKE IT SOUP'];
  const COLS = ['#7dff3a', '#ff3fd8', '#2ef2ff', '#ffe600', '#ff7a1a', '#ffffff'];

  // the cosmos that is the inside of a brain: a painting fixed to the camera, drawn first, as the Halloween night was. As a
  // screen-blended page layer over the WebGL canvas it halved the frame rate at 1280 and 1440 (brainrot.mjs rule 7, 11 vs 24 fps).
  let back = null, backLit = 0, backTo = 0;
  const SKY_LIT = 0.55; /* sky2 (teal + orange, no pink): the pink brain stands out of it even this bright */ const SKY_OLD = 0.34; // operator 5.11.: "still brainfuck, but everything better visible" — dimmer, so stations, labels and creatures stand out
  function sizeSky() {
    if (!back) return; const va = camera.aspect, h = 2 * 40 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.1, t = back.material.map, ta = back._ta;
    back._va = va; back.scale.set(h * va, h, 1);
    if (va > ta) { t.repeat.set(1, ta / va); t.offset.set(0, (1 - ta / va) / 2); } else { t.repeat.set(va / ta, 1); t.offset.set((1 - va / ta) / 2, 0); }
  }
  function skyFade() {
    if (!back) return; const to = on ? SKY_LIT : 0, from = backLit, t0 = performance.now(); clearInterval(backTo);
    if (to > 0) back.visible = true;
    backTo = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 1200); backLit = from + (to - from) * k; back.material.color.setScalar(backLit); if (k >= 1) { back.visible = to > 0; clearInterval(backTo); } }, 40);
  }
  function loadSky() {
    if (back) return;
    new THREE.TextureLoader().load(pic('sky'), tex => {
      if (back) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color: 0x000000, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
      back.renderOrder = -100; back.frustumCulled = false; back.position.z = -40; back.visible = false; back._ta = tex.image.width / tex.image.height;
      if (!camera.parent) scene.add(camera); camera.add(back);
      // the cosmos turns slowly and drifts; a new window shape is met at the next frame
      back.onBeforeRender = () => { if (back._va !== camera.aspect) sizeSky(); const t = performance.now() / 1000; back.rotation.z = Math.sin(t / 41) * 0.035; back.position.x = Math.sin(t / 23) * 0.35; back.position.y = Math.cos(t / 29) * 0.25; };
      sizeSky(); skyFade();
    });
  }
  const el = document.createElement('div'); el.className = 'br'; el.setAttribute('aria-hidden', 'true');
  const flash = document.createElement('div'); flash.className = 'br-flash'; flash.setAttribute('aria-hidden', 'true');
  const vign = win.querySelector('.vign');
  win.insertBefore(el, vign); win.insertBefore(flash, vign);
  // THE WORDS ABOVE HIM (2026-11-05): a caption is up to 670 px wide and he stands in the middle of the window over half
  // its height — at 1280 there is often no room beside him, and under him it was not seen at all. The words have a layer of
  // their own, z 2 and after the figure (above him, still under the labels at 3 and every window): they look for a spot
  // beside him first and slam over him only where there is none.
  const capL = document.createElement('div'); capL.className = 'br br-caps'; capL.setAttribute('aria-hidden', 'true');
  (fig.parentNode === win ? fig : vign).after(capL);
  let loaded = false;
  const load = () => { if (loaded) return; loaded = true; loadSky();
    for (const c of CREW) for (const k of [c.n, c.n + '_' + c.f]) { const i = new Image(); i.decoding = 'async'; i.src = pic(k); }
    for (const k of ['kaiju', 'kaiju_blink', 'mini', 'mini_flap']) { const i = new Image(); i.src = pic(k); } };

  const W = () => el.clientWidth || win.clientWidth, H = () => el.clientHeight || win.clientHeight;
  const K = () => Math.max(0.55, Math.min(1.15, W() / 1200));
  let alive = 0;
  // one creature: its picture and its frame on top of each other, swapped by CSS (steps), moved by the Web Animations API
  function body(n, f, px, flip, rate) {
    const d = document.createElement('div'); d.className = 'br-r';
    d.innerHTML = '<span class="br-b' + (flip ? ' fl' : '') + '" style="--fr:' + (rate || R(0.22, 0.38)).toFixed(2) + 's"><img alt="" draggable="false" class="a" src="' + pic(n) + '"><img alt="" draggable="false" class="z" src="' + pic(n + '_' + f) + '"></span>';
    d.style.width = px + 'px'; d.dataset.t = NAMES[n] || ''; d.dataset.n = n; el.appendChild(d); alive++;
    return d;
  }
  // one started by a delayed step (a conga's next dancer, a storm's next brain) after the switch went off goes at once
  // the last frame holds until the creature is removed (6.11.: on a busy phone the finished one sprang back to its full
  // size at the corner for a moment before onfinish came, and could be tapped there)
  const done = (d, a) => { a.effect.updateTiming({ fill: 'forwards' }); a.onfinish = a.oncancel = () => { d.remove(); alive--; }; if (!on || (RUN && !spawning && !d.classList.contains('bit'))) a.cancel(); return a; }; /* a daily run: only the plan brings creatures (a MEGA moment's late step stays out) */
  // no word of the look in the title row: its buttons are half see-through, and a caption under them made them hard to
  // read (1280x720, "LAMPADINO PENSIERINO!" behind SHARE THIS MOMENT) — every caption keeps below the row's bottom
  const topSafe = () => { const hd = win.querySelector('.hud'), wr = el.getBoundingClientRect(); if (!hd) return 60; let b = 0; for (const e of hd.children) { const r = e.getBoundingClientRect(); if (r.width && r.height) b = Math.max(b, r.bottom); } return Math.max(40, b - wr.top + 8) + (win.classList.contains('portrait') ? 30 : 96); }; /* a phone too: 10 px into the row on 390x844 (5.11. night) */ /* wide: the title grows by up to ~68 px in the first 20 s as MOMENTS and the mood come in (1440: 131 -> 166, 1280: 131 -> 199, with or without this look) — room is kept for it */
  // a caption is turned by up to 14 degrees: its corner rises by half its width times the sine — placed by its centre,
  // a wide one reached 170 px into the title row (1440x900). Its centre goes down until the turned box clears the row.
  const clearRow = (t, minTop) => { const r = Math.abs(parseFloat(t.style.getPropertyValue('--r')) || 0) * Math.PI / 180, w = t.offsetWidth, h = t.offsetHeight;
    const ext = (w * Math.sin(r) + h * Math.cos(r)) / 2 * 1.12 + 8; /* the pop overshoots to 108% and tips the other way for a moment */ t.style.top = Math.max(parseFloat(t.style.top) || 0, minTop + ext) + 'px'; };
  // NOT BEHIND HIM (operator, 2026-11-05: "very many texts, creatures and animations come behind BOBAI, in the middle, and
  // you cannot see them"): the look lies under him, so whatever STANDS somewhere (a pop, a caption, a rise, the kaiju, a
  // zoom's start) takes a spot beside his body; only what crosses the window (run, fly, spin, float) may pass behind him.
  const bob = () => { const b = fig.getBoundingClientRect(), wr = el.getBoundingClientRect(); if (!b.width) return null; const bw = b.width * 0.62;
    return { l: b.left - wr.left + (b.width - bw) / 2, r: b.left - wr.left + (b.width + bw) / 2, t: b.top - wr.top, b: b.bottom - wr.top }; };
  const hitsBob = (x, y, w, h, pad = 16) => { const f = bob(); return !!f && x < f.r + pad && x + w > f.l - pad && y < f.b + pad && y + h > f.t - pad; };
  // a box of w x h whose top-left lies in the given share of the window, clear of him (the last try if none is)
  const spot = (w, h, xr, yr, pad) => { for (let i = 0; i < 20; i++) { const x = R(xr[0], xr[1]) * W(), y = R(yr[0], yr[1]) * H(); if (!hitsBob(x, y, w, h, pad)) return [x, y]; } return null; }; // none free: nothing comes (a phone has little room)
  // a caption by its centre, turned: tried until its box clears the title row AND him
  function placeCap(t, xr, yr, minTop) {
    for (let i = 0; i < 16; i++) {
      t.style.left = R(xr[0], xr[1]) * W() + 'px'; keepIn(t, parseFloat(t.style.left)); /* a wide word kept inside too (7.11.) */ t.style.top = R(yr[0], yr[1]) * H() + 'px'; clearRow(t, minTop);
      const w = t.offsetWidth, h = t.offsetHeight, cx = parseFloat(t.style.left), cy = parseFloat(t.style.top);
      if (!hitsBob(cx - w / 2, cy - h / 2, w, h, 24)) return;
    }
  }
  // A WORD STAYS IN THE PICTURE (7.11.: on a 344 px phone "PITTORE RUGGATORE ESCAPED!" ran off the right edge): a caption
  // centred on its creature is moved in by its own measured width, never past the window's sides
  // Measured against the visible window (the scene may reach past it), with the caption's tilt counted in; a word wider
  // than the window (a 30-letter name on a 344 px phone) is set a little smaller until it fits
  function keepIn(t, x) {
    let w = t.offsetWidth || 0; if (!w) return;
    const er = el.getBoundingClientRect(), wr = win.getBoundingClientRect(), lo = wr.left - er.left + 8, hi = wr.right - er.left - 8, room = hi - lo;
    const tilt = Math.abs(parseFloat(t.style.getPropertyValue('--r')) || 0) * Math.PI / 180, span = () => w * Math.cos(tilt) + t.offsetHeight * Math.sin(tilt);
    if (span() > room) { const fs = parseFloat(getComputedStyle(t).fontSize) || 16; t.style.fontSize = (fs * room / span() * 0.98).toFixed(1) + 'px'; w = t.offsetWidth; }
    const half = span() / 2; t.style.left = Math.max(lo + half, Math.min(hi - half, x)) + 'px';
  }
  function label(text, x, y) {
    const t = document.createElement('div'); t.className = 'br-cap sm'; t.textContent = text + '!';
    t.style.left = Math.max(90, Math.min(W() - 90, x)) + 'px'; t.style.top = Math.max(topSafe() + 14, y) + 'px'; t.style.setProperty('--c', pick(COLS)); t.style.setProperty('--r', R(-8, 8).toFixed(1) + 'deg');
    capL.appendChild(t); keepIn(t, x); clearRow(t, topSafe() + 26);
    { const w = t.offsetWidth, h = t.offsetHeight, cy = parseFloat(t.style.top); if (hitsBob(parseFloat(t.style.left) - w / 2, cy - h / 2, w, h, 20)) placeCap(t, [0.12, 0.88], [0.2, 0.75], topSafe() + 26); }
    setTimeout(() => t.remove(), 1700);
  }

  const MOVES = {
    run(c, opt = {}) {
      const px = c.s * K() * R(0.85, 1.15), w = W(), h = H(), y = opt.y ?? h * R(0.66, 0.84) - px * 0.8, ltr = opt.ltr ?? Math.random() < 0.5;
      const flip = c.r ? !ltr : !ltr && Math.random() < 0.5, d = body(c.n, c.f, px, flip, c.fast ? 0.12 : opt.rate);
      const x0 = ltr ? -px - (opt.lag || 0) : w + (opt.lag || 0), x1 = ltr ? w + px : -px * 2 - (opt.lag || 0);
      const kf = []; for (let i = 0; i <= 12; i++) kf.push({ transform: 'translate(' + (x0 + (x1 - x0) * i / 12) + 'px,' + (y - (i % 2 ? R(8, 22) : 0)) + 'px) rotate(' + (i % 2 ? R(-7, 7) : 0) + 'deg)' });
      // the rocket snail: fast, but always about two seconds in sight (at 650-900 px/s it crossed a phone in half a second
      // and the operator never saw it, 5.11. night)
      const v = opt.v || (c.fast ? Math.max(240, w * 0.42) * R(0.9, 1.15) : R(220, 420));
      return done(d, d.animate(kf, { duration: Math.abs(x1 - x0) / v * 1000, easing: 'linear' }));
    },
    fly(c) {
      const px = c.s * K() * R(0.85, 1.2), w = W(), h = H(), ltr = Math.random() < 0.5, y0 = h * R(0.06, 0.38), amp = R(25, 70);
      const d = body(c.n, c.f, px, c.r ? !ltr : !ltr && Math.random() < 0.5, 0.2);
      const x0 = ltr ? -px : w, x1 = ltr ? w + px : -px * 2, kf = [];
      for (let i = 0; i <= 16; i++) kf.push({ transform: 'translate(' + (x0 + (x1 - x0) * i / 16) + 'px,' + (y0 + Math.sin(i / 16 * Math.PI * R(2, 4)) * amp) + 'px) rotate(' + (Math.sin(i) * 9).toFixed(1) + 'deg)' });
      return done(d, d.animate(kf, { duration: R(5200, 8200), easing: 'linear' }));
    },
    float(c) {
      const px = c.s * K() * R(0.9, 1.3), w = W(), h = H(), ltr = Math.random() < 0.5, d = body(c.n, c.f, px, false, 0.6);
      const y0 = h * R(0.05, 0.3), y1 = h * R(0.1, 0.45), x0 = ltr ? -px : w, x1 = ltr ? w : -px, r = R(-200, 200);
      return done(d, d.animate([{ transform: 'translate(' + x0 + 'px,' + y0 + 'px) rotate(0deg)' }, { transform: 'translate(' + x1 + 'px,' + y1 + 'px) rotate(' + r + 'deg)' }], { duration: R(9000, 13000), easing: 'ease-in-out' }));
    },
    spin(c) {
      const px = c.s * K(), w = W(), h = H(), ltr = Math.random() < 0.5, y = h * R(0.2, 0.6), d = body(c.n, c.f, px, false, 0.14);
      const x0 = ltr ? -px : w, x1 = ltr ? w : -px, turns = (ltr ? 1 : -1) * 360 * Math.round(R(2, 4));
      return done(d, d.animate([{ transform: 'translate(' + x0 + 'px,' + y + 'px) rotate(0deg) scale(.6)' }, { transform: 'translate(' + (x0 + x1) / 2 + 'px,' + (y - h * 0.12) + 'px) rotate(' + turns / 2 + 'deg) scale(1.5)' }, { transform: 'translate(' + x1 + 'px,' + y + 'px) rotate(' + turns + 'deg) scale(.6)' }], { duration: R(2600, 3800), easing: 'ease-in-out' }));
    },
    pop(c) {
      const px = c.s * K() * R(1, 1.3), sp = spot(px * 1.25, px * 1.25, [0.03, 0.86], [0.12, 0.66], 30); if (!sp) return null; const [x, y] = sp, d = body(c.n, c.f, px, Math.random() < 0.5, 0.18);
      const p = s => 'translate(' + x + 'px,' + y + 'px) ' + s;
      label(c.t, x + px / 2, y - 26);
      return done(d, d.animate([{ transform: p('scale(0) rotate(-40deg)') }, { transform: p('scale(1.4) rotate(12deg)'), offset: 0.12 }, { transform: p('scale(.9) rotate(-8deg)'), offset: 0.22 },
        { transform: p('scale(1.08) rotate(5deg)'), offset: 0.32 }, { transform: p('scale(1) rotate(-3deg)'), offset: 0.75 }, { transform: p('scale(0) rotate(400deg)') }], { duration: 2900, easing: 'ease-out' }));
    },
    rise(c) {
      const px = c.s * K() * R(1.1, 1.5), h = H(), sp = spot(px, px, [0.02, 0.86], [(h - px) / h, (h - px) / h], 20); if (!sp) return null; const [x] = sp, d = body(c.n, c.f, px, Math.random() < 0.5, 0.3);
      const p = (y, r) => 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg)';
      return done(d, d.animate([{ transform: p(h + 10, 0) }, { transform: p(h - px * 0.95, -6), offset: 0.2 }, { transform: p(h - px * 0.9, 6), offset: 0.45 }, { transform: p(h - px * 0.95, -4), offset: 0.7 }, { transform: p(h + 10, 0) }], { duration: R(3600, 4800), easing: 'ease-in-out' }));
    },
    zoom(c) {
      const px = c.s * K(), sp = spot(px, px, [0.08, 0.8], [0.18, 0.55], 40); if (!sp) return null; const [x, y] = sp, d = body(c.n, c.f, px, false, 0.1);
      const p = s => 'translate(' + x + 'px,' + y + 'px) ' + s;
      const a = d.animate([{ transform: p('scale(.05) rotate(-30deg)'), opacity: 1 }, { transform: p('scale(1) rotate(0deg)'), opacity: 1, offset: 0.55 }, { transform: p('scale(6) rotate(25deg)'), opacity: 0 }], { duration: 1500, easing: 'cubic-bezier(.6,0,.9,.4)' });
      return done(d, a);
    },
  };
  for (const c of CREW) NAMES[c.n] = c.t;
  // one in twelve comes golden: five times the points and a MEGA moment when popped
  function creature(c = pick(CREW), m = pick(c.m)) { if (alive >= 6) return; const a = MOVES[m](c); if (!a) return null; const d = el.lastElementChild; if (d && d.classList.contains('br-r') && Math.random() < 1 / 12 && m !== 'zoom') d.classList.add('gold'); return a; }
  function caption(big) {
    const t = document.createElement('div'); t.className = 'br-cap' + (big ? ' big' : '') + (Math.random() < 0.4 ? ' rb' : ''); t.textContent = pick(CAPS);
    t.style.setProperty('--c', pick(COLS)); t.style.setProperty('--r', R(-14, 14).toFixed(1) + 'deg');
    capL.appendChild(t); placeCap(t, [0.18, 0.82], big ? [0.25, 0.5] : [0.15, 0.7], topSafe() + 26); setTimeout(() => t.remove(), big ? 2200 : 1700);
  }
  function conga() {
    const w = W(), ltr = Math.random() < 0.5, y = H() * R(0.7, 0.82), v = R(260, 340), crew = [...CREW].sort(() => Math.random() - 0.5).slice(0, 5);
    crew.forEach((c, i) => setTimeout(() => MOVES.run({ ...c, fast: 0 }, { y: y - c.s * K() * 0.8, ltr, v, rate: 0.2 }), i * 380));
    void w;
  }
  function storm() {
    for (let i = 0; i < 16; i++) setTimeout(() => {
      const px = R(34, 70) * K(), x = R(0, W() - px), d = body('mini', 'flap', px, Math.random() < 0.5, 0.12);
      done(d, d.animate([{ transform: 'translate(' + x + 'px,' + (-px) + 'px) rotate(0deg)' }, { transform: 'translate(' + (x + R(-120, 120)) + 'px,' + (H() + px) + 'px) rotate(' + R(-540, 540) + 'deg)' }], { duration: R(1600, 2600), easing: 'cubic-bezier(.4,0,1,1)' }));
    }, i * 120);
  }
  function orbit() {
    const b = fig.getBoundingClientRect(), wr = el.getBoundingClientRect(); if (!b.width) return;
    const cx = b.left - wr.left + b.width / 2, cy = b.top - wr.top + b.height * 0.42, rx = b.width * 0.75, ry = b.height * 0.22;
    for (let j = 0; j < 3; j++) {
      const px = 46 * K(), d = body('mini', 'flap', px, false, 0.14), kf = [], ph = j * Math.PI * 2 / 3;
      for (let i = 0; i <= 24; i++) { const a = ph + i / 24 * Math.PI * 4; kf.push({ transform: 'translate(' + (cx + Math.cos(a) * rx - px / 2) + 'px,' + (cy + Math.sin(a) * ry - px / 2) + 'px) scale(' + (0.8 + 0.3 * Math.sin(a)).toFixed(2) + ')' }); }
      done(d, d.animate(kf, { duration: 6500, easing: 'linear' }));
    }
  }
  function kaiju() {
    // beside him, on the side with more room (behind him it was a back wall nobody saw)
    const w = W(), h = H(), f = bob(), left = f ? f.l : w / 2, right = f ? w - f.r : w / 2, room = Math.max(left, right) - 12;
    const px = Math.max(Math.min(room, w * 0.5, 560 * K() * 1.3), Math.min(w * 0.42, 560 * K())), x = left >= right ? Math.max(0, left - 12 - px) : Math.min(w - px, (f ? f.r : w / 2) + 12), d = body('kaiju', 'blink', px, false, 0.7);
    const p = (y, r) => 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg)', top = h - px * 0.62;
    label('CERVELLONE MILLEPIEDI', x + px / 2, top - 30);
    done(d, d.animate([{ transform: p(h, 0) }, { transform: p(top, 0), offset: 0.22 }, { transform: p(top + 6, -3), offset: 0.4 }, { transform: p(top - 4, 3), offset: 0.55 }, { transform: p(top, 0), offset: 0.75 }, { transform: p(h, 0) }], { duration: 7000, easing: 'ease-in-out' }));
  }
  function shake() {
    const kf = []; for (let i = 0; i < 10; i++) kf.push({ transform: 'translate(' + R(-9, 9) + 'px,' + R(-7, 7) + 'px) rotate(' + R(-1.2, 1.2) + 'deg)' }); kf.push({ transform: 'none' });
    el.animate(kf, { duration: 520 });
    flash.style.setProperty('--c1', pick(COLS)); flash.style.setProperty('--c2', pick(COLS));
    // ONE SOFT PULSE, NEVER A STROBE (2026-11-05, the health notice): it flashed twice in 0.65 s at 85 % — near the WCAG line
    // of three flashes a second. Now one rise and fall over 0.9 s, at a third of the strength.
    flash.animate([{ opacity: 0 }, { opacity: 0.3, offset: 0.4 }, { opacity: 0 }], { duration: 900, easing: 'ease-in-out' });
  }
  // POKE ONE (2026-11-05): a creature under the finger bursts into a fountain of tiny brains and says its name. The layer
  // takes no pointer; only the creatures' pictures do, and they lie under every label, button and window, so nothing of the
  // terminal is ever covered — a click there was a click on the empty scene before.
  let pops = 0; try { pops = +localStorage.getItem('bt-br-pops') || 0; } catch {}
  function burst(cx, cy, n) {
    for (let i = 0; i < n; i++) {
      const px = R(26, 48) * K(), d = body('mini', 'flap', px, Math.random() < 0.5, 0.1), a = Math.PI * 2 * i / n + R(-0.3, 0.3), dist = R(90, 220) * K();
      d.classList.add('bit');
      done(d, d.animate([{ transform: 'translate(' + (cx - px / 2) + 'px,' + (cy - px / 2) + 'px) scale(.3) rotate(0deg)', opacity: 1 },
        { transform: 'translate(' + (cx - px / 2 + Math.cos(a) * dist) + 'px,' + (cy - px / 2 + Math.sin(a) * dist - 40) + 'px) scale(1.1) rotate(' + R(-300, 300) + 'deg)', opacity: 1, offset: 0.6 },
        { transform: 'translate(' + (cx - px / 2 + Math.cos(a) * dist * 1.2) + 'px,' + (cy - px / 2 + Math.sin(a) * dist + 120) + 'px) scale(.6) rotate(' + R(-500, 500) + 'deg)', opacity: 0 }], { duration: R(900, 1300), easing: 'cubic-bezier(.2,.8,.4,1)' }));
    }
  }
  // BRAIN POP, THE GAME (operator, 2026-11-05: "poking the creatures is nice — make it wilder, like a game"): every creature
  // popped scores (a winged brain 1, most 5, the rocket snail 10, a golden one five times, the kaiju 50 after six hits),
  // pops within 2.2 s of each other build a combo (x2 ... x10, said big from x3), ranks from SMOOTH BRAIN to CERTIFIED
  // ROTTED; a new rank slams in, shakes the layer and rains brains to pop. Score, best and rank stay in the browser
  // (bt-br-game). The score chip shows after the first pop and fades when the game rests; it takes no pointer.
  const PTS = { mini: 1, snail: 10, kaiju: 50 };
  const RANKS = [[0, 'SMOOTH BRAIN'], [25, 'BRAIN CELL'], [100, 'BIG BRAIN'], [250, 'GALAXY BRAIN'], [600, 'BRAINROT LORD'], [1500, 'CERTIFIED ROTTED']];
  const rankOf = v => RANKS.filter(r => v >= r[0]).pop()[1];
  let G = { score: 0, best: 0 }; try { G = { ...G, ...JSON.parse(localStorage.getItem('bt-br-game') || '{}') }; } catch {}
  let combo = 0, lastPop = 0, hudT = 0;
  const hud = document.createElement('div'); hud.className = 'br-hud'; hud.setAttribute('aria-hidden', 'true'); capL.after(hud);
  function showHud() { if (RUN) return runHud();
    const hd = win.querySelector('.hud'), wr = win.getBoundingClientRect(); let b = 0; if (hd) for (const e of hd.children) { const r = e.getBoundingClientRect(); if (r.width && r.height) b = Math.max(b, r.bottom); }
    hud.style.top = Math.max(8, b - wr.top + 8) + 'px';
    hud.innerHTML = '<b>ROT ' + G.score.toLocaleString('en-US') + '</b>' + (combo > 1 ? '<i>x' + Math.min(combo, 10) + '</i>' : '') + '<s>' + rankOf(G.score) + '</s><button type="button" class="br-shr">SHARE</button>';
    hud.classList.add('on'); clearTimeout(hudT); hudT = setTimeout(() => hud.classList.remove('on'), 9000);
  }
  // the chip's SHARE opens the share menu with the rank card (only the button takes a pointer, and only while it shows)
  hud.addEventListener('click', e => { if (!e.target.closest('.br-shr') || !hud.classList.contains('on')) return; e.stopPropagation(); clearTimeout(hudT); hud.classList.remove('on'); window.__btShare?.('rot'); });
  const save = () => { try { localStorage.setItem('bt-br-game', JSON.stringify(G)); localStorage.setItem('bt-br-tut', '1'); } catch {} };
  function slam(text, x, y, big) {
    /* on a phone, during play, a banner stands in the upper quarter, not over the middle where the creatures are (7.11.,
       operator: "nothing in the middle of the screen"); the countdown and TIME! (not live) keep the middle */
    if (portrait && RUN && RUN.live) y = Math.min(y, H() * 0.24);
    const t = document.createElement('div'); t.className = 'br-cap' + (big ? ' big' : '') + (big ? ' rb' : ''); t.textContent = text;
    t.style.left = Math.max(120, Math.min(W() - 120, x)) + 'px'; t.style.top = y + 'px'; t.style.setProperty('--c', pick(COLS)); t.style.setProperty('--r', R(-10, 10).toFixed(1) + 'deg');
    capL.appendChild(t); keepIn(t, x); clearRow(t, topSafe() + 26); setTimeout(() => t.remove(), big ? 2200 : 1700);
  }
  function score(r, cx, cy) {
    const n = r.dataset.n || '', now = performance.now();
    combo = now - lastPop < 2200 ? combo + 1 : 1; lastPop = now;
    const before = rankOf(G.score), gold = r.classList.contains('gold'), pts = (PTS[n] || 5) * (gold ? 5 : 1) * Math.min(combo, 10);
    G.score += pts; G.best = Math.max(G.best, G.score); G.maxc = Math.max(G.maxc || 0, Math.min(combo, 10)); save(); showHud();
    label((r.dataset.t || 'BRAIN') + ' +' + pts, cx, cy - 30);
    if (combo >= 3) slam('COMBO x' + Math.min(combo, 10) + '!', cx, cy + 40, combo >= 6);
    if (gold) { mega(); slam('GOLDEN BRAIN!', W() / 2, H() * 0.4, true); }
    const after = rankOf(G.score);
    if (after !== before) {
      slam('RANK UP: ' + after, W() / 2, H() * 0.35, true); shake(); setTimeout(storm, 300);
      if (performance.now() >= LIFE.sayUntil && !VID.want && !HELD && !WAITSAY) speak(pick(['Rank up: ' + after + '. My neurons are proud.', after + '. That is a real title now.', 'You reached ' + after + '. The creatures are scared.', after + '! Put that on-chain. Not really.', 'New rank: ' + after + '. I felt that in my folds.']), 3800);
    }
  }
  // THE TAP STAYS ON THE CREATURE (6.11., found by brainpop-daily.mjs on a phone): a popped creature is gone before the
  // finger lifts, and the click that follows fell on whatever lay under it (the view tabs, the ROT switch). For half a
  // second after a pop, and during a whole daily run inside the window (a miss must not open a bot or switch the look
  // off mid-run), clicks are swallowed; the game's own window and the score chip keep theirs.
  let swallow = 0;
  document.addEventListener('click', e => { const inRun = RUN && RUN.live && win.contains(e.target); if ((performance.now() < swallow || inRun) && !e.target.closest('.br-pp, .br-hud, .br-ctl')) { e.stopPropagation(); e.preventDefault(); } }, true); /* .br-ctl: RESTART/QUIT (7.11.: swallowed here, the buttons were dead) */
  el.addEventListener('pointerdown', e => {
    const r = e.target.closest && e.target.closest('.br-r'); if (!r || r.classList.contains('bit') || r._popped) return;
    e.stopPropagation();
    const wr = el.getBoundingClientRect(), b = r.getBoundingClientRect(), cx = b.left - wr.left + b.width / 2, cy = b.top - wr.top + b.height / 2;
    // the boss takes six hits: each one shakes it and spills a few brains, the sixth blows it up
    if (r.dataset.n === 'kaiju' && (r._hp = (r._hp ?? 6) - 1) > 0) {
      swallow = performance.now() + 500;
      burst(cx, cy, 4); r.firstChild.animate([{ transform: 'translateX(-14px) rotate(-4deg)' }, { transform: 'translateX(14px) rotate(4deg)' }, { transform: 'none' }], { duration: 260 });
      slam('HIT! ' + r._hp + ' LEFT', cx, cy - b.height * 0.3, false); return;
    }
    r._popped = true;
    for (const a of r.getAnimations()) a.cancel();
    burst(cx, cy, r.dataset.n === 'kaiju' ? 30 : 12);
    if (r.dataset.n === 'kaiju') { shake(); slam('BOSS DOWN!', cx, cy, true); }
    if (!RUN) { pops++; score(r, cx, cy); }
    swallow = performance.now() + 500;
    el.animate([{ transform: 'scale(1.015)' }, { transform: 'none' }], { duration: 160 });
  });

  // ================= BRAIN POP DAILY (2026-11-06) =================
  // Operator (6.11.): "make the game really viral — a real highscore and real gameplay", "do 1 and 2": (1) a daily run of
  // 60 seconds, the same creatures for everyone that day, with a board (today, 7 days, all time); (2) a challenge link —
  // brainonbnb.com/?pop=<run> opens that run, its score runs along as a ghost, and the friend tries to beat it.
  // The server (worker-pop, behind /api/pop/) makes the plan and counts the score again from "creature i, hit at t";
  // the terminal plays the plan as it is. While a run goes, the look's own random creatures rest; the terminal itself
  // (burns, liquidity, moments, BOBAI) goes on as always (operator: "the burn and liq game must keep running as it does").
  const API = '/api/pop/', CHQ = new URLSearchParams(location.search).get('pop');
  // WHERE A PLAYER CAME FROM (11.11., operator: measure first, then strengthen the channel that brings players): a
  // link may name it (?from=tg, /m/pop passes it on), else the page that sent the visitor; kept for the visit, so a
  // reload or a second round still counts where the visit began. /api/pop/stats counts came_<from> and played_<from>.
  const FROM = (() => {
    try { const k = sessionStorage.getItem('bt-pop-from'); if (k) return k; } catch {}
    const q = String(new URLSearchParams(location.search).get('from') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16);
    let f = q;
    if (!f) {
      let r = null; try { r = document.referrer ? new URL(document.referrer) : null; } catch {}
      const h = r ? r.hostname.replace(/^www\./, '') : '';
      if (!r) f = CHQ && CHQ !== 'play' ? 'challenge' : 'direct';
      else if (/(^|\.)brainonbnb\.com$/.test(h) || h === location.hostname.replace(/^www\./, '')) f = 'site-' + (r.pathname.split('/').filter(Boolean)[0] || 'home').replace(/[^a-z0-9-]/gi, '').slice(0, 10).toLowerCase();
      else if (/(^|\.)(t\.me|telegram\.org|telegram\.me)$/.test(h)) f = 'tg';
      else if (/(^|\.)(x\.com|t\.co|twitter\.com)$/.test(h)) f = 'x';
      else if (/(^|\.)(google|bing|duckduckgo|yandex|baidu|brave)\./.test(h)) f = 'search';
      else f = 'ext';
    }
    try { sessionStorage.setItem('bt-pop-from', f); } catch {}
    return f;
  })();
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let pid = lsGet('bt-pop-pid'); if (!/^[0-9a-f]{16}$/.test(pid || '')) { pid = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join(''); lsSet('bt-pop-pid', pid); }
  // the step before the game (11.11.): who loaded the terminal and from where, once a day per browser on the server;
  // not from a window embedded in another page of ours (those are not arrivals), not from our checks (f00d…)
  const OWN = pid.startsWith('f00d') ? '&own=1' : '';
  let topWin = true; try { topWin = window.top === window && !new URLSearchParams(location.search).has('embed'); } catch { topWin = false; }
  if (topWin) fetch(API + 'visit?p=' + pid + '&from=' + FROM + OWN, { cache: 'no-store' }).catch(() => {});
  // THE PAGE BEHIND RESTS WHILE A ROUND RUNS (3.12., operator: "auf dem mobile muss das brain pop auch noch spielbar
  // sein"): in the Brain page's window the game ran at ~11 frames a second on a phone, because the page behind (its
  // own terminal, under a blur) kept drawing. The game tells its page when a round starts and ends; brain.js lets the
  // page behind rest while the window covers the whole screen (nothing of it is seen then).
  if (window.parent !== window) { let playing = false; new MutationObserver(() => { const v = win.classList.contains('br-run'); if (v !== playing) { playing = v; try { parent.postMessage({ bp: 'play', on: v }, location.origin); } catch {} } }).observe(win, { attributes: true, attributeFilter: ['class'] }); }
  const ri = n => Math.floor(Math.random() * n);
  let pname = null; try { pname = JSON.parse(lsGet('bt-pop-name') || 'null'); } catch {}
  const okName = v => (Array.isArray(v) && v.length === 3) || (v && typeof v === 'object' && typeof v.own === 'string' && Number.isInteger(v.v));
  if (!okName(pname)) { pname = [ri(16), ri(16), 1 + ri(99)]; lsSet('bt-pop-name', JSON.stringify(pname)); }
  const api = (p, body) => fetch(API + p, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
    .then(r => r.json().catch(() => ({})).then(j => r.ok ? j : Promise.reject(new Error(j.error || 'HTTP ' + r.status))));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf0 = v => Number(v || 0).toLocaleString('en-US');
  const sc7 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 7, maximumFractionDigits: 7 }); // a 6.9 score: 563,742.4324762
  let FIN = null, LEAD = null, spawning = false, DAY = null, RUN = null, LAST = null, CH = null, NAMES2 = null, scope = 'day', chOff = false;
  const xhPick = () => { const v = +(lsGet('bt-pop-xh') || 1); return v >= 1 && v <= 4 ? v : 1; }; // the chosen crosshair (1 CS2 classic … 4 circle)
  const xcPick = () => { const v = lsGet('bt-pop-xc') || 'g'; return 'gcyprw'.includes(v) && v.length === 1 ? v : 'g'; }; // its colour
  const named = () => lsGet('bt-pop-named') === '1' || (pname && !Array.isArray(pname)); // a name chosen once counts (an own name from before too)
  // THE DICE'S MIX (7.11., operator: "a healthy mix and a healthy brainrot mechanism"): the server tags every form (i Italian,
  // e English, upper case NSFW); the dice takes turns, language flips every throw and NSFW every second (i E I e ...), and
  // none of the last 20 comes back. Without tags (an old server) it simply picks another form.
  const rotPick = cur => {
    const L = (NAMES2 && NAMES2.rot || [1]).length, K = NAMES2 && NAMES2.kind || ''; let seen = []; try { seen = JSON.parse(lsGet('bt-pop-seen') || '[]'); } catch {}
    const was = K[cur % L] || (ri(2) ? 'i' : 'e'), n = (+lsGet('bt-pop-dice') || 0) + 1, it = was.toLowerCase() !== 'i', nsfw = Math.floor(n / 2) % 2 === 1, /* language flips every throw, NSFW every second: all four kinds come round */ want = (it ? 'i' : 'e')[nsfw ? 'toUpperCase' : 'toLowerCase']();
    const pool = []; for (let k = 0; k < L; k++) if (k !== cur && !seen.includes(k) && (!K || K[k] === want)) pool.push(k);
    if (!pool.length) for (let k = 0; k < L; k++) if (k !== cur && !seen.includes(k)) pool.push(k);
    const v = pool.length ? pool[ri(pool.length)] : (Math.max(cur, 0) + 1) % L; lsSet('bt-pop-dice', String(n)); lsSet('bt-pop-seen', JSON.stringify([v, ...seen].slice(0, 20))); return v;
  };
  const myName = () => !NAMES2 ? '…' : Array.isArray(pname) ? NAMES2.adj[pname[0]] + ' ' + NAMES2.noun[pname[1]] + ' ' + pname[2] : (NAMES2.rot && NAMES2.rot[pname.v % NAMES2.rot.length] || '{N}').replace('{N}', pname.own); /* 7.11.: the list got shorter, an old place wraps like on the server */
  // the button in the scene, under the title row on the left
  const pbtn = document.createElement('button'); pbtn.type = 'button'; pbtn.className = 'br-pbtn'; pbtn.textContent = '▶ PLAY BRAIN POP'; /* operator 6.11.: a PLAY button */ pbtn.hidden = REDUCED; win.appendChild(pbtn); /* ?calm: nothing moves, so no game */
  function pbtnPlace() { const t = topSafe(); if (pbtn._t !== t) { pbtn._t = t; pbtn.style.top = (t + 6) + 'px'; } }
  // from the standard terminal too (6.11. later: only who chose brainrot ever saw the game): the click turns the look on
  // (remembered, as the ROT switch does) and opens the game
  pbtn.addEventListener('click', e => { e.stopPropagation(); if (!on) { set(true, true); setTimeout(openPanel, 900); } else openPanel(); });
  pbtn.title = 'Brain Pop: 60 seconds, a daily top 10 (turns the brainrot look on)';
  // THE GAME LIVES IN THE TERMINAL (6.11. later): a new #1 of the day shows in the log like every other event, and BOBAI says
  // it now and then when he has nothing else to say; read every 90 s while the page is in sight
  let top1 = undefined;
  async function watchTop() {
    setTimeout(watchTop, 90000); if (document.hidden || pbtn.hidden) return;
    let j; try { j = await api('top?scope=day'); } catch { return; } const r = j.rows && j.rows[0], key = r ? r.name + '|' + r.score : null;
    if (top1 !== undefined && key && key !== top1) { logLine('POP', '#ff3fd8', ['Brain Pop: new #1 today ' + r.name + ' with ' + sc7(r.score) + ' ROT · ' + nf0(j.players) + ' playing · ▶ PLAY in the scene']);
      if (on && !RUN && performance.now() >= LIFE.sayUntil && !VID.want && !HELD && !WAITSAY && Math.random() < 0.6) speak(pick(['New number one in Brain Pop: ' + r.name + '. ' + sc7(r.score) + ' ROT. Respect.', r.name + ' just took the crown. ' + sc7(r.score) + ' ROT. Your turn?', 'Brain Pop has a new champion: ' + r.name + '. The prize? Nothing. Glorious nothing.', sc7(r.score) + ' ROT by ' + r.name + '. My neurons are impressed.', 'Breaking: ' + r.name + ' is the new number one. The creatures are scared.']), 4200); }
    else if (top1 === undefined && r) logLine('POP', '#ff3fd8', ['Brain Pop today: #1 ' + r.name + ' with ' + sc7(r.score) + ' ROT · ' + nf0(j.players) + ' playing']);
    top1 = key;
  }
  setTimeout(watchTop, 6000); setTimeout(pbtnPlace, 2500);
  // the window of the game: the day, the name, the board, start; after a run, the result
  const pp = document.createElement('div'); pp.className = 'br-pp'; pp.setAttribute('role', 'dialog'); pp.setAttribute('aria-label', 'Daily Brain Pop'); pp.hidden = true; win.appendChild(pp);
  pp.addEventListener('pointerdown', e => e.stopPropagation());
  pp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target.matches('.br-pp-nm input')) { e.preventDefault(); pp.querySelector('.br-pp-rot')?.click(); } }); /* typing a name never reaches the terminal's own keys */
  // THE HOLDER BADGE (7.11., operator: "Brain Pop as the way to $BOBAI"): 🧠 holds 100,000+ $BOBAI, 💎 1,000,000+ — proven
  // by a signature and read from the chain by the server; the board never shows a wallet or an amount
  const BADGE = { holder: ['🧠', 'Holds 100,000+ $BOBAI (proven by a signature, read from the chain)'], pass: ['💎', 'Holds 1,000,000+ $BOBAI (proven by a signature, read from the chain)'] };
  const badgeOf = b => BADGE[b] ? '<em class="br-pp-bdg ' + b + '" title="' + BADGE[b][1] + '">' + BADGE[b][0] + '</em>' : '';
  const board = rows => rows && rows.length ? '<ol class="br-pp-top">' + rows.map(r => '<li' + (r.name === myName() ? ' class="me"' : '') + '><span translate="no">' + esc(r.name) + badgeOf(r.badge) + '</span><b>' + sc7(r.score) + '</b></li>').join('') + '</ol>' : '<p class="br-pp-none">Nobody yet. The first run takes the crown.</p>';
  // DAILY | OVERALL (operator 6.11.: "a board for every day until 30 Nov, I can look at them — tomorrow the one of 6 Nov —
  // always the top 10; daily and then overall"); the daily board pages through the season's days
  const FIRST = '2026-11-06';
  let bday = null;
  const lastDay = () => { const t = (DAY && DAY.today) || new Date().toISOString().slice(0, 10); return t; };
  const shift = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);
  const fmtDay = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase();
  const tabs = () => '<div class="br-pp-tabs">' + [['day', 'DAILY'], ['all', 'ALL-TIME'], ['season', 'SEASON 1']].map(([k, t]) => '<button type="button" data-sc="' + k + '"' + (k === scope ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>'
    + (scope === 'day' ? '<div class="br-pp-days"><button type="button" data-dd="-1" aria-label="Day before"' + (bday <= FIRST ? ' disabled' : '') + '>‹</button><span>DAY ' + (Math.round((Date.parse(bday + 'T00:00:00Z') - Date.parse(FIRST + 'T00:00:00Z')) / 86400e3) + 1) + ' · ' + fmtDay(bday) + (bday === lastDay() && bday === ((DAY && DAY.today) || '') ? ' · TODAY' : '') + '</span><button type="button" data-dd="1" aria-label="Day after"' + (bday >= lastDay() ? ' disabled' : '') + '>›</button></div>' : '<div class="br-pp-days"><span>BEST RUN OF THE SEASON · 6 TO 30 NOV</span></div>');
  let boardSeq = 0;
  // the days written on chain, read once a few minutes (GET agent.brainonbnb.com/pop/chain)
  let chainAt = 0, chainP = null;
  const chainOf = async d => { if (!chainP || Date.now() - chainAt > 300e3) { chainAt = Date.now(); chainP = fetch('https://agent.brainonbnb.com/pop/chain', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null); } const j = await chainP; return j && Array.isArray(j.days) ? j.days.find(x => x.day === d) || null : null; };
  async function loadBoard() {
    const box = pp.querySelector('.br-pp-bd'); if (!box) return; bday ||= lastDay(); box.innerHTML = tabs() + '<div class="br-pp-board"><p class="br-pp-none">…</p></div>';
    /* only the latest ask may fill the board (7.11.: a slow answer to an earlier tab overwrote the board just picked) */
    const seq = ++boardSeq;
    try { const j = await api('top?scope=' + scope + (scope === 'day' ? '&d=' + bday : '')); if (!pp.contains(box) || seq !== boardSeq) return;
      box.innerHTML = tabs() + '<div class="br-pp-board">' + board(j.rows) + '</div><p class="br-pp-n">' + nf0(j.players) + ' player' + (j.players === 1 ? '' : 's') + (scope === 'day' ? ' that day' : scope === 'all' ? ' since 1 Dec' : ' in season 1 (6–30 Nov)') + ' · top 10 · your best run counts · the server checks every hit</p>';
      /* ON CHAIN (10.11., operator): a closed day's champion and board hash are a transaction on BNB Chain (worker-agent/
         pop-chain.js, from 00:15 UTC); its link under that day's board. Today's board has none yet: it says when */
      if (scope === 'day') { const d = bday, rec = await chainOf(d); if (!pp.contains(box) || seq !== boardSeq) return;
        const n = box.querySelector('.br-pp-n');
        if (rec && rec.tx) n.insertAdjacentHTML('afterend', '<p class="br-pp-oc">⛓ On BNB Chain: <a href="https://bscscan.com/tx/' + esc(rec.tx) + '" target="_blank" rel="noopener">champion + board fingerprint ✓</a> <a class="br-pp-och" href="https://agent.brainonbnb.com/pop/chain?day=' + d + '" target="_blank" rel="noopener">check it</a></p>');
        else if (j.rows.length && d === DAY?.today) n.insertAdjacentHTML('afterend', '<p class="br-pp-oc soon">⛓ This day goes on BNB Chain after midnight UTC: champion + board fingerprint.</p>'); } }
    catch { if (seq !== boardSeq || !pp.contains(box)) return; box.querySelector('.br-pp-board').innerHTML = '<p class="br-pp-none">The board did not answer. Try again in a moment.</p>'; }
  }
  // the player's private code: only this browser shows it; the overall winner shows it to claim the prize
  const codeLine = () => ''; /* the player code was season 1's prize claim; no prize since 1 Dec (2.12.) */
  // THE PRIZE POOL (operator, 6.11.): the $BOBAI in the Giggle/prize wallet — 808.41 to start, every $BOBAI donated adds —
  // all of it to the overall #1 on 30 Nov; the bar's goal $10 (GOAL below); ONLY $BOBAI counts, anything
  // else sent there is lost (said plainly)
  const POOL = '0x5E4102520A71B2AA18a1208330d4848dea4BD105', GOAL = 10; // $10 (operator 7.11.: "$10", the X post "goal $100k → $100 → $10"; 6.11. evening it was $100)
  // FRIDAY THE 13TH (operator 12.11.): on 13 Nov, the game's own UTC day from 00:00 to 23:59, the daily #1 wins $13 USDT
  // from the operator himself (not the prize pool). Shown only on that day; before and after it is gone by itself.
  const F13 = () => new Date().toISOString().slice(0, 10) === '2026-11-13';
  const f13Html = () => F13() ? '<p class="br-pp-f13"><b>FRIDAY THE 13TH</b> <span>Today’s daily #1 wins <b>$13 USDT</b> (BEP-20) from the dev. Details on X: @BrainOnBNB</span></p>' : '';
  const poolHtml = () => '<div class="br-pp-pool"><p><b>SEASON 1 IS OVER</b><br>Its overall #1 took the whole prize pool. Since 1 Dec: a new daily board every day, no prize, only glory. <a href="/pop" target="_blank" rel="noopener" style="color:#ff3fd8;font-weight:700">Season 1 final board ↗</a></p></div>';
  async function openPanel() {
    if (RUN) return; pp.hidden = false; pp.innerHTML = '<div class="br-pp-c"><b>DAILY BRAIN POP</b><p>Loading the day…</p></div>';
    try {
      if (CHQ && CHQ !== 'play' && !CH && !chOff) CH = await api('run/' + encodeURIComponent(CHQ)).catch(() => null);
      if (!CH && !chOff) { LEAD = null; } /* the #1's ghost is read below */
      DAY = await api('day?p=' + pid + (CH ? '&d=' + CH.day : '') + '&from=' + FROM + (pid.startsWith('f00d') ? '&own=1' : '')); /* ?pop=play (a post's link) opens the game; our checks do not count as visitors */ NAMES2 = DAY.names; /* a challenge plays its own day's plan */
    } catch (e) { pp.innerHTML = '<div class="br-pp-c"><b>DAILY BRAIN POP</b><p>The game server did not answer (' + esc(e.message) + '). Try again in a moment.</p><div class="br-pp-b"><button type="button" class="br-pp-x">Close</button></div></div>'; return; }
    if (!CH && DAY.top && DAY.top[0] && DAY.day === DAY.today) LEAD = await api('run/' + DAY.top[0].run).catch(() => null);
    intro();
  }
  function guideHtml() {
    const RL = E.rulesFor ? E.rulesFor(DAY && DAY.day) : null, W = E.WEAPONS.map((w, i) => (RL ? { ...w, need: RL.need[i] } : w)), n = v => Number(v).toLocaleString('en-US'), row = (img, h, t) => '<div class="br-gd-r">' + (img ? '<img alt="" src="' + pic(img) + '">' : '') + '<p><b>' + h + '</b>' + t + '</p></div>';
    const what = { burn: 'An explosion lands on the biggest crowd: everything in range pops at once (rugs are spared). Nothing on screen? Then your next tap explodes.', hammer: 'Your next 6 taps are huge: the hit area is 3 times bigger.', liq: 'Slow motion for 4 seconds: the creatures AND the clock run at half speed, so you win extra time (up to 12 extra seconds per round).', defi: 'A helper flies in and pops 6 creatures for you over 3 seconds. It always takes the one about to escape, never a rug.', giggle: 'Gold rush: triple points for 4 seconds.', creator: 'Every rug on screen blows up and pays ' + n(E.SLAY_PTS) + ' x your multiplier. For 5 seconds new rugs are golden and safe to tap.', trades: 'Cash bonus: your current streak x 2,500 points. It needs the most hits, so keep the streak high.' };
    return '<h4>🎯 THE GOAL</h4>'
      + '<p>' + (E.RUN_MS / 1000) + ' seconds. The whole terminal is the field. Tap the brainrot creatures and score as much ROT as you can. Every day is equally hard, the same for everyone; every round brings its own creatures. The server replays every tap, so every score is real. A new top 10 every day and an all-time board: no prize, only glory.</p>'
      + '<h4>💯 POINTS PER POP</h4>'
      + '<p><b>worth x multiplier x aim x speed</b></p><ul>'
      + '<li><b>Worth:</b> small creatures 800, big ones 500. Golden ones count 5 times.</li>'
      + '<li><b>Aim:</b> hit the middle for up to 1.5x, the edge gives 0.5x.</li>'
      + '<li><b>Speed:</b> tap a creature right as it appears for up to 2.5x. The longer it lives, the less it pays.</li></ul>'
      + '<h4>🔥 STREAK AND MULTIPLIER</h4><ul>'
      + '<li>Pop again within ' + ((RL ? RL.combo : E.COMBO_MS) / 1000) + ' seconds and the streak goes on.</li>'
      + '<li>Every 4 in a row: +1 multiplier, up to <b>x10</b>.</li>'
      + '<li>The longer the streak, the smaller the hit area (down to 55 %). Skill, not luck.</li></ul>'
      + '<h4>⚡ COMBOS</h4>'
      + row('', '8 IN A ROW · SUPER', ' Double points for 3 seconds.')
      + row('', '16 IN A ROW · MEGA', ' 4 helpers pop creatures for you, and their pops keep your streak going.')
      + row('', '24 IN A ROW · GOD MODE', ' For 5 seconds every creature is golden (5x). Again at 32, 40, 48 …')
      + '<h4>🎰 THE 7 STATIONS</h4>'
      + '<p>Six on the right, the cashier (TRADES) on the left. Each has a meter. <b>Only your own hits charge them</b>: +1 per pop, +2 for a golden one (helpers and explosions never charge). When a meter is full, the station fires <b>by itself</b>, nothing to click. Then it charges again.</p>'
      + W.map(w => row(w.pic, w.name + ' · every ' + w.need + ' hits', ' ' + (what[w.k] || esc(w.say)))).join('')
      + '<h4>❌ DON&rsquo;T</h4>'
      + row('', '✖ A MISS', ' Tapping nothing costs ' + n(E.MISS_COST) + ' points, breaks your streak and drains every meter by ' + (RL ? RL.missDrain : 3) + '.')
      + row('rug', 'THE RUG (red candle)', ' From second 7 on. Tapping it costs 4,000 points, breaks your streak and drains every meter by 6. Only the RUG SLAYER makes them safe.')
      + '<h4>👾 SPECIAL CREATURES</h4>'
      + row('octo', 'OCTOPUS', ' Splits into 3 little brains: pop them fast for a quick streak.')
      + row('snail', 'SNAIL', ' Crawls across at 15, 31 and 48 seconds. Worth 2,500.')
      + row('kaiju', 'THE BOSS (second 36)', ' Needs 8 hits, worth 12,000. When it dies it bursts into 6 golden brains.')
      + row('mini', 'GOLDEN BRAIN', ' 5x points and charges the stations twice.')
      + '<h4>🕹 CONTROLS</h4><ul>'
      + '<li><b>Crosshair:</b> pick its shape and colour on the PLAY page (desktop).</li>'
      + '<li><b>RESTART / QUIT:</b> bottom right of the field, tap twice to be sure.</li>'
      + '<li><b>HOLDER BADGE:</b> link your wallet in the start window (one signature, no transaction): 🧠 from 100,000 $BOBAI, 💎 from 1,000,000. It only shows; it never changes a score.</li>'
      + '<li><b>Sound:</b> on or off next to the crosshair on the PLAY page.</li>'
      + '<li>The labels on the field show which power is active right now and how long it lasts.</li></ul>'
      + '<h4>🏆 TIPS FROM THE PROS</h4><ul>'
      + '<li>Never tap blind: a miss costs more than it seems (streak + meters).</li>'
      + '<li>Hold the streak past 8, 16 and 24: that is where the big points are.</li>'
      + '<li>Be ready at second 36: the boss and its 6 golden brains decide the day.</li></ul>';
  }
  function intro() {
    const past = DAY.day !== DAY.today, ch = CH ? '<p class="br-pp-ch">' + esc(CH.name) + ' challenges you: <b>' + sc7(CH.score) + ' ROT</b> on Daily #' + CH.no + '. Beat it! Their score runs along as a ghost.' + (past ? ' (That day is over: a rematch, not on the board.)' : '') + '</p>' : '';
    const nameHtml = (named() ? '<p class="br-pp-me">You play as <i>' + esc(myName()) + '</i> <button type="button" class="br-pp-re" title="Another brainrot form">🎲</button> <button type="button" class="br-pp-own">✏️ my name</button></p>' : '') + '<div class="br-pp-nm"' + (named() ? ' hidden' : '') + '>' + (named() ? '' : '<b class="br-pp-nmh">1 · YOUR NAME (we brainrot it) <button type="button" class="br-pp-re" title="A random brainrot name">🎲 random</button></b>') + '<input type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="your name" aria-label="Your name"><button type="button" class="br-pp-rot">BRAINROT IT</button><small>3 to 16 letters, digits or _</small></div>';
    pp.innerHTML = '<div class="br-pp-c"><div class="br-pp-hd"><b>BRAIN POP 6.9 · DAY ' + DAY.no + '</b><button type="button" class="br-pp-tab on" data-tab="play">▶ PLAY</button><button type="button" class="br-pp-tab" data-tab="guide">📖 HOW TO PLAY</button></div>' + ch
      + '<div class="br-pp-guide" hidden></div>'
      + '<div class="br-pp-cols"><div class="br-pp-l">' + nameHtml + streakHtml(DAY.today) + '<p class="br-pp-wl"></p>'
      // HOW TO PLAY, in five seconds (operator: "in 60 seconds you must know what to do")
      + '<div class="br-pp-how"><span><img alt="" src="' + pic('octo') + '"><b>TAP</b> the creatures. Fast, in a row: up to x10</span><span><img alt="" src="' + pic('rug') + '"><b>NEVER</b> the red RUG candle</span><span><i class="x">✖</i><b>A MISS</b> breaks your streak</span><span class="pw">' + ['stburn', 'stbobs', 'stliq', 'stdefi', 'stgiggle', 'stcreator', 'sttrade'].map(n => '<img alt="" src="' + pic(n) + '">').join('') + '<b>EVERY HIT</b> charges the 7 stations · full = super power · 8 in a row SUPER · 16 MEGA · 24 GOD</span></div>'
      + '<p class="br-pp-n">60 seconds · every round new, every round equally hard · the server replays every tap</p>'
      + (matchMedia('(pointer: fine)').matches ? '<div class="br-pp-xh"><b>CROSSHAIR</b>' + [1, 2, 3, 4].map(k => '<button type="button" data-xh="' + k + '" title="' + ['CS2 classic', 'cross with a dot', 'dot', 'circle'][k - 1] + '"' + (xhPick() === k ? ' class="on"' : '') + '></button>').join('') + '</div>'
        + '<div class="br-pp-xh"><b>COLOR</b>' + ['g', 'c', 'y', 'p', 'r', 'w'].map(c => '<button type="button" class="sw' + (xcPick() === c ? ' on' : '') + '" data-xc="' + c + '" title="' + { g: 'green', c: 'cyan', y: 'yellow', p: 'pink', r: 'red', w: 'white' }[c] + '"></button>').join('') + '</div>' : '')
      + '<div class="br-pp-xh"><b>SOUND</b><button type="button" class="br-pp-snd" aria-label="Sound on/off">' + (muted ? '🔇 OFF' : '🔊 ON') + '</button></div>'
      + '</div><div class="br-pp-r"><p class="br-pp-hs">🏆 HIGHSCORE · TOP 10</p>'
      + '<div class="br-pp-bd"></div>' + codeLine()
      + '<p class="br-pp-prize">Daily prize: <b>NOOOOOOOOOOOOOOOOOTHING!</b></p>' + poolHtml()
      + '</div></div>'
      + '<div class="br-pp-b"><button type="button" class="br-pp-go">▶ PLAY</button><button type="button" class="br-pp-shg">📣 SHARE THE GAME</button>' + (past ? '<button type="button" class="br-pp-today">TODAY&rsquo;S DAILY</button>' : '') + '<button type="button" class="br-pp-x">Close</button></div></div>';
    scope = 'day'; bday = DAY.day > lastDay() ? lastDay() : DAY.day; loadBoard(); fillWallet();
    setTimeout(() => pp.querySelector('.br-pp-go')?.focus({ preventScroll: true }), 50);
  }
  // the holder badge line in the start window: link (a signature, no transaction), what is linked, unlink
  async function fillWallet(note, known) {
    const wl = pp.querySelector('.br-pp-wl'); if (!wl) return;
    /* known: the server's answer to a link or unlink, shown as it came (7.11.: on live a second read right after the link
       never left the page and the line fell back to LINK WALLET) */
    let w = known || null; if (!w) try { w = await api('wallet?pid=' + pid + '&t=' + Date.now()); } catch {}
    if (!pp.contains(wl)) return;
    const amt = w && w.bobai != null ? nf0(w.bobai) + ' $BOBAI' : '';
    /* in a result's holder step (10.11.) the line sits beside BUY: the button alone, its state in a few words */
    if (wl.closest('.br-pp-hold')) { wl.innerHTML = (!w || !w.linked ? '<button type="button" class="br-pp-link">🔗 LINK WALLET</button><i>one signature · no gas</i>'
      : w.badge ? '<b>' + BADGE[w.badge][0] + ' ' + (w.badge === 'pass' ? 'HOLDER PASS' : 'HOLDER') + '</b><i>' + amt + '</i>'
      : '<i>linked · ' + amt + ' · 🧠 from 100,000</i>') + (note ? '<small class="br-pp-wn">' + esc(note) + '</small>' : ''); return; }
    wl.innerHTML = (!w || !w.linked
      ? '🧠 Hold $BOBAI? Show it on the board: <button type="button" class="br-pp-link">🔗 LINK WALLET</button> <small>one signature, no transaction, no gas · 🧠 from 100,000 · 💎 from 1,000,000</small>'
      : w.badge ? '<b>' + BADGE[w.badge][0] + ' ' + (w.badge === 'pass' ? 'HOLDER PASS' : 'HOLDER') + '</b> next to your name on the board · ' + amt + ' <button type="button" class="br-pp-unlink">unlink</button>'
      : 'Wallet linked · ' + amt + ' · 🧠 shows from 100,000 · <a href="/buy?from=pop-badge" target="_blank" rel="noopener">BUY $BOBAI ↗</a> <button type="button" class="br-pp-unlink">unlink</button>')
      + (note ? '<small class="br-pp-wn">' + esc(note) + '</small>' : '');
  }
  async function linkWallet() {
    const eth = window.ethereum;
    if (!eth || !eth.request) { fillWallet('No wallet in this browser. Open brainonbnb.com in your wallet app’s browser (MetaMask, Trust Wallet, Binance Wallet) and link there: one signature, no transaction.'); return; }
    try {
      const [acc] = await eth.request({ method: 'eth_requestAccounts' }); const wallet = String(acc).toLowerCase(), issued = new Date().toISOString();
      const msg = 'BOBAI Brain Pop holder badge\nplayer: ' + pid + '\nwallet: ' + wallet + '\nissued: ' + issued;
      const hex = '0x' + [...new TextEncoder().encode(msg)].map(c => c.toString(16).padStart(2, '0')).join('');
      const signature = await eth.request({ method: 'personal_sign', params: [hex, acc] });
      const r = await api('wallet', { pid, wallet, issued, signature });
      await fillWallet(r.badge ? '' : 'Linked. The badge shows from 100,000 $BOBAI.', r); loadBoard();
    } catch (e) { fillWallet(/reject|denied|4001/i.test(String(e && (e.message || e.code))) ? 'Not linked: the signature was declined.' : 'Not linked: ' + (e && e.message || e)); }
  }
  pp.addEventListener('click', async e => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('br-pp-x')) { pp.hidden = true; return; }
    // THE PLAY TAB PLAYS (3.12.): "▶ PLAY" at the top is the biggest word in the window, and a tap on it did nothing while
    // its page was open; now it starts the round, exactly as the PLAY button below (the name step included)
    if (b.dataset.tab === 'play' && b.classList.contains('on')) { pp.querySelector('.br-pp-go')?.click(); return; }
    if (b.dataset.tab) { const g = b.dataset.tab === 'guide', gd = pp.querySelector('.br-pp-guide'); pp.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); pp.querySelector('.br-pp-cols').hidden = g; gd.hidden = !g;
      if (g && !gd.firstChild) { try { await engine(); gd.innerHTML = guideHtml(); } catch (err) { gd.textContent = 'The guide did not load: ' + err.message; } } pp.querySelector('.br-pp-c').scrollTop = 0; return; }
    if (b.classList.contains('br-pp-snd')) { muted = !muted; lsSet('bt-pop-mute', muted ? '1' : '0'); b.textContent = muted ? '🔇 OFF' : '🔊 ON'; if (!muted) SFX.count(true); return; }
    if (b.dataset.xh) { lsSet('bt-pop-xh', b.dataset.xh); pp.querySelectorAll('[data-xh]').forEach(x => x.classList.toggle('on', x === b)); return; }
    if (b.dataset.xc) { lsSet('bt-pop-xc', b.dataset.xc); pp.querySelectorAll('[data-xc]').forEach(x => x.classList.toggle('on', x === b)); return; }
    if (b.classList.contains('br-pp-link')) { b.disabled = true; b.textContent = 'CHECK YOUR WALLET…'; await linkWallet(); return; }
    if (b.classList.contains('br-pp-unlink')) { let r = null; try { r = await api('wallet', { pid, unlink: true }); } catch {} fillWallet('', r); loadBoard(); return; }
    if (b.classList.contains('br-pp-copy')) { try { await navigator.clipboard.writeText(POOL); b.textContent = 'COPIED ✓'; } catch { b.textContent = POOL; } return; }
    if (b.classList.contains('br-pp-today')) { chOff = true; CH = null; DAY = null; openPanel(); return; }
    if (b.classList.contains('br-pp-re')) { lsSet('bt-pop-named', '1'); pname = Array.isArray(pname) ? [ri(16), ri(16), 1 + ri(99)] : { own: pname.own, v: rotPick(pname.v) }; lsSet('bt-pop-name', JSON.stringify(pname)); const ii = pp.querySelector('.br-pp-me i'); if (ii) ii.textContent = myName(); else intro(); api('name', { pid, name: pname }).catch(() => {}); return; }
    if (b.classList.contains('br-pp-own')) { const box = pp.querySelector('.br-pp-nm'); box.hidden = !box.hidden; if (!box.hidden) { const inp = box.querySelector('input'); inp.value = Array.isArray(pname) ? '' : pname.own; inp.focus(); } return; }
    if (b.classList.contains('br-pp-rot')) { const box = pp.querySelector('.br-pp-nm'), v = box.querySelector('input').value.trim(), msg = box.querySelector('small');
      if (!/^[A-Za-z0-9_]{3,16}$/.test(v) || !/[A-Za-z]/.test(v)) { msg.textContent = '3 to 16 letters, digits or _ (no spaces, no dots)'; msg.classList.add('bad'); return; }
      pname = { own: v, v: rotPick(-1) }; lsSet('bt-pop-name', JSON.stringify(pname)); lsSet('bt-pop-named', '1'); box.hidden = true;
      api('name', { pid, name: pname }).then(() => loadBoard()).catch(e => { msg.textContent = e.message; msg.classList.add('bad'); box.hidden = false; }); /* the boards show it at once */ const i = pp.querySelector('.br-pp-me i'); if (!i) { intro(); const j = pp.querySelector('.br-pp-me i'); if (j) j.animate([{ transform: 'scale(1.6) rotate(-6deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,1.6,.4,1)' }); return; } /* a new player: the window shows the name now (6.11.) */ i.textContent = myName(); i.animate([{ transform: 'scale(1.6) rotate(-6deg)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,1.6,.4,1)' }); return; }
    if (b.dataset.sc) { scope = b.dataset.sc; loadBoard(); return; }
    if (b.dataset.dd) { const n = shift(bday || lastDay(), +b.dataset.dd); if (n >= FIRST && n <= lastDay()) { bday = n; loadBoard(); } return; }
    if (b.classList.contains('br-pp-go') && !named()) { // the name first: what is typed is brainrotted and taken; nothing typed, a nudge
      const box = pp.querySelector('.br-pp-nm'), inp = box && box.querySelector('input'), v = inp ? inp.value.trim() : '';
      if (v) { pp.querySelector('.br-pp-rot')?.click(); if (!named()) return; await new Promise(r => setTimeout(r, 700)); }
      else lsSet('bt-pop-named', '1'); /* 12.11.: nothing typed = the random name it already shows, no second step before the first run */
    }
    if (b.classList.contains('br-pp-go') || b.classList.contains('br-pp-again')) { if (b.classList.contains('br-pp-again')) { DAY = null; await openPanel(); if (!DAY) return; } begin(); return; }
    if (b.classList.contains('br-pp-shg') || b.classList.contains('br-pp-dare')) fetch('/api/pop/share?to=' + (b.classList.contains('br-pp-dare') ? 'dare' : 'game') + (pid.startsWith('f00d') ? '&own=1' : ''), { cache: 'no-store' }).catch(() => {}); /* counted (7.11.) */
    if (b.classList.contains('br-pp-shg')) { const link = SITE_URL + '/m/pop', text = 'BRAIN POP 6.9 🧠 60 seconds of pure brainrot. The overall #1 on 30 Nov wins the whole $BOBAI prize pool. Can you out-rot me?';
      try { if (navigator.share && portrait) { await navigator.share({ text, url: link }); return; } await navigator.clipboard.writeText(text + ' ' + link); b.textContent = 'LINK COPIED ✓'; } catch (err) { if (err?.name !== 'AbortError') b.textContent = link; } setTimeout(() => { b.textContent = '📣 SHARE THE GAME'; }, 2500); return; }
    if (b.classList.contains('br-pp-share')) { pp.hidden = true; window.__btShare?.('rot'); return; }
    if (b.classList.contains('br-pp-dare')) { const link = SITE_URL + '/m/pop/' + LAST.run, text = 'I scored ' + Math.floor(LAST.score).toLocaleString('en-US') + ' ROT in Daily Brain Pop #' + LAST.no + '. Free, 60 seconds. Beat me before midnight UTC 🧠';
      try { if (navigator.share && portrait) { await navigator.share({ text, url: link }); return; } await navigator.clipboard.writeText(text + ' ' + link); b.textContent = 'LINK COPIED ✓'; } catch (err) { if (err?.name !== 'AbortError') { b.textContent = link; } } }
  });
  // SOUND AND TOUCH (6.11., operator: "make it the best browser game in the world"): every pop, miss, rug and power is
  // heard — synthesised here with WebAudio, no sound files — and felt on a phone (a short vibration). A pop's pitch climbs
  // with the streak (twenty in a row is a scale going up). Off with the speaker button in the game's window (bt-pop-mute).
  let AC = null, muted = lsGet('bt-pop-mute') === '1';
  const ac = () => { if (muted) return null; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch { AC = null; } return AC; };
  function tone(f, d, type = 'sine', vol = 0.18, slide = 0, delay = 0) {
    const a = ac(); if (!a) return; const t0 = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + d + 0.02);
  }
  const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];
  const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch {} };
  const SFX = {
    pop: (combo, gold) => { const n = SCALE[Math.min(SCALE.length - 1, Math.max(0, combo - 1))]; tone(440 * Math.pow(2, n / 12), 0.09, 'triangle', 0.16, 1.5); if (gold) { tone(1320, 0.18, 'sine', 0.1, 1.2, 0.05); tone(1760, 0.2, 'sine', 0.08, 1, 0.1); } },
    miss: () => { tone(110, 0.16, 'sawtooth', 0.08, 0.7); buzz(30); },
    rug: () => { tone(420, 0.5, 'square', 0.09, 0.35); tone(300, 0.5, 'square', 0.06, 0.35, 0.12); buzz([60, 40, 60]); },
    hit: () => tone(180, 0.07, 'square', 0.08, 0.8),
    power: () => { tone(220, 0.35, 'sawtooth', 0.09, 4); [523, 659, 784].forEach((f, i) => tone(f, 0.45, 'triangle', 0.09, 1, 0.18 + i * 0.05)); buzz(80); },
    boom: () => { tone(90, 0.5, 'sawtooth', 0.14, 0.4); tone(60, 0.6, 'sine', 0.16, 0.5, 0.02); buzz(120); },
    count: (last) => tone(last ? 880 : 440, last ? 0.35 : 0.12, 'square', 0.08),
    end: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.6, 'triangle', 0.1, 1, i * 0.12)); },
  };
  // THE RUN, BRAIN POP 2.0 (operator, 6.11.: "aim, skill, logic, luck; the seven as super powers that come by themselves;
  // e-sports worthy; 60 seconds stay; in 60 seconds you know what to do"). The game is terminal/pop-engine.mjs, the very
  // file the server replays: an ARENA (1000 x 1000 units, square, the same on every screen) over the scene, every creature
  // on the path the plan gives it, a ring showing where it can be hit (smaller as the combo grows), a tap anywhere in the
  // arena is a shot — on a creature it pops, on nothing it is a miss, on a red RUG it costs. Every 6 clean pops in a row a
  // station fires its power by itself. The look's own creatures rest; the terminal (burns, liquidity, alerts) goes on.
  const POP_MS = 60000;
  let E = null; const engine = async () => E || (E = await import(BASE + 'pop-engine.mjs' + Q));
  const arena = document.createElement('div'); arena.className = 'br-arena'; arena.hidden = true; arena.setAttribute('aria-label', 'Brain Pop arena'); win.appendChild(arena);
  const banner = document.createElement('div'); banner.className = 'br-wban'; banner.hidden = true; win.appendChild(banner);
  const WST = { burn: 'burnA', hammer: 'burnB', liq: 'liq', defi: 'defi', giggle: 'giggle', creator: 'creator', trades: 'src' }; // a power's station on the scene
  let AR = null; // the arena's box inside the scene layer: { l, t, s }
  function placeArena() {
    const wr = win.getBoundingClientRect(), er = el.getBoundingClientRect(), l = 4, t = 4, w = Math.round(wr.width - 8), h = Math.round(wr.height - 8);
    if (!AR || AR.w !== w || AR.h !== h) { AR = { l, t, w, h, s: Math.sqrt(w * h), el0: er.left - wr.left, et0: er.top - wr.top }; Object.assign(arena.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' }); }
  }
  function ptxt(text, x, y, cls) { const b = document.createElement('b'); b.className = 'br-ptx' + (cls ? ' ' + cls : ''); b.textContent = text; b.style.left = Math.max(8, Math.min(92, x / 10)) + '%'; b.style.top = Math.max(6, Math.min(94, y / 10)) + '%'; arena.appendChild(b);
    { const aw = arena.clientWidth, w = b.offsetWidth; if (aw && w) { const half = w / 2 + 6; b.style.left = Math.max(half, Math.min(aw - half, x / 1000 * aw)) + 'px'; } } /* inside the field, by its measured width (7.11.) */
    setTimeout(() => b.remove(), 900); }
  const toEl = (x, y) => [AR.l - AR.el0 + x / 1000 * AR.w, AR.t - AR.et0 + y / 1000 * AR.h]; // arena units -> the scene layer (bursts, labels)
  async function begin() {
    try { await engine(); } catch (e) { const p = document.createElement('p'); p.className = 'br-pp-ch'; p.textContent = 'The game did not load: ' + e.message; pp.querySelector('.br-pp-b')?.before(p); return; }
    let st; try { st = await api('start', { v: E.V, pid, name: pname, from: FROM, d: DAY.day !== DAY.today ? DAY.day : undefined }); } catch (e) { const p = document.createElement('p'); p.className = 'br-pp-ch'; p.textContent = 'Could not start: ' + e.message; pp.querySelector('.br-pp-b')?.before(p); return; }
    pp.hidden = true; pbtn.hidden = true; pinnedK = null; setFocus(null); hoverMove(null); /* an open station window closes when the game starts */
    win.classList.add('br-run'); if (win.contains(document.activeElement)) document.activeElement.blur(); /* the log keeps its size, the labels open nothing */
    const PL = E.plan(DAY.day, st.seed >>> 0); /* the round's own look, the day's difficulty */
    RUN = { id: st.run, ranked: st.ranked, plan: PL, run: E.createRun(PL), inputs: [], ev: 0, nodes: new Map(), timers: [], t0: 0, live: false };
    for (const d of el.querySelectorAll('.br-r')) { for (const a of d.getAnimations()) a.cancel(); } // the look's own creatures step out
    // the whole terminal window in sight before the arena opens (6.11.: on a phone a scrolled page hid the arena's top under the header)
    { const r = win.getBoundingClientRect(), head = 64; if (r.top < head || r.bottom > innerHeight) window.scrollBy({ top: r.top - Math.max(head, (innerHeight - r.height) / 2), behavior: 'instant' }); }
    placeArena(); arena.replaceChildren(); arena.hidden = false; ctl.hidden = false; arena.className = 'br-arena xs' + xhPick() + 'c' + xcPick();
    ['3', '2', '1'].forEach((n, i) => RUN.timers.push(setTimeout(() => { slam(n, W() / 2, H() * 0.42, true); SFX.count(false); }, i * 800)));
    RUN.timers.push(setTimeout(() => { slam('POP!', W() / 2, H() * 0.42, true); SFX.count(true); RUN.t0 = performance.now(); RUN.live = true; RUN.timers.push(setTimeout(endRun, POP_MS + 30000)); /* the real end: frame(), when the world's minute is over */ RUN.tick = setInterval(runHud, 200); runHud(); requestAnimationFrame(frame); }, 2400));
  }
  const act = document.createElement('div'); act.className = 'br-act'; act.hidden = true; win.appendChild(act);
  const ctl = document.createElement('div'); ctl.className = 'br-ctl'; ctl.hidden = true; act.hidden = true; ctl.innerHTML = '<button type="button" class="re" title="Restart (R)">⟲ RESTART</button><button type="button" class="qu" title="Quit (Esc)">✖ QUIT</button>'; win.appendChild(ctl);
  // a round given up is never sent: it counts nowhere (the server drops unfinished rounds after a day)
  function abort() { if (!RUN) return; const R0 = RUN; R0.timers.forEach(clearTimeout); clearInterval(R0.tick); RUN = null; win.classList.remove('br-run'); arena.hidden = true; arena.replaceChildren(); banner.hidden = true; ctl.hidden = true; act.hidden = true; hud.classList.remove('on'); pbtn.hidden = false; }
  ctl.addEventListener('pointerdown', e => e.stopPropagation());
  // two taps (6.11.: in the heat of a round a stray tap on QUIT or RESTART would lose it): the first asks, the second within 1.5 s acts
  ctl.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
    if (!b.classList.contains('sure')) { b._txt ||= b.textContent; b.classList.add('sure'); b.textContent = 'TAP AGAIN'; clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove('sure'); b.textContent = b._txt; }, 1500); return; }
    clearTimeout(b._t); b.classList.remove('sure'); b.textContent = b._txt; if (b.classList.contains('re')) { abort(); begin(); } else { abort(); openPanel(); } });
  document.addEventListener('keydown', e => { if (!RUN || e.target.closest?.('input,textarea')) return; if (e.key === 'r' || e.key === 'R') { e.preventDefault(); abort(); begin(); } else if (e.key === 'Escape') { e.preventDefault(); abort(); openPanel(); } });
  const tNow = () => Math.round(performance.now() - RUN.t0);
  function node(s) {
    const n = document.createElement('div'); n.className = 'br-an' + (s.rug ? ' rug' : '') + (s.gold ? ' gold' : '') + (s.hp ? ' boss' : '');
    n.innerHTML = '<img alt="" draggable="false" src="' + pic(s.n) + '"><i></i>' + (s.rug ? '<em>RUG</em>' : ''); arena.appendChild(n); return n;
  }
  function frame() {
    if (!RUN) return; requestAnimationFrame(frame); if (!RUN.live) return;
    const t = tNow(); if (t > RUN.run.endAt() + 120) { endRun(); return; } placeArena();
    RUN.run.advance(t); if (RUN.ev < RUN.run.S.ev.length) drain(500, 500); /* the helpers act on their own */
    { const C = RUN.run.S.charge; for (const st of ST) { const k = ['burnA', 'burnB', 'liq', 'defi', 'giggle', 'creator', 'src'].indexOf(st.k); if (k < 0) continue; let m = st.e.querySelector('.br-chg');
      if (!m) { m = document.createElement('b'); m.className = 'br-chg'; m.innerHTML = '<i></i><em></em>'; st.e.appendChild(m); }
      const need = (RUN && RUN.plan && RUN.plan.rules ? RUN.plan.rules.need[k] : E.WEAPONS[k].need), p = Math.min(1, C[k] / need), key = C[k] + '/' + need; if (m._k !== key) { m._k = key; m.style.setProperty('--p', p.toFixed(3)); m.querySelector('em').textContent = need - C[k]; m.classList.toggle('hot', need - C[k] <= 2); } } }
    const S = RUN.run.S, k = AR.s / 1000, kx = AR.w / 1000, ky = AR.h / 1000, ring = Math.max(0.55, 1 - 0.015 * S.combo) * (S.hammer > 0 ? 3 : 1), seen = new Set();
    for (const [s, q] of RUN.run.alive(t)) {
      seen.add(s.i); let n = RUN.nodes.get(s.i); if (!n) { n = node(s); RUN.nodes.set(s.i, n); }
      const box = s.r * 2 * k * (s.hp ? 1.15 : 1.35), rd = s.r * 2 * k * ring, gold = RUN.run.golden(s, t);
      n.style.transform = 'translate(' + (q.x * kx - box / 2).toFixed(1) + 'px,' + (q.y * ky - box / 2).toFixed(1) + 'px)';
      if (n._b !== box) { n._b = box; n.style.width = n.style.height = box + 'px'; }
      if (n._rd !== rd) { n._rd = rd; const i = n.querySelector('i'); i.style.width = i.style.height = rd + 'px'; }
      if (n._g !== gold) { n._g = gold; n.classList.toggle('gold', gold); n.classList.toggle('safe', gold && s.rug); }
    }
    for (const [i, n] of RUN.nodes) if (!seen.has(i)) { n.remove(); RUN.nodes.delete(i); }
    arena.classList.toggle('slow', S.slow.some(([a, b]) => t >= a && t < b)); arena.classList.toggle('rush', t < S.giggle); arena.classList.toggle('armed', S.armed === 'burn'); arena.classList.toggle('hammer', S.hammer > 0);
  }
  // a shot: anywhere in the arena (touch or mouse), as the server will replay it
  const xh = document.createElement('i'); xh.className = 'br-xh'; xh.hidden = true;
  // THE CROSSHAIR is the cursor (CSS, a small static CS2-style one: 6.11., operator: 'too big, it jumps when clicking'); a phone gets a small ring where the finger landed
  arena.addEventListener('pointerleave', () => { xh.hidden = true; });
  arena.addEventListener('pointerdown', e => {
    if (RUN && RUN.live && e.pointerType !== 'mouse') { const r = arena.getBoundingClientRect(); if (!xh.isConnected) arena.appendChild(xh); xh.hidden = false; xh.style.left = (e.clientX - r.left) + 'px'; xh.style.top = (e.clientY - r.top) + 'px'; xh.classList.remove('shot'); void xh.offsetWidth; xh.classList.add('shot'); clearTimeout(xh._t); xh._t = setTimeout(() => { xh.hidden = true; }, 300); }
    if (!RUN || !RUN.live) return; e.preventDefault(); e.stopPropagation();
    const r = arena.getBoundingClientRect(), x = Math.round((e.clientX - r.left) / r.width * 1000), y = Math.round((e.clientY - r.top) / r.height * 1000), t = tNow();
    const c0 = RUN.run.S.combo; // the streak before this tap (for "so close" when it breaks)
    if (RUN.run.tap(t, x, y)) { RUN.inputs.push([t, x, y]); drain(x, y, c0); runHud(); }
  });
  arena.addEventListener('click', e => e.stopPropagation());
  // what the shot did, as the engine says it: pops, misses, rugs, the boss's hits, the powers
  // SO CLOSE (operator, 2026-11-08: "highscore chasing, addictive, without changing the core"): a miss or a rug that
  // breaks a streak one or two short of SUPER (8), MEGA (16) or GOD (24, then every 8) says so — the rules are the
  // engine's, this only shows how near it was
  function near(c) {
    if (!(c >= 5)) return;
    const th = c < 8 ? 8 : c < 16 ? 16 : c < 24 ? 24 : (Math.floor(c / 8) + 1) * 8, gap = th - c;
    if (gap > 2) return;
    const name = th === 8 ? 'SUPER' : th === 16 ? 'MEGA' : 'GOD';
    setTimeout(() => { if (RUN && RUN.live) combo3('SO CLOSE!', c + ' IN A ROW · ' + gap + ' AWAY FROM ' + name, 'near'); }, 350);
  }
  function drain(x, y, c0) {
    const S = RUN.run.S;
    if (c0 >= 5 && S.combo === 0 && S.ev.slice(RUN.ev).some((e) => e[0] === 'miss' || e[0] === 'rug')) near(c0);
    for (; RUN.ev < S.ev.length; RUN.ev++) {
      const [kind, i, , v, ex, ey] = S.ev[RUN.ev], s = i >= 0 && kind !== 'fire' && kind !== 'cash' ? RUN.plan[i] : null, n = s && RUN.nodes.get(i);
      const at = n ? (() => { const b = n.getBoundingClientRect(), er = el.getBoundingClientRect(); return [b.left - er.left + b.width / 2, b.top - er.top + b.height / 2]; })() : toEl(ex ?? x, ey ?? y);
      if (kind === 'pop') { SFX.pop(S.combo, s && s.gold); burst(at[0], at[1], s && s.hp ? 26 : 10); { const q = RUN.run.S.ev[RUN.ev], tq = q[2], pq = s && E.pos(s, RUN.run.world(tq)); ptxt('+' + (v / E.UNIT).toLocaleString('en-US', { maximumFractionDigits: 2 }), pq ? pq.x : x, pq ? pq.y - 40 : y, s && s.gold ? 'gold' : ''); } if (n) { n.remove(); RUN.nodes.delete(i); } pops++; if (s && s.gold) { slam('GOLDEN BRAIN!', W() / 2, H() * 0.36, true); } if (S.combo >= 3 && S.combo % 3 === 0) ptxt(S.combo + ' IN A ROW · x' + E.multOf(S.combo), 500, 120, 'big'); }
      else if (kind === 'miss') { SFX.miss(); const m = document.createElement('b'); m.className = 'br-miss'; m.style.left = (x / 10) + '%'; m.style.top = (y / 10) + '%'; arena.appendChild(m); setTimeout(() => m.remove(), 600); ptxt('MISS -300', x, y - 50, 'bad'); }
      else if (kind === 'slay') { SFX.boom(); const [ax, ay] = toEl(ex, ey); burst(ax, ay, 16); ptxt('RUG SLAYED +' + nf0(v / E.UNIT), ex, ey - 40, 'big gold'); if (n) { n.remove(); RUN.nodes.delete(i); } }
      else if (kind === 'boss') { SFX.boom(); SFX.power(); const [ax, ay] = toEl(ex, ey); burst(ax, ay, 40); shake(); combo3('BOSS DOWN!', 'CATCH THE 6 GOLDEN BRAINS IT DROPS', 'god'); }
      else if (kind === 'split') { const [ax, ay] = toEl(ex, ey); burst(ax, ay, 6); ptxt('SPLIT! CATCH ALL 3', ex, ey + 60, 'big'); }
      else if (kind === 'rug') { SFX.rug(); slam('RUG PULLED! -4,000', W() / 2, H() * 0.4, true); shake(); if (n) { n.remove(); RUN.nodes.delete(i); } }
      else if (kind === 'hit') { SFX.hit(); if (n) n.animate([{ filter: 'brightness(2)' }, { filter: 'none' }], { duration: 180 }); burst(at[0], at[1], 4); slam('HIT! ' + (RUN.run.S.hp[i] ?? '') + ' LEFT', at[0], at[1] - 50, false); }
      else if (kind === 'boom') { SFX.boom(); const b = document.createElement('b'); b.className = 'br-boom'; b.style.left = (ex / 10) + '%'; b.style.top = (ey / 10) + '%'; b.style.width = b.style.height = (460 / 10) + '%'; arena.appendChild(b); setTimeout(() => b.remove(), 700); shake(); }
      else if (kind === 'fire') power(i);
      else if (kind === 'cash') ptxt('CASH +' + nf0(v / E.UNIT), 500, 500, 'big gold');
      else if (kind === 'super') { SFX.power(); combo3('SUPER COMBO!', '8 IN A ROW · DOUBLE POINTS FOR 3 S', 'super'); }
      else if (kind === 'mega') { SFX.power(); SFX.boom(); combo3('MEGA COMBO!', '16 IN A ROW · THE HELPERS CLEAR 4', 'mega'); stationParty(); }
      else if (kind === 'god') { SFX.power(); SFX.boom(); combo3('BRAINROT GOD!', v + ' IN A ROW · EVERYTHING GOLDEN', 'god'); stationParty(); shake(); }
      else if (kind === 'auto') { const h = document.createElement('img'); h.className = 'br-helper'; h.alt = ''; h.src = pic('stdefi'); h.style.left = (ex / 10) + '%'; h.style.top = (ey / 10) + '%'; arena.appendChild(h); setTimeout(() => h.remove(), 650); }
    }
  }
  // a super combo: a band across the whole terminal
  function combo3(head, sub, cls) { const b = document.createElement('div'); b.className = 'br-combo ' + cls; b.innerHTML = '<b>' + esc(head) + '</b><span>' + esc(sub) + '</span>'; arena.appendChild(b); setTimeout(() => b.remove(), 1800); }
  // a station's power fires by itself: its name and what it does slam in, its creature on the scene jumps
  // THE POWER CARD ABOVE THE SCORE (3.12., a phone in the Brain page's window: the card stood at 16 % from the bottom,
  // right on the score bar, which a phone keeps at the bottom): on a phone it stands just above the score bar and the
  // effects list; runHud() keeps it there while chips come and go. Wide screens keep it where it was.
  function placeBan() {
    if (banner.hidden || !portrait) { banner.style.top = ''; banner.style.bottom = ''; return; }
    const wr = win.getBoundingClientRect(); let top = hud.classList.contains('on') ? hud.getBoundingClientRect().top : wr.bottom;
    if (!act.hidden) { const r = act.getBoundingClientRect(); if (r.height) top = Math.min(top, r.top); }
    banner.style.bottom = 'auto'; banner.style.top = Math.max(banner.offsetHeight / 2 + 8, Math.round(top - wr.top - 14 - banner.offsetHeight * 0.54)) + 'px'; /* translate(-50%,-50%) and its 1.08 pop: the visible bottom sits at top + 0.54 of its height */
  }
  function power(k) {
    const w = E.WEAPONS[k]; SFX.power(); flyHelper(k); banner.hidden = false; banner.innerHTML = '<img alt="" src="' + pic(w.pic) + '"><span><b>' + esc(w.name) + '</b>' + esc(w.say) + '</span>';
    banner.classList.remove('on'); void banner.offsetWidth; banner.classList.add('on'); placeBan(); clearTimeout(banner._t); banner._t = setTimeout(() => { banner.classList.remove('on'); banner.hidden = true; }, 2200);
    const stn = ST.find(s => s.k === WST[w.k]); if (stn) { stn.e.classList.remove('jump'); void stn.e.offsetWidth; stn.e.classList.add('jump'); }
    discoOn();
  }
  function flyHelper(k) {
    const key = ['burnA', 'burnB', 'liq', 'defi', 'giggle', 'creator', 'src'][k], st = ST.find(z => z.k === key), ar = arena.getBoundingClientRect(); if (!st || !ar.width) return;
    const b = st.e.getBoundingClientRect(), x0 = b.left - ar.left + b.width / 2, y0 = b.top - ar.top + b.height / 2, x1 = ar.width / 2, y1 = ar.height * 0.45;
    const f = document.createElement('img'); f.className = 'br-fly'; f.alt = ''; f.src = pic(E.WEAPONS[k].pic); arena.appendChild(f);
    f.animate([{ transform: 'translate(' + x0 + 'px,' + y0 + 'px) scale(.6) rotate(0deg)', opacity: 1 }, { transform: 'translate(' + ((x0 + x1) / 2) + 'px,' + (Math.min(y0, y1) - 80) + 'px) scale(1.5) rotate(' + (x1 > x0 ? 25 : -25) + 'deg)', opacity: 1, offset: 0.5 }, { transform: 'translate(' + x1 + 'px,' + y1 + 'px) scale(2.2) rotate(0deg)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.3,.7,.4,1)' }).onfinish = () => f.remove();
    st.e.classList.remove('jump'); void st.e.offsetWidth; st.e.classList.add('jump');
  }
  const ghostAt = t => { const G0 = CH || LEAD; if (!G0 || G0.day !== DAY.day || !G0.timeline) return null; let v = 0; for (const [gt, gs] of G0.timeline) { if (gt > t) break; v = gs; } return v; };
  function runHud() {
    if (!RUN) return; const t = RUN.live ? tNow() : 0, left = Math.max(0, Math.ceil((POP_MS - RUN.run.world(t)) / 1000)), g = ghostAt(t), S = RUN.run.S;
    const hd = win.querySelector('.hud'), wr = win.getBoundingClientRect(); let b = 0; if (hd) for (const e of hd.children) { const r = e.getBoundingClientRect(); if (r.width && r.height) b = Math.max(b, r.bottom); }
    if (portrait) { const er = el.getBoundingClientRect(); hud.style.top = Math.round(er.bottom - wr.top - (hud.offsetHeight || 40) - 6) + 'px'; } else hud.style.top = Math.max(8, b - wr.top + 4) + 'px';
    { const tw = RUN.live ? tNow() : 0, A2 = [], P = (pic0, txt, cls) => A2.push('<span class="' + (cls || '') + '"><img alt="" src="' + pic(pic0) + '">' + txt + '</span>'), sec = v => (Math.max(0, v) / 1000).toFixed(1) + 's';
      const sl = S.slow.find(([a, b]) => tw >= a && tw < b); if (sl) P('stliq', 'SLOW MOTION ' + sec(sl[1] - tw), 'slow');
      if (S.hammer > 0) P('stbobs', 'HAMMER · ' + S.hammer + ' huge taps', 'ham');
      if (tw < S.giggle) P('stgiggle', 'GOLD RUSH x3 ' + sec(S.giggle - tw), 'gold');
      if (S.auto.length) P('stdefi', 'HELPER HARVESTING · ' + S.auto.length, 'help');
      if (tw < S.creator) P('stcreator', 'RUGS ARE GOLD ' + sec(S.creator - tw), 'gold');
      if (S.armed === 'burn') P('stburn', 'NEXT TAP EXPLODES', 'burn');
      if (tw < S.superTo) P('mini', 'SUPER x2 ' + sec(S.superTo - tw), 'super');
      if (tw < S.godTo) P('kaiju', 'BRAINROT GOD ' + sec(S.godTo - tw), 'god');
      act.innerHTML = A2.join(''); act.hidden = !A2.length; const hr = hud.getBoundingClientRect(), wr2 = win.getBoundingClientRect(); act.style.top = (portrait ? hr.top - wr2.top - (act.offsetHeight || 30) - 6 : hr.bottom - wr2.top + 6) + 'px'; placeBan(); }
    hud.innerHTML = '<s class="br-pt">0:' + String(left).padStart(2, '0') + '</s><b>' + E.fmt(S.score) + '</b><i>x' + E.multOf(S.combo) + '</i><s>' + S.combo + ' in a row</s>' + (S.misses ? '<s class="br-pm">' + S.misses + ' miss' + (S.misses === 1 ? '' : 'es') + '</s>' : '') + (g != null ? '<s class="br-pg">' + (CH ? 'GHOST ' : '#1 ') + E.fmt(g) + '</s>' : (lsGet('bt-pop-pb') ? '<s class="br-pg">PB ' + Number(lsGet('bt-pop-pb')).toLocaleString('en-US', { maximumFractionDigits: 0 }) + '</s>' : ''));
    hud.classList.add('on'); clearTimeout(hudT);
    // NEW #1 (operator, 2026-11-08): the moment the run passes today's first place, once per run — not when the first is
    // the player already, not in a rematch of another day. Display only: the board decides at the end, as always.
    const T1 = DAY && DAY.top && DAY.top[0];
    if (RUN && !RUN.passed1 && T1 && DAY.day === DAY.today && T1.name !== myName() && S.score / E.UNIT > Number(T1.score)) {
      RUN.passed1 = true; SFX.power(); combo3('NEW #1!', 'YOU JUST PASSED ' + String(T1.name).toUpperCase(), 'god'); stationParty();
    }
  }
  // THE DAILY STREAK (operator, 2026-11-08: "make the daily streak"): days in a row with a counted run (UTC days, a
  // ranked run of that day; a rematch of an older day does not count). Kept in this browser like the name and the PB.
  // It shows and it pulls back — no points: the overall board stays the same for everyone.
  const dayBefore = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 86400e3).toISOString().slice(0, 10);
  const streakGet = () => { try { const j = JSON.parse(lsGet('bt-pop-streak') || 'null'); return j && /^\d{4}-\d\d-\d\d$/.test(j.last) && j.n > 0 ? j : null; } catch { return null; } };
  function streakCount(day) {
    const s = streakGet(); if (s && s.last === day) return s.n;
    const n = s && s.last === dayBefore(day) ? s.n + 1 : 1; lsSet('bt-pop-streak', JSON.stringify({ last: day, n })); return n;
  }
  function streakHtml(today) {
    const s = streakGet(); if (!s || !today) return '';
    if (s.last === today) return '<p class="br-pp-streak">🔥 <b>' + s.n + (s.n === 1 ? ' DAY' : ' DAYS') + ' IN A ROW</b>' + (s.n === 1 ? ' · come back tomorrow for 2' : '') + '</p>';
    if (s.last === dayBefore(today)) return '<p class="br-pp-streak">🔥 Play today to keep your <b>' + s.n + '-day streak</b>!</p>';
    return '';
  }
  // THE NEXT PLACE (operator, 2026-11-08: "max fun, highscore chasing, addictive — without changing the core"): the result
  // says how close the next place is, from the day's own board (the player's best counts): the gap to the place above,
  // the lead when first, the way into the top 10 from below. A rematch of an older day is not on the board: no line.
  function chase(res) {
    if (!res || !res.ranked || !res.rank || !Array.isArray(res.top) || !res.top.length) return '';
    const best = Number(res.best || res.score), top = res.top.map((r) => Number(r.score));
    if (res.rank === 1) return top.length > 1 ? '<p class="br-pp-gap">👑 You lead today by <b>' + sc7(best - top[1]) + ' ROT</b>. Keep the crown.</p>' : '<p class="br-pp-gap">👑 You lead today. Keep the crown.</p>';
    const above = res.rank <= top.length + 1 ? top[res.rank - 2] : top[top.length - 1], to = res.rank <= top.length + 1 ? res.rank - 1 : top.length;
    const gap = above - best; if (!(gap > 0)) return '';
    return '<p class="br-pp-gap">🎯 <b>' + sc7(gap) + ' ROT</b> more and you take <b>#' + to + '</b>' + (to === 10 && res.rank > 10 ? ', into the top 10' : '') + '. One more round?</p>';
  }
  window.__btChase = chase; // for checks: the line from a result, without a ranked run on the real board
  async function endRun() {
    if (!RUN) return; const R0 = RUN; win.classList.remove('br-run'); clearInterval(R0.tick); R0.timers.forEach(clearTimeout); R0.live = false;
    arena.hidden = true; arena.replaceChildren(); banner.hidden = true; ctl.hidden = true; act.hidden = true; R0.run.advance(R0.run.endAt()); FIN = R0.run.S.score;
    slam('TIME!', W() / 2, H() * 0.42, true); shake(); SFX.end();
    let res = null, err = null;
    try { res = await api('finish', { run: R0.id, inputs: R0.inputs }); } catch (e) { err = e.message; }
    RUN = null; pbtn.hidden = false; hudT = setTimeout(() => hud.classList.remove('on'), 4000);
    if (res && res.ranked && res.day === DAY.today) streakCount(res.day); // a counted run of today keeps the streak going
    if (res) { LAST = res; DAY.top = res.top || DAY.top; if (res.code) lsSet('bt-pop-code', res.code);
      const pb = Number(lsGet('bt-pop-pb') || 0); res._pb = pb; if (res.score > pb) { lsSet('bt-pop-pb', String(res.score)); res._newpb = true; setTimeout(() => { combo3('NEW PERSONAL BEST!', sc7(res.score) + ' ROT', 'god'); }, 300); } }
    const beat = CH && res ? (res.score > CH.score ? '<p class="br-pp-ch">You beat ' + esc(CH.name) + ' by <b>' + sc7(res.score - CH.score) + '</b>! Send it back to them.</p>' : '<p class="br-pp-ch">' + esc(CH.name) + ' keeps it by <b>' + sc7(CH.score - res.score) + '</b>. Again?</p>') : '';
    pp.hidden = false;
    pp.innerHTML = '<div class="br-pp-c"><b>' + (res ? sc7(res.score) + ' ROT' : 'NOT COUNTED') + '</b>'
      + (res ? '<p class="br-pp-me">' + (res.ranked ? '<i>#' + res.rank + '</i> of ' + nf0(res.players) + ' today' + (res.best > res.score ? ' · your best today ' + nf0(res.best) : '') : 'Daily #' + res.no + ' rematch (not on the board)') + ' · ' + res.maxc + ' in a row · ' + res.pops + ' popped · ' + res.misses + ' missed · aim ' + (res.taps ? Math.round(res.pops / res.taps * 100) : 0) + '%' + (res.rugs ? ' · ' + res.rugs + ' rug' + (res.rugs === 1 ? '' : 's') : '') + '</p>' + (res._newpb ? '<p class="br-pp-pb new">🏆 NEW PERSONAL BEST!</p>' : res._pb ? '<p class="br-pp-pb">Your best: ' + sc7(res._pb) + ' · ' + sc7(res._pb - res.score) + ' to beat it. One more?</p>' : '') : '<p>' + esc(err || '') + '</p>')
      + chase(res) + (res && res.ranked ? streakHtml(DAY.today) : '') + beat + '<div class="br-pp-bd"></div>' + codeLine()
      // THE BRAIN BEHIND THE GAME (6.11., operator: "then the $BOBAI ecosystem, number one"): the game is free; the result
      // shows what keeps it running, with the counted buy link (buy:pop in /stats/detail)
      // THE STEP FROM PLAYER TO HOLDER (10.11., operator: option 1 "make players holders"): since 6.11. ~30 players and not
      // one linked wallet — the badge and the buy sat inside a sentence. Now one clear step under every result: the badge
      // as the goal, BUY (counted as buy:pop-run) and LINK WALLET (the same signature flow as the start window) side by side
      + '<div class="br-pp-hold"><b>🧠 NEXT TO YOUR NAME</b><span>Hold 100,000 $BOBAI and the board shows 🧠 beside you · 💎 from 1,000,000</span>'
      + '<div class="br-pp-hb"><a href="/buy?from=pop-run" target="_blank" rel="noopener">BUY $BOBAI ↗</a><span class="br-pp-wl"></span></div>'
      + '<small>The game is free. $BOBAI is the brain behind it: 3% of every trade is split by bots, every slice on chain.</small></div>'
      + '<div class="br-pp-b">' + (res ? '<button type="button" class="br-pp-share">SHARE</button><button type="button" class="br-pp-dare">CHALLENGE A FRIEND</button>' : '') + '<button type="button" class="br-pp-again">PLAY AGAIN</button><button type="button" class="br-pp-x">Close</button></div></div>';
    scope = 'day'; bday = res ? res.day : null; loadBoard(); fillWallet();
    // a reason to come back: the next day's plan, counted down
    const nx = pp.querySelector('.br-pp-c'), tick = () => { if (!pp.contains(nx) || pp.hidden) return clearInterval(nx._t); const t = new Date(), ms = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1) - t, el2 = nx.querySelector('.br-pp-next'); if (el2) el2.textContent = 'Next daily in ' + Math.floor(ms / 3600e3) + ' h ' + Math.floor(ms / 60e3) % 60 + ' min (00:00 UTC). New creatures, new board.'; };
    nx.querySelector('.br-pp-b')?.insertAdjacentHTML('beforebegin', '<p class="br-pp-next br-pp-n"></p>'); tick(); nx._t = setInterval(tick, 30000);
  }

  // HE ROTS TOO (2026-11-05): now and then, only while he says nothing and no move waits, a line of his own about it. No
  // word of a move in any of them (operator 1.10.: every line with a move word plays THAT move), English only (9.10.)
  const LINES = ['My neurons left the chat. The burns did not.', 'Certified brainrot. The chain still checks out.',
    'A fridge on flamingo legs just went by. Normal day on BNB Chain.', 'I counted the eyes on that brain. Seven. I stopped counting.',
    'The spaghetti octopus says hi. Nobody asked it to.', 'Zero thoughts. Full liquidity.', 'If the snail has a rocket, why do I still wait for blocks?',
    'A new board every midnight UTC. My neurons reset too.', 'Tap a creature. It pops. Science.', 'This is fine. My brain is soup, the burns are on-chain.'];
  let lineT = 0, lastLine = -1;
  function rotLine() {
    lineT = setTimeout(rotLine, R(45000, 80000));
    if (!on || document.hidden || REDUCED || !win.offsetWidth) return;
    if (performance.now() < LIFE.sayUntil || VID.want || HELD || WAITSAY) return; // never into a line or a move of his
    let i; do i = Math.floor(Math.random() * LINES.length); while (i === lastLine); lastLine = i;
    speak(LINES[i], 4200);
  }

  // THE STATIONS AND THE BOTS IN COSTUME (operator, 2026-11-05: "make the bots and the wallets — burns, BOBAI, liq and so
  // on — better visible, and animate them, really wild"): every station of the tax split gets a creature sitting on its
  // own light and bobbing, the trades a washing machine, every bot a winged brain riding its light round the head. A bot
  // that really ran (its flare, set by every beat) throws its brain into a spin; now and then a station's creature jumps
  // and shouts what its station does. Placed frame by frame from the scene's own positions (toScreen), z 1 under the labels.
  // their own creatures (operator, 2026-11-05: "make FITTING ones for the six circles"; the first costumes keep roaming)
  // $BOB is no brain (operator, 2026-11-05 night: "$BOB is not a brain like BOBAI, it is a stick-figure builder"): its
  // station gets a stick-figure builder in a hard hat on a stack of bricks, its frame swings the hammer
  const POST = { burnA: ['stburn', 'flare', 'BURN GO BRRR'], burnB: ['stbobs', 'hammer', 'BUILD. BURN. REPEAT.'], liq: ['stliq', 'splash', 'LIQUIDITY SOUP'], defi: ['stdefi', 'grow', 'FARMING THE CHART'],
    giggle: ['stgiggle', 'laugh', 'GIGGLE GIGGLE'], creator: ['stcreator', 'paint', 'ART BY BRAIN'], src: ['sttrade', 'ring', '3% OF EVERY TRADE'] };
  const STNAME = { stburn: 'CERVELLO PIROMANE', stbobs: 'COSTRUTTORE STECCHINO', stliq: 'GOCCIA LIQUIDONA', stdefi: 'CONTADINO YIELDINO', stgiggle: 'PENTOLA RIDARELLA', stcreator: 'PITTORE RUGGATORE', washer: 'LAVATRICE RICICLATRICE', sttrade: 'CASSIERE CERVELLONE' }; /* 6.11.: the trades get their own cashier; the washing machine still runs with the crew */
  const stL = document.createElement('div'); stL.className = 'br br-stl'; stL.setAttribute('aria-hidden', 'true'); win.insertBefore(stL, el);
  // one picture each, bobbing (two pictures swapping on twelve costumes all the time cost a third of the frame rate at
  // 1024 and 1280, brainrot.mjs rule 7); the frame shows only while it jumps or spins (.jump/.spin .z, terminal.css)
  // hidden until place() gives it its spot (a phone drew the pictures at full size in the corner for a moment)
  const costume = (n, f, cls) => { const e = document.createElement('div'); e.className = cls; e.style.visibility = 'hidden'; e.innerHTML = '<span class="br-b" style="--bob:' + R(1.1, 1.8).toFixed(2) + 's"><img alt="" draggable="false" class="a" src="' + pic(n) + '"><img alt="" draggable="false" class="z" src="' + pic(n + '_' + f) + '"></span>'; stL.appendChild(e); return e; };
  let ST = [], BOTS = [];
  // HIS STAGE (operator, 2026-11-05: "give BOBAI something to stand on again, like the gravestone, brainrot style"): a
  // brain-shaped platform under his feet, sized and placed as the Halloween stone was (feet = the figure's centre + 40.5 %
  // of its height; 1.9x his width, a phone 1.3x)
  let stage = null, disco = null, ring = null, rc = null; const rgW = new THREE.Vector3();
  function dress() {
    stL.replaceChildren();
    stage = document.createElement('div'); stage.className = 'br-stage'; stage.style.visibility = 'hidden'; stage.innerHTML = '<img alt="" draggable="false" src="' + pic('podium') + '">'; stL.appendChild(stage);
    ST = [...DEST.filter(d => shown(d) && POST[d.k]).map(d => ({ k: d.k, pos: d.pos, say: POST[d.k][2], e: costume(POST[d.k][0], POST[d.k][1], 'br-st') })),
      { k: 'src', pos: A.src, say: POST.src[2], e: costume(POST.src[0], POST.src[1], 'br-st') }];
    BOTS = WORKERS.map(w => ({ w, e: costume('mini', 'flap', 'br-bot'), was: 0 }));
    // THE DISCO BALL (operator: "the disco ball can come alive or switch on sometimes"; 5.11. night: "the disco ball should
    // be SEEN" — the stations' creatures stood on the stage's painted ball): its own picture, laid exactly over the painted
    // one but drawn after every costume, so nothing stands on it; it sparkles always, its beams switch on now and then
    const rw = document.createElement('div'); rw.innerHTML = '<svg class="br-ring" viewBox="-0.7 -0.7 1.4 1.4" style="visibility:hidden"></svg>'; ring = rw.firstChild; stL.appendChild(ring);
    disco = document.createElement('div'); disco.className = 'br-disco'; disco.style.visibility = 'hidden'; disco.innerHTML = '<img alt="" draggable="false" src="' + pic('disco') + '"><i></i><b></b>'; stL.appendChild(disco);
  }
  let stick = false;
  function place() {
    if (!on) { stick = false; return; } requestAnimationFrame(place);
    if (!winBox().width || !A.figHpx) return;
    if ((place.n = (place.n || 0) + 1) % 2) return; // every second frame: a bob at 30 a second is smooth, and half the writes (rule 7)
    // bigger than at first (operator: "the burns, liq, DeFi, Giggle, creator and the bots must go properly brainrot too")
    const sz = Math.round(Math.max(36, Math.min(104, A.figHpx * (portrait ? 0.2 : 0.23)))), bz = Math.round(Math.max(22, Math.min(44, A.figHpx * 0.1)));
    if (stage && A.figScreen) { const feet = A.figScreen.y + A.figHpx * 0.405, room = Math.max(40, (el.clientHeight || H()) - 6 - feet) / 0.7; /* operator: "show the whole stage": its lower 70 % must fit above the scene's bottom */
      const dW = Math.round(Math.max(90, Math.min(portrait ? 280 : 580, (A.figW || A.figHpx * 0.5) * (portrait ? 1.3 : 1.9), room * 640 / 449))), dH = Math.round(dW * 449 / 640);
      const sx = Math.round(A.figScreen.x - dW / 2), sy = Math.round(feet - dH * 0.3), tf = 'translate(' + sx + 'px,' + sy + 'px)'; if (stage._tf !== tf) { stage.style.transform = stage._tf = tf; stage.style.visibility = ''; } if (stage._w !== dW) stage.style.width = (stage._w = dW) + 'px';
    }
    // THE BALL IN THE RING (operator, 2026-11-06: "the ring is needed at the next buyback, and on a phone it is gone" — the
    // stage covered it there — "put the disco ball in the ring, it has a good place there"): the buyback ring is drawn on
    // this layer, over the stage, from the scene's own arcs (the scene's ring is off meanwhile), and the ball sits in its
    // middle; the stage's painted ball is gone (br_pack.py no_ball), so there is one ball
    rc = null;
    if (ring) { const c = toScreen(A.core); rgW.copy(A.core); rgW.x += 0.7 * ringBg.scale.x; const R = Math.max(14, Math.abs(toScreen(rgW).x - c.x)); rc = { x: c.x, y: c.y, R };
      const tf = 'translate(' + Math.round(c.x - R) + 'px,' + Math.round(c.y - R) + 'px)', d = Math.round(2 * R); if (ring._tf !== tf) { ring.style.transform = ring._tf = tf; ring.style.visibility = ''; } if (ring._w !== d) ring.style.width = ring.style.height = (ring._w = d) + 'px';
      if (ring._v !== ringVer) { ring._v = ringVer; const pt = a => (0.64 * Math.cos(a)).toFixed(4) + ' ' + (-0.64 * Math.sin(a)).toFixed(4);
        ring.innerHTML = '<circle r="0.64" class="b"/>' + DEST.map((dd, i) => { const m = ringFgs[i], g = m.geometry.parameters, len = -g.thetaLength; if (!m.visible || !(len > 0.0005)) return '';
          if (len > Math.PI * 2 - 0.001) return '<circle r="0.64" stroke="' + dd.c + '"/>';
          return '<path stroke="' + dd.c + '" d="M' + pt(g.thetaStart) + 'A0.64 0.64 0 ' + (len > Math.PI ? 1 : 0) + ' 1 ' + pt(g.thetaStart - len) + '"/>'; }).join(''); }
      if (disco) { const bd = Math.round(R * 1.62), dt = 'translate(' + Math.round(c.x - bd / 2) + 'px,' + Math.round(c.y - bd / 2) + 'px)'; if (disco._tf !== dt) { disco.style.transform = disco._tf = dt; disco.style.visibility = ''; } if (disco._w !== bd) disco.style.width = disco.style.height = (disco._w = bd) + 'px'; } }
    if (ringBg.material.visible) { ringBg.material.visible = false; for (const m of ringFgs) m.material.visible = false; }
    // a station's creature standing in the ring steps aside (a phone: $BOB stands right under it), the ball stays seen
    const shove = q => { if (!rc) return 0; const top = q.y - sz * 0.78, gap = rc.R + sz * 0.34, dx = q.x - rc.x; if (Math.abs(dx) >= gap || top + sz < rc.y - rc.R * 0.8 || top > rc.y + rc.R * 0.8) return 0; return (dx >= 0 ? 1 : -1) * gap - dx; };
    // NO CIRCLES OF THE STANDARD TERMINAL (operator, 2026-11-05 night: "the circles at BOBAI burn, BOB burn and so on must
    // not be there in brainrot"): the stations' black holes, liquid, gyroscope, coin, orbs and halos stay hidden while the
    // look is on (applyPhase sets them again at every new split, so this holds them each frame); the buyback ring stays
    for (const d of DEST) { if (d.obj && d.obj.visible) d.obj.visible = false; if (d.orb.visible) d.orb.visible = false; if (d.halo.visible) d.halo.visible = false; }
    if (srcOrb.visible) srcOrb.visible = false;
    // the bob is part of the one transform written here (a CSS bob on top of it was a second moving layer on each of twelve
    // costumes: 19 fps instead of 41 at 1024, brainrot.mjs rule 7); whole pixels, so an unchanged frame writes nothing
    const now = performance.now() / 1000;
    // A TALL PICTURE STAYS AS TALL AS THE OTHERS (2026-11-20, A-Z: the $BOB builder's brick stack stood ~1.85x as tall as the
    // other creatures and reached into the one below it): a creature taller than 1.25x its width is drawn narrower to match
    for (const s of ST) { if (!s.pos) continue; if (s.r == null) { const im = s.e.querySelector('img'); if (im && im.naturalWidth) s.r = im.naturalHeight / im.naturalWidth; }
      const w = s.r > 1.25 ? Math.round(sz * 1.25 / s.r) : sz;
      const q0 = toScreen(s.pos), q = { x: q0.x + shove(q0), y: q0.y }, ph = s.ph ??= Math.random() * 6.28, b = Math.sin(now * 2.6 + ph), tf = 'translate(' + Math.round(q.x - w / 2) + 'px,' + Math.round(q.y - sz * 0.78 - (b + 1) * sz * 0.07) + 'px) rotate(' + Math.round(b * 6) + 'deg)';
      s._x = q.x - w / 2; s._y = q.y - sz * 0.78;
      if (s._tf !== tf) { s.e.style.transform = s._tf = tf; s.e.style.visibility = ''; } if (s._w !== w) { s.e.style.width = (s._w = w) + 'px'; } }
    for (const b of BOTS) { const q = toScreen(b.w.pos), tf = 'translate(' + Math.round(q.x - bz / 2) + 'px,' + Math.round(q.y - bz * 0.7) + 'px)', op = b.w.pos.z > A.head.z ? '1' : '.4';
      if (b._tf !== tf) { b.e.style.transform = b._tf = tf; b.e.style.visibility = ''; } if (b._w !== bz) { b.e.style.width = (b._w = bz) + 'px'; } if (b._op !== op) { b.e.style.opacity = b._op = op; }
      // a bot that really ran: its brain spins (the flare jumps to 1.4 at every beat)
      if (b.w.flare > 1 && performance.now() - b.was > 3000) { b.was = performance.now(); b.e.classList.remove('spin'); void b.e.offsetWidth; b.e.classList.add('spin'); } }
  }
  let tJ = 0;
  function jumpBeat() {
    tJ = setTimeout(jumpBeat, R(5000, 11000));
    if (!on || document.hidden || REDUCED || !ST.length) return;
    const s = pick(ST);
    // NOW AND THEN ONE ESCAPES (operator: "leave the place sometimes — more chaos"): a wild flight over the scene and home again
    if (Math.random() < 0.4) { escape(s); return; }
    s.e.classList.remove('jump'); void s.e.offsetWidth; s.e.classList.add('jump');
    const r = s.e.getBoundingClientRect(), wr = el.getBoundingClientRect(); if (r.width) label(s.say.replace(/!$/, ''), r.left - wr.left + r.width / 2, r.top - wr.top - 20);
  }

  function escape(s) {
    const b = s.e.firstChild, w = W(), h = H(), r = s.e.getBoundingClientRect(), wr = el.getBoundingClientRect(), x0 = r.left - wr.left, y0 = r.top - wr.top, kf = [{ transform: 'none' }];
    for (let i = 1; i <= 4; i++) kf.push({ transform: 'translate(' + Math.round(R(0.05, 0.85) * w - x0) + 'px,' + Math.round(R(0.12, 0.7) * h - y0) + 'px) rotate(' + Math.round(R(-540, 540)) + 'deg) scale(' + R(1, 1.8).toFixed(2) + ')' });
    kf.push({ transform: 'none' }); s.e.classList.add('jump'); b.animate(kf, { duration: R(3200, 4400), easing: 'ease-in-out' }).onfinish = () => s.e.classList.remove('jump');
    label((STNAME[s.e.querySelector('img').src.split('/br/')[1].split('.')[0]] || 'IT') + ' ESCAPED', x0 + r.width / 2, y0 - 20);
  }
  function stationParty() { ST.forEach((s, i) => setTimeout(() => { s.e.classList.remove('jump'); void s.e.offsetWidth; s.e.classList.add('jump'); }, i * 90)); discoOn(); }
  let discoT = 0;
  function discoOn() { if (!disco) return; disco.classList.add('on'); clearTimeout(discoT); discoT = setTimeout(() => disco && disco.classList.remove('on'), 4200); }
  function mega() { shake(); caption(true); stationParty(); pick([conga, storm, kaiju, orbit])(); setTimeout(() => creature(pick(CREW), 'zoom'), 700); }

  // the director: something every 1.4-3.6 s, often two things at once; a MEGA moment every 22-36 s
  let tA = 0, tB = 0;
  // THE SCENE ONLY (operator, 2026-11-05: "the animations sometimes show in the chart field, and on mobile in the list,
  // not exactly in the visible terminal"): the layers covered the whole window, the chart strip at the bottom (half
  // see-through, blurred) and on a phone the view tabs with their list too. They end where that strip or the tabs begin.
  function fitScene() {
    if (typeof pbtnPlace === 'function') pbtnPlace(); /* the PLAY button keeps under the title row, also in the standard terminal */
    const wr = win.getBoundingClientRect(); if (!wr.height) return; let cut = wr.bottom;
    for (const e of [win.querySelector('.tl'), $('mtabs'), $('mpanel')]) {
      if (!e) continue; const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && r.top > wr.top + wr.height * 0.35) cut = Math.min(cut, r.top);
    }
    const b = Math.max(0, Math.round(wr.bottom - cut)) + 'px';
    for (const L of [el, capL, stL, flash]) if (L.style.bottom !== b) L.style.bottom = b;
  }
  if (window.ResizeObserver) new ResizeObserver(() => fitScene()).observe(win);
  let tutDone = false; try { tutDone = !!localStorage.getItem('bt-br-tut'); } catch {}
  function beat() {
    tA = setTimeout(beat, R(1000, 2800)); /* operator: "absolute max" — closer beats */
    if (on && Math.random() < 0.16) discoOn(); /* the beams about every 12 s (operator: "the disco ball should be seen") */
    if (!on || document.hidden || REDUCED || !win.offsetWidth) return; pbtnPlace(); if (RUN) return; /* a daily run plays its own plan */
    fitScene();
    // a first-timer is told once, when a creature is there to tap
    if (!tutDone && alive > 0 && G.score === 0) { tutDone = true; slam('TAP THE CREATURES!', W() / 2, H() * 0.3, true); return; }
    const r = Math.random();
    if (r < 0.55) creature(); else if (r < 0.8) caption(false); else if (r < 0.9) orbit(); else { creature(); caption(false); }
    if (Math.random() < 0.25) setTimeout(() => creature(), R(300, 900));
  }
  function megaBeat() { tB = setTimeout(() => { if (on && !document.hidden && !REDUCED && win.offsetWidth && !RUN) mega(); megaBeat(); }, R(16000, 28000)); }
  // THE SNAIL AND THE BIG BRAIN WITH THE EYES COME FOR SURE (operator, 2026-11-05 night: "I never see the snail"; "the big
  // brain with the eyes must pop up now and then too"): one of fifteen at random and the kaiju only in a quarter of the MEGA
  // moments were too rare — the rocket snail races through every 14-26 s, the millipede brain rises every 30-50 s
  let tS = 0, tK = 0;
  const free = () => on && !document.hidden && !REDUCED && win.offsetWidth && !RUN;
  function snailBeat() { tS = setTimeout(() => { if (free()) MOVES.run(CREW.find(c => c.n === 'snail')); snailBeat(); }, R(14000, 26000)); }
  function kaijuBeat() { tK = setTimeout(() => { if (free() && !el.querySelector('.br-r[data-n="kaiju"]')) kaiju(); kaijuBeat(); }, R(30000, 50000)); }
  function start() { stop(); load(); fitScene(); tA = setTimeout(beat, 2500); megaBeat(); lineT = setTimeout(rotLine, R(20000, 35000)); dress(); tJ = setTimeout(jumpBeat, R(4000, 7000));
    tS = setTimeout(() => { if (free()) MOVES.run(CREW.find(c => c.n === 'snail')); snailBeat(); }, R(5000, 8000)); tK = setTimeout(() => { if (free()) kaiju(); kaijuBeat(); }, R(12000, 18000));
    if (!stick) { stick = true; requestAnimationFrame(place); } }
  // the standard terminal gets its circles back (the same rule as applyPhase: a station with a share)
  const circles = () => { for (const d of DEST) { const v = d.pct > 0; if (d.obj) d.obj.visible = v; d.orb.visible = v && !d.obj; d.halo.visible = v; } srcOrb.visible = true; ringBg.material.visible = true; for (const m of ringFgs) m.material.visible = true; };
  function stop() { if (RUN) { win.classList.remove('br-run'); arena.hidden = true; arena.replaceChildren(); banner.hidden = true; ctl.hidden = true; act.hidden = true; clearInterval(RUN.tick); RUN.timers.forEach(clearTimeout); RUN = null; pbtn.hidden = false; pp.hidden = true; } const was = ST.length > 0; clearTimeout(tA); clearTimeout(tB); clearTimeout(lineT); clearTimeout(tJ); clearTimeout(tS); clearTimeout(tK); stL.replaceChildren(); ST = []; BOTS = []; disco = stage = ring = rc = null; if (was) circles(); for (const a of el.getAnimations({ subtree: true })) a.cancel(); el.replaceChildren(); capL.replaceChildren(); alive = 0; }

  // the switch: a brain at the LIVE pill, placed exactly as the Halloween pumpkin was (the same rules, the same classes)
  const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'hw-sw br-sw'; sw.id = 'bt-br';
  sw.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 4.2c-1.3-1.4-4-1.3-5 .5-1.9-.1-3.3 1.6-2.9 3.4-1.5.9-1.8 3-.6 4.2-.8 1.6.2 3.6 2 3.8.3 1.9 2.3 3 4 2.2.8.9 1.8 1.2 2.5 1V4.2zM12 4.2c1.3-1.4 4-1.3 5 .5 1.9-.1 3.3 1.6 2.9 3.4 1.5.9 1.8 3 .6 4.2.8 1.6-.2 3.6-2 3.8-.3 1.9-2.3 3-4 2.2-.8.9-1.8 1.2-2.5 1" fill="var(--hf)" stroke="var(--hs)" stroke-width="1.4" stroke-linejoin="round"/><path d="M8.2 8.6q1.6.4 1.6 2M15.8 8.6q-1.6.4-1.6 2M7.6 13.4q1.9-.3 2.6 1.2M16.4 13.4q-1.9-.3-2.6 1.2" fill="none" stroke="var(--he)" stroke-width="1.1" stroke-linecap="round"/><path class="hw-x" d="M3.5 21.5L20.5 3.5" fill="none" stroke="#ff7ae6" stroke-width="2.2" stroke-linecap="round"/></svg><b class="hw-oo"></b><span class="hw-t"></span>';
  const livePill = $('live'); livePill.after(sw);
  let flowW = -1, flowOk = false, flowAt = 0;
  function swPlace() {
    const hud = sw.parentElement, h = hud.getBoundingClientRect(); if (!h.width) return;
    const wr0 = win.getBoundingClientRect(); if (!wr0.width) return;
    const portraitW = win.classList.contains('portrait'), settled = portraitW === portraitNow(wr0);
    if (!portraitW && (flowW !== (h.width | 0) || performance.now() - flowAt < 9000)) {
      if (flowW !== (h.width | 0)) { flowW = h.width | 0; flowAt = performance.now(); }
      const tt = hud.querySelector('.ttl'); sw.classList.remove('hw-flow'); const h0 = tt ? tt.offsetHeight : 0;
      sw.classList.add('hw-flow'); sw.classList.remove('hw-min');
      const wr = win.getBoundingClientRect().right; flowOk = (!tt || tt.offsetHeight <= h0) && ![...hud.children].some(e => { const b = e.getBoundingClientRect(); return b.width > 0 && getComputedStyle(e).visibility !== 'hidden' && b.right > wr - 8; });
    }
    sw.classList.toggle('hw-flow', !portraitW && flowOk); sw.classList.toggle('hw-min', !portraitW && !flowOk);
    const lv = livePill.getBoundingClientRect(); if (!lv.width) return;
    if (!portraitW && !flowOk) { sw.style.setProperty('--sx', lv.right - h.left - 22 + 'px'); sw.style.setProperty('--sy', lv.bottom - h.top + 4 + 'px'); }
    else { sw.style.setProperty('--sx', lv.right - h.left + (portraitW ? 8 : -7) + 'px'); sw.style.setProperty('--sy', lv.top - h.top + (lv.height - 26) / 2 + 'px'); }
    if (!sw._in && settled) { sw._in = true; requestAnimationFrame(() => sw.classList.add('hw-in')); }
  }
  new MutationObserver(swPlace).observe(win, { attributes: true, attributeFilter: ['class'] });
  { const ro = new ResizeObserver(() => swPlace()); ro.observe(win); ro.observe(sw.parentElement); ro.observe(livePill); addEventListener('resize', swPlace); }
  let sayT = 0;
  const hint = ms => { sw.classList.add('hw-say'); clearTimeout(sayT); sayT = setTimeout(() => sw.classList.remove('hw-say'), ms); };
  function set(v, byHand) {
    on = v; win.classList.toggle('br-on', on); sw.setAttribute('aria-pressed', on ? 'true' : 'false');
    try { applyPhase(); } catch {} // the stations the brainrot stage keeps (pictures, no label) and the standard terminal hides (shown())
    sw.title = on ? 'Brainrot mode is on — click for the standard terminal' : 'Brainrot mode is off — click to rot again';
    sw.querySelector('.hw-oo').textContent = on ? 'rot' : 'off';
    sw.setAttribute('aria-label', sw.title); sw.querySelector('.hw-t').dataset.t = on ? (portrait ? 'Brainrot on · tap = off' : 'Brainrot on · click = off') : (portrait ? 'Brainrot off · tap = on' : 'Brainrot off · click = on');
    if (on) start(); else stop();
    skyFade();
    swPlace();
    if (byHand) { try { localStorage.setItem('bt-br', on ? '1' : '0'); } catch {} hint(4500); }
  }
  sw.addEventListener('click', e => { e.stopPropagation(); set(!on, true); });
  set(on, false);
  if (on && !ask && CHQ) setTimeout(openPanel, 1500);
  if (ask) {
    const nb = document.createElement('div'); nb.className = 'br-ask'; nb.setAttribute('role', 'dialog'); nb.setAttribute('aria-modal', 'false'); nb.setAttribute('aria-labelledby', 'br-ask-h');
    // A CALM HINT (7.11., operator: "show them a calm hint"): a device set to reduce motion that came for the game (the Apps
    // menu, a shared link: ?pop) is told plainly what the game is before anything moves; the same two choices, its own words
    // CAME TO PLAY (3.12., operator "ja mach 1": more of those who open Brain Pop should play it): whoever comes for the
    // game (?pop: the Ecosystem's Brain Pop, the Apps menu, a shared link) is told what the game is and asked to PLAY,
    // not offered a "brainrot mode" of the terminal (since 1.12. the look exists only for the game; 30.11.: 4 of 9 picked
    // the standard terminal and never saw the game). The health warning stays word for word; the date that passed is gone.
    const popAsk = new URLSearchParams(location.search).has('pop'), calmPop = calmDevice && popAsk;
    nb.innerHTML = '<div class="br-ask-c"><b id="br-ask-h">' + (popAsk ? 'Brain Pop is a fast game' : stored === '1' ? 'Brainrot mode is on' : 'Brainrot mode is available') + '</b>'   /* A-Z 23.11.: nothing moves before the choice, so a first visit is not "on" */
      + (calmPop ? '<p>Your device asks for reduced motion. Brain Pop runs with fast motion, creatures across the screen, shaking and bright colours.</p>'
        : popAsk ? '<p>Brain Pop runs with fast motion, creatures across the screen, shaking and bright colours.</p>'
        : '<p>This terminal can run a wild look: fast motion, creatures running across the screen, shaking and bright colours.</p>')
      + '<p class="br-ask-w">If you are sensitive to flashing lights or fast motion, for example with photosensitive epilepsy, please switch to the standard terminal.</p>'
      + '<div class="br-ask-b"><button type="button" class="br-ask-yes">' + (calmPop ? 'Play anyway' : popAsk ? '▶ PLAY' : 'Stay in brainrot') + '</button><button type="button" class="br-ask-no">' + (popAsk ? 'No thanks, the standard terminal' : 'Switch to the standard terminal') + '</button></div>'
      + '<small>You can change it any time with the ROT button next to LIVE.' + (calmDevice && !calmPop ? ' Your device asks for reduced motion: switching is recommended.' : '') + '</small></div>';
    win.appendChild(nb);
    const choose = v => { try { localStorage.setItem('bt-br', v ? '1' : '0'); } catch {} if (topWin) fetch(API + 'ask?c=' + (v ? 'stay' : 'std') + OWN, { cache: 'no-store' }).catch(() => {}); /* 11.11.: the choice at the notice, counted */ nb.remove(); set(v, false); if (v && CHQ) setTimeout(openPanel, 900); /* a challenge link: straight to the game */ };
    nb.querySelector('.br-ask-no').addEventListener('click', e => { e.stopPropagation(); choose(false); });
    nb.querySelector('.br-ask-yes').addEventListener('click', e => { e.stopPropagation(); choose(true); });
    // operator 5.11.: stay or switch, both in sight. On a device asking for reduced motion the focus is on the safe choice
    // (16.11., Liste A): the notice recommends switching there, and Enter must not keep the fast motion running
    setTimeout(() => nb.querySelector(calmDevice ? '.br-ask-no' : '.br-ask-yes').focus({ preventScroll: true }), 50);
  }

  // SHARE YOUR RANK (operator, 2026-11-06: "rank and score to share, with a totally crazy picture"): a card drawn here in
  // the browser from the look's own pictures — the brain cosmos, BOBAI on his stage with the disco ball, the creatures
  // around him, the rank slammed in meme letters with the score under it. Same share menu as a moment (X, Telegram, the
  // device's sheet, copy, save). The server's cards stay chain-only (owner decision 2026-09-26): a game score is the
  // player's own number, so it travels as this picture and the post text, never as a card under our domain.
  const imgOf = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  async function rotCard(fmt, { logo, pose }) {
    const tall = fmt === 'tall', W2 = tall ? 1080 : 1600, H2 = tall ? 1350 : 900, c = document.createElement('canvas'); c.width = W2; c.height = H2; const g = c.getContext('2d');
    const IMP = 'Impact, Anton, "Arial Black", "Helvetica Neue", sans-serif', MONO = 'ui-monospace, Consolas, monospace';
    const others = CREW.filter(x => x.n !== 'snail' && x.n !== 'washer').sort(() => Math.random() - 0.5).slice(0, 6).map(x => x.n);
    const [sky, pod, ball, kai, snail, mini, ...cr] = await Promise.all(['sky', 'podium', 'disco', 'kaiju', 'snail', 'mini', ...others].map(n => imgOf(pic(n))));
    const D1 = LAST, rank = D1 ? (D1.ranked ? '#' + D1.rank + ' TODAY' : 'DAILY #' + D1.no) : rankOf(G.score), ri = RANKS.findIndex(r => r[1] === rankOf(G.score)), nx = RANKS[ri + 1], sc = D1 ? sc7(D1.score) : G.score.toLocaleString('en-US'); /* after a daily run the card is that run: its place, its score */
    const draw = (im, x, y, w, rot = 0, flip = false, a = 1) => { if (!im) return; const h = w * im.naturalHeight / im.naturalWidth; g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(rot * Math.PI / 180); if (flip) g.scale(-1, 1); g.drawImage(im, -w / 2, -h / 2, w, h); g.restore(); };
    const meme = (t, x, y, size, maxW, fill, rot = 0, shadow = '#ff3fd8', align = 'left') => { let f = size; g.font = '400 ' + f + 'px ' + IMP; while (g.measureText(t).width > maxW && f > 24) { f -= 4; g.font = '400 ' + f + 'px ' + IMP; }
      g.save(); g.translate(x, y); g.rotate(rot * Math.PI / 180); g.textAlign = align; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
      g.fillStyle = shadow; g.fillText(t, f * 0.06, f * 0.06); g.lineWidth = Math.max(6, f * 0.11); g.strokeStyle = '#000'; g.strokeText(t, 0, 0);
      if (Array.isArray(fill)) { const w = g.measureText(t).width, x0 = align === 'center' ? -w / 2 : 0, gr = g.createLinearGradient(x0, -f, x0 + w, 0); fill.forEach((cl, i) => gr.addColorStop(i / (fill.length - 1), cl)); g.fillStyle = gr; } else g.fillStyle = fill;
      g.fillText(t, 0, 0); g.restore(); return f; };
    // the cosmos, full bleed and loud
    g.fillStyle = '#12051c'; g.fillRect(0, 0, W2, H2);
    if (sky) { const s = Math.max(W2 / sky.naturalWidth, H2 / sky.naturalHeight); g.drawImage(sky, (W2 - sky.naturalWidth * s) / 2, (H2 - sky.naturalHeight * s) / 2, sky.naturalWidth * s, sky.naturalHeight * s); }
    // a sunburst behind the rank, the colours of the look
    const bx = tall ? W2 / 2 : W2 * 0.33, by = tall ? H2 * 0.74 : H2 * 0.5, RAYS = ['#ff3fd8', '#2ef2ff', '#ffe600', '#7dff3a'];
    g.save(); g.globalAlpha = 0.34; for (let i = 0; i < 28; i++) { const a0 = i * Math.PI * 2 / 28; g.beginPath(); g.moveTo(bx, by); g.arc(bx, by, 1500, a0, a0 + Math.PI / 28); g.closePath(); g.fillStyle = RAYS[i % 4]; g.fill(); } g.restore();
    const dim = g.createRadialGradient(bx, by, 40, bx, by, tall ? 620 : 760); dim.addColorStop(0, 'rgba(10,2,16,.72)'); dim.addColorStop(0.6, 'rgba(10,2,16,.42)'); dim.addColorStop(1, 'rgba(10,2,16,0)'); g.fillStyle = dim; g.fillRect(0, 0, W2, H2);
    // the creatures around, the kaiju peeking, a rocket snail through it all
    const spots = tall ? [[110, 300, 150, -14], [970, 270, 160, 12], [140, 640, 130, 9], [950, 650, 140, -10], [520, 165, 0, 0], [860, 930, 120, 16]]
      : [[1520, 130, 150, 14], [1060, 120, 140, -12], [1530, 470, 130, -9], [880, 760, 0, 0], [640, 110, 120, 10], [1000, 520, 120, -14]];
    cr.forEach((im, i) => { const [x, y, w, r] = spots[i] || [0, 0, 0, 0]; if (w) draw(im, x, y, w, r, Math.random() < 0.5); });
    if (tall) draw(kai, W2 - 70, H2 - 150, 300, -18); else draw(kai, W2 - 90, H2 - 110, 400, -16);
    draw(snail, tall ? 230 : 820, tall ? 180 : 70, tall ? 190 : 210, -12);
    for (let i = 0; i < 14; i++) draw(mini, tall ? R(40, W2 - 40) : R(900, W2 - 40), tall ? R(130, 780) : R(40, H2 - 40), R(34, 70), R(-40, 40), Math.random() < 0.5, 0.9); /* never over the words */
    // BOBAI on his stage, the ball in front
    const pw = tall ? 560 : 560, px = tall ? W2 / 2 : 1190, py = tall ? 600 : 760, ph = pod ? pw * pod.naturalHeight / pod.naturalWidth : 0;
    const fh = tall ? 400 : 560, fw = pose ? fh * pose.naturalWidth / pose.naturalHeight : 0, feet = py - ph * 0.2 + fh * 0.14; /* the pose pictures keep ~14 % of floor under his shoes: he stands ON the stage */
    const glow = g.createRadialGradient(px, feet - fh * 0.5, 20, px, feet - fh * 0.5, fh * 0.75); glow.addColorStop(0, 'rgba(255,230,0,.45)'); glow.addColorStop(1, 'rgba(255,63,216,0)'); g.fillStyle = glow; g.fillRect(px - fh, feet - fh * 1.3, fh * 2, fh * 1.6);
    if (pose) g.drawImage(pose, px - fw / 2, feet - fh, fw, fh);
    if (pod) g.drawImage(pod, px - pw / 2, py - ph / 2, pw, ph);
    draw(ball, px + pw * 0.003, py - ph / 2 + ph * 0.70, pw * 0.2, 8);
    // the words: the game, the rank, the score
    const LX = tall ? W2 / 2 : 70, al = tall ? 'center' : 'left', MW = tall ? W2 - 120 : 820;
    if (logo) { const lx = tall ? W2 / 2 - 200 : LX, ly = tall ? 46 : 44; g.save(); g.beginPath(); g.arc(lx + 26, ly + 26, 26, 0, 7); g.clip(); g.drawImage(logo, lx, ly, 52, 52); g.restore(); }
    g.font = '700 26px ' + MONO; g.textAlign = tall ? 'left' : 'left'; g.fillStyle = '#ffe600'; g.lineWidth = 6; g.strokeStyle = '#000'; g.lineJoin = 'round';
    const hx = tall ? W2 / 2 - 134 : LX + 66, hy = tall ? 81 : 79; g.strokeText('$BOBAI BRAIN TERMINAL', hx, hy); g.fillText('$BOBAI BRAIN TERMINAL', hx, hy);
    const Y = tall ? { bp: 872, my: 914, rk: 1045, sc: 1148, ch: 1180 } : { bp: 205, my: 265, rk: 410, sc: 535, ch: 580 }; meme(D1 ? 'DAILY BRAIN POP #' + D1.no : 'BRAIN POP', LX, Y.bp, tall ? 64 : 84, MW, '#ffffff', -3, '#2ef2ff', al);
    g.font = '700 22px ' + MONO; g.textAlign = al; g.fillStyle = '#2ef2ff'; g.strokeStyle = '#000'; g.lineWidth = 6; const myL = 'MY RANK'; if (D1) /* the player's own name on the card (operator 6.11.: "the name should be on the share too") */ meme(D1.name || myName(), LX, Y.my + (tall ? 8 : 12), tall ? 46 : 44, MW, '#2ef2ff', -2, '#000', al); else { g.strokeText(myL, LX, Y.my); g.fillText(myL, LX, Y.my); }
    meme(rank, LX, Y.rk, tall ? 150 : 150, MW, ['#ffe600', '#ff9a1f', '#ff3fd8'], -4, '#ff3fd8', al);
    meme(sc + ' ROT', LX, Y.sc, tall ? 96 : 104, MW, '#7dff3a', -2, '#000', al);
    // three chips: best combo, brains popped, the next rank
    const chips = D1 ? [D1.ranked ? 'OF ' + D1.players.toLocaleString('en-US') + ' PLAYERS' : 'REMATCH', 'BEST COMBO x' + D1.maxc, D1.pops + ' POPPED'] : [(G.maxc > 1 ? 'BEST COMBO x' + G.maxc : 'COMBO UP TO x10'), pops.toLocaleString('en-US') + ' POPPED', nx ? (nx[0] - G.score).toLocaleString('en-US') + ' TO ' + nx[1] : 'TOP RANK. FULLY ROTTED'];
    g.font = '700 ' + (tall ? 21 : 22) + 'px ' + MONO; const cw = chips.map(t => g.measureText(t).width + 36), gap = 14, tw = cw.reduce((a, b) => a + b, 0) + gap * 2;
    let cx = tall ? (W2 - tw) / 2 : LX; const cy = Y.ch, CC = ['#ff3fd8', '#2ef2ff', '#ffe600'];
    chips.forEach((t, i) => { g.beginPath(); g.roundRect ? g.roundRect(cx, cy, cw[i], 46, 23) : g.rect(cx, cy, cw[i], 46); g.fillStyle = 'rgba(10,4,16,.85)'; g.fill(); g.lineWidth = 3; g.strokeStyle = CC[i]; g.stroke();
      g.fillStyle = CC[i]; g.textAlign = 'left'; g.fillText(t, cx + 18, cy + 31); cx += cw[i] + gap; });
    // the dare and the address
    meme('CAN YOU OUT-ROT ME?', LX, H2 - (tall ? 60 : 92), tall ? 54 : 56, tall ? MW : 760, '#2ef2ff', -2, '#ff3fd8', al);
    g.font = '700 26px ' + MONO; g.textAlign = al; g.fillStyle = '#ffe600'; g.strokeStyle = '#000'; g.lineWidth = 6; const ay = tall ? H2 - 22 : H2 - 46; g.strokeText('brainonbnb.com · tap the creatures', LX, ay); g.fillText('brainonbnb.com · tap the creatures', LX, ay);
    // a frame in the look's four colours
    const fr = g.createLinearGradient(0, 0, W2, H2); RAYS.forEach((cl, i) => fr.addColorStop(i / 3, cl)); g.lineWidth = 14; g.strokeStyle = fr; g.strokeRect(7, 7, W2 - 14, H2 - 14);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), now = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    return { blob, file: new File([blob], 'bobai-brainpop-' + fmt + '-' + now + '.png', { type: 'image/png' }), rot: true,
      text: D1 ? 'I scored ' + sc + ' ROT as ' + (D1.name || myName()) + ' in Daily Brain Pop #' + D1.no + (D1.ranked ? ', #' + D1.rank + ' of ' + D1.players + ' today' : '') + ' on the $BOBAI Brain Terminal 🧠 Beat me: ' + SITE_URL + '/m/pop/' + D1.run
        : 'I reached ' + rank + ' with ' + sc + ' ROT in BRAIN POP on the $BOBAI Brain Terminal 🧠 Can you out-rot me? ' + SITE_URL };
  }
  window.__btBr = { get on() { return on; }, card: rotCard, canShare: () => !!LAST || (on && G.score > 0) /* 10.11.: a daily run counts in LAST, not in G (the old tap game): SHARE after a run had handed out the chain card instead */, running: () => !!(RUN && RUN.live), stationAt: (x, y) => { if (!on) return null; for (const s of ST) { const b = s.e.getBoundingClientRect(); if (b.width && x >= b.left + b.width * 0.12 && x <= b.right - b.width * 0.12 && y >= b.top + b.height * 0.08 && y <= b.bottom) return s.k; } return null; }, hud: () => showHud(), popOpen: () => openPanel(), pop: () => ({ v: 2, fin: FIN, run: !!RUN, live: !!RUN?.live, pops: RUN ? RUN.run.S.pops : 0, score: RUN ? RUN.run.S.score : null, misses: RUN ? RUN.run.S.misses : 0, combo: RUN ? RUN.run.S.combo : 0, powers: RUN ? RUN.run.S.used.length : 0, inputs: RUN ? RUN.inputs.length : 0, last: LAST, day: DAY && DAY.day, ch: CH && CH.run }),
    /* for the checks: the arena's box on the page and what is in it now (the plan is public anyway) */ aim: () => RUN && RUN.live && AR ? { box: arena.getBoundingClientRect().toJSON(), alive: RUN.run.alive(tNow()).map(([x, q]) => [x.i, x.rug && !RUN.run.golden(x, tNow()), Math.round(q.x), Math.round(q.y), x.r, x.p]) } : null, set: v => set(!!v, false), hide: v => { if (back) back.visible = !v && on && backLit > 0; }, sky: () => !!back && back.visible && backLit > 0.3, mega, conga, storm, kaiju, orbit, caption, creature: (n, m) => creature(CREW.find(c => c.n === n) || pick(CREW), m), alive: () => alive, crew: CREW.map(c => c.n), escape: () => ST.length && escape(ST[0]), disco: () => discoOn(), party: () => stationParty(), fit: () => { fitScene(); return el.style.bottom; }, game: () => ({ ...G, combo, rank: rankOf(G.score) }), resetGame: () => { G = { score: 0, best: 0 }; combo = 0; save(); }, stations: () => ST.map(s => s.k), costumes: () => ST.map(s => s.k + ':' + s.e.querySelector('img').src.split('/br/')[1].split('.')[0]), circlesOff: () => DEST.filter(d => d.pct > 0).every(d => !(d.obj ? d.obj.visible : d.orb.visible) && !d.halo.visible) && !srcOrb.visible, snail: () => MOVES.run(CREW.find(c => c.n === 'snail')), bots: () => BOTS.length, jump: () => { clearTimeout(tJ); jumpBeat(); }, line: () => { clearTimeout(lineT); rotLine(); }, lines: LINES };
})();
// ================= THE COMMUNITY XMAS TERMINAL (2026-11-17) =================
// Operator: "the community builds the Xmas terminal — anyone, Binance or other platforms too; one command and their own
// agent knows everything; they build the surroundings and extra animations themselves, BOBAI and the standard stay; from
// 1 December it is live, and you see how many users use which terminal; clean and hack-free".
// A theme is two pages of its builder's, back.html (behind BOBAI, z 1 like the Halloween night) and front.html (in front
// of him, z 4, under every label, button and window), each in an <iframe sandbox="allow-scripts">: an opaque origin, so
// nothing of this page, its storage or a wallet is in reach; the files come from the theme worker on workers.dev with a
// CSP of their own (no calls out, no eval, no WebAssembly). The frames take NO pointer events: every click is the
// terminal's. The page TELLS the theme what happens (layout, BOBAI's place, the stations, each trade, burn and move — the
// same events BOBAI acts on) and listens to nothing it says. A theme that drags the frame rate down is put away for the
// visit; the standard terminal is always one click away (the switch at the LIVE pill, the builders by name).
// Season: December (UTC). ?xmas=<slug> shows one theme at any time (the builder's preview link), ?xmas=0 never;
// ?xmas-dev=1 loads the builder's own folder from the kit's dev server (/__theme/) — on 127.0.0.1 only, never on
// brainonbnb.com. The kit and its agent guide: brainonbnb.com/xmas.
const XM_HOST = 'https://bobai-xmas.bobbuildonbnb.workers.dev';
const xmSeason = (t = Date.now()) => t >= Date.UTC(2026, 11, 1) && t < Date.UTC(2027, 0, 1);
window.__btXmSeason = xmSeason;
(() => {
  const qs = new URLSearchParams(location.search), want = qs.get('xmas'), devPort = qs.get('xmas-dev');
  // the kit's dev server mirrors the sandbox page on the builder's own machine and serves their folder beside it at
  // /__theme/: the theme comes from there only, and only on 127.0.0.1 or localhost — never on brainonbnb.com
  const devHost = /^(127\.0\.0\.1|localhost)$/i.test(location.hostname);
  const dev = devHost && devPort != null ? location.origin + '/__theme/' : null;
  const slugOk = s => /^[a-z0-9_-]{2,24}$/.test(s || '');
  // THE SANDBOX PAGE IS ALWAYS XMAS (operator, 17.11.: "the sandbox page does not work, there is the rot"): on
  // xmas.bobai-dashboard.pages.dev the switch holds every uploaded theme at any date, and brainrot never starts
  const sandbox = /^xmas\./i.test(location.hostname);
  if (want === '0') return;
  if (!dev && !sandbox && !slugOk(want) && !xmSeason()) return;
  // the game link (2.12.): on that load the scene belongs to Brain Pop, not to an Xmas theme
  if (qs.has('pop') && !dev && !sandbox && !slugOk(want) && !(window.__btBrSeason && window.__btBrSeason())) return;
  const calmDevice = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let stored = null; try { stored = localStorage.getItem('bt-xmas'); } catch {}
  let THEMES = [], cur = null, note = '';
  const F = {};
  const mkFrame = layer => {
    const f = document.createElement('iframe');
    f.className = 'xm xm-' + layer; f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.setAttribute('referrerpolicy', 'no-referrer'); f.setAttribute('allow', ''); f.setAttribute('loading', 'eager'); f.title = '';
    f.addEventListener('load', () => { f._ready = true; post(f, hello(layer)); sendLayout(true); f.classList.add('on'); });
    return f;
  };
  const hello = layer => ({ bobai: 'xmas', v: 1, type: 'hello', layer, reduced: calmDevice || REDUCED, portrait, theme: cur ? { slug: cur.slug, title: cur.title, builder: cur.builder } : null,
    dev: !!dev, stations: DEST.filter(d => d.pct > 0).map(d => ({ k: d.k, name: d.name, color: d.c, pct: d.pct })) });
  const post = (f, m) => { try { if (f && f._ready && f.contentWindow) f.contentWindow.postMessage(m, '*'); } catch {} };
  const emit = m => { if (!cur) return; const msg = { at: Date.now(), ...m, bobai: 'xmas', v: 1 }; post(F.back, msg); post(F.front, msg); }; // the marker last: nothing overwrites it
  // what the theme may know of the page: where things are, in CSS pixels of the terminal's window
  const rel = (el, r0) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width ? { x: Math.round(b.left - r0.left), y: Math.round(b.top - r0.top), w: Math.round(b.width), h: Math.round(b.height) } : null; };
  let lastLay = '';
  function sendLayout(force) {
    if (!cur) return;
    const r0 = win.getBoundingClientRect(); if (!r0.width) return;
    const pt = v => { const p = toScreen(v); return { x: Math.round(p.x), y: Math.round(p.y) }; };
    const lay = { type: 'layout', w: Math.round(r0.width), h: Math.round(r0.height), portrait, dpr: Math.min(3, devicePixelRatio || 1),
      figure: rel(fig, r0), ring: pt(A.core), trades: pt(A.src), // figure, never "bobai": that key is every message's marker
      // the hologram brain and the ring its bots fly on (operator, 17.11.: "the fairies can be the flying bots")
      brain: (() => { const c = pt(A.head), e = pt(new THREE.Vector3(A.head.x + bMat.uniforms.uScale.value, A.head.y, A.head.z)); return { ...c, r: Math.max(20, Math.abs(e.x - c.x)), bots: WORKERS.length }; })(),
      // only the stations with a share now (applyPhase hides the rest): from 1 Dec 2026 burnA, liq and creator
      stations: Object.fromEntries(DEST.filter(d => d.pct > 0 && d.pos).map(d => [d.k, pt(d.pos)])),
      ui: { top: rel(win.querySelector('.hud'), r0), log: rel(win.querySelector('.term'), r0), timeline: rel(win.querySelector('.tl'), r0) } };
    const s = JSON.stringify(lay); if (!force && s === lastLay) return; lastLay = s;
    post(F.back, { ...lay, bobai: 'xmas', v: 1 }); post(F.front, { ...lay, bobai: 'xmas', v: 1 });
  }
  setInterval(() => { if (cur && !document.hidden) sendLayout(false); }, 1000);
  addEventListener('resize', () => setTimeout(() => sendLayout(true), 120));
  document.addEventListener('visibilitychange', () => emit({ type: 'visible', on: !document.hidden }));

  // A THEME NEVER TAKES THE TERMINAL DOWN: the page's own frame rate, measured while a theme is on; under 20 fps for
  // 8 seconds in a row (the tab in sight) the theme is put away for this visit, the standard terminal stays
  // the counter runs only while a theme is on (A-Z round 2: it ran a frame loop the whole visit on the standard terminal)
  let fpsN = 0, slowS = 0, ticking = false;
  const tick = () => { fpsN++; if (cur) requestAnimationFrame(tick); else ticking = false; };
  setInterval(() => { if (cur && !ticking) { ticking = true; fpsN = 0; requestAnimationFrame(tick); return; } const n = fpsN; fpsN = 0; if (!cur || document.hidden || dev || sandbox) { slowS = 0; return; } // the sandbox page and dev show the theme whatever the device (to look at it)
    slowS = n < 20 ? slowS + 1 : 0; // A-Z 1 Dec: this sat inside the comment above, so the brake never fired
    if (slowS >= 8) { note = 'paused: too heavy for this device'; set(null, false); slowS = 0; } }, 1000);

  // the switch: a snowflake at the LIVE pill, its menu names every builder
  const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'hw-sw xm-sw'; sw.id = 'bt-xm'; sw.setAttribute('aria-haspopup', 'true');
  sw.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.6 3.9 12 6.3l2.4-2.4M9.6 20.1 12 17.7l2.4 2.4M3.1 10.4l3.3.9-.9 3.2M20.9 13.6l-3.3-.9.9-3.2M5.5 9.5l.9-3.3 3.2.9M18.5 14.5l-.9 3.3-3.2-.9" fill="none" stroke="var(--hs)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path class="hw-x" d="M3.5 21.5L20.5 3.5" fill="none" stroke="#9fd8ff" stroke-width="2.2" stroke-linecap="round"/></svg><b class="hw-oo"></b><span class="hw-t"></span>';
  // HOW MANY USE IT (operator 21.11.: "better visible ... with gifts", then "only when you click, the pill is too big"):
  // a small gold gift with the count, in the menu only
  const GIFT = '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><rect x="2" y="7" width="12" height="7.5" rx="1.2" fill="#F0B90B"/><rect x="1.2" y="4.6" width="13.6" height="3" rx="1" fill="#ffd34d"/><rect x="7.1" y="4.6" width="1.8" height="9.9" fill="#d9343a"/><path d="M8 4.6C6.4 1.6 3.6 2.4 4.6 4.6M8 4.6c1.6-3 4.4-2.2 3.4 0" fill="none" stroke="#d9343a" stroke-width="1.3" stroke-linecap="round"/></svg>';
  const menu = document.createElement('div'); menu.className = 'xm-menu'; menu.hidden = true; menu.setAttribute('role', 'menu');
  const livePill = $('live'); livePill.after(sw); win.appendChild(menu);
  let flowW = -1, flowOk = false, flowAt = 0;
  function swPlace() { // the brainrot brain's placing rules, the same classes (hw-flow on a wide row, hw-min pinned, a phone beside the pill)
    const hud = sw.parentElement, h = hud.getBoundingClientRect(); if (!h.width) return;
    const wr0 = win.getBoundingClientRect(); if (!wr0.width) return;
    const portraitW = win.classList.contains('portrait'), settled = portraitW === portraitNow(wr0);
    if (!portraitW && (flowW !== (h.width | 0) || performance.now() - flowAt < 9000)) {
      if (flowW !== (h.width | 0)) { flowW = h.width | 0; flowAt = performance.now(); }
      const tt = hud.querySelector('.ttl'); sw.classList.remove('hw-flow'); const h0 = tt ? tt.offsetHeight : 0;
      sw.classList.add('hw-flow'); sw.classList.remove('hw-min');
      const wr = win.getBoundingClientRect().right; flowOk = (!tt || tt.offsetHeight <= h0) && ![...hud.children].some(e => { const b = e.getBoundingClientRect(); return b.width > 0 && getComputedStyle(e).visibility !== 'hidden' && b.right > wr - 8; });
    }
    sw.classList.toggle('hw-flow', !portraitW && flowOk); sw.classList.toggle('hw-min', !portraitW && !flowOk);
    const lv = livePill.getBoundingClientRect(); if (!lv.width) return;
    if (!portraitW && !flowOk) { sw.style.setProperty('--sx', lv.right - h.left - 22 + 'px'); sw.style.setProperty('--sy', lv.bottom - h.top + 4 + 'px'); }
    else { sw.style.setProperty('--sx', lv.right - h.left + (portraitW ? 8 : -7) + 'px'); sw.style.setProperty('--sy', lv.top - h.top + (lv.height - 26) / 2 + 'px'); }
    if (!sw._in && settled) { sw._in = true; requestAnimationFrame(() => sw.classList.add('hw-in')); }
    const b = sw.getBoundingClientRect(); menu.style.left = Math.max(8, Math.min(wr0.width - 268, b.left - wr0.left)) + 'px'; menu.style.top = (b.bottom - wr0.top + 6) + 'px';
  }
  new MutationObserver(swPlace).observe(win, { attributes: true, attributeFilter: ['class'] });
  { const ro = new ResizeObserver(() => swPlace()); ro.observe(win); ro.observe(sw.parentElement); ro.observe(livePill); addEventListener('resize', swPlace); }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function paintMenu() {
    const row = (slug, t, sub, on, n) => '<button type="button" role="menuitemradio" aria-checked="' + on + '" data-s="' + esc(slug) + '"' + (on ? ' class="on"' : '') + '><span class="xm-r"><b>' + esc(t) + '</b>' + (n != null ? '<i class="xm-cnt">' + GIFT + nf(n) + ' using today</i>' : '') + '</span><small>' + esc(sub) + '</small></button>';
    menu.innerHTML = '<div class="xm-h">Xmas terminals</div>'
      // MOST USED FIRST, THE TOP FOUR, THE REST BEHIND A CLICK (operator, 17.11.): ordered by users today, then in all
      + (() => { const L = THEMES.slice().sort((a, b) => (b.users_today || 0) - (a.users_today || 0) || (b.users_total || 0) - (a.users_total || 0)), top = showAll ? L : L.slice(0, 4);
        if (cur && !top.includes(cur)) top.push(cur);
        return top.map(t => row(t.slug, t.builder, t.title + (t.users_today == null && t.preview ? ' · preview' : ''), cur?.slug === t.slug, t.users_today != null ? t.users_today : null)).join('')
          + (L.length > 4 ? '<button type="button" class="xm-more" data-more="1"><b>' + (showAll ? 'Show the top 4' : 'Show all ' + L.length + ' Xmas terminals') + '</b></button>' : ''); })()
      + row('', 'Standard terminal', 'the terminal as always', !cur)
      + '<a class="xm-make" href="' + SITE_URL + '/xmas" target="_blank" rel="noopener">Build your own →</a>' + (note ? '<p class="xm-note">' + esc(note) + '</p>' : '');
  }
  let showAll = false;
  menu.addEventListener('click', e => { if (e.target.closest('button[data-more]')) { e.stopPropagation(); showAll = !showAll; paintMenu(); return; } const b = e.target.closest('button[data-s]'); if (!b) return; e.stopPropagation(); menu.hidden = true; set(b.dataset.s || null, true); });
  sw.addEventListener('click', e => { e.stopPropagation(); paintMenu(); menu.hidden = !menu.hidden; swPlace(); });
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== sw) menu.hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.hidden = true; });

  function set(slug, byHand) {
    for (const k of ['back', 'front']) { if (F[k]) { F[k].remove(); F[k] = null; } }
    cur = THEMES.find(t => t.slug === slug) || null;
    win.classList.toggle('xm-on', !!cur);
    sw.setAttribute('aria-pressed', cur ? 'true' : 'false');
    sw.querySelector('.hw-oo').textContent = cur ? cur.builder.slice(0, 14) : 'off';    sw.title = cur ? cur.title + ' by ' + cur.builder + ' — click for the other Xmas terminals or the standard' : 'The standard terminal — click for the Xmas terminals';
    sw.setAttribute('aria-label', sw.title); sw.querySelector('.hw-t').dataset.t = cur ? cur.title : 'Xmas terminals';
    if (byHand) { try { localStorage.setItem('bt-xmas', cur ? cur.slug : '0'); } catch {} }
    if (cur) {
      lastLay = '';
      if (cur.layers.back) { F.back = mkFrame('back'); F.back.src = cur.base + 'back.html'; win.insertBefore(F.back, win.querySelector('.vign')); }
      if (cur.layers.front) { F.front = mkFrame('front'); F.front.src = cur.base + 'front.html'; win.insertBefore(F.front, win.querySelector('.vign')); }
      countUse(cur);
    }
    swPlace();
  }
  // HOW MANY USE WHICH TERMINAL: once a day per browser and theme, a count, never who (the live ones only)
  function countUse(t) {
    if (!t.live || dev) return;
    const day = new Date().toISOString().slice(0, 10), k = day + ':' + t.slug;
    let done = ''; try { done = localStorage.getItem('bt-xmas-used') || ''; } catch {}
    if (done === k) return;
    try { localStorage.setItem('bt-xmas-used', k); } catch {}
    fetch(XM_HOST + '/use', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: t.slug }), keepalive: true }).catch(() => {});
  }
  window.__btXm = { emit, get on() { return !!cur; }, get theme() { return cur && { ...cur }; }, set: s => set(s, false), layout: () => sendLayout(true), themes: () => THEMES.map(t => ({ ...t })) };

  (async () => {
    if (dev) {
      THEMES = [{ slug: 'dev', title: 'Your theme (dev)', builder: 'DEV', base: dev, layers: { back: true, front: true }, preview: true }];
      set('dev', false);
      // saved in the editor = shown: the dev server counts every change in the folder, the frames load again
      let seen = null;
      setInterval(async () => { if (document.hidden) return; try { const v = (await (await fetch('/__theme/__version', { cache: 'no-store' })).text()).trim();
        if (seen !== null && v !== seen && cur) set('dev', false); seen = v; } catch {} }, 800);
      return;
    }
    try {
      const j = await (await fetch(XM_HOST + '/themes', { cache: 'no-store' })).json();
      THEMES = (j.live || []).map(t => ({ ...t, live: true }));
      if (slugOk(want) && !THEMES.some(t => t.slug === want)) {
        const p = await (await fetch(XM_HOST + '/theme/' + want, { cache: 'no-store' })).json();
        if (p.theme && p.theme.base) THEMES.unshift({ ...p.theme, preview: true, users_today: null });
      }
    } catch { THEMES = []; }
    if (!THEMES.length) { sw.remove(); menu.remove(); return; }
    let pick = null;
    if (slugOk(want)) pick = want;
    else if (stored === '0') pick = null;
    else if (stored && THEMES.some(t => t.slug === stored)) pick = stored;
    else if (sandbox || (!calmDevice && !REDUCED)) pick = THEMES[Math.floor(Date.now() / 864e5) % THEMES.length].slug; // a new visitor: the day's turn (the sandbox page: always one, it is there to be seen)
    set(pick, false);
  })();
})();
// ALWAYS THE NEWEST VERSION (6.11.): a phone restores a page from memory or wakes an old tab; then the page asks which
// terminal is current and reloads when it is newer (never during a run)
(() => {
  const mine = new URL(import.meta.url).searchParams.get('v'); if (!mine) return;
  let busy = false, last = Date.now();
  const check = async () => { if (busy || window.__btBr?.running?.()) return; busy = true;
    try { const h = await (await fetch(location.pathname + '?fresh=' + Date.now(), { cache: 'no-store' })).text(), m = h.match(/terminal\/terminal\.js\?v=([0-9a-z]+)/);
      if (m && m[1] !== mine) location.reload(); } catch {} busy = false; };
  addEventListener('pageshow', e => { if (e.persisted) check(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 60000) { last = Date.now(); check(); } else if (document.visibilityState === 'hidden') last = Date.now(); });
})();
