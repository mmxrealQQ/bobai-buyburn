// WHERE VISITORS COME FROM (2026-12-14, operator: "ja, bau die besucher-herkunft zählung").
//
// /stats/detail counted what agents call and who clicks Buy, and nothing about the step before: how many people open
// a page at all, and from where. On a day of $47 volume that is the missing number — whether search, Telegram, a
// chart site or nobody sends the people who then buy.
//
// What is counted, per day, as plain counters (no address, no IP, no cookie, no path beyond the page's name):
//   visit:<origin>   a person arriving from OUTSIDE the site: a browser's own navigation to a page (Sec-Fetch-Mode
//                    navigate, Sec-Fetch-Dest document — headers a script cannot set and a fetcher wearing a browser's
//                    name does not send) that did not start on this site (Sec-Fetch-Site is not same-origin).
//                    <origin> is the class of the Referer's host: search, x, telegram, chart, explorer, dex, listing,
//                    ai, github, launchpad, binance, social, other — or direct when the browser names none (typed,
//                    bookmark, an app that hides it; Telegram's and X's apps often do)
//   land:<page>      the page that visit opened (home, agent, board, scanner, …)
//   crawl:<bot>:<agent|page>   a search or answer engine's crawler reading a page; "agent" = an agent chart
//                    (/agent/<id>, open to search since 14.12.) — the only way we see from here whether they come
// A click from one of our pages to another is no visit (same-origin). A headless browser and our own callers are no
// person (shared/buy-click.js, the 13.12. lesson). Known undercount: Safari before 16.4 sends no Sec-Fetch headers.
const CLASSES = [
  ['search', /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yandex\.[a-z.]+|baidu\.com|search\.brave\.com|ecosia\.org|yahoo\.[a-z.]+|startpage\.com|qwant\.com|kagi\.com|naver\.com)$/],
  ['x', /(^|\.)(t\.co|x\.com|twitter\.com)$/],
  ['telegram', /(^|\.)(t\.me|telegram\.org|telegram\.me|org\.telegram\.messenger)$/],
  ['chart', /(^|\.)(dexscreener\.com|dextools\.io|geckoterminal\.com|birdeye\.so|ave\.ai|dexview\.com|gmgn\.ai|defined\.fi)$/],
  ['explorer', /(^|\.)(bscscan\.com|bsctrace\.com|8004scan\.io|etherscan\.io|opbnbscan\.com)$/],
  ['dex', /(^|\.)(pancakeswap\.finance|pancakeswap\.com|1inch\.io|openocean\.finance)$/],
  ['listing', /(^|\.)(coingecko\.com|coinmarketcap\.com|dappbay\.bnbchain\.org|dappradar\.com|defillama\.com|cryptorank\.io)$/],
  ['ai', /(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com|grok\.com)$/],
  ['github', /(^|\.)(github\.com|github\.io)$/],
  ['launchpad', /(^|\.)(four\.meme)$/],
  ['binance', /(^|\.)(binance\.com|bnbchain\.org|binance\.org)$/],
  ['social', /(^|\.)(reddit\.com|discord\.com|discord\.gg|youtube\.com|youtu\.be|facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|warpcast\.com|farcaster\.xyz|medium\.com)$/],
];
// gemini.google.com and dappbay.bnbchain.org are named before the wider google / bnbchain rule decides
const FIRST = ['ai', 'listing'];
export const ORIGINS = ['direct', ...CLASSES.map((c) => c[0]), 'other'];

export function originOf(referer, ownHost = 'brainonbnb.com') {
  const raw = String(referer || '').trim();
  if (!raw) return 'direct';
  let host = '';
  try { host = new URL(raw).hostname.toLowerCase(); } catch { return 'other'; }
  if (!host) return 'other';
  if (host === ownHost || host.endsWith('.' + ownHost)) return 'own';
  const ordered = [...CLASSES.filter((c) => FIRST.includes(c[0])), ...CLASSES.filter((c) => !FIRST.includes(c[0]))];
  for (const [name, re] of ordered) if (re.test(host)) return name;
  return 'other';
}

// the page's name: the first part of its path, as the buy counters name their sources
export function pageOf(path) {
  const p = String(path || '/').replace(/^\/ar(?=\/|$)/, '') || '/';
  if (p === '/' || p === '/index.html') return 'home';
  const seg = p.split('/')[1].toLowerCase().replace(/\.html$/, '');
  return /^[a-z0-9-]{1,24}$/.test(seg) ? seg : 'other';
}

const BOTS = [
  ['google', /googlebot|google-inspectiontool|googleother/],
  ['bing', /bingbot|msnbot/],
  ['yandex', /yandex(bot|images)/],
  ['duckduckgo', /duckduckbot|duckassistbot/],
  ['baidu', /baiduspider/],
  ['apple', /applebot/],
  ['openai', /gptbot|oai-searchbot|chatgpt-user/],
  ['anthropic', /claudebot|claude-user|claude-searchbot/],
  ['perplexity', /perplexitybot|perplexity-user/],
];
export function botOf(ua) { const s = String(ua || '').toLowerCase(); for (const [n, re] of BOTS) if (re.test(s)) return n; return null; }

// the names one page request adds to the day's counters; [] = nothing to count
export function visitNames({ headers, path, status, contentType, browser }) {
  const h = (n) => String((headers && typeof headers.get === 'function' ? headers.get(n) : headers?.[n]) || '').trim();
  if (status !== 200 || !/text\/html/i.test(String(contentType || ''))) return [];
  const ua = h('user-agent');
  if (/HeadlessChrome|brainonbnb-|bobai-smoke-test/i.test(ua)) return [];
  if (/prefetch|prerender/i.test(h('sec-purpose') + ' ' + h('purpose'))) return [];
  const bot = botOf(ua);
  if (bot) return [`crawl:${bot}:${pageOf(path) === 'agent' ? 'agent' : 'page'}`];
  if (!browser) return [];
  if (h('sec-fetch-mode').toLowerCase() !== 'navigate' || h('sec-fetch-dest').toLowerCase() !== 'document') return [];
  if (h('sec-fetch-site').toLowerCase() === 'same-origin') return [];
  const origin = originOf(h('referer'));
  if (origin === 'own') return [];           // an older browser, or a subdomain of ours: still a step inside the site
  return [`visit:${origin}`, `land:${pageOf(path)}`];
}
