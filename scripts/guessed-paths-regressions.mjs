#!/usr/bin/env node
// Paths agents guess (2026-12-09): /api/registry, /api/openapi.json, /openapi.yaml ... redirect to what we serve;
// an unknown /api/ path is still a 404 with the route list. Offline: node scripts/guessed-paths-regressions.mjs
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
registerHooks({ load(url, c, n) { return /\/(dashboard|shared)\/(?:i18n\/)?[^/]+\.js$/.test(url) ? n(url, { ...c, format: 'module' }) : n(url, c); } });
import path from "node:path";
const ROOT = path.resolve(import.meta.dirname, "..").split(path.sep).join("/");
const w = (await import(pathToFileURL(ROOT + '/dashboard/_worker.js').href)).default;
const env = { ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } };
const ctx = { waitUntil() {}, passThroughOnException() {} };
let fails = 0;
for (const [p, want, loc] of [['/api/registry', 301, '/api-registry.json'], ['/api/openapi.json', 301, '/openapi.json'], ['/openapi.yaml', 301, '/openapi.json'], ['/api/v1', 301, '/api/'], ['/api/nonsense', 404, null]]) {
  const r = await w.fetch(new Request('https://brainonbnb.com' + p, { headers: { 'user-agent': 'test' } }), env, ctx);
  const ok = r.status === want && (loc === null || r.headers.get('location') === loc);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', p, r.status, r.headers.get('location') || '');
}
process.exit(fails ? 1 : 0);
