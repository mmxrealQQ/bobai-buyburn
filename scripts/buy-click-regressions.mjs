// A BUY CLICK IS A PERSON'S (operator 12.12.2026: "mach die kauf-klicks ehrlich"): 30 days of buy:<source> read 37-52
// "clicks" from every page alike — crawlers wearing a browser's User-Agent. Pins that only a navigation a person started
// (Sec-Fetch-User: ?1, Sec-Fetch-Mode: navigate) counts as buy:/buygo:, and that the page worker uses that rule.
// FAIL on the code before 12.12. (no shared/buy-click.js; the worker counted every browser User-Agent as a click).
//   node scripts/buy-click-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const ROOT = path.resolve(import.meta.dirname, '..');
const m = await import('../shared/buy-click.js').catch(() => null);
c(!!m, 'shared/buy-click.js is there');
if (m) {
  const { buyCounter, personStarted } = m;
  const click = { 'sec-fetch-user': '?1', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' };
  c(personStarted(click) && personStarted(new Headers(click)), 'a click in a browser carries the person\'s mark (plain object and Headers)');
  c(!personStarted({}) && !personStarted(new Headers({ 'user-agent': 'Mozilla/5.0 Chrome/131' })), 'a fetcher that only wears a browser\'s name carries none');
  c(!personStarted({ 'sec-fetch-mode': 'navigate' }), 'a navigation no person started (a script\'s redirect, a headless goto) is no click');
  c(!personStarted({ 'sec-fetch-user': '?1', 'sec-fetch-mode': 'cors' }), 'a script\'s fetch is no click, whatever it claims');
  // the Brain page's popup (13.12.): a person's click opens /buy in a same-origin frame, without Sec-Fetch-User
  c(personStarted({ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' }), 'the Brain page\'s popup (a same-origin frame) is a click');
  c(!personStarted({ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' }), '… a frame on another site is not');
  // 14.12.: our own checkers (headless Chrome, real clicks) read as 382 people on 13.12.
  c(!personStarted({ ...click, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36' }), 'a headless Chrome that clicks is no person');
  c(!personStarted({ ...click, 'user-agent': 'Mozilla/5.0 Chrome/131 brainonbnb-check' }) && !personStarted(new Headers({ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin', 'user-agent': 'HeadlessChrome/131' })), '… nor one of our own callers, nor a headless popup');
  c(personStarted({ ...click, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }), '… a person\'s Chrome with the same click still is');
  c(buyCounter({ browser: true, go: false, person: true }) === 'buy' && buyCounter({ browser: true, go: true, person: true }) === 'buygo', 'a person\'s click is buy, the step on to PancakeSwap buygo');
  c(buyCounter({ browser: true, go: false, person: false }) === 'buyauto' && buyCounter({ browser: true, go: true, person: false }) === 'buygoauto', 'a browser\'s name without the mark is counted apart, on both steps');
  c(buyCounter({ browser: false, go: false, person: false }) === 'buybot' && buyCounter({ browser: false, go: true, person: true }) === 'buygoauto', 'what does not claim to be a browser is never a click, even with the headers copied');
}
const w = fs.readFileSync(path.join(ROOT, 'dashboard', '_worker.js'), 'utf8');
c(w.includes("count(null, `${buyCounter({ browser, go: go || bn, person: personStarted(request.headers), via: bn ? 'binance' : '' })}:${source}`)"), 'the page worker counts /buy by that rule');
c(m && m.buyCounter({ browser: true, go: true, person: true, via: 'binance' }) === 'buygobn' && m.buyCounter({ browser: true, go: true, person: false, via: 'binance' }) === 'buygobnauto' && m.buyCounter({ browser: false, go: true, person: false, via: 'binance' }) === 'buygobnauto' && m.buyCounter({ browser: true, go: false, person: true, via: 'binance' }) === 'buy', 'the step on to Binance Wallet is counted under its own name, a person apart from a machine');
c(/if \(bn\) return new Response\(null, \{ status: 302, headers: \{ Location: BINANCE_TARGET/.test(w) && /BINANCE_TARGET = 'https:\/\/web3\.binance\.com\/en\/token\/bsc\/0x245c386dcfed896f5c346107596141e5edcbffff'/.test(w), '… and leads to the token\'s own page in Binance Wallet');
c(!/go \? `buygo:\$\{source\}` : `\$\{browser \? 'buy' : 'buybot'\}/.test(w), 'and no longer by the User-Agent alone');
process.exitCode = bad ? 1 : 0;
