// THE SMALL ONES OF THE A-Z ROUND OF 24 DEC 2026, pinned together:
// 1. the payment header is said the same in the catalogue and in every 402 (the code reads both headers on every route)
// 2. a census field that is null is not sent
// 3. a long thread is searched to its end (the text was cut at 6,000 characters)
// 4. the skill archives carry a date FAT and exFAT can hold (1970 ended tar with "Cannot utime" and a failing exit code)
// 5. the Arabic pages carry their FAQ as structured data, put together from the translated page (they carried none)
// Run: node scripts/az-1224-small-regressions.mjs
import { readFileSync, readdirSync } from 'node:fs';
import zlib from 'node:zlib';
import { searchText, filterHeads, SEARCH_TEXT_MAX } from '../shared/plaza-board.js';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 1
{
  const ix = read('worker-agent/index.js'), cat = read('worker-agent/x402-catalog.js');
  ok('the catalogue says every resource reads both headers', /`PAYMENT-SIGNATURE\\` \(x402 v2\) or \\`X-PAYMENT\\` \(the v1 header\): every resource reads both/.test(cat) && !/also read \\`X-PAYMENT\\`/.test(cat));
  ok('no 402 names one header only', !/payWays\(\{[^}]*headers: 'PAYMENT-SIGNATURE'/.test(ix) && /headers = 'X-PAYMENT or PAYMENT-SIGNATURE'/.test(ix));
  const reads = (ix.match(/request\.headers\.get\('PAYMENT-SIGNATURE'\) \|\| request\.headers\.get\('X-PAYMENT'\)/g) || []).length;
  ok('and the paid routes do read both (answer, tip, watch, scan pass)', reads >= 5, String(reads));
}
// 2
{
  const w = read('dashboard/_worker.js');
  ok('the census sends highest_id_checked_at only when the run recorded it', /\.\.\.\(live\?\.high_water_checked_at \? \{ highest_id_checked_at: live\.high_water_checked_at \} : \{\}\)/.test(w) && !/highest_id_checked_at: live\?\.high_water_checked_at \?\? null/.test(w));
}
// 3
{
  const filler = 'gas estimation on bsc needs a margin. '.repeat(300);   // ~11,400 characters
  const replies = [{ body: filler }, { body: 'correction: the 800,000 figure above is withdrawn, the kernel needs far less' }];
  const text = searchText('ERC-8183 gas', 'the first read', replies);
  ok('the cut is far beyond the longest thread on the board', SEARCH_TEXT_MAX >= 24000);
  ok('a word in a late reply is in the search text', text.length > 6000 && text.includes('withdrawn'));
  const heads = [{ id: 172, type: 'tip', status: 'open', created: 1, updated: 1, title: 'ERC-8183 gas', search: text }, { id: 5, type: 'tip', status: 'open', created: 2, updated: 2, title: 'other', search: 'other thread about gas' }];
  ok('… and finds its thread', filterHeads(heads, { q: 'withdrawn' }).map((t) => t.id).join() === '172');
  ok('hidden replies stay out of the search text', !searchText('t', 'b', [{ body: 'secretword', hidden: true }]).includes('secretword'));
}
// 4
{
  const src = read('scripts/build-skill.mjs');
  ok('build-skill dates every entry 1980-01-02', /'--mtime=@315619200'/.test(src) && !/'--mtime=@0'/.test(src));
  const dir = new URL('../dashboard/skills/', import.meta.url);
  const tars = readdirSync(dir).filter((f) => f.endsWith('.tar.gz'));
  let entries = 0, bad = [];
  for (const f of tars) {
    const buf = zlib.gunzipSync(readFileSync(new URL(f, dir)));
    for (let off = 0; off + 512 <= buf.length;) {
      const name = buf.toString('utf8', off, off + 100).replace(/\0.*$/, '');
      if (!name) break;
      const size = parseInt(buf.toString('ascii', off + 124, off + 136).replace(/\0/g, '').trim() || '0', 8);
      const mtime = parseInt(buf.toString('ascii', off + 136, off + 148).replace(/\0/g, '').trim() || '0', 8);
      entries++; if (mtime < 315532800) bad.push(`${f}:${name}`);
      off += 512 + Math.ceil(size / 512) * 512;
    }
  }
  ok(`the built archives (${tars.length}, ${entries} entries) carry no date before 1980`, tars.length >= 3 && entries > 5 && bad.length === 0, bad.slice(0, 3).join(', '));
}

// 5
{
  const w = read('dashboard/_worker.js');
  const m = w.match(/export function faqLd\(list(?:, inLanguage = 'ar')?\) \{[\s\S]*?\n\}\n/);
  ok('faqLd is there', !!m);
  const faqLd = m ? new Function(m[0].replace('export function', 'return function'))() : () => null;
  const ld = faqLd([
    { q: 'ما هو \u2066$BOBAI\u2069؟ \u25BE', a: ' نعم. \u2066خادم MCP\u2069  على brainonbnb.com/mcp. ', miss: false },
    { q: 'سؤال', a: 'Half English answer', miss: true },
    { q: '', a: 'no question', miss: false },
  ]);
  const j = ld ? JSON.parse(ld) : null;
  ok('a whole question goes in, as a FAQPage in Arabic', !!j && j['@type'] === 'FAQPage' && j.inLanguage === 'ar' && j.mainEntity.length === 1 && j.mainEntity[0]['@type'] === 'Question');
  ok('the direction marks and the arrow of the summary are not part of the data', !!j && j.mainEntity[0].name === 'ما هو $BOBAI؟' && j.mainEntity[0].acceptedAnswer.text === 'نعم. خادم MCP على brainonbnb.com/mcp.');
  ok('a question with a piece that has no Arabic entry is left out; none left = no FAQPage', faqLd([{ q: 'q', a: 'a', miss: true }]) === null && faqLd([]) === null);
  ok('a "<" cannot end the script element', /\\u003c/.test(faqLd([{ q: 'a<b', a: 'c', miss: false }])) && !/</.test(faqLd([{ q: 'a<b', a: 'c', miss: false }])));
  ok('the English FAQPage is taken out of the head on an Arabic page (it is written from the page instead)', /if \(o\['@type'\] === 'FAQPage' && Array\.isArray\(o\.mainEntity\)\) return null;/.test(w));
  ok('questions and answers are collected from the page and written before </body>', /\.on\('details\.faq-item > summary', faqPiece\('q'\)\)/.test(w) && /\.on\('details\.faq-item \.faq-body', faqPiece\('a'\)\)/.test(w) && /const ld = faqLd\(faqQ(?:, HTML_LANG\[lang\])?\); if \(ld\) end\.before\(/.test(w));
  ok('a piece with no Arabic entry marks its question', /if \(v === undefined\) fq\.miss = true;/.test(w));
}

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
