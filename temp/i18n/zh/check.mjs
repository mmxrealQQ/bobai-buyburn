// Chinese A-Z: is a batch translated whole and safe to merge?   node check.mjs 07
// Reads in/batch-NN.json and every out/batch-NN*.json (an object { "<i>": "<Chinese>" }). Exit 0 = PASS.
import fs from 'node:fs';
const D = 'D:/ai/fourmeme/temp/i18n/zh/', nn = String(process.argv[2] || '').padStart(2, '0');
const src = JSON.parse(fs.readFileSync(`${D}in/batch-${nn}.json`, 'utf8'));
const out = {};
for (const f of fs.readdirSync(D + 'out').filter((x) => x.startsWith(`batch-${nn}`) && x.endsWith('.json')).sort()) {
  let j; try { j = JSON.parse(fs.readFileSync(D + 'out/' + f, 'utf8')); } catch (e) { console.log(`FAIL  ${f} is not valid JSON: ${e.message}`); process.exit(1); }
  Object.assign(out, j);
}
let bad = 0; const say = (s) => { bad++; if (bad <= 40) console.log(s); };
const ph = (s) => (s.match(/\{\d+\}/g) || []).sort().join(',');
for (const { i, en } of src) {
  const zh = out[String(i)];
  if (typeof zh !== 'string') { say(`MISSING ${i}: ${en.slice(0, 70)}`); continue; }
  // an empty string is allowed only for a one- or two-word fragment Chinese has no word for ("The", "is")
  if (!zh.trim()) { if (en.trim().split(/\s+/).length > 2) say(`EMPTY ${i}: ${en.slice(0, 70)}`); continue; }
  if (ph(en) !== ph(zh)) { say(`PLACEHOLDERS ${i}: need ${ph(en) || 'none'}, got ${ph(zh) || 'none'} — ${en.slice(0, 60)}`); continue; }
  if (/[\u0600-\u06FF]/.test(zh)) say(`ARABIC LETTERS ${i}`);
  if (/[\u3040-\u30ff]/.test(zh)) say(`JAPANESE KANA ${i}`);
  // a sentence of five English words or more that came back without one Chinese character was not translated
  if (!/[\u4e00-\u9fff]/.test(zh) && (en.replace(/\{\d+\}/g, '').match(/[A-Za-z]{2,}/g) || []).length >= 5) say(`NOT TRANSLATED ${i}: ${zh.slice(0, 70)}`);
  if (/^\s/.test(en) !== /^\s/.test(zh) || /\s$/.test(en) !== /\s$/.test(zh)) say(`OUTER SPACE ${i}: keep a leading/trailing space exactly where the English has one`);
}
const extra = Object.keys(out).filter((k) => !src.some((e) => String(e.i) === k));
if (extra.length) say(`UNKNOWN ids: ${extra.slice(0, 8).join(', ')}`);
console.log(bad ? `batch ${nn}: ${bad} problem(s)` : `batch ${nn}: PASS (${src.length} entries)`);
process.exit(bad ? 1 : 0);
