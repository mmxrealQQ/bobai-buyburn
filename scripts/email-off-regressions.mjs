// AN AGENT READS THE CONTACT ADDRESS (operator 12.12.2026: "ok, mach das so"): Cloudflare's Email Address Obfuscation
// rewrote every mail link on the pages into /cdn-cgi/l/email-protection#… and the text into "[email protected]" — a
// browser decodes that with script, an agent or crawler does not, so the contact the footer promises was unreadable to
// the readers this site is built for. Cloudflare leaves alone what stands between <!--email_off--> and
// <!--/email_off-->; every mail link of every page stands there. FAIL on the pages before 12.12. (none was wrapped).
//   node scripts/email-off-regressions.mjs            the pages on disk
//   node scripts/email-off-regressions.mjs --live     the same pages as brainonbnb.com serves them
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const DASH = path.join(ROOT, 'dashboard');
let bad = 0; const c = (ok, t) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
// every mail link not directly inside the two comments
export const unwrapped = (html) => [...html.matchAll(/(<!--email_off-->)?<a\s[^>]*href="mailto:[^"]+"[^>]*>[\s\S]*?<\/a>(<!--\/email_off-->)?/g)].filter((m) => !m[1] || !m[2]).length;
c(unwrapped('<p><a href="mailto:a@b.co">Contact</a></p>') === 1, 'the check sees a bare mail link');
c(unwrapped('<p><!--email_off--><a href="mailto:a@b.co">Contact</a><!--/email_off--></p>') === 0, 'and accepts a wrapped one');
const pages = [...fs.readdirSync(DASH).filter((f) => f.endsWith('.html')).map((f) => path.join(DASH, f)), path.join(DASH, 'brain', 'index.html')]
  .filter((p) => /mailto:/.test(fs.readFileSync(p, 'utf8')));
c(pages.length >= 20, `pages with a mail link are found (${pages.length})`);
const open = pages.filter((p) => unwrapped(fs.readFileSync(p, 'utf8')));
c(!open.length, `every mail link on disk stands inside email_off${open.length ? ' — not: ' + open.map((p) => path.basename(p)).join(', ') : ''}`);
// the Brain page is generated: its source must carry the wrap, or the next build drops it
const gen = path.join(ROOT, 'temp', 'newpage', 'build.mjs');
if (fs.existsSync(gen)) c(unwrapped(fs.readFileSync(gen, 'utf8')) === 0, 'the Brain page generator writes its mail link wrapped');
if (process.argv.includes('--live')) {
  for (const p of ['/', '/classic', '/faq', '/board', '/library', '/token', '/ar/', '/ar/faq']) {
    const html = await fetch('https://brainonbnb.com' + p + (p.includes('?') ? '&' : '?') + 'r=' + Date.now()).then((r) => r.text()).catch(() => '');
    const hidden = (html.match(/email-protection|__cf_email__/g) || []).length;
    c(html.includes('mailto:bobai@brainonbnb.ai') && !hidden, `live ${p}: the address is readable without script (${hidden} obfuscated)`);
  }
}
process.exitCode = bad ? 1 : 0;
