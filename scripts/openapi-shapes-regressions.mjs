#!/usr/bin/env node
// What a 200 carries in /openapi.json (2026-12-25). Every 200 said { type: object } and nothing more.
//   node scripts/openapi-shapes-regressions.mjs               offline: the spec this tree would serve
//   node scripts/openapi-shapes-regressions.mjs --live        and every example asked on live, its answer held against
//                                                             the spec of this tree (three tokens on the trading routes)
//   node scripts/openapi-shapes-regressions.mjs --spec-live   the spec read from live instead of this tree
// Offline it holds: every JSON 200/201 names its fields (properties, each with a type and a description, and a required
// list that is part of them); the refusals the routes really send are named (422, 503; 404 for a job; 201 for a watch);
// the watch's required fields stand in the answer worker-agent/rug-watch.js builds.
// Live it holds, both ways: a required field is in the answer, a named field that is there has the named type, and a
// field the spec names that NO answer carried is reported (a name nobody serves is as wrong as a missing one).
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
const ROOT = path.resolve(import.meta.dirname, '..').split(path.sep).join('/');
const LIVE = process.argv.includes('--live'), SPEC_LIVE = process.argv.includes('--spec-live');
const UA = { 'user-agent': 'brainonbnb-test openapi-shapes' };
let fails = 0;
const ok = (cond, name, extra = '') => { if (!cond) fails++; console.log((cond ? 'ok    ' : 'FAIL  ') + name + (extra ? '  ' + extra : '')); };

let spec;
if (SPEC_LIVE) spec = await fetch('https://brainonbnb.com/openapi.json', { headers: UA }).then((r) => r.json());
else {
  const w = (await import(pathToFileURL(ROOT + '/dashboard/_worker.js').href)).default;
  const env = { ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } };
  spec = await w.fetch(new Request('https://brainonbnb.com/openapi.json', { headers: { 'user-agent': 'test' } }), env, { waitUntil() {}, passThroughOnException() {} }).then((r) => r.json());
}

const ops = [];
for (const [p, item] of Object.entries(spec.paths || {})) for (const m of ['get', 'post']) if (item[m]) ops.push({ path: p, method: m, op: item[m], server: item.servers?.[0]?.url || spec.servers[0].url });
ok(ops.length === 13, 'the spec names thirteen operations (twelve answer JSON, /learn plain text)', String(ops.length));

const jsonOk = (op) => { for (const s of ['200', '201']) { const c = op.responses?.[s]?.content?.['application/json']; if (c) return { status: Number(s), schema: c.schema }; } return null; };
const typeOk = (v, t) => (Array.isArray(t) ? t : [t]).some((x) => (x === 'null' ? v === null : x === 'array' ? Array.isArray(v) : x === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v) : x === 'number' ? typeof v === 'number' : typeof v === x));
// what in `v` goes against `schema`: a list of sentences, empty when it holds
function against(v, schema, at = '') {
  const bad = [];
  if (schema.type && !typeOk(v, schema.type)) return [`${at || 'the answer'} is ${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v}, the spec says ${schema.type}`];
  if (schema.enum && !schema.enum.includes(v)) bad.push(`${at} is "${v}", not one of ${schema.enum.join(' | ')}`);
  if (schema.properties && v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of schema.required || []) if (!(k in v)) bad.push(`${at}${k} is required and missing`);
    for (const [k, s] of Object.entries(schema.properties)) if (k in v) bad.push(...against(v[k], s, `${at}${k}.`));
  }
  if (schema.items && Array.isArray(v)) for (const [i, x] of v.slice(0, 5).entries()) bad.push(...against(x, schema.items, `${at}[${i}].`));
  return bad;
}

// 1. offline: every JSON answer names its fields
const wellFormed = (s, at) => {
  const bad = [];
  if (!s.type) bad.push(`${at} has no type`);
  if (!s.description && at.includes('.')) bad.push(`${at} has no description`);
  for (const [k, x] of Object.entries(s.properties || {})) bad.push(...wellFormed(x, `${at}.${k}`));
  if (s.items) { if (!s.items.type) bad.push(`${at}[] has no type`); for (const [k, x] of Object.entries(s.items.properties || {})) bad.push(...wellFormed(x, `${at}[].${k}`)); }
  for (const k of s.required || []) if (!s.properties?.[k]) bad.push(`${at}: required "${k}" is not among its properties`);
  return bad;
};
for (const { path: p, op } of ops) {
  const j = jsonOk(op);
  if (!j) { ok(op.responses?.['200']?.content?.['text/plain']?.schema?.type === 'string', `${p}: plain text, said so`); continue; }
  const n = Object.keys(j.schema?.properties || {}).length;
  ok(n >= 5, `${p}: the ${j.status} names its fields`, `${n} fields, ${(j.schema?.required || []).length} required`);
  const bad = wellFormed(j.schema || {}, op.operationId);
  ok(bad.length === 0 && (j.schema?.required || []).length > 0, `${p}: each field has a type and a description, required is part of them`, bad.slice(0, 3).join('; '));
}
const of = (id) => ops.find((o) => o.op.operationId === id)?.op;
for (const id of ['bsc_token_preflight', 'bsc_pool_scan', 'pancakeswap_best_route', 'pancakeswap_fee_tiers', 'pancakeswap_range_plan'])
  ok(of(id)?.responses?.['400'] && of(id)?.responses?.['422'] && of(id)?.responses?.['503'] && !/not_a_token/.test(of(id).responses['400'].description), `${id}: 400, 422 and 503 are named, not_a_token stands under 422`);
ok(of('erc8183_job_status')?.responses?.['404'], '/job: the 404 of an unknown id is named');
ok(of('bsc_rug_watch')?.responses?.['201'] && !of('bsc_rug_watch')?.responses?.['200'], '/rug-watch: a new watch answers 201, and the spec says 201');
{ // the watch is not made here (it would be a real one): its required fields are read in the answer the worker builds
  const src = fs.readFileSync(ROOT + '/worker-agent/rug-watch.js', 'utf8');
  const made = src.slice(0, src.indexOf('}, 201);')).split('return json({').pop();
  const req = of('bsc_rug_watch')?.responses?.['201']?.content?.['application/json']?.schema?.required || [];
  const gone = req.filter((k) => !new RegExp('(^|[\\s,{])' + k + '\\b').test(made));
  ok(req.length >= 4 && gone.length === 0, '/rug-watch: every required field stands in the answer rug-watch.js builds', gone.join(', '));
}

// 1b. a skill is words (found by this pin on 25 Dec 2026: /find gave our own six agents' skills as objects among
// strings, and String() had made "[object Object]" of them in the match, so those skills counted for nothing)
{
  const f = await import(pathToFileURL(ROOT + '/worker-agent/find.js').href);
  const asObject = { name: 'x', description: '', skills: [{ name: 'health_factor', description: 'Venus health factor & liquidation distance' }] };
  const asString = { name: 'x', description: '', skills: ['health_factor: Venus health factor & liquidation distance'] };
  const none = { name: 'x', description: '', skills: [] };
  const ts = ['liquidation', 'distance'];
  ok(typeof f.skillText === 'function' && f.skillText(asObject.skills[0]) === asString.skills[0] && f.skillText('plain') === 'plain' && f.skillText(null) === '', 'find: a skill reads as words, whether a string or { name, description }');
  ok(f.score(asObject, ts) > 0 && f.score(asObject, ts) === f.score(asString, ts), 'find: a skill written as an object counts in the match like the same words as a string', `${f.score(asObject, ts)} / ${f.score(asString, ts)}`);
  ok(f.score(none, ts) === 0 && f.score(asObject, ['object']) === 0, 'find: no skill, no points; and nothing matches the word "object"', `${f.score(none, ts)} / ${f.score(asObject, ['object'])}`);
}

// 2. live: the answers themselves
if (LIVE) {
  const TOKENS = { CAKE: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', BOBAI: '0x245c386dcfed896f5c346107596141e5edcbffff', USDT: '0x55d398326f99059ff775485246999027b3197955' };
  const get = async (u) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(60000) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  for (const { path: p, method, op, server } of ops) {
    const j = jsonOk(op);
    if (!j || method !== 'get') continue;
    const ex = op['x-example'];
    const urls = /^\/api\/(preflight|pool-scan|best-route|fee-tiers|range-plan)$/.test(p) ? Object.entries(TOKENS).map(([n, a]) => [n, ex.replace(TOKENS.CAKE, a)]) : [['example', ex]];
    const seen = new Set(); let answered = 0;
    for (const [name, u] of urls) {
      const r = await get(u);
      if (r.status !== 200) { ok(Boolean(op.responses?.[String(r.status)]) && r.body?.error, `${p} (${name}): answered ${r.status}, and the spec names that status`, String(r.body?.code || r.body?.error || '').slice(0, 80)); continue; }
      answered++;
      for (const k of Object.keys(r.body)) seen.add(k);
      const bad = against(r.body, j.schema);
      ok(bad.length === 0, `${p} (${name}): the live answer holds against the spec`, bad.slice(0, 4).join('; '));
    }
    const never = Object.keys(j.schema.properties).filter((k) => !seen.has(k) && !['reason', 'nothing_found', 'info'].includes(k));
    ok(answered > 0 && never.length === 0, `${p}: every field the spec names stood in an answer`, never.join(', '));
  }
  // the refusals, as named
  const no = await get(`${ops.find((o) => o.path === '/job').server}/job?id=99999999`);
  ok(no.status === 404 && no.body?.error, '/job?id=99999999 answers 404 with error', String(no.status));
  const bad = await get('https://brainonbnb.com/api/preflight?address=0x12&usd=250');
  ok(bad.status === 400 && bad.body?.code === 'bad_address', '/api/preflight with a broken address answers 400 bad_address', `${bad.status} ${bad.body?.code}`);
  const nt = await get('https://brainonbnb.com/api/preflight?address=0x000000000000000000000000000000000000dEaD&usd=250');
  ok(nt.status === 422 && nt.body?.code, '/api/preflight with an address that is no token answers 422 with a code', `${nt.status} ${nt.body?.code}`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exitCode = fails ? 1 : 0;
