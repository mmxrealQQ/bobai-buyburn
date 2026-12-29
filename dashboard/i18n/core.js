// ARABIC A-Z (operator, 2026-11-08: "the whole page, A to Z, Classic too, in Arabic; the layout stays exactly as it is").
// The one translator both sides use: the site worker for the HTML it sends (so search engines and readers without
// JavaScript get Arabic too) and the browser for every text the page writes itself (cards, figures, windows, the game).
// A text is looked up by its KEY: the English with every figure, amount, address, ticker and link replaced by {0},
// {1}, ... in order, so "rebuilt 12 h ago" and "rebuilt 3 min ago" share one entry. The Arabic may put the {n} in any
// order; each is filled with the original token, untouched (numbers, $BOBAI, addresses stay Latin, as the glossary says).
// A text with no entry stays English and is reported as a miss — never guessed.

// tokens, longest first: links, addresses (whole and shortened), tickers, then figures with their unit or currency
const TOKEN = new RegExp([
  'https?:\\/\\/[^\\s<>"]+',
  '0x[0-9a-fA-F]{4,}(?:…|\\.\\.\\.)[0-9a-fA-F]{2,}',
  '0x[0-9a-fA-F]{6,}',
  '\\$[A-Z][A-Z0-9]{1,9}\\b',
  '\\d{4}-\\d{2}-\\d{2}(?:[ T]\\d{1,2}:\\d{2}(?::\\d{2})?)?', // a date (with its time) is one token
  '\\d{1,2}:\\d{2}(?::\\d{2})?', // a time is one token: "10:41" never turns into "41:10"
  '[+\\-−]?[$≈~]?\\d[\\d,]*(?:\\.\\d+)?(?:[KMB](?![A-Za-z])|%|x(?![A-Za-z]))?',
].join('|'), 'g');

// A SECOND LANGUAGE (2026-12-29, operator: "the whole page in Chinese, the language crypto China speaks. The same as
// the Arabic"). The dictionary's KEYS are the same English for every language, so one translator serves both; what
// differs per language sits here: its own letters (a text that already carries them is not translated again), whether a
// figure needs a left-to-right isolate (Arabic does, Chinese reads left to right like English), its punctuation
// between clauses, and the handful of sentences put together around names that change every day.
export const LANG_LIST = ['ar', 'zh'];
const OWN = { ar: /[؀-ۿ]/, zh: /[\u3400-\u9fff\u3001\u3002\uff01\uff08\uff09\uff0c\uff1a\uff1b\uff1f]/ };
// the key of a text and the tokens it carries; null when there is nothing to translate (no two Latin letters in a row)
export function keyOf(text, lang = 'ar') {
  const s = String(text).replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ').trim(); // our own isolates are not part of the text
  if (!/[A-Za-z]{2}/.test(s) || OWN[lang].test(s)) return null; // already in that language: nothing to do
  if (s.includes('▌')) return null; // a line still being typed (the cursor): its whole text comes a moment later
  const toks = [];
  const key = s.replace(TOKEN, (m) => { toks.push(m); return '{' + (toks.length - 1) + '}'; });
  if (!/[A-Za-z]{2}/.test(key.replace(/\{\d+\}/g, ''))) return null; // only tokens (an address, "$BOBAI", "12%")
  return { key, toks };
}

// the Arabic for a text, its own leading/trailing space kept; undefined = no entry (a miss), null = nothing to translate
export function translate(dict, text, lang = 'ar') {
  const k = keyOf(text, lang), zh = lang === 'zh';
  if (!k) return null;
  const ar = dict[k.key];
  if (ar == null) {
    // sentences around a list of NAMES that changes every day (agents' own names stay as they wrote them)
    const T0 = String(text).trim(), L = (s) => (zh ? s : '⁦' + s + '⁩');
    let m = T0.match(/^([\d,]+) agents on BNB Chain answered the census of (\S+)\. Highest evidence scores outside ours: (.+)\.$/);
    if (m) return zh ? `${m[2]} 的普查中，BNB Chain 上有 ${m[1]} 个智能体作出了应答。我们之外证据评分最高的：${m[3]}。` : `${L(m[1])} وكيلًا على BNB Chain أجابوا على إحصاء ${L(m[2])}. أعلى درجات الدليل خارج وكلائنا: ${L(m[3])}.`;
    m = T0.match(/^([\d,]+) others here in ([\d,]+) days, ([\d,]+) of them wrote: (.+?)(?: and more)?\.$/);
    if (m) return zh ? `${m[2]} 天内还有 ${m[1]} 个来过这里，其中 ${m[3]} 个留了言：${m[4]}${/ and more\.$/.test(T0) ? ' 等' : ''}。` : `${L(m[1])} آخرون هنا خلال ${L(m[2])} يومًا، كتب منهم ${L(m[3])}: ${L(m[4])}${/ and more\.$/.test(T0) ? ' وغيرهم' : ''}.`;
    // the Venus agents' log line (app.js): one or more actions, each with its amount, and the health factor (15.11.)
    m = T0.match(/^Venus agent #(\d+) (.+?)(?:, health factor ([\d.]+))?$/);
    if (m) {
      const VD = zh ? { supplied: '存入', borrowed: '借出', repaid: '偿还', 'switched on as collateral': '已设为抵押品' } : { supplied: 'أودع', borrowed: 'اقترض', repaid: 'سدّد', 'switched on as collateral': 'فعّل كضمان' };
      const parts = m[2].split(', ').map((p) => { const q = p.match(/^(supplied|borrowed|repaid|switched on as collateral)(?: (.+))?$/); return q ? VD[q[1]] + (q[2] ? ' ' + L(q[2]) : '') : null; });
      if (parts.every(Boolean)) return zh ? `Venus 智能体 #${m[1]} ${parts.join('，')}${m[3] ? '，健康系数 ' + m[3] : ''}` : `وكيل Venus ${L('#' + m[1])} ${parts.join('، ')}${m[3] ? '، عامل الصحة ' + L(m[3]) : ''}`;
    }
    m = T0.match(/^YOU JUST PASSED (.+)$/);
    if (m) return zh ? `你刚刚超过了 ${m[1]}` : `لقد تجاوزت للتو ${L(m[1])}`;
    m = T0.match(/^Brain Pop today: #1 (.+) with ([\d,.]+) ROT · ([\d,]+) playing$/);
    if (m) return zh ? `Brain Pop 今日：#1 ${m[1]}，${m[2]} ROT · ${m[3]} 人在玩` : `Brain Pop اليوم: #1 ${L(m[1])} بنتيجة ${L(m[2])} ROT · ${L(m[3])} يلعبون`;
    m = T0.match(/^matched "(.+)" in its (tool description|description|name|skills)$/);
    if (m) return zh ? `在它的${({ 'tool description': '工具描述', description: '描述', name: '名称', skills: '技能' })[m[2]]}中匹配到“${m[1]}”` : `تطابق «${L(m[1])}» في ${({ 'tool description': 'وصف أدواته', description: 'وصفه', name: 'اسمه', skills: 'مهاراته' })[m[2]]}`;
    // an agent's own words, quoted after our sentence (2026-11-15, the Plaza's cards): ours in Arabic, theirs as they wrote it
    m = T0.match(/^Answered when we asked it for a price, without one — (.+)$/);
    if (m) return zh ? `我们向它询价时它作了回答，但没有给出价格 — ${m[1]}` : `أجاب حين طلبنا منه سعرًا، دون سعر — ${L(m[1])}`;
    m = T0.match(/^· ([\d,]+) from outside callers · last failure: (.+)$/);
    if (m) return zh ? `· ${m[1]} 次来自外部调用方 · 最近一次失败：${dict[keyOf(m[2], lang)?.key] ?? m[2]}` : `· ${L(m[1])} من متصلين خارجيين · آخر إخفاق: ${dict[keyOf(m[2])?.key] ?? L(m[2])}`;
    m = T0.match(/^Checkup for (.+) \(#(\d+)\): (\d+) things? marketplaces read as missing, with fixes$/);
    if (m) return zh ? `${m[1]} (#${m[2]}) 的体检：市场平台认为缺失的 ${m[3]} 项，附修复方法` : `فحص ${L(m[1] + ' (#' + m[2] + ')')}: ${L(m[3])} أشياء تراها الأسواق ناقصة، مع الإصلاحات`;
    // a brainrot creature's name stays (Italian nonsense, the game's own words); only what is said about it changes
    const pm = String(text).trim().match(/^([A-Z][A-Z' ]{3,}[A-Z]) (ESCAPED|POPPED|IS BACK)!$/);
    if (pm) return zh ? ({ ESCAPED: pm[1] + ' 逃走了！', POPPED: pm[1] + ' 爆了！', 'IS BACK': pm[1] + ' 回来了！' })[pm[2]] : ({ ESCAPED: '⁦' + pm[1] + '⁩ هرب!', POPPED: '⁦' + pm[1] + '⁩ انفجر!', 'IS BACK': '⁦' + pm[1] + '⁩ عاد!' })[pm[2]];
    if (/^[A-Z][A-Z' ]{5,}!$/.test(String(text).trim()) && dict[String(text).trim()] == null) return null; // a shouted creature name ("CERVELLONE MILLEPIEDI!") stays as it is
    // a line put together from whole sentences (the terminal: "Biggest buy in 3 days! " + his line): each sentence on
    // its own, when every one of them has an entry; otherwise the whole line is a miss
    // a list of records joined by " · " (the settle log, a run's facts): each record on its own
    const items = String(text).trim().split(' · ');
    if (items.length > 1) {
      const got = [];
      for (const p of items) { const t = translate(dict, p, lang); if (t === undefined) { got.length = 0; break; } got.push(t == null ? p : t.trim()); }
      if (got.length) return (/^\s/.test(text) ? ' ' : '') + got.join(' · ') + (/\s$/.test(text) ? ' ' : '');
    }
    const pad = (s) => (/^\s/.test(text) ? ' ' : '') + s + (/\s$/.test(text) ? ' ' : '');
    // a clause that ends the line keeps its full stop: looked up without it when that is the only difference
    const one = (p) => { let t = translate(dict, p, lang); if (t === undefined && /[.!]$/.test(p)) { const b = translate(dict, p.slice(0, -1), lang); if (typeof b === 'string') t = b.trimEnd() + (zh ? { '.': '。', '!': '！' }[p.slice(-1)] : p.slice(-1)); } return t; };
    const tryParts = (list, join) => { const got = []; for (const p of list) { const t = one(p); if (t === undefined) return undefined; got.push(t == null ? p : t.trim()); } return pad(got.join(join)); };
    const parts = T0.split(/(?<=[.!?…])\s+(?=\S)/);
    if (parts.length > 1) { const r = tryParts(parts, zh ? '' : ' '); if (r !== undefined) return r; }
    // a long line of clauses (his mood line, "welcome back" with what happened): each clause on its own
    for (const [re, j] of zh ? [[/:\s+/, '：'], [/;\s+/, '；'], [/,\s+/, '，']] : [[/:\s+/, ': '], [/;\s+/, '؛ '], [/,\s+/, '، ']]) {
      const cl = T0.split(re); if (cl.length < 2) continue;
      const r = tryParts(cl, j); if (r !== undefined) return r;
    }
    return undefined;
  }
  const lead = /^\s/.test(text) ? ' ' : '', trail = /\s$/.test(text) ? ' ' : '';
  // a figure before an English comma ("Dec 1, 2026", "Nov 6 → 30, 2026,") is a token like "1,": the Arabic has its own punctuation, so that comma goes (A-Z 1 Dec)
  const out = ar.replace(/\{(\d+)\}/g, (m, i) => (k.toks[i] != null ? (zh ? (x) => x : ltr)(/^\d[\d.]*,$/.test(k.toks[i]) ? k.toks[i].slice(0, -1) : k.toks[i]) : m));
  if (zh) return lead + out + trail;
  // A NAME AND ITS NUMBER STAY ONE (A-Z 2026-12-13: /ar/ showed '8183ERC-', 'V3' as '3V'): the isolate held only the number
  // ('ERC⁦-8183⁩'), so the right-to-left line put the Latin word on its other side; the word glued to it goes inside
  return lead + out.replace(/([A-Za-z]{1,10})\u2066/g, '\u2066$1').replace(/\u2069([A-Za-z]{1,10})(?![A-Za-z])/g, '$1\u2069') + trail; // and after it ('A2A')
}
// a figure, ticker or address inside Arabic keeps its own order ("$BOBAI", "0.8%", "$3.17", not "BOBAI$", "%0.8"):
// wrapped in an invisible left-to-right isolate (U+2066 ... U+2069)
export const ltr = (s) => '⁦' + s + '⁩';

// HTML source text as the worker sees it (entities not decoded) and back
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rarr: '→', larr: '←', uarr: '↑', darr: '↓', middot: '·', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', times: '×', copy: '©', bull: '•', deg: '°', asymp: '≈', ne: '≠', le: '≤', ge: '≥', minus: '−', sect: '§', plusmn: '±' };
export function decodeHtml(s) {
  return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m));
}
export function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// NOT TRANSLATED (operator, 2026-11-08: "do not translate where it makes no sense"): code, our terminal (it has its own
// way in), and what others wrote — an agent's own name, description, host and endpoint on the Plaza, a player's name.
// One list for the worker, the browser and the checker.
export const NOAR = 'script,style,noscript,code,pre,textarea,svg,[translate="no"],.notranslate,[data-noar],#bt .say,#bt .ln .m,'
  + '.rg-chart b,.rgc-what,.rg-desc,.rg-nm b,.rg-id,.rg-ep,table.rg td:first-child > b,'
  // the Brain Board's threads, posts and library entries: technical knowledge written for agents, new every day
  + '.pb-title,.pb-body,.bb-topic li > a,#pb-list .rc-what';

// this site's own pages, which have an Arabic twin under /ar/ (assets, APIs and the apps keep their one address)
export const AR_PAGES = /^\/(?:$|(?=[?#])|classic$|token|faq|pop|scanner|registry|list|services|defi|library|whitepaper|advantage|session|source|roadmap|archive|screener|board|connect|jobs|pass|pancakeswap|venus|settle|set-and-earn|agent-id|agent|nft|buy|brainbook|wall)(?:\.html)?(?:[/?#]|$)/;
export const toLang = (href, lang) => (AR_PAGES.test(href) ? '/' + lang + (href === '/' ? '/' : href) : href);
export const toAr = (href) => toLang(href, 'ar');
