// BRAIN GAME 6 player counter, worker side (2027-01-02). Written by the game's builder (BRAIN-GAME-6-counter.zip,
// 1 Jan 2027) and taken over almost as it came; ours are the short memory for the totals and the BASE headers.
//
//   GET  /brain-game/count   the totals: { now, today, players, drives, leagues: [9 numbers] }
//   POST /brain-game/count   { id, what: 'open' | 'alive' | 'drive', league: 0..8 } adds a hit, answers with the totals
//
// WHO CALLS IT: the page around the game (brainonbnb.com/brain-game/), never the game itself: the game's policy lets
// it reach nothing on the network. The game tells its page "opened" / "drive ended" by postMessage, the page posts
// here and hands the totals back into the frame.
// WHAT IS STORED (D1 `brain-game-counter`, schema.sql): a random id made in the player's browser, the first and last
// day it was seen, the last time it was seen, the league, and one number for all drives. No name, no IP address, no
// wallet. Anyone can fake a few hits: the numbers are a guide, never a base for prizes.
const ORIGINS = ['https://brainonbnb.com', 'https://www.brainonbnb.com'];
const NOW_MS = 3 * 60 * 1000; // "playing now" = seen in the last 3 minutes
const KEEP_MS = 10 * 1000;    // the totals are read from the database at most this often per isolate
let memo = null, memoAt = 0;

export async function counter(request, env, base = {}) {
  const origin = request.headers.get('Origin');
  const headers = {
    ...base, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin',
    ...(ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' } : {}),
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (!env.DB) return new Response('{}', { status: 503, headers });
  const t = Date.now(), day = new Date(t).toISOString().slice(0, 10);
  if (request.method === 'POST') {
    if (!ORIGINS.includes(origin)) return new Response('{}', { status: 403, headers });
    let b; try { b = await request.json(); } catch { b = null; }
    if (!b || typeof b.id !== 'string' || !/^[0-9a-f-]{36}$/.test(b.id) || !['open', 'alive', 'drive'].includes(b.what)) return new Response('{}', { status: 400, headers });
    const lg = Number.isInteger(b.league) && b.league >= 0 && b.league <= 8 ? b.league : 0; // 0 = Bronze I, 8 = Gold III
    // a drive counts at most once every 5 seconds for one browser
    const old = await env.DB.prepare('SELECT drove FROM players WHERE id = ?').bind(b.id).first();
    const jobs = [env.DB.prepare('INSERT INTO players (id, first, last, seen, league) VALUES (?1, ?2, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET last = ?2, seen = ?3, league = ?4').bind(b.id, day, t, lg)];
    if (b.what === 'drive' && t - (old?.drove || 0) > 5000) jobs.push(
      env.DB.prepare("UPDATE totals SET n = n + 1 WHERE name = 'drives'"), env.DB.prepare('UPDATE players SET drove = ? WHERE id = ?').bind(t, b.id));
    await env.DB.batch(jobs);
    if (!old) memo = null; // a new player sees themselves counted
  } else if (request.method !== 'GET') return new Response('{}', { status: 405, headers });
  if (!memo || t - memoAt > KEEP_MS) {
    const r = await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM players WHERE seen > ?1) AS now, (SELECT COUNT(*) FROM players WHERE last = ?2) AS today,
      (SELECT COUNT(*) FROM players) AS players, (SELECT n FROM totals WHERE name = 'drives') AS drives`).bind(t - NOW_MS, day).first();
    const g = await env.DB.prepare('SELECT league, COUNT(*) AS n FROM players GROUP BY league').all();
    const leagues = Array(9).fill(0); for (const x of g.results) if (x.league >= 0 && x.league <= 8) leagues[x.league] = x.n;
    memo = JSON.stringify({ ...r, leagues }); memoAt = t;
  }
  return new Response(memo, { headers });
}
