// THE 10.10. WINDOW FIXES, on a real page: window 02 shows the buyback charge as a bar; the FAQ search says so when
// nothing matches and opens a single match; Tab never leaves an open window; a sticky table header is not see-through.
// Screenshots w02-<w>.jpg and w07-<w>.jpg next to this file.  usage: node windows1010.mjs [url]   exit 1 on any FAIL
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const base = (process.argv[2] || 'https://golive.bobai-dashboard.pages.dev/').replace(/\/?$/, '/');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = 9400 + Math.floor(Math.random() * 400), prof = (process.env.TEMP || process.env.TMPDIR || '/tmp') + '/bobai-prof-' + port;
{ const fs = process.getBuiltinModule('node:fs'), d = process.env.TEMP || process.env.TMPDIR || '/tmp'; try { for (const n of fs.readdirSync(d)) if (n.startsWith('bobai-prof-') && Date.now() - fs.statSync(d + '/' + n).mtimeMs > 36e5) fs.rmSync(d + '/' + n, { recursive: true, force: true }); } catch {} } process.on('exit', () => { try { process.getBuiltinModule('node:fs').rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch {} }); // 2026-11-18: the profile goes with the script (16 GB of them had piled up in qa/)
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
let tab; for (let i = 0; i < 40 && !tab; i++) { await sleep(500); try { tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}, errs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; return; }
  if (d.method === 'Runtime.exceptionThrown') errs.push((d.params.exceptionDetails?.exception?.description || d.params.exceptionDetails?.text || '').split('\n')[0]); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (f) => { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 }); fs.writeFileSync(import.meta.dirname + '/' + f, Buffer.from(s.result.data, 'base64')); }; /* next to this file, as said above (3.12.: they landed in the project root) */
let fails = 0; const ok = (c, name, info = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name} ${info}`); };
await send('Runtime.enable'); await send('Page.enable');
for (const [w, h, mob] of [[1440, 900, false], [390, 844, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: mob });
  await send('Page.navigate', { url: base + '?r=' + Date.now() }); await sleep(14000);
  await ev(`document.querySelector('[data-open="w02"]').click()`); await sleep(2500);
  const bar = await ev(`(() => { const t = [...document.querySelectorAll('#w02 .bw-hero .ht')].map(e => e.textContent).find(x => /NEXT BUYBACK ·/.test(x)); const i = document.querySelector('#w02 .bw-hero .hd:last-child .sup i'); return t ? t + ' | width ' + (i ? i.style.width : '-') : null; })()`);
  ok(!!bar, `w02 charging bar @${w}`, bar || '');
  const zero = await ev(`[...document.querySelectorAll('#w02 .hf span')].some(s => /BNB TO SPLIT/.test(s.textContent)) && /0\\.0000/.test(document.querySelector('#w02 .bw-hero').textContent)`);
  ok(!zero, `w02 no 0.0000 BNB tile @${w}`);
  const inert = await ev(`document.querySelector('.bp-grid').inert && document.querySelector('.bp-h').inert && (!document.querySelector('.bp-buyline') || document.querySelector('.bp-buyline').inert)`); /* 3.12.: the buy line too */
  ok(inert, `page behind the window is inert @${w}`);
  // Tab 40 times: focus must stay inside the open window
  let out = 0; for (let k = 0; k < 40; k++) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    if (await ev(`!!document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('#w02')`)) out++; }
  ok(out === 0, `Tab stays inside the window @${w}`, out ? `${out} of 40 left it` : '');
  await shot(`w02-${w}.jpg`);
  await ev(`document.querySelector('#w02 .bw-x').click()`); await sleep(800);
  ok(await ev(`!document.querySelector('.bp-grid').inert`), `page usable again after close @${w}`);
  // the FAQ search
  await ev(`document.querySelector('[data-open="w07"]').click()`); await sleep(2000);
  const typeIn = async (q) => { await ev(`(() => { const i = document.querySelector('#w07 .faq-search input'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input')); })()`); await sleep(300); };
  await typeIn('zzqx'); const none = await ev(`(() => { const n = document.querySelector('#w07 .faq-n'); return n && /No answer/.test(n.textContent) ? n.textContent : null; /* 3.12.: the search since 19.10. (cards.js search07) */ })()`);
  ok(!!none, `FAQ search says "no answer" @${w}`, none || '');
  await typeIn('nft'); const one = await ev(`(() => { const v = [...document.querySelectorAll('#w07 details')].filter(d => !d.hidden); return v.length + ' shown, open: ' + v.filter(d => d.open).length; })()`);
  ok(/^1 shown, open: 1/.test(one) || !/^1 shown/.test(one), `a single match opens @${w}`, one);
  await shot(`w07-${w}.jpg`);
  await ev(`document.querySelector('#w07 .bw-x').click()`); await sleep(600);
  // the sticky table header: opaque
  const th = await ev(`(() => { const t = document.querySelector('#w03 table thead th') || document.querySelector('table thead th'); return t ? getComputedStyle(t).backgroundColor + ' ' + getComputedStyle(t).backgroundImage.slice(0, 40) : null; })()`);
  ok(th && !/rgba\([^)]*,\s*0\.03\)\s*none/.test(th), `table header not see-through @${w}`, th || '');
}
if (errs.length) { fails++; console.log('FAIL  page errors: ' + [...new Set(errs)].join(' / ')); }
console.log(`${fails ? 'FAIL' : 'PASS'}  window fixes, ${fails} failed`);
ws.close(); ch.kill(); await sleep(800); try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
process.exit(fails ? 1 : 0);
