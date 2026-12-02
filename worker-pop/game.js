// BRAIN POP DAILY (2026-11-06, operator: "make the game really viral — a real highscore and real gameplay"; "do 1 and 2").
// The pure part: the day's plan, the names, and the check of a finished run. No I/O here, so node can test it
// (worker-pop/test.mjs) and the worker and the test run the very same code.
//
// THE PLAN IS THE SERVER'S. Every visitor plays the same 60 seconds a day: which creature comes when, how it moves, how
// long it can be hit, which one is golden. The terminal fetches the plan and plays it as it is; it never makes its own.
// THE SCORE IS THE SERVER'S TOO. The browser sends only "creature i, hit at t ms"; the score is counted here again with the
// terminal's own rules (most 5, the rocket snail 10, the kaiju 50 after six hits, golden x5, a pop within 2.2 s of the one
// before raises the combo up to x10). A pop outside its creature's time in sight, twice the same, faster than a hand, or a
// run sent before its minute was over, does not count. Where on the screen a creature was the server cannot know, so a
// perfect bot could still reach the day's maximum — it cannot go past it, and an equal score ranks by who sent it first.

export const RUN_MS = 60000;
export const FIRST_DAY = '2026-11-06';
// SEASON 1 (operator, 6.11.): a board for every day from 6 to 30 Nov; its overall #1 took the prize pool. Its final
// overall board stays as it finished (scope=season).
export const LAST_DAY = '2026-11-30';
// DAILY BOARDS FOR GOOD (operator 2.12.2026: "the brain pop game should go on being playable in the ecosystem", choice
// "daily boards forever"): from 1 Dec a new daily board every day, no prize, only glory; the all-time board counts the
// runs from this day on, so nobody passes the paid season-1 winner on the season's own board.
export const FOREVER_FROM = '2026-12-01';
export const seasonOver = () => false; // nothing ends any more (kept for old callers: the answers still carry the key)
export const askedDay = (d, today) => d || today;
// the creatures and their moves, as the terminal's CREW (snail and kaiju come at fixed beats, not from this list)
export const CREW = { octo: ['fly', 'pop', 'spin', 'float'], bulb: ['run'], astro: ['float', 'spin'], fridge: ['run', 'pop', 'rise'], sock: ['rise', 'pop'],
  shrimp: ['run', 'pop', 'spin'], eyeball: ['run', 'pop'], duck: ['fly', 'zoom'], banana: ['pop', 'rise', 'zoom'], pigeon: ['fly'], cactus: ['run', 'pop', 'rise'],
  pizza: ['run', 'spin', 'zoom'], washer: ['run', 'pop', 'spin'], dj: ['pop', 'rise', 'run'] };
// how long each move keeps a creature in reach (ms); the terminal sets the same duration on its animation
export const LIFE = { run: 4600, fly: 5600, float: 6500, spin: 3200, pop: 2900, rise: 4000, zoom: 1500, snail: 2800, kaiju: 9000 };
export const PTS = { snail: 10, kaiju: 50 }, BASE = 5, GOLD = 5, COMBO_MS = 2200, COMBO_MAX = 10, KAIJU_HP = 6;
// names without free text: nobody can write anything on the board, they pick from these
export const ADJ = ['TURBO', 'GALAXY', 'MEGA', 'ULTRA', 'SPICY', 'COSMIC', 'NEON', 'ATOMIC', 'SNEAKY', 'HYPER', 'FUNKY', 'LASER', 'DISCO', 'ROCKET', 'GOLDEN', 'CHAOS'];
// 7.11. (operator: "take the Italian style out"): English degen words, same places (a stored [a, b, n] keeps working)
export const NOUN = ['LUMACONE', 'CERVELLINO', 'DEGEN', 'BANANINO', 'WHALE', 'PICCIONE', 'JEET', 'PIZZETTA', 'RUGPULLER', 'OCCHIONE', 'BAGHOLDER', 'NEURONAUTA', 'GIGACHAD', 'TARTARUGA', 'MOONBOY', 'SPAGHETTOPO'];
// AN OWN NAME TOO, BRAINROTTED (operator, 6.11.: "can't one type one's own name?" — "and when it is saved, brainrot it:
// the same name made into a pet name that is a brainfuck, like mmx_QQ and something funny with mmx_QQ"): letters, digits
// and _ (3 to 16, as typed), so no link can ever stand on the board (no dot, no slash, no space); a short block list for
// insults and for names that pose as us; the name goes into one of these, picked by the player (v); the operator can
// still hide one (POST /api/pop/hide with the admin key)
// 7.11. (operator: "the name has to MELT into one name like the first ones, rather fewer but really funny"): the first 14 are
// the 6.11. forms on their old places; the rest melt the name into a crypto degen word (some NSFW), Italian brainrot style.
// A player keeps an index (v): a list that got shorter wraps around (nameOf, myName), so no stored name ever breaks.
export const ROT = ['Il Grande {N}one', '{N}ini Cervellini', 'Barone {N}elli', '{N}ino Lobotomino', 'Signor {N}etti Spaghetti', 'Capitano {N} Neuronauta', '{N}accio Discotecaccio',
  'Don {N}otto Pizzotto', 'Mega {N}ella Mozzarella', '{N}one Gigacervellone', 'Papa {N}uccio Bombardiro', 'Dottor {N} Senza Neuroni', '{N}ito Turbolito', 'La Leggenda {N}ina',
  '{N}ino Rugpullino', '{N}one Bagholderone', '{N}accio Pumpaccio Dumpaccio', '{N}etto Shitcoinetto', '{N}ella Lamborghinella',
  '{N}otto Liquidotto', '{N}uccio Degenuccio', '{N}ito Jeetito', '{N}one Moonboyone', '{N}ino Gasolino', '{N}ini Copiumini',
  '{N}ella Hopiumella', '{N}otto Mangiawickotto', 'Ser {N}ini Leveraggini', '{N}ona Gyattona', '{N}ino Rizzino',
  '{N}ella Tettarella', '{N}one Culone', '{N}ino Pisellino', '{N}accio Sculacciaccio', '{N}etto Mutandetto',
  '{N}ona Bunga Bungona', '{N}one Sugar Paparone', '{N}ino Orgasmino Verde', '{N}ella MILFarella', 'Nonna {N}ina Perizomina',
  // 7.11. (operator: "great, a few more of those")
  '{N}etto Airdropetto', '{N}ino Whalino', '{N}accio Rektaccio', '{N}ona Stakingona', '{N}otto Memecoinotto', '{N}ello FOMOnello',
  '{N}ino Slippagino', '{N}ella Sniperella', '{N}uccio Honeypottuccio', '{N}one Ruggatone', '{N}ino Bottino', '{N}ito Wenlambito',
  '{N}ino Manine di Carta', '{N}ella Spogliarella', '{N}one Arrapatone', '{N}ino Bagnatino', '{N}ino Sculacciatino',
  '{N}ino Leccapiedino', '{N}one Viagrone Verde', '{N}ella Bikinella', '{N}ino Preservativino', '{N}ella Culona Pumpona',
  // 7.11. (operator: "in English too, crypto degen shit"): melted the English memecoin way
  'Baby {N}inu 1000x', 'Safe{N}moon', '{N}coin Classic', 'Dogwif{N}', '{N}GPT Turbo Inu', '{N}y McRugface',
  'Lil {N}y Bagz', 'Sir {N}alot the Rekt', '{N}inator Exit 3000', '{N}zilla Wen Lambo', '{N}ster the Shitcoinster', 'Big {N}y Dumpy',
  '{N}stein Degenstein', 'Rugpull{N}ski', '{N}ski Bagholderski', '{N}son McPump', 'Ape{N} Jeetface', '{N}69 Moonshot Inu',
  '{N}ussy Liquidity', '{N}ussy Pumpussy', 'Daddy {N}ussy Gainz', '{N}boner Greencandle', '{N}dong Moonshot', 'Thot{N} the Airdrop',
  // 7.11. (operator: "more English, more NSFW degen crypto shit")
  'Horny{N} Moonboy', '{N}tits McLiquidity', '{N}dick Diamondhands', 'Milf{N} Staking', 'Step{N} Got Rugged', '{N}fap Fapcoin',
  'Only{N}Fans Airdrop', '{N}hub Premium Degen', '{N}69420 Inu', 'Sugar{N}daddy Whale', '{N}gasm Greencandle', 'Cum{N} to the Moon',
  '{N}thicc Bagholder', 'Gyatt{N} Gainz', '{N}bussy Liquidity', '{N}nut No Stop Loss', 'Edging{N} the ATH', '{N}hard Pumpenstein',
  'Lick{N} the Chart', 'Rizz{N} the Rugger', 'Naked{N} Margin Call', 'Spanky{N} McDump', 'Booty{N} Bagz', '{N}horny Shortsqueeze',
  'Kinky{N} the Whale', '{N}ballz Diamond Edition',
  // 7.11. (operator: "more of those")
  '{N}pegging the Peg', 'Depeg{N} Daddy', 'Throbbing{N} Bull Run', 'Copetrader{N}', '{N}moan Bear Market', 'Wet{N} Wallet',
  '{N}strap 100x Leverage', 'Simp{N} the Shiller', 'Shill{N} McShillface', '{N}lube Liquidity Pool', 'Lubed{N} Slippage',
  'Thirsty{N} Mempool', 'Sloppy{N} Seconds Buyer', 'Hump{N} the Top', 'Squirt{N} the Airdrop', 'Moist{N} Mooncake',
  'Bulge{N} Bullrun', 'Freaky{N} Frontrunner', 'Sandwich{N} Threesome', 'Daddy{N} MEV Bot', '{N}69 Gas War',
  'Ballsdeep{N} in Bags', '{N}stroke Stochastic', 'Quickie{N} Scalper', 'Premature{N} Exit', 'Hodl{N} Me Daddy',
  // 7.11. (operator: "Italian melted again, more of them, then it is enough"): the last batch, to keep the mix
  '{N}ino Candelino Verde', '{N}one Dumpone', '{N}accio Liquidaccio', '{N}etto Frontrunnetto', '{N}uccio Stakeruccio',
  '{N}ella Blockchainella', '{N}otto Walletotto', '{N}ino Tokenino', '{N}one Rialzistone', '{N}ella Ribassistella',
  '{N}accio Shillaccio', '{N}ino Scalpino', '{N}one Hodlone', '{N}etto Bridgetto', '{N}uccio Gweiuccio', '{N}ito Mintito',
  '{N}ona Burnona', '{N}ello Pumpatello', '{N}one Bollone', '{N}ino Monetino Scemino', 'Zio {N}ino Ruggino',
  '{N}accio Panicaccio', '{N}ella Fomella', '{N}one Ballenone', '{N}one Pallone Bitcoinone',
  '{N}ella Zoccolella', '{N}one Cazzone', '{N}ino Cazzettino', '{N}accio Chiappaccio', '{N}ona Tettona', '{N}otto Scopotto',
  '{N}ella Porcella', '{N}uccio Porcelluccio', '{N}ino Nudino', '{N}one Pompinone', '{N}ella Bagnatella',
  '{N}ina Mutandina Rosa', '{N}accio Sederaccio'];
// THE DICE'S MIX (7.11., operator: "a healthy mix and a healthy brainrot mechanism"): every form has a kind, i = Italian,
// e = English, upper case = NSFW; the terminal's dice takes turns (Italian / English, clean / NSFW: i E I e ...) and
// never shows one of the last 20 again, so no single kind ever floods the board
const NSFW = /cul|tett|pisell|mutand|sculacc|orgasm|milf|perizom|gyatt|bunga|sugar|spogliar|arrapat|bagnat|leccapied|viagr|bikin|preservat|ussy|boner|dong|thot|horny|tits|dick|fap|onlyfans|hub |69|daddy|gasm|cum|thicc|nut |edging|hard |lick|naked|spanky|booty|kinky|ballz|pegging|throbbing|moan|wet|strap|lube|thirsty|sloppy|hump|squirt|moist|bulge|freaky|threesome|ballsdeep|stroke|quickie|premature|zoccol|cazz|chiapp|scop|porcell|nudin|pompin|sederacc|diamond balls|rizz|senza mutande|^step|^only/i;
export const ROT_KIND = ROT.map((f, i) => { const en = i >= 62 && i < 138, k = en ? 'e' : 'i'; return NSFW.test(f) ? k.toUpperCase() : k; }).join('');
// (6.11. evening, operator: "every name is allowed, it is brainrot; otherwise I delete them by hand") — the block list is gone;
// only the shape stays: letters, digits, _ (no link, no space, no HTML); the operator hides one with POST /api/pop/hide
export const ROT_MAX = Math.max(86, ROT.length); // the longest the list ever was live (7.11.): a form beyond it never existed
export const ownName = v => { if (typeof v !== 'string') return null; const s = v.normalize('NFKC').trim();
  return /^[A-Za-z0-9_]{3,16}$/.test(s) && /[A-Za-z]/.test(s) ? s : null; };
export const nameOf = v => {
  if (v && typeof v === 'object' && !Array.isArray(v)) { const base = ownName(v.own), k = Number(v.v); if (!base || !Number.isInteger(k) || k < 0 || k >= ROT_MAX) return null; return ROT[k % ROT.length].replace('{N}', base); }
  if (!Array.isArray(v) || v.length !== 3) return null; const [a, b, n] = v.map(Number);
  if (![a, b, n].every(Number.isInteger) || a < 0 || a >= ADJ.length || b < 0 || b >= NOUN.length || n < 1 || n > 99) return null; return ADJ[a] + ' ' + NOUN[b] + ' ' + n; };

export const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
export const dayNo = day => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(FIRST_DAY + 'T00:00:00Z')) / 86400e3) + 1;
export const validDay = (day, today) => /^\d{4}-\d{2}-\d{2}$/.test(day || '') && day >= FIRST_DAY && day <= today && dayOf(Date.parse(day + 'T00:00:00Z')) === day;

function rng(seedText) {
  let h = 1779033703 ^ seedText.length; for (let i = 0; i < seedText.length; i++) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  let a = h >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// the day's 60 seconds: closer and closer beats, the rocket snail three times, the kaiju once (six hits)
export function plan(day) {
  const r = rng('brainpop:' + day), names = Object.keys(CREW), out = [];
  for (let t = 1200; t < 57000;) {
    const n = names[Math.floor(r() * names.length)], ms = CREW[n], m = ms[Math.floor(r() * ms.length)], gold = m !== 'zoom' && r() < 1 / 12;
    out.push({ n, m, at: Math.round(t), life: LIFE[m], gold });
    t += (1150 - 760 * (t / 57000)) * (0.7 + 0.6 * r());
  }
  for (const at of [14000, 33000, 50500]) out.push({ n: 'snail', m: 'run', at, life: LIFE.snail, gold: false });
  out.push({ n: 'kaiju', m: 'kaiju', at: 38000, life: LIFE.kaiju, gold: false });
  out.sort((x, y) => x.at - y.at);
  return out.map((s, i) => ({ i, ...s, life: Math.min(s.life, RUN_MS - s.at) }));
}
const ptsOf = s => (PTS[s.n] || BASE) * (s.gold ? GOLD : 1);
// the check of a finished run. pops: [[i, t], ...] in the order they happened; hits: the kaiju's hits before its pop
export function check(day, pops, hits = []) {
  const P = plan(day), seen = new Set(), tl = [];
  if (!Array.isArray(pops) || pops.length > P.length || !Array.isArray(hits) || hits.length > 40) return { ok: false, why: 'bad shape' };
  const inside = (s, t) => Number.isInteger(t) && t >= s.at - 150 && t <= s.at + s.life + 400 && t <= RUN_MS + 400;
  let score = 0, combo = 0, last = -1e9, maxc = 0, prev = -1, dropped = 0; const drops = [], drop = (p, why) => { dropped++; if (drops.length < 10) drops.push([p, why]); };
  for (const p of pops) {
    // a pop that breaks a rule does not count (and does not feed the combo); the run itself stays (6.11.: one late
    // creature on a busy device threw a whole honest minute away)
    if (!Array.isArray(p) || p.length !== 2) { drop(p, "bad pop"); continue; }
    const [i, t] = p, s = P[i];
    if (!s || seen.has(i)) { drop(p, "unknown or twice"); continue; }
    if (!inside(s, t)) { drop(p, "outside its time"); continue; }
    if (t < prev || t - prev < 30) { drop(p, "order or faster than a hand"); continue; }
    if (s.n === 'kaiju') { const h = hits.filter(x => Array.isArray(x) && x[0] === i && inside(s, x[1]) && x[1] <= t).map(x => x[1]).sort((a, b) => a - b);
      let ok = h.length >= KAIJU_HP - 1; for (let k = 1; k < h.length; k++) if (h[k] - h[k - 1] < 60) ok = false; if (h.length && t - h[h.length - 1] < 60) ok = false;
      if (!ok) { drop(p, "kaiju without six hits"); continue; } }
    seen.add(i); prev = t;
    combo = t - last < COMBO_MS ? combo + 1 : 1; last = t; maxc = Math.max(maxc, Math.min(combo, COMBO_MAX));
    score += ptsOf(s) * Math.min(combo, COMBO_MAX); tl.push([t, score]);
  }
  return { ok: true, score, maxc, n: tl.length, dropped, drops, timeline: tl };
}

// THE CALLER'S ADDRESS FOR THE START LIMIT (2026-11-22). x-pop-ip is the visitor's address as brainonbnb.com's proxy saw
// it; it is believed only beside the shared secret (a direct call to the workers.dev host could name a new address on
// every start and play without limit for the prize pool's #1). Any other caller is its own cf-connecting-ip. While no
// secret is set the header counts as before, so the code can go live ahead of the secret.
export const viaSite = (get, secret) => !String(secret || '').trim() || String(get('x-hit-secret') || '').trim() === String(secret).trim();
export function callerIp(get, secret) {
  return String((viaSite(get, secret) && get('x-pop-ip')) || get('cf-connecting-ip') || '').slice(0, 64);
}
