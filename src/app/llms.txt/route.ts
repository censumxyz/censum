import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { BAND_PCT, FEEDS, ROUTES, USDG, V4_POOLS } from "@/config/chainfacts";
import { CONTRACTS, PARAMS, POWERS, recorderLive, recorderSentence } from "@/config/contracts";
import { LIMITS } from "@/lib/seo";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.description} ${recorderSentence()}`,
    "",
    `Chain: ${CHAIN.name} (chain id ${CHAIN.id}). USDG: ${USDG} (6 decimals).`,
    "",
    "## How a price is computed",
    "- Uniswap v3 pool: mean tick from observe([window, 0]) (rounded down, as Uniswap's own library does), converted to quote tokens per USDG, times the quote token's Chainlink USD feed.",
    "- Uniswap v2 pair: mean price from the pair's cumulative price between the recorder's stored checkpoint and now, times the feed. The first call on a pair only stores the checkpoint.",
    `- Warning band: ±${BAND_PCT}% from $1. The ETH and cbBTC feeds update on a 0.5% move or every 24 hours, so feed lag alone can move a reading by about that much.`,
    "- Liquidity-weighted figure: each pool's price weighted by the USDG it holds.",
    "- Same-transaction round trips (a swap into a pool and back out in one transaction) are left out of every price and volume series, for v2, v3 and v4 pools; counts of what was left out are shown.",
    `- Uniswap v4 pools (${V4_POOLS.length}) are shown at spot for comparison only: v4 has no built-in price history, so they are never recorded.`,
    "",
    "## Recorded pools",
    ...ROUTES.map((r) => `- ${r.label}: ${r.pool} (${r.kind}, window ${r.twapSecs / 60} min, feed ${FEEDS[r.feed].label} ${FEEDS[r.feed].address}, feed age limit ${Math.round(r.maxFeedAge / 3600)} h)`),
    "",
    "## Recorder rules",
    `- One reading per pool every ${PARAMS.minGap / 60} minutes, unless the price moved at least ${PARAMS.moveBps / 100}% since the last reading.`,
    `- Route changes: ${PARAMS.timelockHours} h public timelock, then anyone executes.`,
    ...POWERS.map((p) => `- ${p}`),
    "",
    "## Limits",
    LIMITS,
    "",
    "## Pages",
    `- ${BRAND.url}/ : the one-click check "Read USDG peg now" (no wallet; the browser does the arithmetic)`,
    `- ${BRAND.url}/board : every pool, the weighted figure, minute charts`,
    `- ${BRAND.url}/pool/<address> : one pool, step by step, with its readings and a Record button`,
    `- ${BRAND.url}/pools : routes, route changes, v4 pools shown for comparison`,
    `- ${BRAND.url}/method , /evidence , /roadmap , /token`,
    `- ${BRAND.url}/api/board , /api/series?a=<pool> , /api/readings , /api/proof , /api/health : JSON`,
    "",
    "## Contract",
    recorderLive() ? `CensumRecorder: ${CONTRACTS.recorder}` : "CensumRecorder: not deployed yet.",
    "",
    "## Token",
    TOKEN.isLive ? `${BRAND.symbol}: ${BRAND.ca}` : `${BRAND.symbol}: not launched. Any token using the name before this file shows an address is not ours.`,
    `The board, the one-click check and record() are free and never need ${BRAND.symbol}. Token features are a Concept (see /token).`,
    ...(hasGithub ? ["", `Source: ${BRAND.github}`] : []),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
