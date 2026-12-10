// ONE STABLECOIN, THREE LENDERS, ONE BLOCK (2026-12-10, operator: "mach Angebote für die offenen" — Pokter request
// e76b60fa: "Give the USDT supply APY on Venus Core Pool, Aave v3 on BNB Chain and Lista Lending, each with its source
// and the time it was read. Show the base rate and any reward rate separately, and each market's utilisation.")
//
// Every base rate is read from the chain and turned into an APY here, the way each protocol accrues it:
//   Venus Core Pool  supplyRatePerBlock x the measured blocks per year (yield.js venusMarkets, re-derived from its own
//                    rate model); reward = the comptroller's XVS supply speed x blocks per year x XVS price / supplied
//   Aave v3          Pool.getReserveData: currentLiquidityRate (a ray, per year, compounded per second); utilisation =
//                    variable debt / aToken supply; reward = the aToken's RewardsController (none listed = 0)
//   Lista Lending    a Lista vault lends across Moolah markets: per market borrowRateView x utilisation x (1 - market
//                    fee), weighted by what the vault holds in each, less the vault fee. Which vaults exist and their
//                    emission (reward) APY come from Lista's own API — the one figure not on the chain, labelled so —
//                    and Lista's published base APY is compared with ours.
// Nothing here moves funds or predicts a rate: rates float with utilisation and change in the next block.
import { createPublicClient, http, fallback, parseAbi } from 'viem';
import { bsc } from 'viem/chains';
import { venusMarkets } from './yield.js';

const TOKENS = {
  USDT: '0x55d398326f99059fF775485246999027B3197955',
  USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
  USD1: '0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d',
  FDUSD: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409',
};
const VENUS_COMPTROLLER = '0xfD36E2c2a6789Db23113685031d7F16329158384';
const VXVS = '0x151B1e2635A717bcDc836ECd6FbB62B674FE3E1D';
const AAVE_POOL = '0x6807dc923806fE8Fd134338EABCA509979a7e0cB';
const MOOLAH = '0x8F73b65B4caAf64FBA2aF91cC5D4a2A1318E5D8C';
const LISTA_API = 'https://api.lista.org/api/moolah/vault/list?page=1&pageSize=100';
const YEAR = 31_536_000;

const ABI = parseAbi([
  'function venusSupplySpeeds(address) view returns (uint256)',
  'function oracle() view returns (address)',
  'function getUnderlyingPrice(address) view returns (uint256)',
  'function getReserveData(address) view returns ((uint256 configuration,uint128 liquidityIndex,uint128 currentLiquidityRate,uint128 variableBorrowIndex,uint128 currentVariableBorrowRate,uint128 currentStableBorrowRate,uint40 lastUpdateTimestamp,uint16 id,address aTokenAddress,address stableDebtTokenAddress,address variableDebtTokenAddress,address interestRateStrategyAddress,uint128 accruedToTreasury,uint128 unbacked,uint128 isolationModeTotalDebt))',
  'function totalSupply() view returns (uint256)',
  'function getIncentivesController() view returns (address)',
  'function getRewardsByAsset(address) view returns (address[])',
  'function getRewardsData(address,address) view returns (uint256,uint256,uint256,uint256)',
  'function totalAssets() view returns (uint256)',
  'function fee() view returns (uint96)',
  'function withdrawQueueLength() view returns (uint256)',
  'function withdrawQueue(uint256) view returns (bytes32)',
  'function market(bytes32) view returns (uint128 totalSupplyAssets,uint128 totalSupplyShares,uint128 totalBorrowAssets,uint128 totalBorrowShares,uint128 lastUpdate,uint128 fee)',
  'function idToMarketParams(bytes32) view returns (address loanToken,address collateralToken,address oracle,address irm,uint256 lltv)',
  'function position(bytes32,address) view returns (uint256 supplyShares,uint128 borrowShares,uint128 collateral)',
  'function borrowRateView((address loanToken,address collateralToken,address oracle,address irm,uint256 lltv),(uint128 totalSupplyAssets,uint128 totalSupplyShares,uint128 totalBorrowAssets,uint128 totalBorrowShares,uint128 lastUpdate,uint128 fee)) view returns (uint256)',
]);

const client = () => createPublicClient({ chain: bsc, batch: { multicall: true }, transport: fallback(['https://bsc-rpc.publicnode.com', 'https://bsc.publicnode.com', 'https://bsc-dataseed1.defibit.io', 'https://1rpc.io/bnb'].map((u) => http(u, { timeout: 12_000 }))) });
const pct = (x) => +(x * 100).toFixed(4);
const perSecondApy = (ratePerSecond) => Math.expm1(ratePerSecond * YEAR);

async function venus(c, symbol, block) {
  const { clock, markets } = await venusMarkets();
  const m = markets.find((x) => x.symbol.toUpperCase() === 'V' + symbol);
  if (!m) return { protocol: 'Venus Core Pool', error: `no v${symbol} market in the Venus Core Pool` };
  const B = clock.blocks_per_year;
  let reward = 0, rewardBasis;
  try {
    const oracle = await c.readContract({ address: VENUS_COMPTROLLER, abi: ABI, functionName: 'oracle', blockNumber: block });
    const [speed, xvsPrice] = await Promise.all([
      c.readContract({ address: VENUS_COMPTROLLER, abi: ABI, functionName: 'venusSupplySpeeds', args: [m.vtoken], blockNumber: block }),
      c.readContract({ address: oracle, abi: ABI, functionName: 'getUnderlyingPrice', args: [VXVS], blockNumber: block }),
    ]);
    const xvsPerYear = Number(speed) / 1e18 * B, usd = Number(xvsPrice) / 1e18;
    reward = m.total_supplied_usd > 0 ? xvsPerYear * usd / m.total_supplied_usd : 0;
    rewardBasis = `XVS supply speed ${(Number(speed) / 1e18).toPrecision(4)} XVS/block x ${B.toLocaleString('en-US')} blocks/year x $${usd.toFixed(3)} (Venus oracle) / $${m.total_supplied_usd.toLocaleString('en-US')} supplied`;
  } catch (e) { reward = null; rewardBasis = `the XVS supply speed could not be read: ${String(e.shortMessage || e.message).slice(0, 100)}`; }
  return {
    protocol: 'Venus Core Pool', market: m.symbol, contract: m.vtoken,
    base_apy_pct: m.supply_apy_pct, reward_apy_pct: reward == null ? null : pct(reward), reward_token: 'XVS',
    total_apy_pct: reward == null ? null : +(m.supply_apy_pct + reward * 100).toFixed(4),
    utilisation_pct: m.utilisation_pct, supplied_usd: m.total_supplied_usd,
    source: `BNB Chain: ${m.vtoken}.supplyRatePerBlock x ${B.toLocaleString('en-US')} blocks/year (measured: ${clock.seconds_per_block} s/block); comptroller ${VENUS_COMPTROLLER}`,
    rate_check: m.cross_check, reward_basis: rewardBasis,
  };
}

async function aave(c, token, block) {
  const r = await c.readContract({ address: AAVE_POOL, abi: ABI, functionName: 'getReserveData', args: [token], blockNumber: block });
  if (r.aTokenAddress === '0x0000000000000000000000000000000000000000') return { protocol: 'Aave v3', error: 'not listed on Aave v3 BNB Chain' };
  const [supplied, borrowed, ctl] = await Promise.all([
    c.readContract({ address: r.aTokenAddress, abi: ABI, functionName: 'totalSupply', blockNumber: block }),
    c.readContract({ address: r.variableDebtTokenAddress, abi: ABI, functionName: 'totalSupply', blockNumber: block }),
    c.readContract({ address: r.aTokenAddress, abi: ABI, functionName: 'getIncentivesController', blockNumber: block }).catch(() => null),
  ]);
  const apr = Number(r.currentLiquidityRate) / 1e27;
  const cfg = r.configuration, bit = (n) => ((cfg >> BigInt(n)) & 1n) === 1n;
  let rewards = [], rewardNote;
  if (ctl && ctl !== '0x0000000000000000000000000000000000000000') {
    rewards = await c.readContract({ address: ctl, abi: ABI, functionName: 'getRewardsByAsset', args: [r.aTokenAddress], blockNumber: block }).catch(() => null);
    rewardNote = rewards === null ? 'the rewards controller could not be read' : rewards.length ? `rewards listed on ${ctl}: ${rewards.join(', ')} — not priced here` : `no reward listed for the aToken on rewards controller ${ctl}`;
  } else rewardNote = 'the aToken names no rewards controller';
  const s = Number(supplied), d = Number(borrowed);
  return {
    protocol: 'Aave v3', market: 'a' + Object.keys(TOKENS).find((k) => TOKENS[k].toLowerCase() === token.toLowerCase()), contract: r.aTokenAddress,
    base_apy_pct: pct(Math.expm1(apr)), reward_apy_pct: rewards && rewards.length === 0 ? 0 : null, reward_token: rewards?.length ? 'see reward_basis' : null,
    total_apy_pct: rewards && rewards.length === 0 ? pct(Math.expm1(apr)) : null,
    utilisation_pct: s > 0 ? +(d / s * 100).toFixed(2) : 0, supplied_usd: Math.round(s / 1e18),
    source: `BNB Chain: Aave v3 Pool ${AAVE_POOL}.getReserveData(${token}).currentLiquidityRate (APR ${pct(apr)}%, compounded per second); aToken and variable-debt totalSupply`,
    state: bit(57) ? 'frozen: no new supply' : bit(60) ? 'paused' : bit(56) ? 'active' : 'inactive',
    reward_basis: rewardNote,
  };
}

async function listaVault(c, v, block) {
  const vault = v.address;
  const [total, vfee, n] = await Promise.all(['totalAssets', 'fee', 'withdrawQueueLength'].map((f) => c.readContract({ address: vault, abi: ABI, functionName: f, blockNumber: block })));
  const ids = await Promise.all([...Array(Number(n)).keys()].map((i) => c.readContract({ address: vault, abi: ABI, functionName: 'withdrawQueue', args: [BigInt(i)], blockNumber: block })));
  let held = 0, weighted = 0, utilW = 0, unpriced = 0;
  for (const id of ids) {
    const [mk, params, pos] = await Promise.all([
      c.readContract({ address: MOOLAH, abi: ABI, functionName: 'market', args: [id], blockNumber: block }),
      c.readContract({ address: MOOLAH, abi: ABI, functionName: 'idToMarketParams', args: [id], blockNumber: block }),
      c.readContract({ address: MOOLAH, abi: ABI, functionName: 'position', args: [id, vault], blockNumber: block }),
    ]);
    const [tsa, tss, tba, tbs, lu, fee] = mk;
    const assets = tss > 0n ? Number(pos[0] * tsa / tss) : 0;
    if (!(assets > 0)) continue;
    const util = tsa > 0n ? Number(tba) / Number(tsa) : 0;
    let rate = 0;
    if (params[3] !== '0x0000000000000000000000000000000000000000' && tba > 0n) {
      const br = await c.readContract({ address: params[3], abi: ABI, functionName: 'borrowRateView', args: [{ loanToken: params[0], collateralToken: params[1], oracle: params[2], irm: params[3], lltv: params[4] }, { totalSupplyAssets: tsa, totalSupplyShares: tss, totalBorrowAssets: tba, totalBorrowShares: tbs, lastUpdate: lu, fee }], blockNumber: block });
      rate = Number(br) / 1e18 * util * (1 - Number(fee) / 1e18);
    }
    // a borrowed market whose IRM says 0 (Lista's FixedRateIrm with no stored rate, seen 2026-12-10 on three markets of
    // the Gauntlet vault): its interest is set somewhere this read does not reach, so it is not counted as 0 %
    if (rate === 0 && tba > 0n) unpriced += assets;
    held += assets; weighted += assets * perSecondApy(rate); utilW += assets * util;
  }
  const gross = held > 0 ? weighted / held : 0, chainNet = gross * (1 - Number(vfee) / 1e18);
  const published = Number(v.apy), emission = Number(v.emissionApy) || 0;
  const diff = Math.abs(chainNet - published) * 100;
  const share = held > 0 ? unpriced / held : 0, partial = share > 0.01;
  const net = partial ? published : chainNet;
  return {
    vault: v.name, contract: vault, curator: v.curator || null, deposits_usd: Math.round(Number(v.depositsUsd)), total_assets: +(Number(total) / 1e18).toFixed(2), markets: ids.length,
    base_apy_pct: pct(net), base_from: partial ? 'Lista API (the chain read is incomplete, see rate_check)' : 'chain', vault_fee_pct: +(Number(vfee) / 1e16).toFixed(2), reward_apy_pct: pct(emission), reward_token: emission > 0 ? 'LISTA (emission, per Lista)' : null,
    total_apy_pct: +(net * 100 + emission * 100).toFixed(4), utilisation_pct: held > 0 ? +(utilW / held * 100).toFixed(2) : 0,
    rate_check: partial
      ? `${(share * 100).toFixed(0)}% of this vault sits in borrowed markets whose rate model returns 0 on the chain (a fixed-rate model with no stored rate), so their interest is set elsewhere and the chain read (${pct(chainNet)}%) undercounts it. The base shown is Lista's published ${pct(published)}%, not re-derived.`
      : `Lista publishes ${pct(published)}% base; the chain gives ${pct(chainNet)}% — ${diff <= 0.25 ? 'agrees within 0.25 points' : `DIFFERS by ${diff.toFixed(2)} points (rates move between their snapshot and this block; read the vault before acting)`}`,
  };
}

async function lista(c, token, block) {
  const res = await fetch(LISTA_API, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; brainonbnb-agent)' } }).then((r) => r.json());
  const all = (res?.data?.list || []).filter((v) => String(v.asset).toLowerCase() === token.toLowerCase() && (v.chain == null || /bsc|56|bnb/i.test(String(v.chain))));
  const vaults = [];
  for (const v of all) {
    try { vaults.push(await listaVault(c, v, block)); } catch (e) { vaults.push({ vault: v.name, contract: v.address, error: `could not be read from the chain: ${String(e.shortMessage || e.message).slice(0, 100)}` }); }
  }
  const ok = vaults.filter((v) => !v.error && v.deposits_usd > 0).sort((a, b) => b.deposits_usd - a.deposits_usd);
  const dep = ok.reduce((a, v) => a + v.deposits_usd, 0);
  const w = (k) => dep > 0 ? +(ok.reduce((a, v) => a + v[k] * v.deposits_usd, 0) / dep).toFixed(4) : null;
  return {
    protocol: 'Lista Lending', market: `${ok.length} ${Object.keys(TOKENS).find((k) => TOKENS[k].toLowerCase() === token.toLowerCase())} vaults on Moolah ${MOOLAH}`,
    base_apy_pct: w('base_apy_pct'), reward_apy_pct: w('reward_apy_pct'), total_apy_pct: w('total_apy_pct'), utilisation_pct: w('utilisation_pct'), supplied_usd: dep,
    how_combined: 'Lista Lending has no single pool rate: each vault lends across its own Moolah markets. The headline is the deposit-weighted average of the vaults; each vault is listed with its own rates, because a depositor picks one.',
    largest_vault: ok[0] ? { vault: ok[0].vault, base_apy_pct: ok[0].base_apy_pct, reward_apy_pct: ok[0].reward_apy_pct, utilisation_pct: ok[0].utilisation_pct } : null,
    vaults,
    source: `BNB Chain: each vault's withdrawQueue, Moolah.market/position/idToMarketParams and the market's IRM borrowRateView, less market and vault fee. Which vaults exist and their emission APY: Lista's API ${LISTA_API} (not on the chain).`,
  };
}

export async function supplyCompare({ asset = 'USDT' } = {}) {
  const symbol = String(asset).toUpperCase().replace(/^\$/, '');
  const token = TOKENS[symbol];
  if (!token) throw new Error(`asset must be one of ${Object.keys(TOKENS).join(', ')}`);
  const c = client();
  const blk = await c.getBlock({ blockTag: 'latest' });
  const block = blk.number, at = new Date(Number(blk.timestamp) * 1000).toISOString();
  const settle = async (name, p) => { try { return await p; } catch (e) { return { protocol: name, error: String(e.shortMessage || e.message).slice(0, 160) }; } };
  const rows = await Promise.all([settle('Venus Core Pool', venus(c, symbol, block)), settle('Aave v3', aave(c, token, block)), settle('Lista Lending', lista(c, token, block))]);
  const readAt = new Date().toISOString();
  for (const r of rows) { r.read_at_block = Number(block); r.block_time = at; r.read_at = readAt; }
  const ranked = rows.filter((r) => r.total_apy_pct != null || r.base_apy_pct != null).sort((a, b) => (b.total_apy_pct ?? b.base_apy_pct) - (a.total_apy_pct ?? a.base_apy_pct));
  const line = (r) => `${r.protocol} ${r.base_apy_pct}% base${r.reward_apy_pct ? ` + ${r.reward_apy_pct}% ${r.reward_token || 'reward'}` : r.reward_apy_pct === 0 ? ' + 0 reward' : ''} at ${r.utilisation_pct}% utilisation`;
  return {
    asset: symbol, token, read_at_block: Number(block), block_time: at,
    summary: `${symbol} supply on BNB Chain at block ${block} (${at}): ` + ranked.map(line).join('; ') + '.',
    protocols: rows,
    notes: [
      'Base APY is interest paid by borrowers, compounded the way each protocol accrues it; reward APY is a token emission valued at its current price, which can stop or move.',
      'Every base rate and utilisation is read from the chain at the one block named; only the list of Lista vaults and their emission APY come from Lista\'s API.',
      'A snapshot, not a forecast: each rate floats with utilisation and changes when anyone supplies, borrows or repays. Measurement only, not financial advice.',
    ],
  };
}
