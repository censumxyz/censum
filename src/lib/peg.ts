/*
 * Price arithmetic shared by the server, the browser check and the tests. The v3 and v2 paths reproduce CensumRecorder's
 * integer arithmetic step for step (same constants, same floor divisions), so the browser's number for a pool equals what
 * record(pool) would write from the same inputs.
 */

const Q128 = 1n << 128n;
const MAX_TICK = 443636n;
const C: bigint[] = [
  0xfff97272373d413259a46990580e2139n, 0xfff2e50f5f656932ef12357cf3c7fdcbn, 0xffe5caca7e10e4e61c3624eaa0941ccfn,
  0xffcb9843d60f6159c9db58835c926643n, 0xff973b41fa98c081472e6896dfb254bfn, 0xff2ea16466c96a3843ec78b326b52860n,
  0xfe5dee046a99a2a811c461f1969c3052n, 0xfcbe86c7900a88aedcffc83b479aa3a3n, 0xf987a7253ac413176f2b074cf7815e53n,
  0xf3392b0822b70005940c7a398e4b70f2n, 0xe7159475a2c29b7443b29c7fa6e889d8n, 0xd097f3bdfd2022b8845ad8f792aa5825n,
  0xa9f746462d870fdf8a65dc1f90e061e4n, 0x70d869a156d2a1b890bb3df62baf32f6n, 0x31be135f97d08fd981231505542fcfa5n,
  0x9aa508b5b7a84e1c677de54f3e99bc8n, 0x5d6af8dedb81196699c329225ee604n, 0x2216e584f5fa1ea926041bedfe97n,
  0x48a170391f7dc42444e8fa2n,
];

/** 2^128 * 1.0001^tick, as CensumRecorder._ratioQ128. */
export function ratioQ128(tick: bigint): bigint {
  if (tick > MAX_TICK || tick < -MAX_TICK) throw new Error("tick out of range");
  const a = tick < 0n ? -tick : tick;
  let r = Q128;
  for (let i = 0; i < C.length; i++) if ((a >> BigInt(i)) & 1n) r = (r * C[i]) >> 128n;
  return tick > 0n ? (Q128 * Q128) / r : r;
}

/** Mean tick from two tick cumulatives over `secs`, rounded toward negative infinity. */
export function meanTick(cumOld: bigint, cumNow: bigint, secs: bigint): bigint {
  const d = cumNow - cumOld;
  let t = d / secs; // BigInt division truncates toward zero
  if (d < 0n && d % secs !== 0n) t -= 1n;
  return t;
}

export type Side = { usdgIsToken0: boolean; quoteDecimals: number; usdgDecimals: number };

/** Quote tokens (human) per USDG (human), 18 decimals, from a raw token1/token0 ratio with `bits` fraction bits. */
export function humanE18(quoteRawPerUsdgRaw: bigint, bits: bigint, s: Side): bigint {
  return (quoteRawPerUsdgRaw * 10n ** BigInt(18 + s.usdgDecimals)) / ((1n << bits) * 10n ** BigInt(s.quoteDecimals));
}

/** v3: quote per USDG (E18) from the pool's mean tick, as CensumRecorder._v3QuotePerUsdg. */
export function v3QuotePerUsdgE18(tick: bigint, s: Side): bigint {
  const p = ratioQ128(tick);
  const q = s.usdgIsToken0 ? p : (Q128 * Q128) / p;
  return humanE18(q, 128n, s);
}

/** USDG in USD, 8 decimals, from quote-per-USDG (E18) and a feed answer. */
export function priceE8(quotePerUsdgE18: bigint, answer: bigint, feedDecimals: number): bigint {
  return (quotePerUsdgE18 * answer) / 10n ** BigInt(feedDecimals + 10);
}

/** v2 spot quote-per-USDG (UQ112x112) from reserves, as the pair's own cumulative uses. */
export function v2SpotQ112(r0: bigint, r1: bigint, usdgIsToken0: boolean): bigint {
  if (r0 === 0n || r1 === 0n) throw new Error("empty pair");
  return usdgIsToken0 ? (r1 << 112n) / r0 : (r0 << 112n) / r1;
}

/** v2 cumulative extended to `now`, as CensumRecorder._v2Cumulative (uint256 wrap included). */
export function v2CumulativeNow(cumLast: bigint, r0: bigint, r1: bigint, tsLast: number, now: number, usdgIsToken0: boolean): bigint {
  const M = 1n << 256n;
  const el = BigInt((now - tsLast) >>> 0) & 0xffffffffn;
  return el === 0n ? cumLast : (cumLast + v2SpotQ112(r0, r1, usdgIsToken0) * el) % M;
}

/** quote per USDG from a v3/v4 sqrtPriceX96 (token1/token0 = (sqrtP / 2^96)^2), 18 decimals. */
export function sqrtToQuotePerUsdgE18(sqrtPriceX96: bigint, s: Side): bigint {
  const pQ192 = sqrtPriceX96 * sqrtPriceX96; // token1 raw per token0 raw, Q192
  if (pQ192 === 0n) throw new Error("zero price");
  const q = s.usdgIsToken0 ? pQ192 : (1n << 384n) / pQ192;
  return humanE18(q, 192n, s);
}

/** Deviation from $1 in percent (positive = one USDG buys more than $1). */
export const deviationPct = (pE8: number | bigint) => (Number(pE8) / 1e8 - 1) * 100;

/* ------------------------------------------------------------------ same-transaction round trips */

export type SwapLeg = { tx: string; logIndex: number; block: number; pool: string; usdgDelta: bigint; quotePerUsdgE18: bigint | null };

/**
 * Uniswap v4 flash accounting (and a router on any version) lets one transaction buy and sell back in the same pool: two real
 * Swap legs, no capital moved. A transaction with legs in both directions in one pool is a round trip; all of its legs in that
 * pool are left out of prices and volumes, and the count and USDG volume left out are reported.
 */
export function splitRoundTrips(legs: SwapLeg[]) {
  const dir = new Map<string, { buy: boolean; sell: boolean }>();
  for (const l of legs) {
    const k = `${l.tx}:${l.pool}`;
    const d = dir.get(k) ?? { buy: false, sell: false };
    if (l.usdgDelta > 0n) d.buy = true; // USDG into the pool
    if (l.usdgDelta < 0n) d.sell = true;
    dir.set(k, d);
  }
  const kept: SwapLeg[] = [];
  const left: SwapLeg[] = [];
  for (const l of legs) {
    const d = dir.get(`${l.tx}:${l.pool}`)!;
    (d.buy && d.sell ? left : kept).push(l);
  }
  const vol = (xs: SwapLeg[]) => xs.reduce((s, l) => s + (l.usdgDelta < 0n ? -l.usdgDelta : l.usdgDelta), 0n);
  return { kept, left, keptVolume: vol(kept), leftVolume: vol(left), leftTxs: new Set(left.map((l) => l.tx)).size };
}

/* ------------------------------------------------------------------ liquidity-weighted figure */

/** Weighted mean of per-pool prices by USDG held (pools with no price are skipped). */
export function weighted(rows: { priceE8: bigint | null; depth: bigint }[]): bigint | null {
  let w = 0n;
  let s = 0n;
  for (const r of rows) {
    if (r.priceE8 === null || r.depth <= 0n) continue;
    w += r.depth;
    s += r.priceE8 * r.depth;
  }
  return w === 0n ? null : s / w;
}
