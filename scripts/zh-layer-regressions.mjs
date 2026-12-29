#!/usr/bin/env node
// THE CHINESE TWIN OF THE SITE (2026-12-29, operator: "the whole page in Chinese, the language crypto China speaks. The
// same as the Arabic"). Offline pins on the one translator (dashboard/i18n/core.js) in its second language, on the
// dictionary (dashboard/i18n/zh.json) and on the layer in the site worker. The self-tests run it as it is.
//
//   node scripts/zh-layer-regressions.mjs
// The rule it holds for whoever adds a text later: a key the Arabic dictionary has, the Chinese has too.
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, ctx, next) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js(\?.*)?$/.test(url) ? next(url, { ...ctx, format: 'module' }) : next(url, ctx); } });
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { translate, keyOf, toLang, toAr } = await import(pathToFileURL(path.join(ROOT, 'dashboard/i18n/core.js')).href);
let pass = 0, fail = 0;
const ok = (name, cond, got = '') => { if (cond) pass++; else { fail++; console.log(`FAIL  ${name}${got !== '' ? `  → ${String(got).slice(0, 300)}` : ''}`); } };

// ---- the translator, second language ----
const d = { 'Buy {0}': '购买 {0}', 'rebuilt {0} h ago': '{0} 小时前重建', 'Hello.': '你好。', 'Welcome back.': '欢迎回来。', 'until Dec {0} {1}': '直到 {1} 年 12 月 {0} 日', 'Fees': '手续费', 'Gas': 'Gas 费', 'Scanner': '扫描器' };
ok('a figure or a ticker is put back as it is, no isolate around it', translate(d, 'Buy $BOBAI', 'zh') === '购买 $BOBAI');
ok('the outer spaces of a text are kept', translate(d, ' rebuilt 12 h ago ', 'zh') === ' 12 小时前重建 ');
ok('whole sentences are looked up one by one and joined without a space', translate(d, 'Hello. Welcome back.', 'zh') === '你好。欢迎回来。');
ok('a day before an English comma loses that comma', translate(d, 'until Dec 2, 2026', 'zh') === '直到 2026 年 12 月 2 日');
ok('records joined by " · " are looked up one by one', translate(d, 'Fees · Gas', 'zh') === '手续费 · Gas 费');
ok('a text that already carries Chinese is not translated again', translate(d, '已经是中文 with words', 'zh') === null && keyOf('已经是中文 with words', 'zh') === null);
ok('Chinese punctuation marks a text as Chinese already, an English curly quote does not (29.12.: a sentence with “BOB” in it stayed English)', keyOf('brainrot。', 'zh') === null && keyOf('· gas 0.00001 BNB（$0.005）', 'zh') === null && translate({ ', so a wallet may show “BOB”. Go by the address': '，所以钱包可能显示“BOB”。请认准地址' }, ', so a wallet may show “BOB”. Go by the address', 'zh') === '，所以钱包可能显示“BOB”。请认准地址');
ok('… and on the Arabic side a Chinese token name is no reason to stop', keyOf('Buy 龙头 now', 'ar') !== null);
ok('a text without an entry is a miss, never a guess', translate(d, 'no entry here at all', 'zh') === undefined);
ok('a brainrot creature keeps its name', translate(d, 'TRALALERO TRALALA ESCAPED!', 'zh') === 'TRALALERO TRALALA 逃走了！' && translate(d, 'CERVELLONE MILLEPIEDI!', 'zh') === null);
ok('the sentences built around names have their Chinese', translate(d, 'YOU JUST PASSED bob', 'zh') === '你刚刚超过了 bob' && /^Venus 智能体 #3 存入 5 USDT，健康系数 1\.8$/.test(translate(d, 'Venus agent #3 supplied 5 USDT, health factor 1.8', 'zh')), translate(d, 'Venus agent #3 supplied 5 USDT, health factor 1.8', 'zh'));
ok('the Arabic is as it was: its isolates, its own sentences', translate({ 'Buy {0}': 'اشترِ {0}' }, 'Buy $BOBAI') === 'اشترِ \u2066$BOBAI\u2069' && translate({}, 'YOU JUST PASSED bob') === 'لقد تجاوزت للتو \u2066bob\u2069');
ok('links: a page of ours gets its language, anything else stays', toLang('/scanner', 'zh') === '/zh/scanner' && toLang('/', 'zh') === '/zh/' && toLang('/api/price', 'zh') === '/api/price' && toAr('/token') === '/ar/token');

// ---- the dictionary ----
const ar = JSON.parse(read('dashboard/i18n/ar.json')).t, zhFile = JSON.parse(read('dashboard/i18n/zh.json')), zh = zhFile.t;
const missing = Object.keys(ar).filter((k) => !(k in zh));
ok('every text the Arabic dictionary knows, the Chinese knows too', missing.length === 0, `${missing.length} missing, e.g. ${JSON.stringify(missing.slice(0, 3))}`);
const ph = (s) => (s.match(/\{\d+\}/g) || []).sort().join(',');
const badPh = Object.entries(zh).filter(([k, v]) => typeof v !== 'string' || ph(k) !== ph(v));
ok('no entry loses or invents a figure', badPh.length === 0, `${badPh.length}: ${JSON.stringify(badPh.slice(0, 2))}`);
ok('no Arabic letter and no Japanese kana in the Chinese', !Object.values(zh).some((v) => /[\u0600-\u06FF\u3040-\u30ff]/.test(v)));
const untranslated = Object.entries(zh).filter(([k, v]) => v === k && ar[k] !== k && (k.replace(/\{\d+\}/g, '').match(/[a-z]{3,}/g) || []).length >= 6);
ok('a sentence is not left in English (only what the Arabic also keeps as a name)', untranslated.length === 0, `${untranslated.length}: ${JSON.stringify(untranslated.slice(0, 2).map((x) => x[0].slice(0, 80)))}`);
ok('the dictionary carries a version', /^\d+$/.test(String(zhFile.v)) && Number(zhFile.v) >= 1);
ok('the alert tiers keep their names', ['NICE BUY', 'WHALE BUY', 'KRAKEN BUY'].every((n) => Object.entries(zh).filter(([k]) => k.includes(n)).every(([, v]) => v.includes(n))));

// ---- the layer in the worker and in the browser ----
const W = read('dashboard/_worker.js'), J = read('dashboard/i18n/ar.js');
ok('the worker answers /zh/ with the same layer and its own dictionary', W.includes("const lm = url.pathname.match(/^\\/(ar|zh)(?:\\/|$)/)") && W.includes("origin + '/i18n/' + lang + '.json'") && W.includes("const HTML_LANG = { ar: 'ar', zh: 'zh-Hans' };"));
ok('the switch names three languages, each a link to this page in that language', W.includes("a(enPath + search, 'en', 'EN', 9) + a(tw('ar'), 'ar', 'ع'") && W.includes("a(tw('zh'), 'zh', '中', 8, ' lang=\"zh-Hans\"')"));
ok('on a phone the three links take the room of two (29.12.: the wider switch pushed Buy over the right edge at 360 and 390 px)', W.includes('@media(max-width:480px){.ar-sw a{padding:7px 5px!important;font-size:11px!important}}') && W.includes('return tight + `<span class="ar-sw"'));
// 29.12.: no zoom by accident on a phone
ok('on iOS a field has 16 px letters on every page (an iPhone zooms in by itself below that)', W.includes("document.documentElement.classList.add('ios')") && W.includes('html.ios textarea,html.ios select{font-size:16px!important}'));
ok('pinch zoom is off on the home page and in its windows only; a page to read keeps it', W.includes("(enPath === '/' || embedded ? NO_ZOOM : '')") && W.includes('<style>html{touch-action:pan-x pan-y}</style>') && W.includes("document.addEventListener('gesturestart',function(e){e.preventDefault()},{passive:false})"));
ok('every page names its Chinese twin for a search engine, and the sitemap lists it', W.includes('hreflang="zh-Hans" href="${zhUrl}"') && W.includes("for (const lg of ['ar', ...(ZH_LIVE ? ['zh'] : [])])"));
ok('a remembered choice sends a reader to that language', /want==='ar'\$\{zhOn \? "\|\|want==='zh'" : ''\}/.test(W));
ok('the browser side follows the page’s language', J.includes("const LANG = /^zh/i.test(document.documentElement.lang) ? 'zh' : 'ar', PRE = '/' + LANG;") && J.includes("fetch('/i18n/' + LANG + '.json?v=' +") && J.includes("LANG === 'ar' && /[$%≈+\\-−]/"));
const routes = JSON.parse(read('dashboard/_routes.json')).include;
ok('/zh goes through the worker, and the list still has room', routes.includes('/zh') && routes.includes('/zh/*') && routes.length <= 100, routes.length);
// the faces of one family carry the SAME weight range, or the browser takes one set by weight and drops the other
{
  const F = read('dashboard/fonts.css'), Z = read('dashboard/i18n/zh.css'), ZB = read('dashboard/i18n/zh-base.css'), A = read('dashboard/i18n/ar.css');
  const range = (css, fam) => [...css.matchAll(new RegExp(`@font-face\\{\\s*font-family:'${fam}';[^}]*?font-weight:(\\d+ \\d+)`, 'g'))].map((m) => m[1]);
  for (const fam of ['Inter', 'Space Grotesk']) {
    const own = range(F, fam)[0];
    ok(`${fam}: the Chinese and the Arabic face take the site's own weight range (${own})`, !!own && range(Z, fam).every((r) => r === own) && range(Z, fam).length === 1 && range(A, fam).every((r) => r === own), `zh ${range(Z, fam)} · ar ${range(A, fam)}`);
  }
  for (const fam of ['JetBrains Mono', 'Consolas', 'Menlo', 'Cascadia Code']) ok(`${fam}: its Latin and its Chinese faces have the same two steps`, JSON.stringify(range(ZB, fam)) === JSON.stringify(['100 500', '600 900']) && JSON.stringify(range(Z, fam)) === JSON.stringify(['100 500', '600 900']), `${range(ZB, fam)} · ${range(Z, fam)}`);
  ok('a /zh/ page loads the base rules first and resolves generic faces as the English page does', /\(lang === 'zh' \? `<link rel="stylesheet" href="\/i18n\/zh-base\.css\?v=\$\{AR_V\}">` : ''\)/.test(W) && ZB.includes('html{-webkit-locale:"en"}'));
}
ok('the stylesheet of the language exists', fs.existsSync(path.join(ROOT, 'dashboard/i18n/zh.css')));
for (const f of ['dashboard/scanner.js', 'dashboard/brain/brain.js', 'dashboard/brain/embed.js']) ok(`${f} knows the /zh prefix`, /\(\?:ar\|zh\)|\(ar\|zh\)/.test(read(f)));
const C = read('dashboard/brain/check.js');
ok('BOBAI’s token check speaks Chinese on /zh/', C.includes('ZH = /^\\/zh(\\/|$)/.test(location.pathname)') && /AR \? \{[\s\S]+?\} : ZH \? \{/.test(C));
ok('the terminal takes a Chinese greeting', read('dashboard/terminal/terminal.js').includes('你好|您好|嗨'));

console.log(`\nzh layer regressions: ${pass} pass, ${fail} FAIL`);
process.exitCode = fail ? 1 : 0;
