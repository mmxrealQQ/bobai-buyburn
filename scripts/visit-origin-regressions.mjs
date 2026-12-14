// WHERE VISITORS COME FROM (operator 14.12.2026: "ja, bau die besucher-herkunft zählung"). Pins shared/visit-origin.js:
// a person arriving from outside is one visit with its origin's class and its landing page; a step inside the site, a
// fetcher wearing a browser's name, a headless browser, a prefetch, a 404 and a JSON answer are none; a search engine's
// crawler is counted as itself. FAIL before 14.12.: no such module, nothing counted.
//   node scripts/visit-origin-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const ROOT = path.resolve(import.meta.dirname, '..');
const m = await import('../shared/visit-origin.js').catch(() => null);
c(!!m, 'shared/visit-origin.js is there');
if (m) {
  const { visitNames, originOf, pageOf, botOf, ORIGINS } = m;
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const nav = (site, referer, ua = UA) => ({ 'user-agent': ua, 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-site': site, ...(referer ? { referer } : {}) });
  const V = (headers, o = {}) => visitNames({ headers, path: '/', status: 200, contentType: 'text/html; charset=utf-8', browser: true, ...o }).join(' ');

  const cases = [
    ['https://www.google.com/', 'search'], ['https://www.google.co.uk/search?q=bobai', 'search'], ['https://www.bing.com/', 'search'], ['https://duckduckgo.com/', 'search'], ['https://yandex.ru/', 'search'],
    ['https://t.co/abc', 'x'], ['https://x.com/BrainOnBNB', 'x'], ['https://t.me/bobai_official', 'telegram'], ['android-app://org.telegram.messenger/', 'telegram'], ['https://web.telegram.org/k/', 'telegram'],
    ['https://dexscreener.com/bsc/0x6ead', 'chart'], ['https://www.dextools.io/app', 'chart'], ['https://bscscan.com/token/0x', 'explorer'], ['https://www.8004scan.io/agents', 'explorer'],
    ['https://pancakeswap.finance/swap', 'dex'], ['https://www.coingecko.com/en/coins/x', 'listing'], ['https://dappbay.bnbchain.org/detail/x', 'listing'], ['https://www.bnbchain.org/en', 'binance'],
    ['https://chatgpt.com/', 'ai'], ['https://gemini.google.com/app', 'ai'], ['https://www.perplexity.ai/search', 'ai'], ['https://github.com/x/y', 'github'], ['https://four.meme/token/0x', 'launchpad'],
    ['https://www.reddit.com/r/x', 'social'], ['https://some-blog.example/post', 'other'], ['not a url', 'other'], ['', 'direct'],
    ['https://brainonbnb.com/registry', 'own'], ['https://agent.brainonbnb.com/board', 'own'], ['https://notgoogle.com.evil.example/', 'other'], ['https://evilt.co/', 'other'],
  ];
  const wrong = cases.filter(([r, want]) => originOf(r) !== want).map(([r, want]) => `${r || '(none)'} -> ${originOf(r)}, not ${want}`);
  c(!wrong.length, `every referrer falls in its class (${cases.length} cases)${wrong.length ? ': ' + wrong.join('; ') : ''}`);
  c(cases.every(([, want]) => want === 'own' || ORIGINS.includes(want)), 'the classes are a closed list');
  c(pageOf('/') === 'home' && pageOf('/agent/302257') === 'agent' && pageOf('/ar/registry') === 'registry' && pageOf('/ar/') === 'home' && pageOf('/board/171') === 'board' && pageOf('/scanner.html') === 'scanner' && pageOf('/%3Cscript%3E') === 'other', 'a page is named by the first part of its path, Arabic or not, and never by what a caller invents');

  c(V(nav('cross-site', 'https://www.google.com/')) === 'visit:search land:home', 'a person arriving from a search engine is one visit from search, landing on home');
  c(V(nav('none')) === 'visit:direct land:home', 'a typed address or a bookmark is a direct visit');
  c(V(nav('cross-site', 'https://t.me/bobai_official'), { path: '/ar/agent/302257' }) === 'visit:telegram land:agent', '… the landing page is named, also under /ar/');
  c(V(nav('same-origin', 'https://brainonbnb.com/')) === '', 'a click from one of our pages to another is no visit');
  c(V(nav('same-site', 'https://agent.brainonbnb.com/board')) === '', '… nor one from our own subdomain');
  c(V({ 'user-agent': UA, referer: 'https://www.google.com/' }) === '', 'a fetcher that only wears a browser\'s name (no Sec-Fetch headers) is no visit');
  c(V({ ...nav('cross-site', 'https://www.google.com/'), 'sec-fetch-dest': 'iframe' }) === '' && V({ ...nav('cross-site'), 'sec-fetch-mode': 'cors' }) === '', 'a frame or a script\'s fetch is no visit');
  c(V(nav('none', '', UA.replace('Chrome/', 'HeadlessChrome/'))) === '' && V(nav('none', '', UA + ' brainonbnb-check')) === '', 'a headless browser and our own callers are no person (13.12.: 382 "people" were our checkers)');
  c(V({ ...nav('none'), 'sec-purpose': 'prefetch;prerender' }) === '', 'a prefetch is no visit');
  c(V(nav('none'), { status: 404 }) === '' && V(nav('none'), { contentType: 'application/json' }) === '' && V(nav('none'), { browser: false }) === '', 'a 404, a JSON answer and a non-browser are no visit');

  c(botOf('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)') === 'google' && botOf('Mozilla/5.0 (compatible; bingbot/2.0)') === 'bing' && botOf('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)') === 'openai' && botOf(UA) === null, 'a search or answer engine\'s crawler is told by its name');
  const G = { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' };
  c(V(G, { path: '/agent/302257', browser: false }) === 'crawl:google:agent' && V(G, { path: '/registry', browser: false }) === 'crawl:google:page', 'its read of an agent chart is counted apart from its read of any other page');
  c(V(G, { path: '/agent/999999999', status: 404, browser: false }) === '', '… and a page that is not there is not counted');
  const all = [V(nav('cross-site', 'https://www.google.com/')), V(G, { path: '/agent/1', browser: false })].join(' ').split(' ');
  c(all.every((n) => /^[a-z0-9_:./-]{1,64}$/.test(n)), 'every name passes the counter\'s own filter unchanged (worker-agent cleanDetail)');
}
const w = fs.readFileSync(path.join(ROOT, 'dashboard', '_worker.js'), 'utf8');
c(/const res = await SITE\.fetch\([^\n]+\n\s+countVisit\(request, env, ctx, enPath, res\);/.test(w), 'the page worker counts every page it answers, English and Arabic, by that rule');
c(/function countVisit[\s\S]{0,700}catch \{ \/\* a counter never breaks a page \*\/ \}/.test(w), '… and a failing counter cannot break a page');
c(/visit:.*land:|visitors/.test(fs.readFileSync(path.join(ROOT, 'scripts', 'agent-status.mjs'), 'utf8')), 'agent-status prints the day\'s visitors by origin');
console.log(bad ? `${bad} FAIL` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
