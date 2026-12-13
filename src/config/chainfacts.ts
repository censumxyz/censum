/*
 * Fixed Robinhood Chain (4663) addresses. Every address was read from the chain on 14 Dec 2026 (eth_getCode, token0/token1,
 * factory getPool/getPair, decimals, Chainlink description()); evidence in referensi/REVIEW.txt.
 */

export const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168" as const;
export const USDG_DECIMALS = 6;
export const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73" as const;
export const CBBTC = "0xcec185eb182c47d1ba1efc84e6959e18cd620be4" as const;
export const NATIVE = "0x0000000000000000000000000000000000000000" as const;
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11" as const;

export const V3_FACTORY = "0x1f7d7550b1b028f7571e69a784071f0205fd2efa" as const;
export const V2_FACTORY = "0x8bceaa40b9acdfaedf85adf4ff01f5ad6517937f" as const;
export const V4_POOL_MANAGER = "0x8366a39cc670b4001a1121b8f6a443a643e40951" as const;

/** Chainlink proxies (8 decimals, heartbeat 24 h, deviation 0.5% per Chainlink's feed list for Robinhood Chain). */
export const FEEDS = {
  ethUsd: { address: "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9", label: "ETH / USD", heartbeat: 86_400, deviationPct: 0.5 },
  cbbtcUsd: { address: "0x0009cd492adf8167f9eebf1293556a673530a21a", label: "CBBTC / USD", heartbeat: 86_400, deviationPct: 0.5 },
  usdgUsd: { address: "0x61b7e5650328764b076a108eff5fa7282a1b9ad2", label: "USDG / USD", heartbeat: 86_400, deviationPct: 0.5 },
} as const;
export type FeedKey = keyof typeof FEEDS;

export type Kind = "v2" | "v3";

/** A recorder route: one pool, the quote token's USD feed, the averaging window and the feed age limit. */
export type RouteCfg = {
  pool: `0x${string}`;
  kind: Kind;
  label: string;
  fee: number | null; // v3 fee in hundredths of a bip; null for v2
  quote: `0x${string}`;
  quoteSymbol: string;
  quoteDecimals: number;
  usdgIsToken0: boolean;
  feed: FeedKey;
  twapSecs: number;
  maxFeedAge: number;
};

/**
 * The genesis routes of CensumRecorder (constructor), in this order. Chosen 14 Dec 2026 from every v2/v3 pool holding USDG
 * (referensi/chain/usdg-pools-v23-live.json): the pools pairing USDG with a token that has a Chainlink USD feed and the most
 * USDG in them. USDG/UUSD (0xd8d6…a31) holds ~$72k but UUSD has no USD feed here, so it is not routed.
 */
export const ROUTES: RouteCfg[] = [
  { pool: "0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca", kind: "v3", label: "WETH / USDG 0.01%", fee: 100, quote: WETH, quoteSymbol: "WETH", quoteDecimals: 18, usdgIsToken0: false, feed: "ethUsd", twapSecs: 900, maxFeedAge: 90_000 },
  { pool: "0x69bfaf19c9f377bb306a89aed9f6b07e2c1a8d9a", kind: "v3", label: "WETH / USDG 0.05%", fee: 500, quote: WETH, quoteSymbol: "WETH", quoteDecimals: 18, usdgIsToken0: false, feed: "ethUsd", twapSecs: 900, maxFeedAge: 90_000 },
  { pool: "0xa9188730fe85be88ad499d7d52b099e800fb0334", kind: "v3", label: "WETH / USDG 0.30%", fee: 3000, quote: WETH, quoteSymbol: "WETH", quoteDecimals: 18, usdgIsToken0: false, feed: "ethUsd", twapSecs: 900, maxFeedAge: 90_000 },
  { pool: "0x8803c117ccae7b5146297876c2a25df135141c4d", kind: "v2", label: "WETH / USDG v2", fee: null, quote: WETH, quoteSymbol: "WETH", quoteDecimals: 18, usdgIsToken0: false, feed: "ethUsd", twapSecs: 900, maxFeedAge: 90_000 },
  { pool: "0x9664d869540e9d0a76f12c6623946c6d5d201e09", kind: "v3", label: "USDG / cbBTC 0.05%", fee: 500, quote: CBBTC, quoteSymbol: "cbBTC", quoteDecimals: 8, usdgIsToken0: true, feed: "cbbtcUsd", twapSecs: 900, maxFeedAge: 90_000 },
];

/**
 * Uniswap v4 pools of USDG against ETH/WETH with the most in-range liquidity (PoolManager extsload, 14 Dec 2026). v4 has no
 * built-in price history, so the recorder cannot read them safely: the board shows their spot price and swaps, labelled
 * "display only, not recorded". Hooks are third-party code; the hook address is shown.
 */
export type V4Pool = { id: `0x${string}`; label: string; c0: `0x${string}`; c1: `0x${string}`; fee: number; tickSpacing: number; hooks: `0x${string}` };
export const V4_POOLS: V4Pool[] = [
  { id: "0xbac3aa3b91584a53a579b3c999a56756e954e59247e497bad1d25a4334bde551", label: "ETH / USDG v4 (dynamic fee, hook 0x06a8…6080)", c0: NATIVE, c1: USDG, fee: 8388608, tickSpacing: 10, hooks: "0x06a889870c8f83640d6816319f72e2aa579b6080" },
  { id: "0xa791e5169faf703c0b63fd9552c33ec1128a773a00f5dc33a640da62a022cd35", label: "ETH / USDG v4 (dynamic fee, hook 0x987e…bcc0)", c0: NATIVE, c1: USDG, fee: 8388608, tickSpacing: 1, hooks: "0x987e330f00b79864a07fe81dfac344d0078abcc0" },
  { id: "0x24107d152f14a76d292123265ae3f3c71f863fc2f4ef7ba49d64e78d28ea379e", label: "ETH / USDG v4 0.01%", c0: NATIVE, c1: USDG, fee: 100, tickSpacing: 1, hooks: NATIVE },
  { id: "0x84bd4e2d8be11aeb0afc1195b38f587b61e90068548f1063fdbe448fb8cad0b6", label: "WETH / USDG v4 0.02%", c0: WETH, c1: USDG, fee: 200, tickSpacing: 4, hooks: NATIVE },
];

/** Event topics. */
export const TOPICS = {
  // Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)
  v3Swap: "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67",
  // Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)
  v2Swap: "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822",
  // Sync(uint112 reserve0, uint112 reserve1)
  v2Sync: "0x1c411e9a96e071241c2f21f7726b17ae89e3cab4c78be50e062b03a9fffbbad1",
  // Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)
  v4Swap: "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f",
} as const;

/** Alert band from the order: a reading more than 0.5% from $1 is marked. */
export const BAND_PCT = 0.5;
/** A pool holding less USDG than this is marked thin (its price is easier to move). */
export const THIN_USDG = 25_000;

/**
 * The largest v2/v3 USDG pools that are NOT routed, with the reason (scan of 14 Dec 2026, referensi/chain/usdg-pools-v23-live.json;
 * USDG held at that scan). Equity-token pools are left out on purpose: their Chainlink feeds follow market hours (24/5) and an
 * equity token can trade at its own premium or discount to the share, which would read as a USDG move that is not one.
 */
export const UNROUTED: { pool: `0x${string}`; pair: string; usdgAtScan: number; reason: string }[] = [
  { pool: "0x75ae79fd767a7cc410ab4eed13f8d3498e878d6a", pair: "USDG / ANT 0.05%", usdgAtScan: 752_057, reason: "equity token (24/5 feed, own premium)" },
  { pool: "0xeb07d9587efd1778dfb9c385ec43ef6d5f9fe401", pair: "USDG / SPCX 0.30%", usdgAtScan: 559_897, reason: "equity token (24/5 feed, own premium)" },
  { pool: "0xc61284332117c3fb23a2a56cceffd07f7af60029", pair: "USDG / SPCX 0.05%", usdgAtScan: 498_347, reason: "equity token (24/5 feed, own premium)" },
  { pool: "0x02175608f1b5e6b5ed221ccfdc7be197d111d915", pair: "USDG / USO 0.30%", usdgAtScan: 296_866, reason: "equity token (24/5 feed, own premium)" },
  { pool: "0xd057b1bc54917855bbee58ead58647f47cab35e5", pair: "USDG / MU 0.30%", usdgAtScan: 259_793, reason: "equity token (24/5 feed, own premium)" },
  { pool: "0x8ac92da74ab5f3b1d024dc1943ad7e15dc4179ef", pair: "USDG / AMZN 0.30%", usdgAtScan: 244_257, reason: "equity token (24/5 feed, own premium)" },
  { pool: "0xd8d602562902ddc5a253f894db006e1f0091ba31", pair: "USDG / UUSD 0.01%", usdgAtScan: 72_501, reason: "no Chainlink USD feed for UUSD on this chain" },
];
