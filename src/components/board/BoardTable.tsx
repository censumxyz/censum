"use client";

import Link from "next/link";
import { useJson } from "@/lib/useJson";
import type { Board } from "@/lib/server/board";
import { age, short, usd8, utc } from "@/lib/format";
import { explorerAddress } from "@/config/brand";

const usdg = (raw: string | null) => (raw === null ? "—" : `${Math.round(Number(BigInt(raw) / 10n ** 6n)).toLocaleString("en-US")}`);
const dev = (e8: string | null) => {
  if (!e8) return "";
  const v = (Number(e8) / 1e8 - 1) * 100;
  return `${v >= 0 ? "+" : ""}${v.toFixed(3)}%`;
};

const STATUS: Record<string, string> = {
  ok: "read",
  "feed-stale": "feed too old",
  "no-history": "history too short",
  empty: "no USDG",
  "needs-checkpoint": "needs checkpoint",
  unreadable: "not answered",
};

/* The board, refreshed every 30 s while the tab is visible. Status is words and outlines, never colour. */
export function BoardTable({ initial }: { initial: Board | null }) {
  const { data } = useJson<Board>("/api/board", 30_000);
  const b = data ?? initial;
  if (!b) return <p className="text-white/70">The chain could not be read just now. This table retries every 30 seconds.</p>;
  return (
    <div data-testid="board">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Liquidity-weighted" value={b.weightedE8 ? usd8(b.weightedE8, 4) : "—"} sub={b.weightedE8 ? `${dev(b.weightedE8)} from $1 · ${b.weightedPools} pools` : "no pool readable now"} testid="weighted" />
        {b.feeds.map((f) => (
          <Stat key={f.key} label={`Chainlink ${f.label}`} value={f.answer ? usd8(f.answer, f.key === "usdgUsd" ? 4 : 2) : "—"} sub={`${age(f.ageSec)} old · updates on ${f.deviationPct}% or ${Math.round(f.heartbeat / 3600)} h`} />
        ))}
      </div>
      <p className="mt-3 text-[13px] text-white/55">
        Block {b.block.toLocaleString("en-US")} · read {utc(b.time)}. The USDG / USD feed is Chainlink&apos;s own figure, shown for reference; the pool prices below do not use it.
      </p>
      <div className="mt-8 overflow-hidden rounded-2xl border border-white/12">
        <table className="cs-table">
          <thead>
            <tr>
              <th>Pool</th>
              <th className="text-right">USDG price</th>
              <th className="hidden text-right md:table-cell">Spot (display)</th>
              <th className="hidden text-right sm:table-cell">USDG held</th>
              <th className="hidden lg:table-cell">Last reading</th>
            </tr>
          </thead>
          <tbody>
            {b.routes.map((r) => (
              <tr key={r.pool} data-testid="board-row">
                <td className="min-w-0">
                  <Link href={`/pool/${r.pool}`} className="font-medium no-underline hover:underline">
                    {r.label}
                  </Link>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[12px] text-white/55">
                    <span>{r.kind} · {r.twapSecs / 60} min window</span>
                    {r.thin ? <span className="cs-out">thin pool</span> : null}
                    {r.status !== "ok" ? <span className="cs-out">{STATUS[r.status]}</span> : null}
                  </div>
                </td>
                <td className="cs-num text-right">
                  {r.priceE8 ? usd8(r.priceE8, 4) : "—"}
                  <div className="text-[12px] text-white/55">{dev(r.priceE8)}</div>
                  {r.outsideBand ? <span className="cs-out mt-1">outside ±{b.bandPct}%</span> : null}
                </td>
                <td className="cs-num hidden text-right text-white/70 md:table-cell">{r.spotE8 ? usd8(r.spotE8, 4) : "—"}</td>
                <td className="cs-num hidden text-right sm:table-cell">{usdg(r.usdgDepth)}</td>
                <td className="hidden text-[13px] text-white/70 lg:table-cell">
                  {r.last ? `${usd8(r.last.priceE8, 4)} · ${age(b.time - r.last.at)} ago · #${r.last.count}` : b.recorder.live ? "none yet" : "recorder not deployed"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="mt-12 text-[22px] font-light">Uniswap v4 pools, shown for comparison</h3>
      <p className="mt-2 max-w-[760px] text-[14px] leading-6 text-white/60">
        v4 pools keep no price history the recorder could average, so these are spot prices (moveable inside one transaction) and are never recorded or weighted. A hook is
        third-party code running on every swap of that pool.
      </p>
      <div className="mt-4 overflow-hidden rounded-2xl border border-white/12">
        <table className="cs-table">
          <thead>
            <tr>
              <th>Pool</th>
              <th className="text-right">Spot USDG price</th>
              <th className="hidden sm:table-cell">Hook</th>
            </tr>
          </thead>
          <tbody>
            {b.v4.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/pool/${p.id}`} className="no-underline hover:underline">
                    {p.label}
                  </Link>
                  <div className="cs-mono mt-1 text-[11px] text-white/45">{short(p.id, 10, 6)}</div>
                </td>
                <td className="cs-num text-right">{p.spotE8 ? usd8(p.spotE8, 4) : "—"}</td>
                <td className="hidden text-[13px] sm:table-cell">
                  {/^0x0{40}$/.test(p.hooks) ? (
                    "none"
                  ) : (
                    <a className="cs-link cs-mono" href={explorerAddress(p.hooks)} target="_blank" rel="noreferrer">
                      {short(p.hooks)}
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, testid }: { label: string; value: string; sub: string; testid?: string }) {
  return (
    <div className="rounded-2xl border border-white/12 bg-[#0b0b0b] p-5" data-testid={testid}>
      <p className="cs-label">{label}</p>
      <p className="cs-num mt-2 text-[32px] font-light leading-none">{value}</p>
      <p className="mt-2 text-[13px] text-white/60">{sub}</p>
    </div>
  );
}
