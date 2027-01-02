// bobai-play (the worker's whole logic; index.js only hands the request over): games built by others, each on its
// own slot (2026-12-31, operator: "its own game like the others, only he can edit it, without it being hackable, he
// works on his own", then: "he does it in his own terminal with his own AI, and we both work on the same file").
//
// WHY ITS OWN WORKER ON ITS OWN ADDRESS: a builder uploads a whole HTML file with its scripts. Served from
// brainonbnb.com that code could do everything our own pages can. Here it runs on another site (workers.dev), in a
// frame, with a policy that lets it reach nothing on the network. This worker holds no wallet, no payment key and no
// binding to anything else of the project: its own KV and two hashes per slot, nothing more.
//
// WHO CAN WRITE: two keys per slot, the builder's and the team's. Each is 32 random bytes; only its SHA-256 stands
// here (wrangler.toml), so the repository and this worker never hold a key itself. A new key = a new hash + one
// deploy; the old key is dead with that deploy. Every version carries who published it.
//
// ONE FILE, TWO HANDS: an upload names the version it was built on (X-Base). If the live version is another one by
// then, the upload is refused with 409 and nothing is lost: download the live file, bring the changes in, upload again.
// "X-Base: force" replaces the live version knowingly. The last ten versions are kept and any can be made live again.
//
//   GET  /<slot>            the live game (in a frame of brainonbnb.com; opened directly it goes to the page there)
//   GET  /<slot>/how        plain text for the builder and their AI: the commands, no secret in it
//   GET  /<slot>/edit       the same in a browser: upload, versions, restore, download
//   GET  /<slot>/file       key (+ ?id=): the file as uploaded; X-Version names it
//   POST /<slot>/upload     key + X-Base + the HTML file as the body: stored and live at once
//   GET  /<slot>/versions   key: the kept versions and who you are
//   POST /<slot>/restore    key + ?id=: an older version live again
//   GET|POST /<slot>/count  no key: the player counter for the game's page (counter.js, its own D1 database)
import { counter } from './counter.js';

export const SLOTS = { 'brain-game': { name: 'BRAIN GAME 6', page: 'https://brainonbnb.com/brain-game/', keys: { builder: 'KEY_SHA256_BRAIN_GAME', team: 'KEY_SHA256_BRAIN_GAME_TEAM' } } };
export const MAX_BYTES = 8 * 1024 * 1024, KEEP = 10;

// What an uploaded game may do: run its own inline code, draw pictures and fonts it carries inside (data:, blob:),
// and load a face from Google Fonts (the builder's game uses two; operator, 31.12.: "it stays his baby", so his file
// runs as he wrote it). No request to anywhere (connect-src 'none'), no outside script, no form, no frame of its own, and
// the frame it runs in cannot send the page around it somewhere else (sandbox without allow-top-navigation).
export const GAME_CSP = [
  "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com data:', 'img-src data: blob:',
  'media-src data: blob:', "connect-src 'none'", "worker-src 'none'", "frame-src 'none'", "object-src 'none'",
  "form-action 'none'", "base-uri 'none'", 'frame-ancestors https://brainonbnb.com https://*.bobai-dashboard.pages.dev',
  'sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox',
].join('; ');
const EDIT_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
const BASE = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=()' };

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...BASE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (data) => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));

// whose key this is: 'builder', 'team' or null. A key is right when its hash is the role's hash; both sides are 64
// hex characters, compared without an early exit, and every role is compared every time.
export async function whoIs(request, env, S) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  const got = await sha256(m[1]); let who = null;
  for (const [role, name] of Object.entries(S.keys)) {
    const want = env[name]; if (!/^[0-9a-f]{64}$/.test(want || '')) continue; // no hash set: that role does not exist
    let d = 0; for (let i = 0; i < 64; i++) d |= got.charCodeAt(i) ^ want.charCodeAt(i);
    if (d === 0) who = role;
  }
  return who;
}

// an upload is one whole HTML document in UTF-8, nothing else; what it may do is decided by GAME_CSP, not by reading it
export function readUpload(buf) {
  if (!buf.byteLength) return { error: 'The file is empty.' };
  if (buf.byteLength > MAX_BYTES) return { error: `The file is larger than ${MAX_BYTES / 1024 / 1024} MB.` };
  let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return { error: 'The file is not UTF-8 text.' }; }
  if (!/^\uFEFF?\s*<!doctype html[\s>]/i.test(text)) return { error: 'The file must be one HTML document that begins with <!DOCTYPE html>.' };
  return { text };
}

const metaKey = (slot) => `g:${slot}:meta`, verKey = (slot, id) => `g:${slot}:v:${id}`;
const getMeta = async (env, slot) => (await env.PLAY.get(metaKey(slot), 'json')) || { live: null, versions: [] };

function gameResponse(html, etag) {
  return new Response(html, { headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': GAME_CSP, 'Cache-Control': 'public, max-age=60', ...(etag ? { ETag: `"${etag}"` } : {}) } });
}
const EMPTY = (name) => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0b090a;color:#e8e6e3;font:600 16px system-ui,sans-serif"><p>${name}: no version is live yet.</p>`;

export async function handlePlay(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.replace(/\/+$/, '').split('/'); // ['', slot, action]
  const slot = parts[1], action = parts[2] || '', S = Object.hasOwn(SLOTS, slot || '') ? SLOTS[slot] : null;
  if (!S || parts.length > 3) return new Response('Not found', { status: 404, headers: BASE });
  const m = request.method;
  try {
    if (!action) {
      if (m !== 'GET' && m !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: BASE });
      // opened as a page of its own: the game's place is its page on brainonbnb.com
      if (request.headers.get('sec-fetch-dest') === 'document') return Response.redirect(S.page, 302);
      const meta = await getMeta(env, slot);
      const html = meta.live ? await env.PLAY.get(verKey(slot, meta.live)) : null;
      return gameResponse(html || EMPTY(S.name), meta.live);
    }
    if (action === 'how' && m === 'GET') return new Response(howText(url.origin, slot, S), { headers: { ...BASE, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    if (action === 'edit' && m === 'GET') return new Response(editPage(slot, S), { headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': EDIT_CSP, 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    // the player counter (counter.js): open to the game's page on brainonbnb.com, no key, numbers only
    if (action === 'count') return await counter(request, env, BASE);
    if (!['upload', 'versions', 'restore', 'file'].includes(action)) return new Response('Not found', { status: 404, headers: BASE });
    // everything below needs a key. No CORS headers anywhere: another site's script cannot call these.
    const who = await whoIs(request, env, S);
    if (!who) return json({ error: 'The key is missing or wrong. Send it as the header "Authorization: Bearer <key>".' }, 401);
    const meta = await getMeta(env, slot);
    if (action === 'versions' && m === 'GET') return json({ you: who, live: meta.live, versions: meta.versions });
    if (action === 'file' && m === 'GET') {
      const id = url.searchParams.get('id') || meta.live;
      if (!id || !meta.versions.some((v) => v.id === id)) return json({ error: 'No such version.' }, 404);
      const html = await env.PLAY.get(verKey(slot, id));
      if (html == null) return json({ error: 'That version is gone.' }, 404);
      return new Response(html, { headers: { ...BASE, 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${slot}-${id}.html"`, 'X-Version': id, 'X-Live': String(id === meta.live), 'Cache-Control': 'no-store' } });
    }
    if (action === 'restore' && m === 'POST') {
      const id = url.searchParams.get('id');
      if (!id || !meta.versions.some((v) => v.id === id)) return json({ error: 'No such version.' }, 404);
      meta.live = id; await env.PLAY.put(metaKey(slot), JSON.stringify(meta));
      return json({ ok: true, you: who, live: id, versions: meta.versions });
    }
    if (action === 'upload' && m === 'POST') {
      if (+request.headers.get('content-length') > MAX_BYTES) return json({ error: `The file is larger than ${MAX_BYTES / 1024 / 1024} MB.` }, 413);
      // one file, two hands: the upload says which version it was built on
      const base = (request.headers.get('x-base') || '').trim(), liveV = meta.versions.find((v) => v.id === meta.live);
      if (meta.live && base !== 'force' && base !== meta.live) {
        return json({ error: base ? 'The live version changed since you downloaded yours. Nothing was replaced.' : 'Say which version your file was built on: the header "X-Base: <version id>". Nothing was replaced.',
          live: meta.live, live_by: liveV?.by || null, live_at: liveV?.at || null, your_base: base || null,
          do: `Download the live file (GET /${slot}/file, its id is in the X-Version header), bring your changes into it, upload with "X-Base: ${meta.live}". To replace the live version knowingly: "X-Base: force".` }, 409);
      }
      const buf = await request.arrayBuffer(), up = readUpload(buf);
      if (up.error) return json({ error: up.error }, 400);
      const sha = await sha256(buf), at = new Date().toISOString();
      const id = at.replace(/[-:TZ.]/g, '').slice(0, 14) + '-' + sha.slice(0, 8);
      const note = (request.headers.get('x-note') || '').replace(/[^\x20-\x7E]/g, '').slice(0, 140);
      await env.PLAY.put(verKey(slot, id), up.text);
      meta.versions = [{ id, at, by: who, bytes: buf.byteLength, sha256: sha, ...(note ? { note } : {}) }, ...meta.versions.filter((v) => v.id !== id)];
      const drop = meta.versions.slice(KEEP); meta.versions = meta.versions.slice(0, KEEP); meta.live = id;
      await env.PLAY.put(metaKey(slot), JSON.stringify(meta));
      for (const v of drop) await env.PLAY.delete(verKey(slot, v.id));
      return json({ ok: true, you: who, live: id, bytes: buf.byteLength, versions: meta.versions });
    }
    return new Response('Method not allowed', { status: 405, headers: BASE });
  } catch (e) {
    return json({ error: 'Something broke on our side; nothing was changed.' }, 500);
  }
}

// For the builder's own terminal and their AI: everything needed, and no secret in it.
function howText(origin, slot, S) {
  const u = `${origin}/${slot}`;
  return `${S.name}: how to work on the live game
=====================================

The game is ONE HTML file. It is live at ${S.page}
Two parties can change it: the builder and the BOBAI team. Each has a key of their own. Never post your key anywhere.

Put your key in a variable first (bash; in PowerShell use: $KEY="...").
  KEY="paste-your-key-here"

1. ALWAYS download the live file before you change anything (the other side may have published since):
  curl -sS -D headers.txt -H "Authorization: Bearer $KEY" -o ${slot}.html ${u}/file
  The line "X-Version: ..." in headers.txt is the id of the version you now have. Keep it.

2. Change ${slot}.html (yourself or with your AI).

3. Upload it. It is live about a minute later:
  curl -sS -X POST -H "Authorization: Bearer $KEY" -H "X-Base: THE-ID-FROM-STEP-1" -H "X-Note: what changed, short" --data-binary @${slot}.html ${u}/upload

  Answer 409 = someone published after your download. Nothing was replaced and nothing is lost:
  do step 1 again, bring your changes into the new file, upload with the new id.

Other commands:
  curl -sS -H "Authorization: Bearer $KEY" ${u}/versions                 the last ${KEEP} versions, who published each
  curl -sS -X POST -H "Authorization: Bearer $KEY" "${u}/restore?id=ID"   make an older version live again
  curl -sS -H "Authorization: Bearer $KEY" -o old.html "${u}/file?id=ID"  download an older version

The same in a browser, without commands: ${u}/edit

RULES FOR THE FILE
- One HTML document, UTF-8, beginning with <!DOCTYPE html>, at most ${MAX_BYTES / 1024 / 1024} MB.
- Everything must be INSIDE the file: scripts and styles inline, pictures and sounds as data: URLs.
  The one exception: fonts from Google Fonts work (the <link> to fonts.googleapis.com).
- The game runs in a closed frame. It cannot load anything else from another server (no CDN script, no fetch,
  no websocket), cannot open a wallet and cannot leave its frame. Links that open a new tab work.
- localStorage works and belongs to the game.

THE PLAYER COUNTER (the page around the game does the counting; the game only talks to its page)
- The game tells its page:  parent.postMessage({game:'brain-game-6', event:'open', league:0..8}, '*')
  and after a drive:        parent.postMessage({game:'brain-game-6', event:'drive_end', seconds:N, league:0..8}, '*')
  A drive counts from 5 seconds on, and at most one every 5 seconds per browser. While the game is open and
  visible the page sends a sign of life once a minute; "playing now" = seen in the last 3 minutes.
- The page answers into the game:  {game:'brain-game-6', event:'counts', now, today, players, drives, leagues:[9 numbers]}
- Stored per browser: a random id, first and last day, last time seen, league. No name, no IP address, no wallet.
- The totals are public:  curl -sS ${u}/count
  Only the page on brainonbnb.com can add a hit. Anyone could fake a few: a guide, never a base for prizes.
- A new signal or a new number needs a change on the page or the worker: ask the team for that part.
`;
}

// The same in a browser. The key is typed in each time and lives only in this page's memory: not in a cookie, not in
// storage, so a game on the same address finds nothing to read.
function editPage(slot, S) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${S.name}: builder's page</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0b090a;color:#e8e6e3;font:500 16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:680px;margin:auto;padding:28px 18px 60px}h1{font-size:24px;margin:0 0 4px;color:#f0b90b}h2{font-size:17px;margin:28px 0 8px}
p{margin:6px 0;color:#b9b4ad}label{display:block;font-weight:700;margin:16px 0 6px}
input{width:100%;font:inherit;background:#161314;color:#fff;border:1px solid #3a3436;border-radius:10px;padding:11px 12px}
button{font:700 16px system-ui,sans-serif;min-height:44px;padding:9px 16px;border:0;border-radius:10px;background:#f0b90b;color:#111;cursor:pointer}
button.alt{background:#2a2527;color:#fff}button:disabled{opacity:.5;cursor:not-allowed}
#msg{min-height:26px;font-weight:700;margin-top:14px;overflow-wrap:anywhere}#msg.bad{color:#ff8c86}#msg.good{color:#7ee0a2}
ul{list-style:none;margin:0;padding:0}li{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;background:#161314;border:1px solid #2a2527;border-radius:12px;padding:10px 12px;margin-bottom:8px}
li.live{border-color:#f0b90b}li small{color:#b9b4ad;overflow-wrap:anywhere}li div{display:flex;gap:8px}li button{min-height:36px;padding:6px 12px;font-size:14px}
a{color:#f0b90b}.row{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
</style></head><body><main>
<h1>${S.name}</h1>
<p>The builder's page. What you upload here is live on <a href="${S.page}" target="_blank" rel="noopener">${S.page.replace('https://', '')}</a> about a minute later. The same with commands, for your terminal or your AI: <a href="/${slot}/how" target="_blank" rel="noopener">/${slot}/how</a></p>
<label for="key">Your key</label><input id="key" type="password" autocomplete="off" spellcheck="false">
<h2>1. Download the live game</h2>
<p>Always start from the live file: the other side may have changed it since your last upload.</p>
<div class="row"><button id="get" class="alt">Download the live file</button><button id="list" class="alt">Show the versions</button></div>
<h2>2. Upload your new version</h2>
<p>One HTML file with everything inside it (scripts, styles, pictures as data; Google Fonts work), up to ${MAX_BYTES / 1024 / 1024} MB. The game runs in a closed frame: it cannot load anything from another server.</p>
<label for="file">The file</label><input id="file" type="file" accept=".html,.htm,text/html">
<label for="note">What changed (optional)</label><input id="note" maxlength="140" autocomplete="off">
<div class="row"><button id="up">Upload and publish</button><button id="force" class="alt" hidden>Replace the live version anyway</button></div>
<p id="msg" role="status" aria-live="polite"></p>
<h2>Versions</h2>
<p>The last ${KEEP} uploads are kept. Any of them can be made live again.</p>
<ul id="vers"></ul>
</main><script>
const SLOT=${JSON.stringify(slot)},$=(i)=>document.getElementById(i);let seen=null; // the live version this page last downloaded or listed
const say=(t,c)=>{$('msg').textContent=t;$('msg').className=c||''};
const key=()=>$('key').value.trim();
async function call(path,opt={}){
  if(!key()){say('Enter your key first.','bad');return null}
  let r;try{r=await fetch('/'+SLOT+'/'+path,{...opt,headers:{...(opt.headers||{}),authorization:'Bearer '+key()}})}catch(e){say('No connection. Nothing was changed.','bad');return null}
  if(opt.raw&&r.ok)return r;
  let j={};try{j=await r.json()}catch(e){}
  if(r.status===409&&opt.conflict)return{conflict:j};
  if(!r.ok){say(j.error||('Error '+r.status),'bad');return null}
  return j}
function draw(j){seen=j.live;
  $('vers').replaceChildren(...j.versions.map(v=>{
    const li=document.createElement('li'),t=document.createElement('span'),b=document.createElement('div');
    if(v.id===j.live)li.className='live';
    t.innerHTML='<b></b><br><small></small>';t.firstChild.textContent=new Date(v.at).toLocaleString()+' · by '+(v.by===j.you?'you':'the '+v.by)+(v.id===j.live?' · LIVE':'');
    t.lastChild.textContent=(v.bytes/1024/1024).toFixed(2)+' MB · '+v.id+(v.note?' · '+v.note:'');
    const d=document.createElement('button');d.className='alt';d.textContent='Download';d.onclick=()=>download(v.id);b.append(d);
    if(v.id!==j.live){const r=document.createElement('button');r.textContent='Make live';r.onclick=async()=>{const x=await call('restore?id='+encodeURIComponent(v.id),{method:'POST'});if(x){say('That version is live again.','good');draw(x)}};b.append(r)}
    li.append(t,b);return li}))}
async function download(id){const r=await call('file'+(id?'?id='+encodeURIComponent(id):''),{raw:true});if(!r)return;const v=r.headers.get('x-version');if(r.headers.get('x-live')==='true')seen=v;
  const u=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=u;a.download=SLOT+'-'+v+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);say('Downloaded version '+v+'.','good')}
$('get').onclick=()=>download('');
$('list').onclick=async()=>{const j=await call('versions');if(j){say(j.versions.length?'':'No version yet.');draw(j)}};
async function upload(force){const f=$('file').files[0];if(!f){say('Choose a file first.','bad');return}
  $('up').disabled=true;$('force').hidden=true;say('Uploading '+(f.size/1024/1024).toFixed(2)+' MB ...');
  const h={'content-type':'text/html','x-base':force?'force':(seen||'none')},n=$('note').value.replace(/[^\\x20-\\x7E]/g,'').trim();if(n)h['x-note']=n;
  const j=await call('upload',{method:'POST',body:f,headers:h,conflict:true});$('up').disabled=false;if(!j)return;
  if(j.conflict){const c=j.conflict;say('Not uploaded. The live version is from '+(c.live_at?new Date(c.live_at).toLocaleString():'another upload')+(c.live_by?', published by the '+c.live_by:'')+', and this page has not downloaded it. Download the live file and build on it, or replace it anyway.','bad');$('force').hidden=false;return}
  say('Published. It is live in about a minute.','good');draw(j);$('file').value='';$('note').value=''}
$('up').onclick=()=>upload(false);$('force').onclick=()=>upload(true);
</script></body></html>`;
}
