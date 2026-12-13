"use client";

import { FEEDS, ROUTES, USDG, USDG_DECIMALS, type FeedKey } from "@/config/chainfacts";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { ERC20_ABI, FEED_ABI, RECORDER_ABI, V2_PAIR_ABI, V3_POOL_ABI } from "@/lib/abi";
import { readMany, rpcCall, type Read } from "@/lib/client";
import { humanE18, meanTick, priceE8, v2CumulativeNow, v3QuotePerUsdgE18 } from "@/lib/peg";

/*
 * The one-click check, run entirely in the visitor's browser: for every registered pool it reads the pool's price history
 * (v3 observe) or the pair's cumulative price against the recorder's checkpoint (v2), the Chainlink USD feed of the quote
 * token and the USDG in the pool, computes USDG in USD with the same integer arithmetic as CensumRecorder.record(pool), and
 * compares it with the pool's last on-chain Reading. Reads go through the site's relay, then the chain's RPC.
 */

export type PegNowRow = {
  pool: string;
  label: string;
  priceE8: bigint | null;
  feedAgeSec: number | null;
  feedLabel: string;
  depth: bigint | null;
  lastE8: bigint | null;
  lastAt: number | null;
  why: string;
};

export type PegNow = { block: number; time: number; rows: PegNowRow[]; weightedE8: bigint | null; recorderLive: boolean };

export async function readPegNow(): Promise<PegNow> {
  const live = recorderLive();
  const reads: Read[] = [];
  const at = (r: Read) => reads.push(r) - 1;
  const feedIdx = Object.fromEntries((Object.keys(FEEDS) as FeedKey[]).map((k) => [k, at({ to: FEEDS[k].address, abi: FEED_ABI, fn: "latestRoundData" })])) as Record<FeedKey, number>;
  const idx = ROUTES.map((r) => ({
    depth: at({ to: USDG, abi: ERC20_ABI, fn: "balanceOf", args: [r.pool] }),
    observe: r.kind === "v3" ? at({ to: r.pool, abi: V3_POOL_ABI, fn: "observe", args: [[r.twapSecs, 0]] }) : -1,
    reserves: r.kind === "v2" ? at({ to: r.pool, abi: V2_PAIR_ABI, fn: "getReserves" }) : -1,
    cum: r.kind === "v2" ? at({ to: r.pool, abi: V2_PAIR_ABI, fn: r.usdgIsToken0 ? "price0CumulativeLast" : "price1CumulativeLast" }) : -1,
    last: live ? at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "last", args: [r.pool] }) : -1,
    checkpoint: live && r.kind === "v2" ? at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "checkpoint", args: [r.pool] }) : -1,
  }));
  const [answers, head] = await Promise.all([readMany(reads), rpcCall<{ number: string; timestamp: string }>("eth_getBlockByNumber", ["latest", false])]);
  const now = Number(BigInt(head.timestamp));
  const get = <T,>(i: number) => (i < 0 ? null : (answers[i] as T | null));

  const rows: PegNowRow[] = ROUTES.map((r, i) => {
    const ix = idx[i];
    const feed = get<readonly [bigint, bigint, bigint, bigint, bigint]>(feedIdx[r.feed]);
    const depth = get<bigint>(ix.depth);
    const lastRaw = get<readonly [bigint, bigint, bigint, number]>(ix.last);
    const row: PegNowRow = {
      pool: r.pool,
      label: r.label,
      priceE8: null,
      feedAgeSec: feed ? now - Number(feed[3]) : null,
      feedLabel: FEEDS[r.feed].label,
      depth,
      lastE8: lastRaw && Number(lastRaw[0]) > 0 ? lastRaw[2] : null,
      lastAt: lastRaw && Number(lastRaw[0]) > 0 ? Number(lastRaw[0]) : null,
      why: "",
    };
    if (!feed || feed[1] <= 0n) return { ...row, why: "feed not readable" };
    if (row.feedAgeSec! > r.maxFeedAge) return { ...row, why: "feed older than the route allows" };
    if (depth === 0n) return { ...row, why: "pool holds no USDG" };
    const side = { usdgIsToken0: r.usdgIsToken0, quoteDecimals: r.quoteDecimals, usdgDecimals: USDG_DECIMALS };
    if (r.kind === "v3") {
      const obs = get<readonly [readonly bigint[], readonly bigint[]]>(ix.observe);
      if (!obs) return { ...row, why: `price history shorter than ${r.twapSecs / 60} min` };
      row.priceE8 = priceE8(v3QuotePerUsdgE18(meanTick(obs[0][0], obs[0][1], BigInt(r.twapSecs)), side), feed[1], 8);
      return row;
    }
    const res = get<readonly [bigint, bigint, number]>(ix.reserves);
    const cum = get<bigint>(ix.cum);
    const cp = get<readonly [bigint, bigint]>(ix.checkpoint);
    if (!res || cum === null) return { ...row, why: "pair not readable" };
    if (res[0] === 0n || res[1] === 0n) return { ...row, why: "pair has no reserves" };
    if (!cp || cp[1] === 0n) return { ...row, why: live ? "waiting for the recorder's first checkpoint" : "needs the recorder's checkpoint (not deployed yet)" };
    const span = now - Number(cp[1]);
    if (span > 3 * 3600) return { ...row, why: "checkpoint older than 3 h: the next record() resets it" };
    if (span < r.twapSecs) return { ...row, why: "averaging window still open" };
    const cumNow = v2CumulativeNow(cum, res[0], res[1], res[2], now, r.usdgIsToken0);
    const M = 1n << 256n;
    row.priceE8 = priceE8(humanE18(((((cumNow - cp[0]) % M) + M) % M) / BigInt(span), 112n, side), feed[1], 8);
    return row;
  });
  let num = 0n;
  let den = 0n;
  for (const r of rows) {
    if (r.priceE8 === null || r.depth === null || r.depth === 0n) continue;
    num += r.priceE8 * r.depth;
    den += r.depth;
  }
  return { block: Number(BigInt(head.number)), time: now, rows, weightedE8: den ? num / den : null, recorderLive: live };
}
