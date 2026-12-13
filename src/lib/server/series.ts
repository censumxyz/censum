import "server-only";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { FEEDS, ROUTES, TOPICS, USDG_DECIMALS, V4_POOLS, V4_POOL_MANAGER, type FeedKey } from "@/config/chainfacts";
import { FEED_ABI } from "@/lib/abi";
import { RpcError, rpc, rpcBatch, rpcCapped } from "@/lib/feeds/rpc";
import { scanBack, blocksMissing, type Reader } from "@/lib/logscan";
import { priceE8, splitRoundTrips, sqrtToQuotePerUsdgE18, humanE18, type Side, type SwapLeg } from "@/lib/peg";

/*
 * Minute-by-minute USDG price of one pool over the last hour (up to three), from its own Swap events:
 *   - each swap's post-swap pool price (v3/v4 sqrtPriceX96; v2 the Sync that follows the swap),
 *   - converted to USD with the feed round that was current at that minute (Chainlink getRoundData history),
 *   - same-transaction round trips (both directions in one pool in one transaction) left out and counted.
 * Kept per process and extended incrementally from the last block read, so a refresh reads only new blocks.
 * Log timestamps: this RPC returns blockTimestamp 0x0 in logs, so times come from block headers sampled every 2,000 blocks
 * and interpolated (8 blocks per second here: the error is well under a minute).
 */

export const WINDOW_SEC = 3600;
const KEEP_SEC = 3 * 3600;
const ANCHOR_EVERY = 2_000;

type Target = { key: string; kind: "v2" | "v3" | "v4"; address: string; topic0: string[]; topic1?: string; side: Side; feed: FeedKey; label: string };

export function targetOf(a: string): Target | null {
  const k = a.toLowerCase();
  const r = ROUTES.find((x) => x.pool === k);
  if (r)
    return {
      key: k, kind: r.kind, address: r.pool, label: r.label, feed: r.feed,
      topic0: r.kind === "v3" ? [TOPICS.v3Swap] : [TOPICS.v2Swap, TOPICS.v2Sync],
      side: { usdgIsToken0: r.usdgIsToken0, quoteDecimals: r.quoteDecimals, usdgDecimals: USDG_DECIMALS },
    };
  const v = V4_POOLS.find((x) => x.id === k);
  if (v) return { key: k, kind: "v4", address: V4_POOL_MANAGER, topic0: [TOPICS.v4Swap], topic1: v.id, label: v.label, feed: "ethUsd", side: { usdgIsToken0: false, quoteDecimals: 18, usdgDecimals: USDG_DECIMALS } };
  return null;
}

type RawLog = { topics: string[]; data: string; blockNumber: string; transactionHash: string; logIndex: string };
type Leg = SwapLeg & { t: number };
type Round = { at: number; answer: bigint };

type PoolState = { legs: Leg[]; cursor: number; inflight?: Promise<void>; updated: number };
type G = { pools: Map<string, PoolState>; anchors: Map<number, number>; rounds: Map<FeedKey, { at: number; list: Round[] }>; queue?: Promise<unknown> };
const g = globalThis as unknown as { __censumSeries?: G };
const S: G = (g.__censumSeries ??= { pools: new Map(), anchors: new Map(), rounds: new Map() });

const word = (data: string, i: number) => BigInt(`0x${data.slice(2 + i * 64, 2 + (i + 1) * 64)}`);
const signedWord = (data: string, i: number) => {
  const v = word(data, i);
  return v >= 1n << 255n ? v - (1n << 256n) : v;
};

/** Swap legs of one pool from raw logs (exported for tests). */
export function decodeLegs(t: Target, logs: RawLog[]): Omit<Leg, "t">[] {
  const out: Omit<Leg, "t">[] = [];
  const sorted = [...logs].sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || Number(BigInt(a.logIndex) - BigInt(b.logIndex)));
  let lastSync: { tx: string; r0: bigint; r1: bigint } | null = null;
  for (const l of sorted) {
    const block = Number(BigInt(l.blockNumber));
    const logIndex = Number(BigInt(l.logIndex));
    if (t.kind === "v3" || t.kind === "v4") {
      if (t.kind === "v4" && l.topics[1]?.toLowerCase() !== t.topic1) continue;
      const a0 = signedWord(l.data, 0);
      const a1 = signedWord(l.data, 1);
      const sqrt = word(l.data, 2);
      // v3 amounts are the pool's side (positive = into the pool); v4 amounts are the swapper's side (negative = paid in).
      const usdgRaw = t.side.usdgIsToken0 ? a0 : a1;
      const usdgDelta = t.kind === "v3" ? usdgRaw : -usdgRaw;
      out.push({ tx: l.transactionHash, logIndex, block, pool: t.key, usdgDelta, quotePerUsdgE18: sqrt > 0n ? sqrtToQuotePerUsdgE18(sqrt, t.side) : null });
    } else {
      if (l.topics[0] === TOPICS.v2Sync) {
        lastSync = { tx: l.transactionHash, r0: word(l.data, 0), r1: word(l.data, 1) };
        continue;
      }
      const [in0, in1, out0, out1] = [0, 1, 2, 3].map((i) => word(l.data, i));
      const usdgDelta = t.side.usdgIsToken0 ? in0 - out0 : in1 - out1;
      let q: bigint | null = null;
      if (lastSync && lastSync.tx === l.transactionHash && lastSync.r0 > 0n && lastSync.r1 > 0n) {
        const raw = t.side.usdgIsToken0 ? (lastSync.r1 << 112n) / lastSync.r0 : (lastSync.r0 << 112n) / lastSync.r1;
        q = humanE18(raw, 112n, t.side);
      }
      out.push({ tx: l.transactionHash, logIndex, block, pool: t.key, usdgDelta, quotePerUsdgE18: q });
    }
  }
  return out;
}

async function blockTime(n: number): Promise<number> {
  const hit = S.anchors.get(n);
  if (hit) return hit;
  const b = await rpc<{ timestamp: string } | null>("eth_getBlockByNumber", [`0x${n.toString(16)}`, false]);
  if (!b) throw new RpcError("RPC refused the request");
  const t = Number(BigInt(b.timestamp));
  S.anchors.set(n, t);
  if (S.anchors.size > 4000) S.anchors.delete(S.anchors.keys().next().value as number);
  return t;
}

async function anchorsFor(from: number, to: number) {
  const want: number[] = [];
  for (let b = Math.floor(from / ANCHOR_EVERY) * ANCHOR_EVERY; b <= to; b += ANCHOR_EVERY) if (!S.anchors.has(b)) want.push(b);
  if (!S.anchors.has(to)) want.push(to);
  for (let i = 0; i < want.length; i += 20) {
    const part = want.slice(i, i + 20);
    const r = await rpcBatch<{ timestamp: string }>(part.map((b) => ({ method: "eth_getBlockByNumber", params: [`0x${b.toString(16)}`, false] })));
    r.forEach((x, j) => x && S.anchors.set(part[j], Number(BigInt(x.timestamp))));
  }
}

function timeOf(block: number, head: number): number {
  const lo = Math.floor(block / ANCHOR_EVERY) * ANCHOR_EVERY;
  const hi = Math.min(lo + ANCHOR_EVERY, head);
  const a = S.anchors.get(lo);
  const b = S.anchors.get(hi);
  if (a === undefined || b === undefined || hi === lo) return a ?? b ?? 0;
  return Math.round(a + ((b - a) * (block - lo)) / (hi - lo));
}

/** Feed rounds covering [since, now], newest first, walked back with getRoundData (cached 60 s). */
async function roundsOf(feed: FeedKey, since: number): Promise<Round[]> {
  const c = S.rounds.get(feed);
  if (c && Date.now() - c.at < 60_000 && c.list.length && c.list[c.list.length - 1].at <= since) return c.list;
  const addr = FEEDS[feed].address;
  const enc = (fn: "latestRoundData" | "getRoundData", args: readonly unknown[] = []) => ({ method: "eth_call", params: [{ to: addr, data: encodeFunctionData({ abi: FEED_ABI, functionName: fn, args } as never) }, "latest"] });
  const dec = (fn: "latestRoundData" | "getRoundData", data: string) => decodeFunctionResult({ abi: FEED_ABI, functionName: fn, data: data as `0x${string}` }) as readonly [bigint, bigint, bigint, bigint, bigint];
  const [latest] = await rpcBatch<string>([enc("latestRoundData")]);
  if (!latest) throw new RpcError("RPC refused the request");
  const l = dec("latestRoundData", latest);
  const list: Round[] = [{ at: Number(l[3]), answer: l[1] }];
  let id = l[0];
  // Within one phase the aggregator round is the low 64 bits; step back until a round older than `since` (max 60 rounds).
  for (let step = 0; step < 6 && list[list.length - 1].at > since && (id & 0xffffffffffffffffn) > 1n; step++) {
    const ids: bigint[] = [];
    for (let k = 1n; k <= 10n && (id & 0xffffffffffffffffn) - k >= 1n; k++) ids.push(id - k);
    const r = await rpcBatch<string>(ids.map((x) => enc("getRoundData", [x])));
    for (let i = 0; i < r.length; i++) {
      if (!r[i]) continue;
      try {
        const d = dec("getRoundData", r[i]!);
        if (d[3] > 0n) list.push({ at: Number(d[3]), answer: d[1] });
      } catch {
        // missing round
      }
    }
    id = ids[ids.length - 1];
  }
  list.sort((a, b) => b.at - a.at);
  S.rounds.set(feed, { at: Date.now(), list });
  return list;
}

const answerAt = (rounds: Round[], t: number) => rounds.find((r) => r.at <= t)?.answer ?? null;

async function extend(t: Target, st: PoolState) {
  const headHex = await rpc<string>("eth_blockNumber", []);
  const head = Number(BigInt(headHex));
  const headTime = await blockTime(head);
  let from = st.cursor + 1;
  if (st.cursor === 0) {
    // Cold start: find the block one window ago from the measured block rate.
    const probe = head - 30_000;
    const pt = await blockTime(probe);
    const rate = 30_000 / Math.max(1, headTime - pt);
    from = Math.max(0, head - Math.ceil(rate * (KEEP_SEC + 120))); // the whole 3 h the chart can show
  }
  if (from > head) return;
  const read: Reader<RawLog> = async (lo, hi) => {
    try {
      const filter: Record<string, unknown> = { address: t.address, fromBlock: `0x${lo.toString(16)}`, toBlock: `0x${hi.toString(16)}`, topics: t.topic1 ? [t.topic0, t.topic1] : [t.topic0] };
      const logs = await rpcCapped<RawLog[]>("eth_getLogs", [filter], 6_000_000, () => new RpcError("Upstream response too large.", true));
      return { ok: true, logs };
    } catch (e) {
      if (e instanceof RpcError && e.revert) return { ok: false, error: { kind: "too-large" } };
      return { ok: false, error: { kind: "failed", message: "read failed" } };
    }
  };
  const scan = await scanBack(read, from, head, { span: 10_000, maxCalls: 40, retryDelayMs: 1_000 });
  if (scan.stopped || blocksMissing(scan.gaps) > 0) throw new RpcError("RPC 429: Too Many Requests", false, null, 429);
  await anchorsFor(from, head);
  const legs = decodeLegs(t, scan.logs).map((l) => ({ ...l, t: timeOf(l.block, head) }));
  st.legs.push(...legs);
  const cutoff = headTime - KEEP_SEC;
  st.legs = st.legs.filter((l) => l.t >= cutoff);
  st.cursor = head;
  st.updated = Date.now();
}

export type Series = {
  pool: string;
  label: string;
  kind: "v2" | "v3" | "v4";
  from: number;
  to: number;
  points: { t: number; priceE8: string; swaps: number }[];
  kept: { legs: number; usdgVolume: string };
  leftOut: { txs: number; legs: number; usdgVolume: string };
  feed: { label: string; rounds: number; oldestUsedAt: number | null };
  note: string;
};

/** The pool's minute series over the last `minutes` (60–180). */
export async function getSeries(a: string, minutes = 60): Promise<Series | null> {
  const t = targetOf(a);
  if (!t) return null;
  const st: PoolState = S.pools.get(t.key) ?? { legs: [], cursor: 0, updated: 0 };
  S.pools.set(t.key, st);
  if (Date.now() - st.updated > 20_000) {
    // One pool's log scan at a time across the process: the chain's RPC rate-limits bursts of eth_getLogs.
    st.inflight ??= (() => {
      const run = (S.queue ?? Promise.resolve()).catch(() => undefined).then(() => extend(t, st));
      S.queue = run.catch(() => undefined);
      return run.finally(() => {
        st.inflight = undefined;
      });
    })();
    try {
      await st.inflight;
    } catch (e) {
      if (!st.updated) throw e; // nothing to show yet
    }
  }
  const to = st.legs.length ? Math.max(...st.legs.map((l) => l.t)) : Math.floor(Date.now() / 1000);
  const span = Math.min(180, Math.max(60, minutes)) * 60;
  const from = to - span;
  const inWindow = st.legs.filter((l) => l.t > from);
  const split = splitRoundTrips(inWindow);
  const rounds = await roundsOf(t.feed, from);
  const byMinute = new Map<number, { leg: SwapLeg & { t?: number }; n: number }>();
  for (const l of split.kept as Leg[]) {
    if (l.quotePerUsdgE18 === null) continue;
    const m = Math.floor(l.t / 60) * 60;
    const cur = byMinute.get(m);
    if (!cur || (cur.leg as Leg).block < l.block || ((cur.leg as Leg).block === l.block && cur.leg.logIndex < l.logIndex)) byMinute.set(m, { leg: l, n: (cur?.n ?? 0) + 1 });
    else cur.n++;
  }
  let oldest: number | null = null;
  const points = [...byMinute.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([m, v]) => {
      const ans = answerAt(rounds, m + 59);
      if (ans === null) return null;
      const used = rounds.find((r) => r.at <= m + 59)!.at;
      oldest = oldest === null ? used : Math.min(oldest, used);
      return { t: m, priceE8: priceE8(v.leg.quotePerUsdgE18!, ans, 8).toString(), swaps: v.n };
    })
    .filter((x): x is { t: number; priceE8: string; swaps: number } => x !== null);
  return {
    pool: t.key,
    label: t.label,
    kind: t.kind,
    from,
    to,
    points,
    kept: { legs: split.kept.length, usdgVolume: split.keptVolume.toString() },
    leftOut: { txs: split.leftTxs, legs: split.left.length, usdgVolume: split.leftVolume.toString() },
    feed: { label: FEEDS[t.feed].label, rounds: rounds.length, oldestUsedAt: oldest },
    note:
      t.kind === "v4"
        ? "Uniswap v4 pool: display only. The recorder does not read v4 pools (no built-in price history)."
        : "Each point is the pool price after the last swap of that minute that was not part of a same-transaction round trip.",
  };
}
