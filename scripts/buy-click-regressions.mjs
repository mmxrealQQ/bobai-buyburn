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
  c(buyCounter({ browser: true, go: false, person: true }) === 'buy' && buyCounter({ browser: true, go: true, person: true, hand: true }) === 'buygo', 'a person\'s click is buy, the step on to PancakeSwap (a hand on the buy page before it) buygo');
  // 17.12.: 21 "people" went on to PancakeSwap on 16.12., the chain saw $1 bought. The step on counts only after a hand
  // moved on the buy page (the page's script marks the link with h=1); the person's mark alone is a copied header set
  c(buyCounter({ browser: true, go: true, person: true }) === 'buygoauto' && buyCounter({ browser: true, go: true, person: true, hand: false, via: 'binance' }) === 'buygobnauto', 'the step on WITHOUT a hand on the buy page is a machine following the link, on both doors');
  c(buyCounter({ browser: true, go: true, person: false, hand: true }) === 'buygoauto' && buyCounter({ browser: false, go: true, person: true, hand: true }) === 'buygoauto', '… and h=1 alone (a copied link) makes no person');
  c(buyCounter({ browser: true, go: false, person: true, hand: true }) === 'buy', 'the first step does not read the hand: the page has not run yet');
  const { handBeacon, handScript } = m;
  const beacon = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'no-cors', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' };
  c(typeof handBeacon === 'function' && handBeacon(beacon) && handBeacon(new Headers(beacon)), 'the buy page\'s own beacon (same-origin, a browser) is a hand on the page');
  c(typeof handBeacon === 'function' && !handBeacon({ ...beacon, 'sec-fetch-site': 'cross-site' }) && !handBeacon({ 'user-agent': beacon['user-agent'] }), '… a POST from elsewhere, or without the browser\'s own header, is not');
  c(typeof handBeacon === 'function' && !handBeacon({ ...beacon, 'user-agent': 'Mozilla/5.0 HeadlessChrome/131.0.0.0 Safari/537.36' }) && !handBeacon({ ...beacon, 'user-agent': 'brainonbnb-check' }), '… nor a headless Chrome or one of our own callers');
  const js = typeof handScript === 'function' ? handScript('terminal') : '';
  c(/isTrusted/.test(js) && /visibilityState/.test(js) && /sendBeacon\("\/buy\?hand=1&from="/.test(js) && /"terminal"/.test(js), 'the page\'s script reports a trusted input on a visible page, once, with the source');
  c(/pointerdown/.test(js) && /keydown/.test(js) && /touchstart/.test(js) && /h=1/.test(js), '… and marks the links on with h=1 before the click that follows them (mouse, touch, keyboard)');
  let parses = false; try { new Function('T', '$', 'document', 'navigator', 'addEventListener', js); parses = true; } catch { /* reported below */ }
  c(parses, '… and is valid script');
  c(buyCounter({ browser: true, go: false, person: false }) === 'buyauto' && buyCounter({ browser: true, go: true, person: false }) === 'buygoauto', 'a browser\'s name without the mark is counted apart, on both steps');
  c(buyCounter({ browser: false, go: false, person: false }) === 'buybot' && buyCounter({ browser: false, go: true, person: true }) === 'buygoauto', 'what does not claim to be a browser is never a click, even with the headers copied');
}
const w = fs.readFileSync(path.join(ROOT, 'dashboard', '_worker.js'), 'utf8');
c(w.includes("count(null, `${buyCounter({ browser, go: go || bn, person: personStarted(request.headers), hand: url.searchParams.get('h') === '1', via: bn ? 'binance' : '' })}:${source}`)"), 'the page worker counts /buy by that rule');
c(w.includes("if (hand && !isOwn && browser && handBeacon(request.headers)) count(null, `buyhand:${source}`);") && /handScript\(source\)/.test(w), '… counts the buy page\'s beacon as buyhand:<source> and puts the script on the page');
c(m && m.buyCounter({ browser: true, go: true, person: true, hand: true, via: 'binance' }) === 'buygobn' && m.buyCounter({ browser: true, go: true, person: false, via: 'binance' }) === 'buygobnauto' && m.buyCounter({ browser: false, go: true, person: false, via: 'binance' }) === 'buygobnauto' && m.buyCounter({ browser: true, go: false, person: true, via: 'binance' }) === 'buy', 'the step on to Binance Wallet is counted under its own name, a person apart from a machine');
c(/if \(bn\) return new Response\(null, \{ status: 302, headers: \{ Location: BINANCE_TARGET/.test(w) && /BINANCE_TARGET = 'https:\/\/web3\.binance\.com\/en\/token\/bsc\/0x245c386dcfed896f5c346107596141e5edcbffff'/.test(w), '… and leads to the token\'s own page in Binance Wallet');
c(!/go \? `buygo:\$\{source\}` : `\$\{browser \? 'buy' : 'buybot'\}/.test(w), 'and no longer by the User-Agent alone');
process.exitCode = bad ? 1 : 0;
