import { test } from "node:test";
import assert from "node:assert/strict";
import { deviationPct, meanTick, priceE8, ratioQ128, splitRoundTrips, sqrtToQuotePerUsdgE18, v2CumulativeNow, v2SpotQ112, v3QuotePerUsdgE18, weighted, humanE18 } from "./peg";

const WETH_SIDE = { usdgIsToken0: false, quoteDecimals: 18, usdgDecimals: 6 };

test("ratioQ128 matches 1.0001^tick", () => {
  assert.equal(ratioQ128(0n), 1n << 128n);
  for (const t of [-203358, -61718, -1, 1, 1000, 276315]) {
    const got = Number((ratioQ128(BigInt(t)) * 10n ** 18n) >> 128n) / 1e18;
    const want = Math.pow(1.0001, t);
    assert.ok(Math.abs(got / want - 1) < 1e-9, `${t}: ${got} vs ${want}`);
  }
  assert.throws(() => ratioQ128(443637n));
});

test("mean tick rounds toward negative infinity like the contract", () => {
  assert.equal(meanTick(0n, -1801n, 900n), -3n);
  assert.equal(meanTick(0n, -1800n, 900n), -2n);
  assert.equal(meanTick(0n, 1801n, 900n), 2n);
});

test("v3 price of the WETH/USDG pool at tick -203358 with ETH at $1477.52 is ~$1.0018 (fork reading 14 Dec)", () => {
  const q = v3QuotePerUsdgE18(-203358n, WETH_SIDE);
  const p = priceE8(q, 1477_52000000n, 8);
  assert.ok(Math.abs(Number(p) / 1e8 - 1.00184) < 0.0005, String(p));
  assert.ok(Math.abs(deviationPct(p) - 0.184) < 0.05);
});

test("sqrtPriceX96 path agrees with the tick path", () => {
  // slot0 of the 0.01% pool on 14 Dec: sqrtPriceX96 3042589981762343300095447, tick -203358
  const a = sqrtToQuotePerUsdgE18(3042589981762343300095447n, WETH_SIDE);
  const b = v3QuotePerUsdgE18(-203358n, WETH_SIDE);
  assert.ok(Math.abs(Number(a) / Number(b) - 1) < 0.0002);
});

test("v2 cumulative over a window gives the time-weighted quote per USDG", () => {
  const r0 = 89n * 10n ** 18n;
  const r1 = 131_257n * 10n ** 6n;
  const spot = v2SpotQ112(r0, r1, false);
  const c0 = v2CumulativeNow(0n, r0, r1, 1000, 1000, false);
  const c1 = v2CumulativeNow(c0, r0, r1, 1000, 1900, false);
  assert.equal((c1 - c0) / 900n, spot);
  const q = humanE18(spot, 112n, WETH_SIDE);
  assert.ok(Math.abs(Number(q) / 1e18 - 89 / 131257) < 1e-9);
});

test("same-transaction round trips are left out and counted", () => {
  const legs = [
    { tx: "0xa", logIndex: 1, block: 1, pool: "p", usdgDelta: 1000n, quotePerUsdgE18: 1n },
    { tx: "0xa", logIndex: 2, block: 1, pool: "p", usdgDelta: -999n, quotePerUsdgE18: 1n },
    { tx: "0xb", logIndex: 1, block: 2, pool: "p", usdgDelta: 50n, quotePerUsdgE18: 1n },
    { tx: "0xa", logIndex: 3, block: 1, pool: "q", usdgDelta: 70n, quotePerUsdgE18: 1n }, // same tx, other pool, one way: kept
  ];
  const r = splitRoundTrips(legs);
  assert.equal(r.kept.length, 2);
  assert.equal(r.left.length, 2);
  assert.equal(r.leftVolume, 1999n);
  assert.equal(r.keptVolume, 120n);
  assert.equal(r.leftTxs, 1);
});

test("weighted figure ignores pools without a price", () => {
  assert.equal(weighted([{ priceE8: 100_000_000n, depth: 3n }, { priceE8: 101_000_000n, depth: 1n }, { priceE8: null, depth: 9n }]), 100_250_000n);
  assert.equal(weighted([]), null);
});
