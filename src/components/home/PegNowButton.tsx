"use client";

import Link from "next/link";
import { useState } from "react";
import { readPegNow, type PegNow } from "@/lib/pegnow";
import { BAND_PCT } from "@/config/chainfacts";
import { age, usd8 } from "@/lib/format";
import { explain } from "@/lib/client";

const pct = (e8: bigint) => {
  const v = (Number(e8) / 1e8 - 1) * 100;
  return `${v >= 0 ? "+" : ""}${v.toFixed(3)}%`;
};

/*
 * "Read USDG peg now": one click, no wallet. The browser reads every registered pool and its feed through the relay and does
 * the recorder's arithmetic itself, then lines each result up with the pool's last on-chain Reading.
 */
export function PegNowButton({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PegNow | null>(null);
  const [err, setErr] = useState("");
  async function run() {
    setBusy(true);
    setErr("");
    try {
      setRes(await readPegNow());
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(false);
    }
  }
  const muted = tone === "dark" ? "text-white/65" : "text-black/60";
  return (
    <div className="w-full" data-testid="pegnow">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" className={tone === "dark" ? "cs-btn cs-btn-light" : "cs-btn cs-btn-dark"} onClick={run} disabled={busy} data-testid="pegnow-btn">
          {busy ? "Reading the chain…" : res ? "Read again" : "Read USDG peg now"}
        </button>
        <Link href="/board" className={tone === "dark" ? "cs-btn cs-btn-outline" : "cs-btn cs-btn-outline"}>
          Open the board
        </Link>
      </div>
      <p className={`mt-3 text-center text-[13px] ${muted}`}>No wallet. Your browser reads the pools and the feeds and does the arithmetic itself.</p>
      {err ? (
        <p role="alert" className="cs-alert mt-4 text-center" data-testid="pegnow-error">
          {err}
        </p>
      ) : null}
      {res ? (
        <div className={`cs-fade-enter mx-auto mt-6 max-w-[760px] rounded-2xl border p-4 text-left ${tone === "dark" ? "border-white/15 bg-black/60 backdrop-blur" : "border-black/10 bg-white"}`} data-testid="pegnow-result">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[15px]">
              Liquidity-weighted: <strong className="cs-num text-[20px] font-medium" data-testid="pegnow-weighted">{res.weightedE8 === null ? "—" : usd8(res.weightedE8, 4)}</strong>
              {res.weightedE8 !== null ? <span className={`ml-2 cs-num ${muted}`}>{pct(res.weightedE8)}</span> : null}
            </p>
            <p className={`text-[12px] ${muted}`}>block {res.block.toLocaleString("en-US")}</p>
          </div>
          <ul className="mt-3 grid gap-1.5 text-[14px]">
            {res.rows.map((r) => {
              const outside = r.priceE8 !== null && Math.abs(Number(r.priceE8) / 1e8 - 1) * 100 > BAND_PCT;
              return (
                <li key={r.pool} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 border-t border-current/10 pt-1.5" data-testid="pegnow-row">
                  <span className="min-w-0">
                    <Link href={`/pool/${r.pool}`} className="cs-link">
                      {r.label}
                    </Link>
                    <span className={`ml-2 text-[12px] ${muted}`}>
                      {r.feedLabel} {r.feedAgeSec !== null ? `${age(r.feedAgeSec)} old` : ""}
                    </span>
                  </span>
                  <span className="cs-num text-right">
                    {r.priceE8 !== null ? (
                      <>
                        {usd8(r.priceE8, 4)} {outside ? <span className="cs-out ml-1">outside ±{BAND_PCT}%</span> : null}
                      </>
                    ) : (
                      <span className={muted}>{r.why}</span>
                    )}
                  </span>
                  <span className={`col-span-2 text-[12px] ${muted}`}>
                    {res.recorderLive
                      ? r.lastE8 !== null
                        ? `last on-chain reading ${usd8(r.lastE8, 4)}, ${age(res.time - (r.lastAt ?? res.time))} ago`
                        : "no on-chain reading for this pool yet"
                      : "recorder not deployed yet: nothing on chain to compare with"}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className={`mt-3 text-[12px] leading-5 ${muted}`}>
            Feeds can lag the market by up to {BAND_PCT}% before they update, the same size as the warning band. A price near $1 is not a safety guarantee and says
            nothing about the issuer&apos;s reserves. Data, not advice.
          </p>
        </div>
      ) : null}
    </div>
  );
}
