// Every Arabic page arrives whole (2026-12-13 A-Z: /ar/agent-id ended at 14,807 of ~33,000 bytes, mid-tag, because the
// translator threw on an <input translate="no">): each /ar/ URL in the sitemap ends with </html>.
//   node scripts/dashboard-check/ar-pages-whole.mjs [origin]
const O = (process.argv[2] || 'https://brainonbnb.com').replace(/\/$/, '');
const map = await (await fetch('https://brainonbnb.com/sitemap.xml')).text();
const urls = [...map.matchAll(/<loc>https:\/\/brainonbnb\.com(\/ar\/[^<]*)<\/loc>/g)].map((m) => m[1]);
let fail = 0;
for (const p of urls) {
  const r = await fetch(O + p, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36 brainonbnb-ar-check' } });
  const t = await r.text(), whole = /<\/html>\s*$/i.test(t);
  if (!whole || r.status !== 200) { fail++; console.log(`FAIL ${p} ${r.status} ${t.length} B, ends "${t.slice(-60).replace(/\s+/g, ' ')}"`); }
}
console.log(`${urls.length - fail}/${urls.length} Arabic pages whole`);
process.exit(fail ? 1 : 0);
