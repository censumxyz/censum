import "server-only";
import { decodeEventLog } from "viem";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { RECORDER_ABI } from "@/lib/abi";
import { RpcError, rpc, rpcCapped } from "@/lib/feeds/rpc";
import { blocksMissing, scanBack, type Reader } from "@/lib/logscan";

/*
 * Reading events of CensumRecorder, read from the deploy block to the head and kept per process (extended from the last block
 * read every 30 s). Empty while the recorder is not deployed.
 */

export type ReadingEvent = {
  pool: string;
  seq: number;
  priceE8: string;
  quotePerUsdgE18: string;
  feedAnswer: string;
  feedUpdatedAt: number;
  usdgDepth: string;
  twapSecs: number;
  recorder: string;
  block: number;
  tx: string;
};

type RawLog = { topics: `0x${string}`[]; data: `0x${string}`; blockNumber: string; transactionHash: string };
/** A route change from ChangeQueued, with its later fate (ChangeExecuted / ChangeCancelled). */
export type RouteChange = { id: string; pool: string; kind: number; feed: string; twapSecs: number; maxFeedAge: number; eta: number; state: "queued" | "executed" | "cancelled"; tx: string; block: number };

type St = { list: ReadingEvent[]; changes: RouteChange[]; cursor: number; updated: number; inflight?: Promise<void>; gaps: number };
const g = globalThis as unknown as { __censumReadings?: St };
const S = (g.__censumReadings ??= { list: [], changes: [], cursor: 0, updated: 0, gaps: 0 });

export function decodeReading(l: RawLog): ReadingEvent | null {
  try {
    const d = decodeEventLog({ abi: RECORDER_ABI, data: l.data, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
    if (d.eventName !== "Reading") return null;
    const a = d.args as unknown as { pool: string; seq: bigint; priceE8: bigint; quotePerUsdgE18: bigint; feedAnswer: bigint; feedUpdatedAt: bigint; usdgDepth: bigint; twapSecs: number; recorder: string };
    return {
      pool: a.pool.toLowerCase(), seq: Number(a.seq), priceE8: a.priceE8.toString(), quotePerUsdgE18: a.quotePerUsdgE18.toString(), feedAnswer: a.feedAnswer.toString(),
      feedUpdatedAt: Number(a.feedUpdatedAt), usdgDepth: a.usdgDepth.toString(), twapSecs: Number(a.twapSecs), recorder: a.recorder.toLowerCase(),
      block: Number(BigInt(l.blockNumber)), tx: l.transactionHash,
    };
  } catch {
    return null;
  }
}

async function extend() {
  const head = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
  const from = S.cursor ? S.cursor + 1 : CONTRACTS.deployBlock;
  if (from > head) return;
  const read: Reader<RawLog> = async (lo, hi) => {
    try {
      const logs = await rpcCapped<RawLog[]>("eth_getLogs", [{ address: CONTRACTS.recorder, fromBlock: `0x${lo.toString(16)}`, toBlock: `0x${hi.toString(16)}` }], 4_000_000, () => new RpcError("Upstream response too large.", true));
      return { ok: true, logs };
    } catch (e) {
      if (e instanceof RpcError && e.revert) return { ok: false, error: { kind: "too-large" } };
      return { ok: false, error: { kind: "failed", message: "read failed" } };
    }
  };
  const scan = await scanBack(read, from, head, { span: 2_000_000, maxCalls: 60 });
  if (scan.stopped) throw new RpcError("RPC 429: Too Many Requests", false, null, 429);
  S.gaps += blocksMissing(scan.gaps);
  const ordered = [...scan.logs].sort((x, y) => Number(BigInt(x.blockNumber) - BigInt(y.blockNumber)));
  for (const l of ordered) {
    const r = decodeReading(l);
    if (r) {
      S.list.push(r);
      continue;
    }
    applyChange(S.changes, l);
  }
  S.list.sort((a, b) => b.seq - a.seq);
  S.cursor = head;
  S.updated = Date.now();
}

/** Folds a ChangeQueued / ChangeExecuted / ChangeCancelled log into the list (exported for tests). */
export function applyChange(list: RouteChange[], l: RawLog) {
  try {
    const d = decodeEventLog({ abi: RECORDER_ABI, data: l.data, topics: l.topics as [`0x${string}`, ...`0x${string}`[]] });
    const a = d.args as unknown as Record<string, unknown>;
    if (d.eventName === "ChangeQueued") {
      const id = String(a.id).toLowerCase();
      const rest = list.filter((c) => !(c.id === id && c.state === "queued"));
      list.length = 0;
      list.push(...rest, {
        id, pool: String(a.pool).toLowerCase(), kind: Number(a.kind), feed: String(a.feed).toLowerCase(), twapSecs: Number(a.twapSecs), maxFeedAge: Number(a.maxFeedAge),
        eta: Number(a.eta), state: "queued", tx: l.transactionHash, block: Number(BigInt(l.blockNumber)),
      });
    } else if (d.eventName === "ChangeExecuted" || d.eventName === "ChangeCancelled") {
      const id = String(a.id).toLowerCase();
      const c = [...list].reverse().find((x) => x.id === id && x.state === "queued");
      if (c) c.state = d.eventName === "ChangeExecuted" ? "executed" : "cancelled";
    }
  } catch {
    // not an event of ours
  }
}

/** All readings, newest first, plus route changes and how far they were read. */
export async function getReadings(): Promise<{ live: boolean; list: ReadingEvent[]; changes: RouteChange[]; readTo: number; gapBlocks: number }> {
  if (!recorderLive()) return { live: false, list: [], changes: [], readTo: 0, gapBlocks: 0 };
  if (Date.now() - S.updated > 30_000) {
    S.inflight ??= extend().finally(() => {
      S.inflight = undefined;
    });
    try {
      await S.inflight;
    } catch (e) {
      if (!S.updated) throw e;
    }
  }
  return { live: true, list: S.list, changes: S.changes, readTo: S.cursor, gapBlocks: S.gaps };
}
