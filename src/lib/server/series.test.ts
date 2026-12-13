import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, pad, toHex } from "viem";
import { ROUTES, TOPICS, V4_POOLS } from "@/config/chainfacts";
import { splitRoundTrips } from "@/lib/peg";
import { decodeLegs, targetOf } from "./series";

const Q96 = 1n << 96n;
// sqrtPriceX96 for 1500 USDG (6 dec) per WETH (18 dec) with WETH as token0: price1/0 = 1500e6/1e18
const sqrt1500 = BigInt(Math.floor(Math.sqrt(1500e6 / 1e18) * 2 ** 48)) * (Q96 >> 48n);

const log = (o: { tx: string; block: number; idx: number; topics: string[]; data: string; address?: string }) => ({
  topics: o.topics,
  data: o.data,
  blockNumber: toHex(o.block),
  transactionHash: o.tx,
  logIndex: toHex(o.idx),
});

test("v3 legs: USDG delta is the pool's side; a same-transaction in-and-out is left out entirely", () => {
  const r = ROUTES[0];
  const t = targetOf(r.pool)!;
  const v3 = (tx: string, idx: number, a0: bigint, a1: bigint) =>
    log({ tx, block: 10, idx, topics: [TOPICS.v3Swap, pad("0x01"), pad("0x02")], data: encodeAbiParameters([{ type: "int256" }, { type: "int256" }, { type: "uint160" }, { type: "uint128" }, { type: "int24" }], [a0, a1, sqrt1500, 1n, 0]) });
  // WETH is token0 in this pool, USDG token1. tx A: buys USDG (USDG out of pool) then sells it back (USDG into pool) -> round trip.
  const legs = decodeLegs(t, [v3("0xa", 0, 10n ** 15n, -1_500_000n), v3("0xa", 1, -(10n ** 15n), 1_500_000n), v3("0xb", 2, 10n ** 15n, -1_500_000n)]);
  assert.equal(legs.length, 3);
  assert.equal(legs[0].usdgDelta, -1_500_000n);
  const s = splitRoundTrips(legs);
  assert.equal(s.kept.length, 1);
  assert.equal(s.kept[0].tx, "0xb");
  assert.equal(s.leftTxs, 1);
  assert.ok(legs[2].quotePerUsdgE18 !== null);
});

test("v4 legs: amounts are the swapper's side (negated), other pool ids are ignored", () => {
  const p = V4_POOLS[2];
  const t = targetOf(p.id)!;
  const v4 = (id: string, a0: bigint, a1: bigint, idx: number) =>
    log({ tx: "0xc", block: 11, idx, topics: [TOPICS.v4Swap, id, pad("0x03")], data: encodeAbiParameters([{ type: "int128" }, { type: "int128" }, { type: "uint160" }, { type: "uint128" }, { type: "int24" }, { type: "uint24" }], [a0, a1, sqrt1500, 1n, 0, 100]) });
  // swapper pays 1.5 USDG (amount1 = -1.5e6 from the swapper's side): the pool receives USDG, so the pool-side delta is +1.5e6
  const legs = decodeLegs(t, [v4(p.id, 10n ** 15n, -1_500_000n, 0), v4(pad("0x99"), 1n, 1n, 1)]);
  assert.equal(legs.length, 1);
  assert.equal(legs[0].usdgDelta, 1_500_000n);
});

test("v2 legs: the price comes from the Sync of the same transaction", () => {
  const r = ROUTES.find((x) => x.kind === "v2")!;
  const t = targetOf(r.pool)!;
  const sync = log({ tx: "0xd", block: 12, idx: 0, topics: [TOPICS.v2Sync], data: encodeAbiParameters([{ type: "uint112" }, { type: "uint112" }], [10n ** 18n, 1500n * 10n ** 6n]) });
  const swap = log({ tx: "0xd", block: 12, idx: 1, topics: [TOPICS.v2Swap, pad("0x01"), pad("0x02")], data: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }], [0n, 1_500_000n, 10n ** 15n, 0n]) });
  const legs = decodeLegs(t, [swap, sync]);
  assert.equal(legs.length, 1);
  assert.equal(legs[0].usdgDelta, 1_500_000n);
  // 1 WETH per 1500 USDG -> 1/1500 WETH per USDG
  assert.ok(Math.abs(Number(legs[0].quotePerUsdgE18) / 1e18 - 1 / 1500) < 1e-9);
});

test("targets: only the recorder routes and the listed v4 pools", () => {
  assert.equal(targetOf("0x000000000000000000000000000000000000dead"), null);
  assert.equal(targetOf(ROUTES[0].pool)?.kind, "v3");
  assert.equal(targetOf(V4_POOLS[0].id)?.kind, "v4");
});
