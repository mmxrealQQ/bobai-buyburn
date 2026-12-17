// WHO CLICKED BUY (2026-12-12, operator: "mach die kauf-klicks ehrlich"). Thirty days of buy:<source> read 37 to 52
// clicks from EVERY page alike, the archive as many as the token page, and the step behind it (buygo) the same: that is
// a crawler with a browser's User-Agent following every link, not people. The User-Agent is what a caller says it is;
// what it cannot cheaply say is that a person pressed something. A browser marks a navigation a person started (a
// click, a tap, Enter, the address bar) with Sec-Fetch-User: ?1 and Sec-Fetch-Mode: navigate — headers a page's script
// cannot set, and which a fetcher that only wears a browser's name does not send. So:
//   buy / buygo          a browser AND a navigation a person started          = a click
//   buyauto / buygoauto  a browser's name without that mark                   = a crawler in disguise, or a browser
//                        older than the header (Safari before 16.4, 2023) — counted apart, never as a click
//   buybot               everything that does not even claim to be a browser (as before)
// The names buy:/buygo: keep their place in /stats/detail, their meaning is strict from 2026-12-12 on; the days before
// carry the disguised crawlers inside them.
export function personStarted(headers) {
  const h = (n) => String((headers && typeof headers.get === 'function' ? headers.get(n) : headers?.[n]) || '').trim().toLowerCase();
  // or the Brain page's popup (2026-12-13): a person's click opens /buy in a same-origin frame - the browser sets
  // Sec-Fetch-Dest: iframe and Sec-Fetch-Site: same-origin itself (no script can), and no crawler opens our windows
  // A HEADLESS BROWSER IS NO PERSON (2026-12-14): our own checkers drive a headless Chrome that really clicks the buy
  // links, with the person's mark on every click - 13.12. read 382 "people", the terminal alone 137, on a day of five
  // real buys. No person browses with HeadlessChrome, and our own callers say brainonbnb-; both stay buyauto:
  if (/HeadlessChrome|brainonbnb-/i.test(h('user-agent'))) return false;
  return h('sec-fetch-mode') === 'navigate' && (h('sec-fetch-user') === '?1' || (h('sec-fetch-dest') === 'iframe' && h('sec-fetch-site') === 'same-origin'));
}
// THE SECOND WAY ON (2026-12-14): the step on to Binance Wallet is its own name, buygobn / buygobnauto, so the two
// doors can be compared. Why it exists: 0xb300000b…7028d is "Binance: DEX Router" on BscScan, and it carried 44% of the
// foreign buys measured in November and four of the day's buys on 14.12. - our buyers buy in Binance Wallet
// A HAND ON THE BUY PAGE (2026-12-17, operator: "ja mach beide" after the reading of 14.-17.12.): 16.12. read 45 buy
// clicks and 21 steps on to PancakeSwap, spread evenly over archive, library, pass and services, on a day the chain saw
// $1 bought. The person's mark above is a header, and a scraper that replays a browser's whole header set sends it too.
// What it does not do is run the buy page and move a hand on it. So the page's own script (handScript) waits for the
// first input the browser itself vouches for (isTrusted) on a visible page, reports it once (POST /buy?hand=1 =
// buyhand:<source>) and only then marks the links on with h=1:
//   buy            a navigation with the person's mark, as before: who opened the buy page (may still be a machine)
//   buyhand        the page ran and a hand moved on it                                  = a person on the buy page
//   buygo/buygobn  the step on WITH that mark; without it buygoauto/buygobnauto         = a person going on to buy
// Left open, and said so: an automated browser that moves a real pointer still reads as a hand.
export function buyCounter({ browser, go, person, via, hand }) {
  const on = via === 'binance' ? 'buygobn' : 'buygo';
  if (!browser) return go ? on + 'auto' : 'buybot';   // a non-browser on the second step followed the page's link by machine
  if (go) return on + (person && hand ? '' : 'auto');
  return 'buy' + (person ? '' : 'auto');
}
// the buy page's beacon: sent by the page's script in a browser (Sec-Fetch-Site is the browser's word, no script sets it)
export function handBeacon(headers) {
  const h = (n) => String((headers && typeof headers.get === 'function' ? headers.get(n) : headers?.[n]) || '').trim().toLowerCase();
  if (/headlesschrome|brainonbnb-/.test(h('user-agent'))) return false;
  return h('sec-fetch-site') === 'same-origin';
}
// the script itself, for the buy page (it uses the page's own T = tiers and $ = getElementById); source is one of the
// worker's fixed source names
export function handScript(source) {
  return '(function(){var d=0,S=' + JSON.stringify(String(source || 'direct')) + ';'
    + 'function m(a){if(a){var u=a.getAttribute("href")||"";if(u.indexOf("h=1")<0)a.setAttribute("href",u+(u.indexOf("?")<0?"?":"&")+"h=1")}}'
    + 'function hand(e){if(d||!e||!e.isTrusted||document.visibilityState!=="visible")return;d=1;'
    + 'for(var i=0;i<T.length;i++)T[i].go+="&h=1";m($("go"));m($("bn"));'
    + 'try{navigator.sendBeacon("/buy?hand=1&from="+encodeURIComponent(S))}catch(_){}}'
    + '["pointermove","pointerdown","touchstart","keydown","wheel"].forEach(function(n){addEventListener(n,hand,{capture:true,passive:true})})})();';
}
