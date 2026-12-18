import { isAddress } from "@/config/brand";
import { FEEDS, ROUTES, USDG, V2_FACTORY, V3_FACTORY } from "@/config/chainfacts";

/*
 * CensumRecorder on Robinhood Chain. Deployed 18 Dec 2026: the address, deploy block and deploy transaction live
 * here (one place) and every page, /api/proof and llms.txt read them. Until the address is set, pages say "not deployed yet",
 * the record button stays disabled, and the one-click check still computes every pool's price in the browser from observe()
 * and the feeds, with nothing to compare against.
 *
 * Constructor parameters, fixed at deploy (the reasons are on /method and in the README):
 *   usdg       USDG (6 decimals)
 *   v3Factory  Uniswap v3 factory on Robinhood Chain (getPool proves a pool is canonical)
 *   v2Factory  Uniswap v2 factory (getPair)
 *   curator    the deployer's wallet: may only queue/cancel route changes behind a 48 h timelock
 *   genesis    the five ROUTES in src/config/chainfacts.ts
 */
export const DEPLOYED = {
  recorder: "0xf533fd964f694e36128f9efa11f61f922117e851" as string,
  deployBlock: 141065875,
  deployTx: "0xbdf60e39c2e32604496783ce8ce5faf1c03ed74cee24af6e6199d7a6e7ae94c7" as string,
};

export const PARAMS = {
  usdg: USDG,
  v3Factory: V3_FACTORY,
  v2Factory: V2_FACTORY,
  genesis: ROUTES.map((r) => ({ pool: r.pool, kind: r.kind === "v3" ? 1 : 2, feed: FEEDS[r.feed].address, twapSecs: r.twapSecs, maxFeedAge: r.maxFeedAge })),
  minGap: 600,
  moveBps: 25,
  timelockHours: 48,
} as const;

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localRecorder = LOCAL_RPC ? (process.env.NEXT_PUBLIC_CENSUM_LOCAL_RECORDER ?? "") : "";

export const CONTRACTS = {
  recorder: (isAddress(localRecorder) ? localRecorder : DEPLOYED.recorder).toLowerCase() as `0x${string}` | "",
  deployBlock: isAddress(localRecorder) ? Number(process.env.NEXT_PUBLIC_CENSUM_LOCAL_BLOCK ?? 0) : DEPLOYED.deployBlock,
};

export const recorderLive = () => isAddress(CONTRACTS.recorder);

/** One sentence about the on-chain readings for meta descriptions and llms.txt; it follows the deploy state. */
export function recorderSentence(): string {
  return recorderLive()
    ? "Anyone can write a reading with the CensumRecorder contract; it computes the price itself from the pool and the feed, so a reading says what any caller would have found at that block."
    : "The CensumRecorder contract is written and tested but not deployed yet, so no on-chain reading exists; every price on this site is still read live from the chain.";
}

/** What each role can do, stated exactly as the contract enforces it. Used on /method, /pools, /api/proof and llms.txt. */
export const POWERS: string[] = [
  "Anyone can call record(pool). The contract reads the pool's time-weighted price and the feed itself; the caller passes only the pool address, so a reading cannot carry a price the caller chose.",
  "One reading per pool every 10 minutes, unless the price moved at least 0.25% from the last reading. An early small reading therefore cannot hold back a real move, and the window belongs to the pool, not to whoever recorded first.",
  "If a pool, a pair or a feed call fails, including for lack of gas, or the feed is older than the route allows, the whole call reverts and nothing is written. Nothing is ever recorded as missing.",
  "The curator (the deployer's wallet) can only queue and cancel route changes: add a canonical Uniswap pool that holds USDG, or replace a route's feed or window. Every change is public for 48 hours, then anyone can execute it; unexecuted changes expire after 14 more days.",
  "The curator cannot write, edit or delete readings, cannot remove a pool, cannot pause, and holds no funds. The curator role can be handed over in two steps or given up for good. There is no fee, no token requirement and no upgrade path.",
  "The USDG issuer, Uniswap (the pools) and Chainlink (the feeds) keep the powers their own contracts have; CENSUM reads them and does not change or check those powers.",
];

/**
 * The team's own wallets (lowercase). Their readings are never counted as readings from outside wallets. The keeper's address
 * must be added here before the keeper runs.
 */
export const TEAM_WALLETS: readonly string[] = ["0x88803e164e46de1727bc7b76f954c31d48561141"];

/**
 * Team transactions shown on /evidence once they exist: hash + what it proves. Gas is read from each receipt at request time,
 * never typed here.
 */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [
  { hash: "0xbdf60e39c2e32604496783ce8ce5faf1c03ed74cee24af6e6199d7a6e7ae94c7", what: "Deployed CensumRecorder with five pools; the deploying wallet is the curator." },
];
