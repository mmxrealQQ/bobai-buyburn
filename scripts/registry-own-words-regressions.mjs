// OUR OWN WORDS ARE NOT THE AGENT'S, AND EACH PART OF A RUN HAS ITS DOLLARS (A-Z 24.12.2026).
// 1. /ar/registry showed "From its skills:" (5 cards) and "Says nothing about what it does — only that it sells." (3) in
//    English although both have an Arabic entry: they stood inside p.rgc-what, which the Arabic layer never translates
//    because it holds what the agent wrote. Our sentence now stands in p.rgc-say; the agent's words stay in translate="no".
// 2. A run's row on the home and classic pages (burn, liquidity, creator side by side) gave only its first amount a
//    dollar value: "a $ figure close by" was read across the whole row. It is read inside the part now.
// Run: node scripts/registry-own-words-regressions.mjs
import { readFileSync } from 'node:fs';

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const pub = read('scripts/erc8004-publish.mjs'), page = read('dashboard/registry.html'), core = read('dashboard/i18n/core.js');
const ar = JSON.parse(read('dashboard/i18n/ar.json')).t;

ok('the generator writes "From its skills:" into .rgc-say', /<p class="rgc-say">From its skills: <span translate="no">/.test(pub));
ok('the generator writes its own verdict (d.why) into .rgc-say', /<p class="rgc-say\$\{d\.weak \? ' rg-weak' : ''\}">\$\{esc\(d\.why\)\}<\/p>/.test(pub));
ok('.rgc-what holds only the agent\'s words, inside translate="no"', /<p class="rgc-what"\$\{d\.full \? ` title="\$\{esc\(d\.full\)\}"` : ''\}><span translate="no">\$\{esc\(d\.text\)\}<\/span><\/p>/.test(pub));
ok('.rgc-say looks like .rgc-what', /\.rgc-what,\.rgc-say\{/.test(pub) && /\.rgc-what\.rg-weak,\.rgc-say\.rg-weak\{/.test(pub));
ok('the Arabic layer still leaves .rgc-what alone, and does not name .rgc-say', /\.rgc-what,/.test(core.match(/export const NOAR = [\s\S]*?;/)[0]) && !/rgc-say/.test(core));
ok('both sentences have an Arabic entry', !!ar['From its skills:'] && !!ar['Says nothing about what it does — only that it sells.']);

// the page as published: no Latin text of ours left directly inside a .rgc-what paragraph
{
  // the page's own scripts build cards too (a listing's description, the agent's words again): read the markup only
  const html = page.replace(/<script\b[\s\S]*?<\/script>/g, '');
  const paras = [...html.matchAll(/<p class="rgc-what[^"]*"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
  const bare = paras.map((h) => h.replace(/<span translate="no">[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, '').trim()).filter((t) => /[A-Za-z]{2}/.test(t));
  ok(`the published page: every .rgc-what (${paras.length}) is only the agent's own words`, paras.length > 10 && bare.length === 0, bare.slice(0, 2).join(' | '));
  const say = [...html.matchAll(/<p class="rgc-say[^"]*">([^<]*)/g)].map((m) => m[1].trim());
  ok('the published page: our sentences stand in .rgc-say', say.length > 0 && say.every((t) => /^(From its skills:|Says nothing about what it does|Its registration says nothing)/.test(t)), say.slice(0, 3).join(' | '));
}

// the dollars of a run's parts
{
  const app = read('dashboard/app.js');
  ok('app.js reads "close by" inside a run\'s part', /row=\(p\.closest\('\.run-parts>span,tr,li'\)\|\|p\)\.textContent/.test(app));
  ok('a run\'s parts are spans directly inside .run-parts', /<div class="run-parts">\$\{P\.map\(p=>`<span>\$\{p\}<\/span>`\)\.join\(''\)\}<\/div>/.test(app));
  const v = (f) => (read(f).match(/app\.js\?v=(\d+)/) || [])[1];
  const vs = ['dashboard/index.html', 'dashboard/brain/index.html', 'dashboard/token.html', 'dashboard/defi.html', 'dashboard/archive.html'].map(v);
  ok('every page links the same app.js version', new Set(vs).size === 1 && Number(vs[0]) >= 162, vs.join(','));
}

console.log(fails ? `\n${fails} FAIL` : '\nall PASS');
process.exitCode = fails ? 1 : 0;
