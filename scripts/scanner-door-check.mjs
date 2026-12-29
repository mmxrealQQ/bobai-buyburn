#!/usr/bin/env node
// THE SCANNER'S SEARCH DOOR, ON A RUNNING SITE (2026-12-26; shared/token-index.js, the route in dashboard/_worker.js).
// Reads only. What it holds a site to: a token of the published list has a page with its own title, description,
// canonical address and the measured sentences in the HTML, without noindex, and is in the sitemap; any other address
// is the scanner with noindex and is NOT in the sitemap; the page's files load from the root.
//
//   node scripts/scanner-door-check.mjs                                   live (brainonbnb.com)
//   node scripts/scanner-door-check.mjs https://svc-preview.bobai-dashboard.pages.dev
// On a site without the door (live on 26.12., before it went on) two points fail, the list (404) and the address
// outside it (404): with no list there is no token to hold a page to. That is the proof this check sees the difference.
const BASE = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/.test(BASE)) { console.error('give the site as https://host, nothing else'); process.exit(2); }
const UA = { 'user-agent': 'brainonbnb-test scanner-door-check' };
const get = async (p, o = {}) => { const r = await fetch(BASE + p, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(20000), ...o }); return { status: r.status, loc: r.headers.get('location'), link: r.headers.get('link') || '', text: r.status < 300 || r.status >= 400 ? await r.text() : '' }; };
let pass = 0, fail = 0;
const ok = (name, cond, got = '') => { if (cond) { pass++; console.log(`PASS  ${name}`); } else { fail++; console.log(`FAIL  ${name}${got !== '' ? `  → ${String(got).slice(0, 220)}` : ''}`); } };
const tag = (html, re) => (html.match(re) || [])[1] || '';
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const idx = await get('/api-token-index.json');
let list = null; try { list = JSON.parse(idx.text); } catch { /* not there */ }
ok('the published list answers as JSON with tokens', idx.status === 200 && Array.isArray(list?.tokens) && list.tokens.length > 0, `${idx.status} ${idx.text.slice(0, 80)}`);
const tokens = list?.tokens || [];
const fresh = tokens.filter((t) => Date.now() - Date.parse(t.at) < 3 * 86400e3);
const sm = await get('/sitemap.xml');
const inMap = new Set([...sm.text.matchAll(/<loc>https:\/\/brainonbnb\.com\/scanner\/(0x[0-9a-f]{40})<\/loc>/g)].map((m) => m[1]));
ok('the sitemap names exactly the tokens of the list that are still fresh', inMap.size === fresh.length && fresh.every((t) => inMap.has(t.a)), `${inMap.size} in the sitemap, ${fresh.length} fresh in the list`);

for (const t of fresh.slice(0, 3)) {
  const p = await get('/scanner/' + t.a), h = p.text, name = `${t.s} ${t.a.slice(0, 8)}`;
  const title = decode(tag(h, /<title>([^<]*)<\/title>/)), desc = decode(tag(h, /<meta name="description" content="([^"]*)"/));
  ok(`${name}: 200 and a title of its own`, p.status === 200 && title.includes(t.s) && /on BNB Chain: tax, sell check, liquidity$/.test(title), `${p.status} ${title}`);
  ok(`${name}: the description carries the address, the block and no advice`, desc.includes(t.a) && desc.includes(`block ${t.block}`) && /Not advice\.$/.test(desc), desc);
  ok(`${name}: names itself as the one address, no noindex`, h.includes(`<link rel="canonical" href="https://brainonbnb.com/scanner/${t.a}">`) && !/name="robots"[^>]*noindex/.test(h) && (h.match(/rel="canonical"/g) || []).length === 1, tag(h, /rel="canonical" href="([^"]*)"/));
  const facts = [...h.matchAll(/<p class="muted"[^>]*>([^<]*)<\/p>/g)].map((m) => decode(m[1]));
  ok(`${name}: the measured sentences stand in the HTML`, h.includes('id="sc-door-facts"') && facts.some((f) => f === `Contract: ${t.a}`) && facts.some((f) => /^Selling: /.test(f)) && facts.some((f) => /^Transfer tax: /.test(f)) && facts.some((f) => f.startsWith(`Measured at block ${t.block} on `)), facts.slice(0, 3).join(' | '));
  ok(`${name}: the headline names the token`, /<h1>What would buying <em>[^<]+<\/em> really cost\?<\/h1>/.test(h), tag(h, /(<h1>.*?<\/h1>)/));
  ok(`${name}: style and scripts are named from the root`, /href="\/styles\.css\?v=\d+"/.test(h) && /src="\/scanner\.js\?v=\d+"/.test(h) && !/(href|src)="(styles\.css|scanner\.js|scanner-private\.js|favicon\.png|logo)/.test(h));
  ok(`${name}: the card of this token for a link preview`, h.includes(`content="https://brainonbnb.com/og/scan/${t.a}.png"`));
  if (fresh.length > 1) ok(`${name}: names other measured tokens`, /id="sc-door-more"/.test(h) && [...h.matchAll(/href="\/scanner\/(0x[0-9a-f]{40})"/g)].some((m) => m[1] !== t.a && fresh.some((x) => x.a === m[1])));
}
// 29.12.: who can take the liquidity stands first; no preload of a file that is not there; our own page has a way to buy
{
  const pulled = fresh.find((t) => t.lp_wallet >= 50);
  if (pulled) {
    const h = (await get('/scanner/' + pulled.a)).text, desc = decode(tag(h, /<meta name="description" content="([^"]*)"/)), claim = decode(tag(h, /class="hx-claim"[^>]*>([^<]*)</));
    ok(`${pulled.s}: the description says first that the liquidity can be withdrawn`, /: [\d.]+% of the liquidity can be withdrawn by the wallets holding the LP, /.test(desc) && !/LP 0% burned/.test(desc), desc);
    ok(`${pulled.s}: … and so does the claim under the headline`, /of the liquidity can be withdrawn by the wallets holding the LP/.test(claim), claim);
  } else console.log('note  no page of the list has half its LP in wallets today: the warning is not checked on this site');
  const own = '0x245c386dcfed896f5c346107596141e5edcbffff';
  if (fresh.some((t) => t.a === own)) {
    const p = await get('/scanner/' + own);
    ok('a token page sends no preload header for a file one folder too deep', !/<(?!\/|https?:)[^>]*>;\s*rel="?preload/.test(p.link), p.link);
    ok('our own token’s page has a way to buy', /id="sc-door-buy"[^>]*><a href="\/buy\?from=scanner-token">/.test(p.text));
    ok('… and it is the first the line on /scanner names', fresh[0].a === own, fresh[0].s);
    const who = [...p.text.matchAll(/<p class="muted"[^>]*>([^<]*)<\/p>/g)].map((m) => decode(m[1])).find((f) => f.startsWith('Who holds'));
    ok('… its liquidity sentence does not read 0% everywhere', !!who && !/ 0% burned, 0% locked, 0% in wallets that can withdraw it\.$/.test(who), who);
  }
}
if (fresh[0]) {
  const up = await get('/scanner/0x' + fresh[0].a.slice(2).toUpperCase());
  ok('an address in capitals is sent to the one address', up.status === 301 && (up.loc || '').endsWith('/scanner/' + fresh[0].a), `${up.status} ${up.loc}`);
}
// an address that is in no list: the scanner, filled in by its script, not for a search engine
const OUT = '0x00000000000000000000000000000000000000aa';
const o = await get('/scanner/' + OUT);
ok('an address outside the list: the scanner with noindex, no figures of ours', o.status === 200 && /name="robots" content="noindex"/.test(o.text) && !o.text.includes('id="sc-door"') && /<h1>What would buying this token/.test(o.text) && o.text.includes('href="https://brainonbnb.com/scanner"'), `${o.status} ${tag(o.text, /<title>([^<]*)/)}`);
ok('… and it is not in the sitemap', !inMap.has(OUT));
const bad = await get('/scanner/not-an-address');
ok('/scanner/<not an address> is a 404, noindex', bad.status === 404 && /name="robots" content="noindex"/.test(bad.text), bad.status);
const plain = await get('/scanner');
ok('/scanner itself is as it was: its own title, canonical /scanner, no door block', plain.status === 200 && /<title>Pool Scanner/.test(plain.text) && plain.text.includes('<link rel="canonical" href="https://brainonbnb.com/scanner">') && !plain.text.includes('sc-door'), plain.status);
// the line that names the token pages (2026-12-26): the newest thirty of the fresh list, each a link, after the note
{
  const line = tag(plain.text, /(<p class="muted" id="sc-measured"[\s\S]*?<\/p>)/), linked = [...line.matchAll(/href="\/scanner\/(0x[0-9a-f]{40})"/g)].map((m) => m[1]);
  const want = fresh.slice(0, 30).map((t) => t.a);
  ok('/scanner names the token pages: the newest thirty of the list, each once', linked.length === want.length && want.length > 0 && want.every((a, i) => linked[i] === a), `${linked.length} linked, ${want.length} expected`);
  ok('… the line stands after the note, not above the tool', line !== '' && plain.text.indexOf('id="sc-measured"') > plain.text.indexOf('id="sc-note"') && plain.text.indexOf('id="sc-note"') > plain.text.indexOf('id="sc-in"'));
  const withTok = await get('/scanner?token=0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82');
  ok('… and /scanner?token= is as it was, without the line', withTok.status === 200 && !withTok.text.includes('sc-measured'), withTok.status);
}

console.log(`\nscanner door on ${BASE}: ${pass} pass, ${fail} FAIL`);
process.exitCode = fail ? 1 : 0;
