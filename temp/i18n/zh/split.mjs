// Chinese A-Z: the keys of the Arabic dictionary (every English text the site shows), cut into batches for translation.
import fs from 'node:fs';
const D = 'D:/ai/fourmeme/temp/i18n/zh/';
const t = JSON.parse(fs.readFileSync('D:/ai/fourmeme/dashboard/i18n/ar.json', 'utf8')).t;
const keys = Object.keys(t);
const same = keys.filter((k) => t[k] === k);                    // names the Arabic kept as they are: kept here too
fs.writeFileSync(D + 'kept-names.json', JSON.stringify(same, null, 0));
const todo = keys.map((k, i) => [i, k]).filter(([, k]) => t[k] !== k);
const MAX = 20000; let n = 0, cur = [], size = 0; const meta = [];
const flush = () => { if (!cur.length) return; n++; const name = String(n).padStart(2, '0'); fs.writeFileSync(`${D}in/batch-${name}.json`, JSON.stringify(cur.map(([i, en]) => ({ i, en })), null, 1)); meta.push({ name, entries: cur.length, chars: size }); cur = []; size = 0; };
for (const e of todo) { if (size + e[1].length > MAX && cur.length) flush(); cur.push(e); size += e[1].length; }
flush();
fs.writeFileSync(D + 'batches.json', JSON.stringify(meta, null, 1));
console.log(keys.length, 'keys;', same.length, 'kept as names;', todo.length, 'to translate in', n, 'batches');
console.log(meta.map((m) => `${m.name}:${m.entries}`).join(' '));
