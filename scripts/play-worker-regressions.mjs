#!/usr/bin/env node
// The play worker (worker-play/play.js, 2026-12-31), offline with a stand-in KV: a builder's game on its own address.
// Who may write (two keys, nobody else), one file for two hands (X-Base), what the served game may do, and that the
// site frames it and names it where the other games are named.
//   node scripts/play-worker-regressions.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { handlePlay, GAME_CSP, SLOTS, MAX_BYTES, KEEP, readUpload } from '../worker-play/play.js';

const ROOT = path.resolve(import.meta.dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? '  ok    ' : '  FAIL  ') + name + (cond || !extra ? '' : ' — ' + extra)); if (!cond) fails++; };

const store = new Map();
const KV = { async get(k, t) { const v = store.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { store.set(k, v); }, async delete(k) { store.delete(k); } };
const BK = crypto.randomBytes(32).toString('base64url'), TK = crypto.randomBytes(32).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const env = { PLAY: KV, KEY_SHA256_BRAIN_GAME: sha(BK), KEY_SHA256_BRAIN_GAME_TEAM: sha(TK) };
const call = async (method, p, { key, body, headers = {}, e = env } = {}) => {
  const res = await handlePlay(new Request('https://play.example' + p, { method, headers: { ...(key ? { authorization: 'Bearer ' + key } : {}), ...headers }, body }), e);
  const text = await res.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: res.status, j, text, h: res.headers };
};
const GAME = (n) => `<!DOCTYPE html><html><title>g${n}</title><script>1</script></html>`;

// nobody without a key
let r;
for (const [m, p] of [['POST', '/brain-game/upload'], ['GET', '/brain-game/versions'], ['GET', '/brain-game/file'], ['POST', '/brain-game/restore?id=x']]) {
  r = await call(m, p, { body: m === 'POST' ? GAME(0) : undefined }); ok(`${m} ${p} without a key: 401`, r.status === 401);
  r = await call(m, p, { key: crypto.randomBytes(32).toString('base64url'), body: m === 'POST' ? GAME(0) : undefined }); ok(`… and with a wrong key: 401`, r.status === 401);
}
r = await call('POST', '/brain-game/upload', { key: BK, body: GAME(0), e: { PLAY: KV } }); ok('no hash set: no key opens anything', r.status === 401);
r = await call('POST', '/brain-game/upload', { key: '', body: GAME(0), e: { PLAY: KV, KEY_SHA256_BRAIN_GAME: '' } }); ok('an empty hash and an empty key: 401', r.status === 401);
ok('nothing was stored by any of these', store.size === 0);
r = await call('OPTIONS', '/brain-game/upload', { headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
ok('no CORS answer: another site\'s script cannot call the worker', ![...r.h.keys()].some((k) => k.startsWith('access-control')));
r = await call('GET', '/other'); ok('an unknown slot: 404', r.status === 404);
r = await call('GET', '/__proto__/edit'); ok('a slot name from the prototype: 404', r.status === 404);

// what may be uploaded
ok('an upload must be an HTML document', !!readUpload(new TextEncoder().encode('hello').buffer).error && !!readUpload(new ArrayBuffer(0)).error && !!readUpload(new Uint8Array([0xff, 0xfe, 0x00]).buffer).error && readUpload(new TextEncoder().encode(GAME(1)).buffer).text === GAME(1));
ok(`… of at most ${MAX_BYTES / 1048576} MB`, !!readUpload(new ArrayBuffer(MAX_BYTES + 1)).error);

// the builder publishes, the game is served closed off
r = await call('GET', '/brain-game'); ok('before the first upload: a plain note, no error', r.status === 200 && r.text.includes('no version is live yet'));
r = await call('POST', '/brain-game/upload', { key: BK, body: GAME(1), headers: { 'x-note': 'first' } });
const v1 = r.j?.live; ok('the builder uploads: live, and the version says who', r.status === 200 && r.j.you === 'builder' && r.j.versions[0].by === 'builder' && r.j.versions[0].note === 'first');
ok('the keys are nowhere in the store', ![...store.entries()].some(([k, v]) => (k + v).includes(BK) || (k + v).includes(TK)));
r = await call('GET', '/brain-game'); const csp = r.h.get('content-security-policy') || '';
ok('the game is served byte for byte', r.text === GAME(1) && (r.h.get('content-type') || '').startsWith('text/html'));
ok('… with no way out: no requests, no outside script, no form, no frame, no worker', csp === GAME_CSP && /default-src 'none'/.test(csp) && /connect-src 'none'/.test(csp) && /script-src 'unsafe-inline'(;|$)/.test(csp) && /form-action 'none'/.test(csp) && /frame-src 'none'/.test(csp) && /worker-src 'none'/.test(csp) && /base-uri 'none'/.test(csp) && /object-src 'none'/.test(csp));
ok('… only in a frame of our own site, and it cannot move the page around it', /frame-ancestors https:\/\/brainonbnb\.com https:\/\/\*\.bobai-dashboard\.pages\.dev(;|$)/.test(csp) && /sandbox [^;]*allow-scripts/.test(csp) && !/allow-top-navigation|allow-forms|allow-modals|allow-downloads/.test(csp));
ok('… the only outside hosts are the two of Google Fonts, for styles and fonts', (csp.match(/https:\/\/[^\s;]+/g) || []).sort().join() === 'https://*.bobai-dashboard.pages.dev,https://brainonbnb.com,https://fonts.googleapis.com,https://fonts.gstatic.com');
r = await call('GET', '/brain-game', { headers: { 'sec-fetch-dest': 'document' } }); ok('opened as a page of its own it goes to its page on brainonbnb.com', r.status === 302 && r.h.get('location') === SLOTS['brain-game'].page);

// one file, two hands
r = await call('GET', '/brain-game/file', { key: TK }); ok('the team downloads the live file and learns its id', r.text === GAME(1) && r.h.get('x-version') === v1 && r.h.get('x-live') === 'true');
await new Promise((res) => setTimeout(res, 1100));
r = await call('POST', '/brain-game/upload', { key: TK, body: GAME(2), headers: { 'x-base': v1 } }); const v2 = r.j?.live;
ok('the team uploads on that base: live, marked as the team\'s', r.status === 200 && r.j.you === 'team' && r.j.versions[0].by === 'team' && v2 !== v1);
r = await call('POST', '/brain-game/upload', { key: BK, body: GAME(3), headers: { 'x-base': v1 } });
ok('the builder, still on the old base, is refused with 409 and told what to do', r.status === 409 && r.j.live === v2 && r.j.live_by === 'team' && /X-Base/.test(r.j.do));
r = await call('POST', '/brain-game/upload', { key: BK, body: GAME(3) }); ok('an upload that names no base is refused too', r.status === 409);
r = await call('GET', '/brain-game'); ok('… and the team\'s version is still the live one', r.text === GAME(2));
await new Promise((res) => setTimeout(res, 1100));
r = await call('POST', '/brain-game/upload', { key: BK, body: GAME(3), headers: { 'x-base': 'force' } }); ok('"X-Base: force" replaces knowingly', r.status === 200 && r.j.versions.length === 3);
r = await call('POST', '/brain-game/restore?id=' + v1, { key: TK }); ok('an older version can be made live again', r.status === 200 && r.j.live === v1 && (await call('GET', '/brain-game')).text === GAME(1));
r = await call('POST', '/brain-game/restore?id=../meta', { key: TK }); ok('a made-up version id: 404', r.status === 404);
{ const meta = JSON.parse(store.get('g:brain-game:meta')); for (let i = 0; i < KEEP + 3; i++) meta.versions.unshift({ id: 'old' + i, at: '2026-01-01T00:00:00Z', by: 'builder', bytes: 1, sha256: 'x' }), store.set('g:brain-game:v:old' + i, 'x');
  store.set('g:brain-game:meta', JSON.stringify(meta)); await new Promise((res) => setTimeout(res, 1100));
  r = await call('POST', '/brain-game/upload', { key: BK, body: GAME(4), headers: { 'x-base': 'force' } });
  ok(`only the last ${KEEP} versions are kept, the rest is deleted`, r.j.versions.length === KEEP && [...store.keys()].filter((k) => k.includes(':v:')).length === KEEP); }

// the pages for the builder
r = await call('GET', '/brain-game/how'); ok('the how-to is plain text with the commands and no key', r.status === 200 && r.text.includes('X-Base') && r.text.includes('/brain-game/upload') && !r.text.includes(BK) && !r.text.includes(TK));
r = await call('GET', '/brain-game/edit'); ok('the builder\'s page cannot be framed and keeps the key in no storage', r.h.get('x-frame-options') === 'DENY' && /frame-ancestors 'none'/.test(r.h.get('content-security-policy')) && !/localStorage|sessionStorage|document\.cookie/.test(r.text));

// the worker holds nothing else, and the repository holds no key
// the player counter (counter.js, 2027-01-02): open to the game's page only, numbers only, with a stand-in database
{ const players = new Map(); let drives = 0, reads = 0;
  const stmt = (sql, a = []) => ({ bind: (...b) => stmt(sql, b),
    run() { if (sql.startsWith('INSERT INTO players')) { const o = players.get(a[0]); players.set(a[0], { first: o?.first || a[1], last: a[1], seen: a[2], league: a[3], drove: o?.drove || 0 }); } else if (sql.startsWith('UPDATE totals')) drives++; else if (sql.startsWith('UPDATE players SET drove')) players.get(a[1]).drove = a[0]; },
    async first() { if (sql.startsWith('SELECT drove')) return players.get(a[0]) || null; reads++; const v = [...players.values()]; return { now: v.filter((p) => p.seen > a[0]).length, today: v.filter((p) => p.last === a[1]).length, players: v.length, drives }; },
    async all() { const g = new Map(); for (const p of players.values()) g.set(p.league, (g.get(p.league) || 0) + 1); return { results: [...g].map(([league, n]) => ({ league, n })) }; } });
  const DB = { prepare: (sql) => stmt(sql), async batch(jobs) { for (const j of jobs) j.run(); } }, ce = { ...env, DB }, O = { origin: 'https://brainonbnb.com', 'content-type': 'application/json' };
  const id = crypto.randomUUID(), post = (b, headers = O, e = ce) => call('POST', '/brain-game/count', { body: JSON.stringify(b), headers, e });
  r = await post({ id, what: 'open', league: 2 }, { origin: 'https://evil.example' }); ok('the counter takes a hit only from the game\'s page: another site gets 403 and no CORS header', r.status === 403 && !r.h.get('access-control-allow-origin') && players.size === 0);
  r = await post({ id, what: 'open', league: 2 }, {}); ok('… and a call without an origin too', r.status === 403 && players.size === 0);
  for (const bad of [{ id: 'x', what: 'open' }, { id, what: 'win' }, { id: 7, what: 'open' }, null]) { r = await post(bad); if (r.status !== 400) ok('a hit that is not {id, what}: 400', false, JSON.stringify(bad)); }
  ok('a malformed hit stores nothing', players.size === 0);
  r = await post({ id, what: 'open', league: 2 }); ok('a player opens the game: counted once, in their league', r.status === 200 && r.j.now === 1 && r.j.today === 1 && r.j.players === 1 && r.j.drives === 0 && r.j.leagues.join() === '0,0,1,0,0,0,0,0,0' && r.h.get('access-control-allow-origin') === 'https://brainonbnb.com');
  r = await post({ id, what: 'alive', league: 99 }); ok('the same browser again is the same player; a league out of range is Bronze I', players.size === 1 && players.get(id).league === 0);
  await post({ id, what: 'drive', league: 2 }); await post({ id, what: 'drive', league: 2 }); ok('a drive counts, a second one within 5 seconds does not', drives === 1);
  ok('what is stored for a player: two days, a time, a league, the last drive. Nothing else', Object.keys(players.get(id)).sort().join() === 'drove,first,last,league,seen');
  const before = reads; for (let i = 0; i < 5; i++) await call('GET', '/brain-game/count', { e: ce }); ok('the totals are open to read and come from a short memory, not from the database each time', reads - before <= 1);
  r = await call('GET', '/brain-game/count'); ok('no database bound: 503, the game goes on without numbers', r.status === 503);
  r = await call('PUT', '/brain-game/count', { e: ce }); ok('any other method: 405', r.status === 405);
}

const toml = read('worker-play/wrangler.toml');
ok('the worker has its own KV, the counter\'s own database and no other binding, secret or route', (toml.match(/^\[\[?[\w.]+\]?\]$/gm) || []).join() === '[[kv_namespaces]],[[d1_databases]],[vars]' && /binding = "DB"\ndatabase_name = "brain-game-counter"/.test(toml) && !/route|service|durable/i.test(toml));
ok('wrangler.toml carries two SHA-256 hashes, nothing that could be a key', (toml.match(/^KEY_SHA256_\w+ = "[0-9a-f]{64}"$/gm) || []).length === 2 && !/Bearer/.test(toml));

// the site: framed where the other games are, named in both lists, let in by the policy
const page = read('dashboard/brain-game/index.html'), H = read('dashboard/_headers'), W = read('dashboard/_worker.js'), bj = read('dashboard/brain/brain.js'), ej = read('dashboard/brain/embed.js');
ok('the page frames the worker\'s game, sandboxed, without top navigation', /<iframe class="bg-f" src="https:\/\/bobai-play\.bobbuildonbnb\.workers\.dev\/brain-game"[^>]*sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"/.test(page));
ok('every CSP of the site lets the play worker into a frame and lets the page call its counter, and nothing else', H.split('\n').filter((l) => l.includes('Content-Security-Policy:')).every((l) => /frame-src 'self' https:\/\/bobai-xmas\.bobbuildonbnb\.workers\.dev https:\/\/bobai-play\.bobbuildonbnb\.workers\.dev;/.test(l) && /connect-src [^;]*https:\/\/bobai-xmas\.bobbuildonbnb\.workers\.dev https:\/\/bobai-play\.bobbuildonbnb\.workers\.dev /.test(l) && l.split('bobai-play').length === 3));
ok('the page counts on the worker and hands the totals only to the game\'s frame', /const PLAY = 'https:\/\/bobai-play\.bobbuildonbnb\.workers\.dev', URL_ = PLAY \+ '\/brain-game\/count';/.test(page) && /e\.origin !== PLAY \|\| e\.source !== frame\(\)\?\.contentWindow/.test(page) && /postMessage\(\{ game: 'brain-game-6', event: 'counts', [^}]*\}, PLAY\)/.test(page) && !/postMessage\([^\n]*'\*'\)/.test(page));
ok('it opens in the window like the other games: both lists, the app list, a name, a route', [bj, ej].every((s) => /PAGES = [^\n]*\|game\|brain-game\|worldcup\|/.test(s)) && /APPS = \/\^\\\/\(brainscreener\|game\|brain-game\|worldcup\)/.test(ej) && /'brain-game': 'Brain Game 6'/.test(bj) && /\(brainscreener\|game\|brain-game\|worldcup\)\(\\\/\|\$\)\/\.test\(url\.pathname\)/.test(W) && read('dashboard/_routes.json').includes('"/brain-game/"'));
ok('it has a place of its own on both front pages (the strip under the eight apps), and is named once there', ['dashboard/index.html', 'dashboard/brain/index.html'].every((f) => { const h = read(f); return /<a class="ec-play fi" href="brain-game\/">[\s\S]*?brain-game\/island-520\.webp[\s\S]*?<div class="ec-top"><img src="brain-game\/icon-96\.webp"[^>]*><h3>Brain Game 6<\/h3><\/div>[\s\S]*?<\/a>\s*<p class="ec-more fi"><span>Also built here<\/span>/.test(h) && h.split('href="brain-game/"').length === 2; }) && fs.existsSync(path.join(ROOT, 'dashboard/brain-game/island-520.webp')) && /a\.ec, a\.ec-also, a\.ec-play/.test(bj));
{ const ar = JSON.parse(read('dashboard/i18n/ar.json')).t, zh = JSON.parse(read('dashboard/i18n/zh.json')).t;
  const keys = ['Race a brain, build an island and climb the leagues. Every building is a real part of this ecosystem. Built by a community builder. Test version: balances are simulated, no wallet is connected.', 'Built by a community builder. Test version: balances are simulated, no wallet is connected.'];
  ok('its sentences have their Arabic and their Chinese', keys.every((k) => /[\u0600-\u06FF]/.test(ar[k] || '') && /[\u4E00-\u9FFF]/.test(zh[k] || '')) && keys.every((k) => page.includes(k) || read('dashboard/index.html').includes(k))); }

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
