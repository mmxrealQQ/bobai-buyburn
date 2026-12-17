// THE GAME'S BOARD TAKES NO MARKUP (17.12.2026): on 4.12. someone wrote names like an img tag with onerror into the
// game's public score table. The page showed them as text (the 21.11. escape), but they stood on the daily board, the
// one outside script came without an integrity hash, and the page sent whatever was typed. Pins on the page and on the
// SQL that hardens the table. FAIL on the page before 17.12. (no hash, no filter, no cleaned name).
//   node scripts/game-board-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const page = fs.readFileSync(path.join(ROOT, 'dashboard', 'game', 'index.html'), 'utf8');
const outside = [...page.matchAll(/<script[^>]+src="https?:\/\/[^"]+"[^>]*>/g)].map((m) => m[0]);
c(outside.length > 0 && outside.every((s) => /integrity="sha384-[A-Za-z0-9+/=]{64}"/.test(s) && /crossorigin="anonymous"/.test(s)), `every script from another site carries its hash (${outside.length})`);
c(/const hsEsc = /.test(page) && /\$\{hsEsc\(e\.name\)\}/.test(page) && !/\$\{e\.name\}/.test(page), 'a name on the board is written as text');
// the row filter and the name cleaner, taken from the page and run
const cleanSrc = (page.match(/const clean = (\(rows\) => [^\n]+);/) || [])[1];
let clean = null; try { clean = cleanSrc ? new Function('return ' + cleanSrc)() : null; } catch { clean = null; }
const rows = [{ name: 'PW', score: 5736 }, { name: '<img src=x onerror=this.src=//v.gd/AdRmAH>', score: 2 }, { name: 'a>b', score: 9 }, { name: 'Apek', score: '4622' }, null, { name: 'x', score: 'abc' }];
const out = clean ? clean(rows) : [];
c(out.length === 2 && out[0].name === 'PW' && out[0].rank === 1 && out[1].name === 'Apek' && out[1].rank === 2 && out[1].score === 4622, 'a name with an angle bracket takes no place on the board, the ranks close up');
c(clean && clean(null).length === 0 && clean({ message: 'error' }).length === 0, '… and an answer that is no list is an empty board, not an error');
c(/name = String\(name \|\| ''\)\.replace\(\/\[<>\]\/g, ''\)\.trim\(\)\.slice\(0, 24\);/.test(page) && /body: JSON\.stringify\(\[\{name, score\}\]\)/.test(page), 'the page sends the cleaned name: no angle brackets, 24 characters');
c(/id="playerName"[^>]*maxlength="24"/.test(page), '… and the field takes 24');
const sql = fs.readFileSync(path.join(ROOT, 'game', 'bobai_scores_harden.sql'), 'utf8');
c(/CHECK \(char_length\(btrim\(name\)\) BETWEEN 1 AND 24 AND name !~ '\[<>\]'/.test(sql) && /CHECK \(score BETWEEN 1 AND 100000\)/.test(sql), 'the table itself refuses markup, long names and impossible scores');
c(/NEW\.created_at := now\(\);/.test(sql) && /BEFORE INSERT ON bobai_scores/.test(sql), '… stamps the time itself');
c(/REVOKE ALL ON bobai_scores FROM anon, authenticated;/.test(sql) && /GRANT INSERT \(name, score\) ON bobai_scores TO anon, authenticated;/.test(sql) && !/GRANT (UPDATE|DELETE|ALL)[^;]*bobai_scores[^;]*TO anon/.test(sql), '… and lets the public key read and add a name with a score, nothing else');
process.exitCode = bad ? 1 : 0;
