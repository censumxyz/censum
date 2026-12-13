"use client";

import { useState } from "react";
import { useJson } from "@/lib/useJson";
import { BAND_PCT } from "@/config/chainfacts";
import { usd8 } from "@/lib/format";

type Series = {
  label: string;
  kind: string;
  from: number;
  to: number;
  points: { t: number; priceE8: string; swaps: number }[];
  kept: { legs: number; usdgVolume: string };
  leftOut: { txs: number; legs: number; usdgVolume: string };
  feed: { label: string; rounds: number; oldestUsedAt: number | null };
  note: string;
};

const W = 720;
const H = 220;
const vol = (raw: string) => `${Math.round(Number(BigInt(raw) / 10n ** 6n)).toLocaleString("en-US")} USDG`;

/*
 * Minute chart of USDG in USD from the pool's own swaps: the last swap of each minute, priced with the feed round that was
 * current at that swap. Same-transaction round trips are left out and counted. Dashed lines mark the ±0.5% band.
 */
export function MinuteChart({ a, tone = "dark" }: { a: string; tone?: "dark" | "light" }) {
  const [m, setM] = useState(60);
  const { data, error, loading } = useJson<Series>(`/api/series?a=${a}&m=${m}`, 60_000);
  const pts = data?.points ?? [];
  const ys = pts.map((p) => Number(p.priceE8) / 1e8);
  const lo = Math.min(1 - (BAND_PCT / 100) * 1.4, ...ys);
  const hi = Math.max(1 + (BAND_PCT / 100) * 1.4, ...ys);
  const x = (t: number) => (data ? ((t - data.from) / Math.max(1, data.to - data.from)) * W : 0);
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
  const stroke = tone === "dark" ? "#fff" : "#0a0a0a";
  const faint = tone === "dark" ? "rgba(255,255,255,0.35)" : "rgba(10,10,10,0.35)";
  const muted = tone === "dark" ? "text-white/60" : "text-black/60";
  return (
    <figure className="m-0" data-testid="minute-chart">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className={`text-[13px] ${muted}`}>USDG in USD per minute, from swaps{data ? ` · ${data.feed.label}` : ""}</figcaption>
        <div className="flex gap-1">
          {[60, 120, 180].map((v) => (
            <button key={v} type="button" onClick={() => setM(v)} aria-pressed={m === v} className={`rounded-md px-2 py-1 text-[12px] ${m === v ? (tone === "dark" ? "bg-white text-black" : "bg-black text-white") : muted}`}>
              {v / 60} h
            </button>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block h-auto w-full" role="img" aria-label={`Minute chart, ${pts.length} points`}>
        {[1 - BAND_PCT / 100, 1, 1 + BAND_PCT / 100].map((v) => (
          <g key={v}>
            <line x1={0} x2={W} y1={y(v)} y2={y(v)} stroke={faint} strokeDasharray={v === 1 ? "0" : "4 4"} strokeWidth={1} />
            <text x={4} y={y(v) - 4} fill={faint} fontSize={11}>
              ${v.toFixed(3)}
            </text>
          </g>
        ))}
        {pts.length > 1 ? <polyline fill="none" stroke={stroke} strokeWidth={1.6} points={pts.map((p) => `${x(p.t).toFixed(1)},${y(Number(p.priceE8) / 1e8).toFixed(1)}`).join(" ")} /> : null}
        {pts.map((p) => (
          <circle key={p.t} cx={x(p.t)} cy={y(Number(p.priceE8) / 1e8)} r={1.8} fill={stroke} />
        ))}
      </svg>
      <div className={`mt-2 text-[12px] leading-5 ${muted}`}>
        {loading && !data ? "Reading swaps…" : null}
        {error && !data ? <span className="cs-alert">{error}</span> : null}
        {data ? (
          <>
            {pts.length ? `${pts.length} minutes with swaps, last ${usd8(pts[pts.length - 1].priceE8, 4)}. ` : "No swaps in this window. "}
            Kept {data.kept.legs} swaps ({vol(data.kept.usdgVolume)}). Left out {data.leftOut.txs} same-transaction round trips ({data.leftOut.legs} swaps, {vol(data.leftOut.usdgVolume)}). {data.note}
          </>
        ) : null}
      </div>
    </figure>
  );
}
