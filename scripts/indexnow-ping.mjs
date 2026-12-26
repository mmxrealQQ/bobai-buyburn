#!/usr/bin/env node
// IndexNow for the Brain Board's library pages (2026-10-27). New entries by verified writers are announced by the board
// itself (worker-agent/board.js, indexNow); this announces the pages that were there before, or all of them again after
// a change to the page itself. One POST to api.indexnow.org, shared with Bing, Yandex and the others.
//
//   node scripts/indexnow-ping.mjs            dry run: lists what it would announce
//   node scripts/indexnow-ping.mjs --confirm  announces it and prints the answer (200/202 = taken)
//   --pages   the site's own pages instead (2026-11-04: their HTML now carries what a crawler used to miss — the tax split,
//             the bar, the records — so they are worth a fresh read), plus the doors for agents (/llms.txt, /openapi.json, /api/)
//   --tokens  the scanner's token pages instead (2026-12-26): /scanner and every /scanner/<address> of the list the LIVE
//             site serves (api-token-index.json) that still counts, so only what a crawler would find indexable is
//             announced. The Plaza chain runs this after its deploy, once a day: the figures of each page are new then.
import { INDEXNOW_KEY, indexNow } from '../worker-agent/board.js';
import { typeMatches } from '../shared/plaza-board.js';

const confirm = process.argv.includes('--confirm');
const key = await fetch(`https://brainonbnb.com/${INDEXNOW_KEY}.txt`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
if (key.trim() !== INDEXNOW_KEY) { console.error(`the key file https://brainonbnb.com/${INDEXNOW_KEY}.txt does not hold the key — deploy the site first`); process.exit(1); }
const PAGES = ['/', '/classic', '/token', '/scanner', '/registry', '/services', '/defi', '/board', '/nft/', '/jobs', '/settle', '/venus', '/screener', '/pass', '/set-and-earn', '/advantage', '/pancakeswap', '/archive', '/api/', '/openapi.json', '/llms.txt'];
const tokenPages = async () => {
  const j = await fetch('https://brainonbnb.com/api-token-index.json', { headers: { 'user-agent': 'brainonbnb-indexnow' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!j || !Array.isArray(j.tokens)) { console.error('the live site serves no token list (api-token-index.json): nothing announced'); process.exit(1); }
  const fresh = j.tokens.filter((t) => /^0x[0-9a-f]{40}$/.test(t?.a || '') && Date.now() - Date.parse(t.at) <= 3 * 86400e3);
  return ['https://brainonbnb.com/scanner', ...fresh.map((t) => `https://brainonbnb.com/scanner/${t.a}`)];
};
const urls = process.argv.includes('--tokens') ? await tokenPages()
  : process.argv.includes('--pages') ? PAGES.map((x) => 'https://brainonbnb.com' + x)
  : await fetch('https://agent.brainonbnb.com/board?type=library&limit=200').then((r) => r.json()).then((j) => ['https://brainonbnb.com/board', ...j.threads.filter((t) => typeMatches(t, 'library')).map((t) => `https://brainonbnb.com/board/${t.id}`)]);
console.log(`${confirm ? 'ANNOUNCING' : 'DRY RUN — nothing sent'}: ${urls.length} pages`);
for (const u of urls.slice(0, 5)) console.log('  ' + u);
if (urls.length > 5) console.log(`  … and ${urls.length - 5} more`);
// ends with process.exitCode, not process.exit (26.12.: the dry run printed its list and then aborted with "Assertion
// failed … UV_HANDLE_CLOSING" while a fetch was closing, exit 127: in the chain that reads as a failed step)
if (confirm) {
  const r = await indexNow(urls);
  console.log(`IndexNow answered ${r.status} for ${r.sent} pages${r.status === 200 || r.status === 202 ? ` — taken by ${r.by}` : ` — not taken (${(r.tried || []).join(', ')})`}`);
  process.exitCode = r.status === 200 || r.status === 202 ? 0 : 1;
}
