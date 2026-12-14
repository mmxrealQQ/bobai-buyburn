// A helper declared inside one block of runHealth is not there in the next one.
//
// 2026-12-13: the rug-watch check was added to the "paid service" block and
// called getJ, which is a const of the "agents" block above it. node --check
// passes (valid syntax), the call threw a ReferenceError at run time and the
// WHOLE health run ended there: no morning report, no hourly alarm, until the
// operator's next session (2026-12-14) ran scripts/health.mjs by hand.
//
// This pin reads health-checks.mjs, finds every top-level block of the file
// ("{" in column 0 … "}" in column 0) and every `const name =` declared at the
// block's first indent, and fails when such a name is called in a LATER block
// that does not declare it itself and the module does not have it either.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('./lib/health-checks.mjs', import.meta.url)), 'utf8').split('\n');
const blocks = [];
let cur = null;
src.forEach((l, i) => {
  if (l.startsWith('{') && !cur) cur = { from: i, lines: [] };
  else if (l.startsWith('}') && cur) { cur.to = i; blocks.push(cur); cur = null; }
  else if (cur) cur.lines.push(l);
});
const outside = src.filter((_, i) => !blocks.some((b) => i > b.from && i < b.to)).join('\n');
const declared = (text, name) => new RegExp('(?:const|let|var|function)\\s+' + name + '\\b').test(text) || new RegExp('[{,]\\s*' + name + '\\s*[,}]').test(text);
let fail = 0, seen = 0;
const say = (ok, t) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${t}`); };

blocks.forEach((b, bi) => {
  const helpers = b.lines.map((l) => (l.match(/^ {2}const ([A-Za-z_$][\w$]*) = (?:async )?\(/) || [])[1]).filter(Boolean);
  for (const h of helpers) {
    if (declared(outside, h)) continue; // the module has one of the same name
    seen++;
    for (const later of blocks.slice(bi + 1)) {
      const text = later.lines.join('\n');
      if (new RegExp('(?<![\\w$.])' + h + '\\(').test(text) && !declared(text, h)) {
        say(false, `"${h}" belongs to the block at line ${b.from + 1} and is called in the block at line ${later.from + 1}, where it does not exist`);
      }
    }
  }
});
say(blocks.length >= 5, `the file's blocks were found (${blocks.length})`);
say(seen >= 1, `block-local helpers were found and followed (${seen})`);
if (!fail) console.log('ALL PASS');
process.exitCode = fail ? 1 : 0;
