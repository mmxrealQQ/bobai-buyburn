// The notice before Brain Pop on a device asking for reduced motion (2026-11-16, Liste A; 3.12.: opened with ?pop=play,
// the only way it shows since 1.12.): the notice recommends switching, so
// the keyboard focus must be on "Switch to the standard terminal", never on "Stay in brainrot". And without reduced
// motion it stays as the operator set it on 5.11. (focus on "Stay"). Fresh profile each run, so the notice shows.
//   node temp/newpage/qa/brfocus1116.mjs [base]      (default https://brainonbnb.com)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const base = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
async function look(reduce) {
  const port = 9400 + Math.floor(Math.random() * 300);
  const prof = `D:/ai/fourmeme/temp/newpage/qa/prof-brf-${port}`;
  const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  let ws;
  for (let i = 0; i < 40; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find((x) => x.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(250); }
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } });
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
  await send('Page.navigate', { url: base + '/?pop=play&r=' + Date.now() }); /* 3.12.: since 1.12. the notice shows only to who comes for the game */
  // wait for the notice, at most 30 s
  let got = null;
  for (let i = 0; i < 60 && !got; i++) {
    await sleep(500);
    const r = await send('Runtime.evaluate', { expression: `(() => { const nb = document.querySelector('.br-ask'); if (!nb) return null; const a = document.activeElement; return JSON.stringify({ notice: true, focus: a ? a.className : null, says: nb.textContent || '' }); })()`, returnByValue: true });
    if (r?.result?.value) { await sleep(400); const r2 = await send('Runtime.evaluate', { expression: `(() => { const a = document.activeElement; return JSON.stringify({ notice: !!document.querySelector('.br-ask'), focus: a ? a.className : null, says: (document.querySelector('.br-ask') || {}).textContent || '' }); })()`, returnByValue: true }); got = JSON.parse(r2.result.value); }
  }
  ws.close(); ch.kill(); await sleep(500); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  return got;
}
const calm = await look(true), normal = await look(false);
const say = (ok, what, x) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${x ? ' — ' + x : ''}`); if (!ok) bad++; };
say(calm && calm.notice, 'reduced motion: the notice shows before the game', JSON.stringify(calm));
say(calm && /br-ask-no/.test(calm.focus || ''), 'reduced motion: the focus is on "No thanks, the standard terminal"', calm && calm.focus);
say(calm && /Your device asks for reduced motion/.test(calm.says) && /photosensitive epilepsy/.test(calm.says), 'reduced motion: the notice names the reduced motion and the health warning');
say(normal && /br-ask-yes/.test(normal.focus || ''), 'no reduced motion: the focus is on "▶ PLAY" (5.11.; 3.12. the game’s notice)', normal && normal.focus);
console.log(bad ? `\n${bad} FAIL` : '\nall PASS');
process.exitCode = bad ? 1 : 0;
