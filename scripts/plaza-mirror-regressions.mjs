// THE SOURCE MIRROR IS A STEP OF THE DAILY PLAZA CHAIN (operator 12.12.2026: "ja"): on 11 Dec the clone at
// brainonbnb.com/source.git stood at 6 Dec because the mirror only ran by hand. Pins the order (built, then packed,
// both before the deploy that ships it; the live clone check after the last deploy), that none of the three can stop
// the chain, and that publish-source moves a new repository into place only when it is whole.
// FAIL on the code before 12.12. (no such steps; the old repository was removed before the new one was built).
//   node scripts/plaza-mirror-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
const dir = import.meta.dirname;
const plaza = fs.readFileSync(path.join(dir, 'plaza-refresh.mjs'), 'utf8');
const pub = fs.readFileSync(path.join(dir, 'publish-source.mjs'), 'utf8');
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const steps = [...plaza.matchAll(/^\s*\['([^']+)', '(?:node|npx)', \[[^\n]*?\](?:, (\{[^}]*\}))?\],$/gm)].map((m) => ({ name: m[1], opt: m[2] || '' }));
const at = (n) => steps.findIndex((s) => s.name === n);
c(steps.length >= 18, `the step list is read (${steps.length} steps)`);
c(at('source mirror') > at('publish') && at('source mirror') < at('source publish'), 'the mirror is built after the Plaza files are published and before it is packed');
c(at('source publish') > -1 && at('source publish') < at('deploy site'), 'the mirror is packed before the first deploy');
c(at('source clone check (live)') > at('deploy site again'), 'the live clone is checked after the last deploy');
for (const n of ['source mirror', 'source publish', 'source clone check (live)']) c(/optional: true/.test(steps[at(n)]?.opt || ''), `"${n}" cannot stop the chain`);
c(/tell: true/.test(steps[at('source mirror')]?.opt || ''), 'a refused mirror build tells the operator (the clone check alone would pass on the old mirror)');
c(/if \(opt\.tell\) await tellOperator/.test(plaza), 'the chain knows how to tell');
const body = pub.slice(pub.indexOf('function buildBare'), pub.indexOf('if (!fs.existsSync(MIRROR))'));
const iBuild = body.indexOf("'--bare', work, dest"); const iRm = body.indexOf('fs.rmSync(finalDest');
c(iBuild > -1 && iRm > iBuild, 'the repository in place is removed only after the new one is built');
c(body.indexOf('for (const f of REQUIRED)') > iBuild && body.indexOf('for (const f of REQUIRED)') < iRm, 'and only after every file a dumb-HTTP client asks for is there');
process.exitCode = bad ? 1 : 0;
