// Chinese A-Z: one word for one thing across the 24 batches. Reads the merged dictionary, writes zh-fixes.json
// (merge.mjs applies it). Run: node normalize.mjs ; node merge.mjs
import fs from 'node:fs';
const D = 'D:/ai/fourmeme/temp/i18n/zh/';
const t = JSON.parse(fs.readFileSync('D:/ai/fourmeme/temp/wt-zh/dashboard/i18n/zh.json', 'utf8')).t;
const fixes = fs.existsSync(D + 'zh-fixes-hand.json') ? JSON.parse(fs.readFileSync(D + 'zh-fixes-hand.json', 'utf8')) : {};
const RULES = [
  // [the English must match, in the Chinese replace this, with that]
  [/NICE BUY/, /漂亮买入|不错的买入/g, 'NICE BUY'], [/BIG BUY/, /大额买入/g, 'BIG BUY'], [/HUGE BUY/, /超大买入|巨额买入/g, 'HUGE BUY'],
  [/WHALE BUY/, /巨鲸买入/g, 'WHALE BUY'], [/THUNDER BUY/, /雷霆买入/g, 'THUNDER BUY'], [/KRAKEN BUY/, /海怪买入/g, 'KRAKEN BUY'],
  [/Uncommon/i, /非凡|不凡/g, '罕见'],
  [/health factor/i, /健康因子|健康度/g, '健康系数'],
  [/tokenomics/i, /代币经济学/g, '代币经济'],
  [/day pass/i, /日票|单日通行证|一日通行证/g, '日通行证'],
  [/Job Settler/, /Job Settler/g, '任务结算器'],
  [/DeFi Agent/i, /DeFi Agent/g, 'DeFi 智能体'],
  [/Pool Scanner/, /Pool Scanner/g, '池子扫描器'],
  [/Liquidity Boost|Liq Boost/, /Liquidity Boost|Liq Boost/g, '流动性加码'],
  [/mixnet/i, /mixnet/g, '混合网络'],
  [/\bpot\b/i, /捐款罐|捐赠罐|善款罐/g, '捐赠池'], [/\bpot\b/i, /资金罐/g, '资金池'], [/\bpots?\b/i, /罐子/g, '池子'],
  [/\bpots?\b/i, /存钱罐/g, '捐赠池'], [/\bpots?\b/i, /罐里/g, '池里'], [/\bpots?\b/i, /罐内/g, '池内'], [/\bpots?\b/i, /整罐/g, '全部'], [/\bpots?\b/i, /封罐/g, '关闭'],
  [/^Block \{0\} · /, /^区块 \{0\}|^Block \{0\}|^第 \{0\} 区块/, '板块 {0}'],
  [/dead address/i, /死地址|销毁地址|死亡地址/g, '黑洞地址'],
];
let n = 0;
for (const [k, v0] of Object.entries(t)) {
  let v = fixes[k] ?? v0;
  for (const [en, from, to] of RULES) if (en.test(k)) v = v.replace(from, to);
  if (v !== v0) { fixes[k] = v; n++; }
}
fs.writeFileSync(D + 'zh-fixes.json', JSON.stringify(fixes, null, 1));
console.log(n, 'entries normalized;', Object.keys(fixes).length, 'fixes in all');
const left = (reK, reV, label) => { const m = Object.entries(t).filter(([k, v]) => reK.test(k) && reV.test(fixes[k] ?? v)); console.log(`\n${label}: ${m.length}`); for (const [k, v] of m.slice(0, 14)) console.log('  ', JSON.stringify(k.slice(0, 70)), '=>', JSON.stringify((fixes[k] ?? v).slice(0, 70))); };
left(/\bpots?\b/i, /罐/, 'pot still 罐');
left(/brainrot/i, /^(?!.*brainrot)/i, 'brainrot not kept');
left(/^Block \{0\}/, /^(?!板块)/, 'Block heading not 板块');
left(/Scanner/, /Scanner/, 'Scanner left Latin');
