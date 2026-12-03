// BRAIN POP PLAYABLE ON THE PHONE, IN THE WINDOW (operator 3.12.2026: "auf dem mobile usw. muss das brain pop auch noch
// spielbar sein"). The Ecosystem link opens /brain/pop?pop=play in the page window (#wpage); there a person must be able
// to start a round and play it with the finger. A real round with touch taps (pid f00d...: counted, never on the board):
//   1  the window opens, the game's panel shows; PLAY is in sight and on top without scrolling the window
//   2  PLAY starts the round; the field fills the game frame and lies inside the visible screen
//   3  aimed touch taps pop creatures (pops grow), no page scroll/zoom moves the field while playing
//   4  the round ends with a result from the server
//   5  no console error inside the frame
//   7  a power's card (.br-wban) never overlaps the score bar (.br-hud) or the effects (.br-act); no score bar part wraps
//   6  during the round the page behind rests (body.bp-rest) and the game takes >= 35 taps in its minute (the plain page ~56); after it, not
//      (FAIL on the code before 3.12.: 2-11 frames a second and 20-23 taps, the page behind drew on under a blur)
// usage: node temp/newpage/qa/pop-mobile.mjs [base=https://golive.bobai-dashboard.pages.dev]  SIZES=390x844m,344x882m  SHOTS=<dir>
import path from 'node:path'; import fs from 'node:fs'; import { spawn } from 'node:child_process';
const BASE = (process.argv[2] || 'https://golive.bobai-dashboard.pages.dev').replace(/\/$/, '');
const SIZES = (process.env.SIZES || '390x844m').split(',');
const SHOTS = process.env.SHOTS || '';
const SECS = +(process.env.SECS || 64);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9400 + Math.floor(Math.random() * 400), prof = path.join(import.meta.dirname, 'prof-' + port);
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; let logs = [];
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200));
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') logs.push('ERR ' + d.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 200)); };
const ev = async src => { const r = await send('Runtime.evaluate', { expression: src, returnByValue: true, awaitPromise: true }); return r.result?.result?.value; };
await send('Page.enable'); await send('Runtime.enable');
let pass = 0, fail = 0;
const say = (ok, what, more = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + what + (more ? ' — ' + more : '')); ok ? pass++ : fail++; };
const waitFor = async (src, ms = 20000) => { for (let t = 0; t < ms; t += 300) { if (await ev(src)) return true; await sleep(300); } return false; };
const shot = async n => { if (!SHOTS) return; const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); fs.writeFileSync(path.join(SHOTS, n + '.jpg'), Buffer.from(r.result.data, 'base64')); };
const tap = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const FW = `document.querySelector('#wpage .pg-f')?.contentWindow`, FD = `${FW}?.document`;
// the frame's rect on the page + a point inside the frame -> page point
const pt = async (sel) => JSON.parse(await ev(`(()=>{const f=document.querySelector('#wpage .pg-f'),fr=f.getBoundingClientRect(),d=f.contentDocument,e=d.querySelector(${JSON.stringify(sel)});if(!e)return 'null';const r=e.getBoundingClientRect();if(!r.width)return 'null';const x=fr.left+r.left+r.width/2,y=fr.top+r.top+r.height/2;const h=d.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return JSON.stringify({x,y,top:!!h&&(h===e||e.contains(h)),inView:fr.top+r.top>=0&&fr.top+r.bottom<=innerHeight&&r.top>=0&&r.bottom<=f.clientHeight})})()`));

for (const sz of SIZES) {
  const [w, h] = sz.replace('m', '').split('x').map(Number);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url: BASE + '/robots.txt' }); await sleep(1200);
  await ev(`localStorage.removeItem('bt-br'); localStorage.setItem('bt-pop-pid','f00d' + [...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(16).padStart(2,'0')).join('')); localStorage.setItem('bt-br-tut','1'); localStorage.setItem('bt-pop-named','1'); 1`);
  logs = [];
  await send('Page.navigate', { url: BASE + '/?qa=' + Date.now() }); await sleep(1500);
  await waitFor(`document.readyState === 'complete' && document.querySelectorAll('a.ec-also').length > 0`); await sleep(1500);
  // as a person: the 04 ECOSYSTEM card first (the apps live in its window), then the Brain Pop line
  await ev(`document.querySelector('[data-open="w04"]').scrollIntoView({block:'center'})`); await sleep(500);
  const c4 = JSON.parse(await ev(`(()=>{const r=document.querySelector('[data-open="w04"]').getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+40})})()`)); /* its head: the icons in its middle open their own app */
  await tap(c4.x, c4.y); await waitFor(`!document.getElementById('w04').hidden`, 5000); await sleep(900);
  await ev(`(()=>{const a=[...document.querySelectorAll('a.ec-also')].find(a=>(a.getAttribute('href')||'').includes('brain/pop'));a.scrollIntoView({block:'center'});return 1})()`); await sleep(600);
  const al = JSON.parse(await ev(`(()=>{const a=[...document.querySelectorAll('a.ec-also')].find(a=>(a.getAttribute('href')||'').includes('brain/pop')),r=a.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()`));
  await tap(al.x, al.y);
  await waitFor(`!!(${FD}?.querySelector('.br-ask-yes, .br-pp-go'))`, 40000);
  for (let k = 0; k < 5 && await ev(`!!${FD}?.querySelector('.br-ask-yes')`); k++) { const p = await pt('.br-ask-yes'); if (p) await tap(p.x, p.y); await sleep(800); }
  const opened = await waitFor(`!!(${FD}?.querySelector('.br-pp-go'))`, 30000); await sleep(800);
  // a name, if the panel asks for one first
  if (await ev(`!!${FD}?.querySelector('.br-pp-nm') && !${FD}.querySelector('.br-pp-nm').hidden && !(${FD}.querySelector('.br-pp-nm input').value)`)) {
    await ev(`(()=>{const i=${FD}.querySelector('.br-pp-nm input');i.focus();return 1})()`); await send('Input.insertText', { text: 'qa_phone' });
    const r = await pt('.br-pp-rot'); if (r) await tap(r.x, r.y); await sleep(500);
  }
  await shot('popm-panel-' + sz);
  const go = await pt('.br-pp-go');
  say(opened && go && go.top && go.inView, `${sz} 1: the game's panel opens in the window, PLAY in sight and on top`, JSON.stringify(go));
  if (go) await tap(go.x, go.y);
  const live = await waitFor(`!!${FW}?.__btBr?.pop?.().live`, 15000);
  await waitFor(`!!${FW}?.__btBr?.aim?.()`, 8000);
  const field = JSON.parse(await ev(`(()=>{const f=document.querySelector('#wpage .pg-f'),fr=f.getBoundingClientRect(),d=f.contentDocument,a=d.querySelector('#bt .br-arena'),w=d.querySelector('#bt .bt-win');if(!a)return 'null';const r=a.getBoundingClientRect(),q=w.getBoundingClientRect();return JSON.stringify({frame:[Math.round(fr.left),Math.round(fr.top),Math.round(fr.width),Math.round(fr.height)],arena:[Math.round(fr.left+r.left),Math.round(fr.top+r.top),Math.round(r.width),Math.round(r.height)],win:[Math.round(q.width),Math.round(q.height)],onScreen:fr.top+r.top>=-1&&fr.top+r.bottom<=innerHeight+1&&fr.left+r.left>=-1&&fr.left+r.right<=innerWidth+1})})()`));
  await shot('popm-start-' + sz);
  say(live && field && field.onScreen && field.arena[2] >= field.frame[2] * 0.8 && field.arena[3] >= field.frame[3] * 0.5, `${sz} 2: PLAY starts the round, the field fills the window and lies on screen`, JSON.stringify(field));
  let taps = 0, moved = 0, snap = null, mid = false, fps = 0, rest = null; let bans = 0; const laps = [], broken = new Set(); const a0 = field ? field.arena[1] : 0, sy0 = await ev(`scrollY`);
  const tEnd = Date.now() + SECS * 1000;
  while (Date.now() < tEnd) {
    const st = JSON.parse(await ev(`(()=>{const f=document.querySelector('#wpage .pg-f'),fr=f.getBoundingClientRect(),W=f.contentWindow,a=W.__btBr.aim(),ar=f.contentDocument.querySelector('#bt .br-arena');const d=f.contentDocument,R=e=>e&&!e.hidden?e.getBoundingClientRect():null,ov=(p,q)=>!!p&&!!q&&p.width>0&&q.width>0&&p.left<q.right-1&&q.left<p.right-1&&p.top<q.bottom-1&&q.top<p.bottom-1,bn=d.querySelector('#bt .br-wban.on'),hu=d.querySelector('#bt .br-hud.on'),ac=d.querySelector('#bt .br-act'),bR=R(bn);const lap=bR&&bR.width?[ov(bR,R(hu))?'hud':'',ov(bR,R(ac))?'effects':''].filter(Boolean).join('+')||'none':null;const broke=hu?[...hu.children].filter(e=>e.getBoundingClientRect().height>parseFloat(getComputedStyle(e).fontSize)*1.7).map(e=>e.textContent):[];const wR=d.querySelector('#bt .bt-win').getBoundingClientRect(),cs=bn&&getComputedStyle(bn);const inWin=bR&&bR.width?(bR.top>=wR.top-2&&bR.bottom<=wR.bottom+2&&bR.left>=wR.left-2&&bR.right<=wR.right+2):null;const bdbg=bR&&bR.width?[Math.round(bR.top-wR.top),Math.round(bR.height),cs.opacity,bn.style.top]:null;return JSON.stringify({lap,broke,inWin,bdbg,isy:W.scrollY,fl:fr.left,ft:fr.top,aim:a,at:ar?fr.top+ar.getBoundingClientRect().top:null,pop:W.__btBr.pop()})})()`));
    if (st.pop.run) snap = st.pop;
    if (st.lap && process.env.DBG) console.log('card', JSON.stringify(st.bdbg), st.inWin); if (st.lap && !st.inWin) laps.push('outside the field'); if (st.lap) { if (!bans && SHOTS) { await sleep(300); await ev(`${FD}.querySelector('#bt .br-wban')?.getAnimations().forEach(a=>a.pause())`); await shot('popm-card-' + sz); await ev(`${FD}.querySelector('#bt .br-wban')?.getAnimations().forEach(a=>a.play())`); } bans++; if (st.lap !== 'none') laps.push(st.lap); } if (st.broke.length) broken.add(st.broke.join(' | '));
    if (st.at != null && Math.abs(st.at - a0) > 12) /* the round's own shake moves it a few px */ { moved++; if (process.env.DBG) console.log('moved', st.at, a0, 'inner scrollY', st.isy, 'frame top', st.ft); }
    if (st.aim) {
      const B = st.aim.box, ok = st.aim.alive.filter(c => !c[1] && c[2] > 40 && c[2] < 960 && c[3] > 40 && c[3] < 960), tgt = ok.find(c => c[5] === 'pop') || ok[0];
      if (tgt) { await tap(st.fl + B.left + tgt[2] / 1000 * B.width, st.ft + B.top + tgt[3] / 1000 * B.height); taps++; }
    }
    if (!mid && Date.now() > tEnd - SECS * 500) { mid = true; await shot('popm-mid-' + sz); rest = await ev(`document.body.classList.contains('bp-rest')`); fps = await ev(`new Promise(r=>{const W=${FW};let n=0;const t0=performance.now();const f=()=>{n++;if(performance.now()-t0<2500)W.requestAnimationFrame(f);else r(Math.round(n/2.5))};W.requestAnimationFrame(f)})`); }
    if (!st.pop.run && st.pop.last && taps > 5) break;
    await sleep(150);
  }
  const sy1 = await ev(`scrollY`);
  say(!!snap && snap.pops > 10 && moved === 0 && sy0 === sy1, `${sz} 3: touch taps pop the creatures, the field stays put`, JSON.stringify({ taps, pops: snap?.pops, misses: snap?.misses, moved, scroll: [sy0, sy1] }));
  const done = await waitFor(`!!${FW}?.__btBr?.pop?.().last && !${FW}.__btBr.pop().run`, 25000);
  const res = JSON.parse(await ev(`JSON.stringify(${FW}?.__btBr?.pop?.().last || null)`));
  await sleep(1200); await shot('popm-result-' + sz);
  say(done && res && res.score > 0, `${sz} 4: the round ends with the server's result`, JSON.stringify({ score: res?.score, ranked: res?.ranked }));
  // 6 (3.12.: ~11 frames a second in the window, the page behind kept drawing under a blur): the game gets the phone
  const after = await ev(`document.body.classList.contains('bp-rest')`);
  say(taps >= 35 && rest === true && after === false, /* the frame rate in the middle swings with the powers on screen (4-39 here), so it is shown; how often a finger gets through counts (before 3.12.: 20-23 taps in the minute, the plain page ~56) */ `${sz} 6: in the round the page behind rests, the game runs smooth; after it the page is back`, JSON.stringify({ taps, fps, rest, after }));
  // 7 (3.12., the phone shot: the power card lay on the score bar, and the bar broke '18 in a row' word by word)
  say(bans > 0 && laps.length === 0 && broken.size === 0, `${sz} 7: a power's card never lies on the score bar or the effects; no part of the score bar breaks inside`, JSON.stringify({ cardsSeen: bans, overlaps: laps.slice(0, 5), broken: [...broken].slice(0, 4) }));
  say(logs.length === 0, `${sz} 5: no console error`, logs.slice(0, 4).join(' | '));
}
console.log(pass + ' PASS, ' + fail + ' FAIL'); ch.kill(); await sleep(500); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(fail ? 1 : 0);
