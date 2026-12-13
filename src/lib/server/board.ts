import "server-only";
import { decodeFunctionResult, encodeAbiParameters, encodeFunctionData, keccak256, toHex, type Abi } from "viem";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { BAND_PCT, FEEDS, ROUTES, THIN_USDG, USDG, USDG_DECIMALS, V4_POOLS, V4_POOL_MANAGER, type FeedKey, type RouteCfg } from "@/config/chainfacts";
import { ERC20_ABI, FEED_ABI, POOL_MANAGER_ABI, RECORDER_ABI, V2_PAIR_ABI, V3_POOL_ABI } from "@/lib/abi";
import { rpcBatchAnswers } from "@/lib/feeds/rpc";
import { humanE18, meanTick, priceE8, sqrtToQuotePerUsdgE18, v2CumulativeNow, v3QuotePerUsdgE18, weighted } from "@/lib/peg";

/*
 * The board: every recorder route read from the chain in one batch (observe / reserves, USDG held, the feeds), the price
 * computed with the recorder's own arithmetic, the last on-chain reading when the recorder is deployed, and the v4 pools'
 * spot prices (display only). Cached for 15 s per server process with one refresh in flight at a time.
 */

export type FeedRead = { key: FeedKey; label: string; address: string; answer: string | null; updatedAt: number | null; ageSec: number | null; heartbeat: number; deviationPct: number };

export type RouteRow = {
  pool: string;
  label: string;
  kind: "v2" | "v3";
  fee: number | null;
  quoteSymbol: string;
  feed: FeedKey;
  twapSecs: number;
  maxFeedAge: number;
  /** USDG in USD from the recorder method (v3: mean tick over twapSecs; v2: mean since the recorder's checkpoint), 8 decimals. */
  priceE8: string | null;
  /** The pool's price right now (v3 slot0 / v2 reserves) times the same feed. Display only: a spot price can be moved inside one transaction. */
  spotE8: string | null;
  quotePerUsdg: number | null;
  meanTick: number | null;
  usdgDepth: string | null;
  thin: boolean;
  outsideBand: boolean | null;
  status: "ok" | "feed-stale" | "no-history" | "empty" | "needs-checkpoint" | "unreadable";
  note: string;
  last: { at: number; priceE8: string; feedUpdatedAt: number; count: number } | null;
  nextAt: number | null;
};

export type V4Row = { id: string; label: string; hooks: string; fee: number; spotE8: string | null; liquidity: string | null; quotePerUsdg: number | null };

export type Board = {
  block: number;
  time: number;
  readAt: string;
  feeds: FeedRead[];
  routes: RouteRow[];
  v4: V4Row[];
  weightedE8: string | null;
  weightedPools: number;
  recorder: { address: string; live: boolean; readings: number | null; poolCount: number | null; curator: string | null };
  bandPct: number;
};

type Call = { to: string; abi: Abi; fn: string; args?: readonly unknown[] };

const call = (c: Call) => ({ method: "eth_call", params: [{ to: c.to, data: encodeFunctionData({ abi: c.abi, functionName: c.fn, args: c.args ?? [] } as never) }, "latest"] });

function decode<T>(c: Call, a: { kind: string; result?: unknown }): T | null {
  if (a.kind !== "ok" || typeof a.result !== "string" || a.result === "0x") return null;
  try {
    return decodeFunctionResult({ abi: c.abi, functionName: c.fn, data: a.result as `0x${string}` } as never) as T;
  } catch {
    return null;
  }
}

/** PoolManager storage slot of a v4 pool's state: keccak256(abi.encode(poolId, 6)). */
export const v4StateSlot = (id: `0x${string}`) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [id, 6n]));

const sideOf = (r: RouteCfg) => ({ usdgIsToken0: r.usdgIsToken0, quoteDecimals: r.quoteDecimals, usdgDecimals: USDG_DECIMALS });

async function readBoard(): Promise<Board> {
  const calls: Call[] = [];
  const at = (c: Call) => calls.push(c) - 1;
  const feedIdx = (Object.keys(FEEDS) as FeedKey[]).map((k) => at({ to: FEEDS[k].address, abi: FEED_ABI, fn: "latestRoundData" }));
  const idx = ROUTES.map((r) => ({
    depth: at({ to: USDG, abi: ERC20_ABI, fn: "balanceOf", args: [r.pool] }),
    observe: r.kind === "v3" ? at({ to: r.pool, abi: V3_POOL_ABI, fn: "observe", args: [[r.twapSecs, 0]] }) : -1,
    slot0: r.kind === "v3" ? at({ to: r.pool, abi: V3_POOL_ABI, fn: "slot0" }) : -1,
    reserves: r.kind === "v2" ? at({ to: r.pool, abi: V2_PAIR_ABI, fn: "getReserves" }) : -1,
    cum: r.kind === "v2" ? at({ to: r.pool, abi: V2_PAIR_ABI, fn: r.usdgIsToken0 ? "price0CumulativeLast" : "price1CumulativeLast" }) : -1,
    last: recorderLive() ? at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "last", args: [r.pool] }) : -1,
    checkpoint: recorderLive() && r.kind === "v2" ? at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "checkpoint", args: [r.pool] }) : -1,
    nextAt: recorderLive() ? at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "nextAt", args: [r.pool] }) : -1,
  }));
  const recIdx = recorderLive()
    ? { readings: at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "readings" }), count: at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "poolCount" }), curator: at({ to: CONTRACTS.recorder, abi: RECORDER_ABI, fn: "curator" }) }
    : null;
  const v4Idx = V4_POOLS.map((p) => {
    const slot = v4StateSlot(p.id);
    return {
      slot0: at({ to: V4_POOL_MANAGER, abi: POOL_MANAGER_ABI, fn: "extsload", args: [slot] }),
      liq: at({ to: V4_POOL_MANAGER, abi: POOL_MANAGER_ABI, fn: "extsload", args: [toHex(BigInt(slot) + 3n, { size: 32 })] }),
    };
  });

  const batch = [...calls.map(call), { method: "eth_getBlockByNumber", params: ["latest", false] }];
  const answers = await rpcBatchAnswers(batch);
  const head = answers[answers.length - 1];
  const blk = head.kind === "ok" ? (head.result as { number: string; timestamp: string }) : null;
  if (!blk) throw new Error("RPC 503: no head block");
  const now = Number(BigInt(blk.timestamp));
  const get = <T,>(i: number) => (i < 0 ? null : decode<T>(calls[i], answers[i]));

  const feeds: FeedRead[] = (Object.keys(FEEDS) as FeedKey[]).map((k, i) => {
    const r = get<readonly [bigint, bigint, bigint, bigint, bigint]>(feedIdx[i]);
    const f = FEEDS[k];
    return { key: k, label: f.label, address: f.address, answer: r ? r[1].toString() : null, updatedAt: r ? Number(r[3]) : null, ageSec: r ? now - Number(r[3]) : null, heartbeat: f.heartbeat, deviationPct: f.deviationPct };
  });
  const feedOf = (k: FeedKey) => feeds.find((f) => f.key === k)!;

  const routes: RouteRow[] = ROUTES.map((r, i) => {
    const ix = idx[i];
    const depth = get<bigint>(ix.depth);
    const f = feedOf(r.feed);
    const s = sideOf(r);
    const lastRaw = get<readonly [bigint, bigint, bigint, number]>(ix.last);
    const last = lastRaw && Number(lastRaw[0]) > 0 ? { at: Number(lastRaw[0]), feedUpdatedAt: Number(lastRaw[1]), priceE8: lastRaw[2].toString(), count: Number(lastRaw[3]) } : null;
    const nextRaw = get<bigint>(ix.nextAt);
    const row: RouteRow = {
      pool: r.pool, label: r.label, kind: r.kind, fee: r.fee, quoteSymbol: r.quoteSymbol, feed: r.feed, twapSecs: r.twapSecs, maxFeedAge: r.maxFeedAge,
      priceE8: null, spotE8: null, quotePerUsdg: null, meanTick: null,
      usdgDepth: depth === null ? null : depth.toString(), thin: depth !== null && depth < BigInt(THIN_USDG) * 10n ** 6n,
      outsideBand: null, status: "ok", note: "", last, nextAt: nextRaw === null ? null : Number(nextRaw),
    };
    const answer = f.answer === null ? null : BigInt(f.answer);
    const feedOk = answer !== null && answer > 0n && f.ageSec !== null && f.ageSec <= r.maxFeedAge && f.ageSec >= 0;
    if (depth === 0n) {
      row.status = "empty";
      row.note = "The pool holds no USDG.";
    }
    if (r.kind === "v3") {
      const obs = get<readonly [readonly bigint[], readonly bigint[]]>(ix.observe);
      const s0 = get<readonly [bigint, number, number, number, number, number, boolean]>(ix.slot0);
      if (s0 && answer) row.spotE8 = priceE8(sqrtToQuotePerUsdgE18(s0[0], s), answer, 8).toString();
      if (!obs) {
        row.status = answers[ix.observe].kind === "revert" ? "no-history" : "unreadable";
        row.note = row.status === "no-history" ? `The pool's price history is shorter than ${r.twapSecs / 60} minutes (observe reverted).` : "The RPC did not answer this read.";
      } else {
        const t = meanTick(obs[0][0], obs[0][1], BigInt(r.twapSecs));
        row.meanTick = Number(t);
        const q = v3QuotePerUsdgE18(t, s);
        row.quotePerUsdg = Number(q) / 1e18;
        if (answer) row.priceE8 = priceE8(q, answer, 8).toString();
      }
    } else {
      const res = get<readonly [bigint, bigint, number]>(ix.reserves);
      const cum = get<bigint>(ix.cum);
      if (!res || cum === null) {
        row.status = "unreadable";
        row.note = "The RPC did not answer this read.";
      } else if (res[0] === 0n || res[1] === 0n) {
        row.status = "empty";
        row.note = "The pair has no reserves.";
      } else {
        const spotQ = humanE18(r.usdgIsToken0 ? (res[1] << 112n) / res[0] : (res[0] << 112n) / res[1], 112n, s);
        if (answer) row.spotE8 = priceE8(spotQ, answer, 8).toString();
        const cp = get<readonly [bigint, bigint]>(ix.checkpoint);
        const cumNow = v2CumulativeNow(cum, res[0], res[1], res[2], now, r.usdgIsToken0);
        const span = cp ? now - Number(cp[1]) : 0;
        if (cp && Number(cp[1]) > 0 && span >= r.twapSecs && span <= 3 * 3600) {
          const avg = (((cumNow - cp[0]) % (1n << 256n)) + (1n << 256n)) % (1n << 256n) / BigInt(span);
          const q = humanE18(avg, 112n, s);
          row.quotePerUsdg = Number(q) / 1e18;
          if (answer) row.priceE8 = priceE8(q, answer, 8).toString();
        } else {
          row.status = row.status === "ok" ? "needs-checkpoint" : row.status;
          row.note = recorderLive()
            ? "A v2 reading is the mean since the recorder's checkpoint; the next record() call sets or uses it."
            : "A v2 reading needs the recorder's checkpoint (deploy pending). The spot price is shown for reference only.";
        }
      }
    }
    if (row.status === "ok" && !feedOk) {
      row.status = "feed-stale";
      row.note = `The ${f.label} feed is older than ${Math.round(r.maxFeedAge / 3600)} h; the recorder would refuse it.`;
      row.priceE8 = null;
    }
    if (row.priceE8) row.outsideBand = Math.abs(Number(row.priceE8) / 1e8 - 1) * 100 > BAND_PCT;
    return row;
  });

  const ethFeed = feedOf("ethUsd");
  const v4: V4Row[] = V4_POOLS.map((p, i) => {
    const s0 = get<`0x${string}`>(v4Idx[i].slot0);
    const lq = get<`0x${string}`>(v4Idx[i].liq);
    const sqrt = s0 ? BigInt(s0) & ((1n << 160n) - 1n) : 0n;
    let spot: string | null = null;
    let q: number | null = null;
    if (sqrt > 0n && ethFeed.answer) {
      const qq = sqrtToQuotePerUsdgE18(sqrt, { usdgIsToken0: false, quoteDecimals: 18, usdgDecimals: USDG_DECIMALS });
      q = Number(qq) / 1e18;
      spot = priceE8(qq, BigInt(ethFeed.answer), 8).toString();
    }
    return { id: p.id, label: p.label, hooks: p.hooks, fee: p.fee, spotE8: spot, liquidity: lq ? (BigInt(lq) & ((1n << 128n) - 1n)).toString() : null, quotePerUsdg: q };
  });

  const w = weighted(routes.map((r) => ({ priceE8: r.priceE8 ? BigInt(r.priceE8) : null, depth: r.usdgDepth ? BigInt(r.usdgDepth) : 0n })));
  return {
    block: Number(BigInt(blk.number)),
    time: now,
    readAt: new Date().toISOString(),
    feeds,
    routes,
    v4,
    weightedE8: w === null ? null : w.toString(),
    weightedPools: routes.filter((r) => r.priceE8).length,
    recorder: {
      address: CONTRACTS.recorder,
      live: recorderLive(),
      readings: recIdx ? Number(get<bigint>(recIdx.readings) ?? 0n) : null,
      poolCount: recIdx ? Number(get<bigint>(recIdx.count) ?? 0n) : null,
      curator: recIdx ? get<string>(recIdx.curator) : null,
    },
    bandPct: BAND_PCT,
  };
}

type G = { board?: { at: number; value: Board }; boardInflight?: Promise<Board> };
const g = globalThis as unknown as { __censum?: G };
const state = (g.__censum ??= {});

/** The board, at most 15 s old; one chain read in flight per process. */
export async function getBoard(): Promise<Board> {
  if (state.board && Date.now() - state.board.at < 15_000) return state.board.value;
  state.boardInflight ??= readBoard()
    .then((value) => {
      state.board = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      state.boardInflight = undefined;
    });
  try {
    return await state.boardInflight;
  } catch (e) {
    if (state.board) return state.board.value; // serve the last good board, its block and time say how old it is
    throw e;
  }
}
