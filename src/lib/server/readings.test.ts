import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, pad, toHex } from "viem";
import { RECORDER_ABI } from "@/lib/abi";
import { applyChange, decodeReading, type RouteChange } from "./readings";

const POOL = "0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca";
const FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";
const ID = pad("0x1234");

const raw = (topics: readonly unknown[], data: `0x${string}`, block = 5, tx = "0xaa") => ({ topics: topics as `0x${string}`[], data, blockNumber: toHex(block), transactionHash: tx });

test("a Reading event decodes with every field", () => {
  const topics = encodeEventTopics({ abi: RECORDER_ABI, eventName: "Reading", args: { pool: POOL, seq: 7n, recorder: "0x000000000000000000000000000000000000beef" } });
  const data = encodeAbiParameters(
    [{ type: "uint256" }, { type: "uint256" }, { type: "int256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint32" }],
    [100_078_318n, 6_770_000_000_000n, 147_752_055_337n, 1_797_190_000n, 688_794_772_280n, 900],
  );
  const r = decodeReading(raw(topics, data));
  assert.ok(r);
  assert.equal(r!.pool, POOL);
  assert.equal(r!.seq, 7);
  assert.equal(r!.priceE8, "100078318");
  assert.equal(r!.twapSecs, 900);
  assert.equal(r!.recorder, "0x000000000000000000000000000000000000beef");
});

test("route changes: queued, then executed or cancelled; other events are ignored", () => {
  const list: RouteChange[] = [];
  const q = encodeEventTopics({ abi: RECORDER_ABI, eventName: "ChangeQueued", args: { id: ID, pool: POOL } });
  const qd = encodeAbiParameters([{ type: "uint8" }, { type: "address" }, { type: "uint32" }, { type: "uint32" }, { type: "uint64" }], [1, FEED, 900, 90_000, 1_800_000_000n]);
  applyChange(list, raw(q, qd, 5, "0x01"));
  assert.equal(list.length, 1);
  assert.equal(list[0].state, "queued");
  assert.equal(list[0].eta, 1_800_000_000);
  applyChange(list, raw(encodeEventTopics({ abi: RECORDER_ABI, eventName: "ChangeExecuted", args: { id: ID, by: "0x000000000000000000000000000000000000beef" } }), "0x", 6));
  assert.equal(list[0].state, "executed");
  // the same id queued again is a new entry; a cancel only touches the queued one
  applyChange(list, raw(q, qd, 7, "0x02"));
  applyChange(list, raw(encodeEventTopics({ abi: RECORDER_ABI, eventName: "ChangeCancelled", args: { id: ID } }), "0x", 8));
  assert.deepEqual(list.map((c) => c.state), ["executed", "cancelled"]);
  applyChange(list, raw(encodeEventTopics({ abi: RECORDER_ABI, eventName: "CuratorOffered", args: { to: "0x000000000000000000000000000000000000beef" } }), "0x", 9));
  assert.equal(list.length, 2);
});
