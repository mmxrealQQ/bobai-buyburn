// BRAIN POP, A CALM HINT (7.11., operator: "show them a calm hint"). A device set to reduce motion that opens the game
// (/?pop=play, the Apps menu, a shared link) is first told plainly what the game is — "Brain Pop is a fast game", "Play
// anyway" / "No thanks, the standard terminal" — and after "Play anyway" the game window opens. Both ways:
//   1  reduced motion, first visit: the calm hint, then the game
//   2  reduced motion, chose the standard terminal before: the calm hint too, then the game
//   3  no reduced motion, came to play (3.12.): "Brain Pop is a fast game" with "▶ PLAY", the health warning, no passed date
//   4  the "▶ PLAY" tab at the top of the start window starts the round (3.12.)
// usage: node brainpop-calm.mjs [base=https://golive.bobai-dashboard.pages.dev]
import path from 'node:path'; import { spawn } from 'node:child_process';
const BASE = (process.argv[2] || 'https://golive.bobai-dashboard.pages.dev').replace(/\/$/, '');
const sleep = ms => new Promise(r => setTimeout(r, ms)), port = 9400 + Math.floor(Math.random() * 400);
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + path.join(import.meta.dirname, 'prof-' + port), 'about:blank'], { stdio: 'ignore' });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const ev = async s => (await send('Runtime.evaluate', { expression: s, returnByValue: true, awaitPromise: true })).result?.result?.value;
let pass = 0, fail = 0; const say = (ok, what, more = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + what + (more ? ' — ' + more : '')); ok ? pass++ : fail++; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
for (const [rule, reduce, stored] of [[1, true, null], [2, true, '0'], [3, false, null]]) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
  await send('Page.navigate', { url: BASE + '/robots.txt' }); await sleep(800);
  await ev(`localStorage.clear(); ${stored ? `localStorage.setItem('bt-br','${stored}');` : ''} localStorage.setItem('bt-pop-pid','f00d' + [...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(16).padStart(2,'0')).join('')); localStorage.setItem('bt-pop-named','1'); 1`);
  await send('Page.navigate', { url: BASE + '/?pop=play&t=' + Date.now() });
  let ask = false; for (let t = 0; t < 40 && !(ask = await ev(`!!document.querySelector('#bt .br-ask-yes')`)); t++) await sleep(500);
  const h = ask ? await ev(`document.getElementById('br-ask-h').textContent`) : '', yes = ask ? await ev(`document.querySelector('#bt .br-ask-yes').textContent`) : '';
  if (reduce) {
    if (ask) await ev(`document.querySelector('#bt .br-ask-yes').click(); 1`);
    let game = false; for (let t = 0; t < 30 && !(game = await ev(`!!document.querySelector('#bt .br-pp-go')`)); t++) await sleep(500);
    say(h === 'Brain Pop is a fast game' && yes === 'Play anyway' && game, `rule ${rule}: reduced motion${stored ? ', chose the standard terminal before' : ''}: the calm hint first, the game after "Play anyway"`, JSON.stringify({ h, yes, game }));
  } else {
    // 3 (3.12., "came to play"): no reduced motion, came for the game: the game's own notice with PLAY, the health warning
    // word for word, no passed date; PLAY opens the game. FAIL before 3.12. ("Brainrot mode is available", "Stay in
    // brainrot", "Until 1 December …")
    const txt = ask ? await ev(`document.querySelector('#bt .br-ask-c').textContent`) : '';
    if (ask) await ev(`document.querySelector('#bt .br-ask-yes').click(); 1`);
    let game = false; for (let t = 0; t < 30 && !(game = await ev(`!!document.querySelector('#bt .br-pp-go')`)); t++) await sleep(500);
    say(h === 'Brain Pop is a fast game' && yes === '▶ PLAY' && /photosensitive epilepsy, please switch to the standard terminal/.test(txt) && !/Until|reduced motion/.test(txt) && game, 'rule 3: without reduced motion, came to play: the game’s notice with PLAY, the health warning, no passed date; then the game', JSON.stringify({ h, yes, game, txt: txt.slice(0, 120) }));
    // 4 (3.12.): the "▶ PLAY" tab at the top starts the round, as the PLAY button below (it did nothing on its own page)
    if (game) { await ev(`document.querySelector('#bt .br-pp-tab[data-tab="play"]').click(); 1`); }
    let run = false; for (let t = 0; t < 20 && !(run = !!(await ev(`!!(window.__btBr && window.__btBr.pop().run)`))); t++) await sleep(300);
    say(game && run, 'rule 4: the PLAY tab at the top starts the round', JSON.stringify({ run }));
  }
}
console.log(`brainpop-calm: ${pass} PASS, ${fail} FAIL`); ch.kill(); process.exit(fail ? 1 : 0);
