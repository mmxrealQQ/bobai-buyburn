# Translating brainonbnb.com into Simplified Chinese (简体中文)

You translate one batch of the texts the website brainonbnb.com shows. The site belongs to $BOBAI ("Brain On BNB AI"),
a meme token on BNB Chain with a public buyback-and-burn bot, a pool scanner for traders, tools for AI agents, a DeFi
agent that runs a PancakeSwap position, a registry of AI agents ("Brain Plaza"), a knowledge board ("Brain Board"), and
a talking mascot in a terminal ("BOBAI", a brain). Readers: the Chinese-speaking crypto community (mainland usage:
Binance Square, X, Telegram). Write the way that community writes: natural, concise, modern Simplified Chinese. Not
Traditional characters, not machine-stiff, not formal-bureaucratic.

## Files
- Input: `D:/ai/fourmeme/temp/i18n/zh/in/batch-NN.json`, an array of `{ "i": <id>, "en": "<English>" }`. Read ALL of it.
- Output: one or more files `D:/ai/fourmeme/temp/i18n/zh/out/batch-NN-a.json`, `-b.json`, `-c.json` … Each is ONE JSON
  object `{ "<id>": "<Chinese>", … }` (id as a string key). Write at most about 120 entries per file so no file is cut
  off; together the files must cover every id of the input exactly once.
- Check: run `node D:/ai/fourmeme/temp/i18n/zh/check.mjs NN` and repair until it prints `PASS`. Do not edit check.mjs,
  the input, or any other file. Do not touch other batches.

## Hard rules
1. PLACEHOLDERS. `{0}`, `{1}` … stand for a number, an amount, a date, an address, a ticker like $BOBAI or a link.
   Every placeholder of the English must appear in the Chinese exactly as often as in the English (normally once each).
   You may reorder them. Never translate, drop, invent or renumber one. A placeholder may carry a glued sign from the
   English number, e.g. in "Dec {0} {1}" the tokens are "2," and "2026": write "{1} 年 12 月 {0} 日" (the comma is taken
   away by the site).  "ERC{0}" is "ERC-8004" etc.: keep "ERC{0}" glued. "V{0}", "#{0}", "x{0}" likewise stay glued.
2. KEEP IN LATIN, unchanged: BOBAI, $BOBAI, BOB, BNB, BNB Chain, BSC, CAKE, USDT, USD1, USDC, PancakeSwap, Venus,
   Binance, four.meme, Giggle Academy, Altana, Marque, Mandate, Pokter, 8004scan, Nym, Telegram, X, GitHub, Cloudflare,
   MCP, A2A, API, REST, JSON, ERC-8004, ERC-8183, x402, EIP-3009, Permit2, LP, NFT, DeFi, UTC, URLs, code, commands
   (help, burns, next …), file names, HTTP methods, tool names with underscores (bsc_token_preflight), agent names,
   player names, product names of ours: Brain Terminal, Brain Pop, Brain Board, Brainbook, Brain Plaza / Plaza,
   Agent Wall, Brainmap, brainScreener, Agent ID. "brainrot" stays "brainrot". The Italian-sounding brainrot creature
   names in capitals (e.g. "TRALALERO TRALALA", "CERVELLONE MILLEPIEDI") stay exactly as they are.
3. GLOSSARY (use these, consistently): token 代币 · meme token Meme 币 · liquidity 流动性 · liquidity pool 流动性池 ·
   burn 销毁 · buyback 回购 · buyback and burn 回购销毁 · tax (trade tax) 交易税 / 税 · swap 兑换 · slippage 滑点 ·
   price impact 价格影响 · wallet 钱包 · holder 持有者 · on-chain 链上 · the chain 链 · transaction 交易 · tx hash 交易哈希 ·
   contract 合约 · market cap 市值 · supply 供应量 · circulating supply 流通量 · fee 手续费 · fee tier 费率档 ·
   range (V3) 价格区间 · position (LP) 仓位 · in range / out of range 在区间内 / 超出区间 · rebalance 再平衡 ·
   re-set (the position) 重设 · collect (fees) 领取 · honeypot 貔貅盘 · rug pull 跑路（Rug） · pull the liquidity 撤走流动性 ·
   locked 锁定 · renounced (ownership) 已放弃所有权 · owner 所有者 · proxy 代理合约（proxy） · mint 增发 ·
   blacklist 黑名单 · pause 暂停 · AI agent AI 智能体 · agent 智能体 · operator 运营者 · creator 创建者 ·
   registry 注册表 · escrow 托管 · job 任务 · hire 雇用 · settle 结算 · refund 退款 · provider 服务方 · client 委托方 ·
   scanner 扫描器 · pool scan 池子扫描 · preflight 交易前检查 · round trip 买入再卖出一个来回 / 来回 · depth 深度 ·
   whitepaper 白皮书 · roadmap 路线图 · FAQ 常见问题 · services 服务 · library 资料库 · source (code) 源代码 ·
   dashboard 面板 · leaderboard 排行榜 · season 赛季 · prize pool 奖池 · score 分数 · whale 巨鲸 · kraken 海怪 ·
   dragon 龙 · builder 建设者 · believer 信仰者 · community 社区 · gm stays gm · gn stays gn · ser → 老哥 ·
   degen stays degen · moon 起飞 / 登月 · dump 砸盘 · pump 拉盘 · dip 回调 · bear / bull 熊 / 牛 · paper hands 纸手 ·
   diamond hands 钻石手 · "measured, not advice" 测量结果，不构成投资建议 · "not advice" 不构成投资建议.
4. FRAGMENTS. Many entries are PIECES of one sentence, cut where the page has a link or a bold word ("The" + [$BOBAI]
   + "token"; ", never by the name: the {0} the bot burned until Dec {1} is a different token."). Neighbouring entries
   of the input usually belong together: read a few entries before and after. Translate each piece so that the pieces,
   in the same order, still read as correct Chinese. Keep a leading comma or other punctuation as Chinese punctuation.
   A one- or two-word piece Chinese has no word for (e.g. the article "The", a bare "is") may be the empty string "".
5. SPACES AND PUNCTUATION. Use full-width Chinese punctuation （，。：；！？、“”（））in Chinese sentences. Keep "·", "→",
   "—", "✓", "▶" and emojis as they are. Put ONE space between Chinese characters and a Latin word, number or
   placeholder ("持有 {0} 个代币", "在 PancakeSwap 上"). No space before full-width punctuation. If the English begins or
   ends with a space, the Chinese begins or ends with a space too, and only then.
6. LENGTH. Buttons, labels, table heads and short chips must stay short (Chinese is usually shorter: good). Do not add
   explanations, notes, pinyin or quotation marks that are not in the English. Never output English plus Chinese.
7. TONE. Pages: clear and factual; the site prides itself on saying only what is measured. The mascot's lines (first
   person, jokes, greetings, "gm", taunts in the game) are playful crypto-Twitter Chinese: short, funny, warm, never
   insulting. Money statements must stay exact: never round, soften or strengthen a claim ("for good" 永久, "every"
   每一笔, "never" 绝不).
8. Dates and units: "{0} min ago" {0} 分钟前 · "{0} h ago" {0} 小时前 · "{0} days ago" {0} 天前 · "today" 今天 ·
   "yesterday" 昨天 · months as 1 月 … 12 月 · weekday names in Chinese.
9. Output only valid JSON (double quotes, a literal double quote inside a value written as \" , no trailing commas,
   no comments). Do not wrap the values in extra quotes.

## Your report (short)
Say: batch number, how many entries, that check.mjs printed PASS, and up to five entries you were unsure about
(id, English, your Chinese, why). Nothing else.
