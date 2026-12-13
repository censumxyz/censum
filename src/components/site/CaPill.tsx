"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says TBA and copies nothing. */
export function CaPill({ testid = "ca-pill" }: { testid?: string }) {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-current/20 py-1.5 pl-3 pr-1.5 text-left" data-testid={testid}>
      <span className="shrink-0 text-[11px] uppercase tracking-[0.12em] opacity-60">{BRAND.symbol} CA</span>
      <span className="cs-mono min-w-0 flex-1 text-[12.5px] [overflow-wrap:anywhere]">{live ? BRAND.ca : "TBA — not launched yet"}</span>
      {live ? (
        <>
          <button
            type="button"
            className="cs-round !h-8 !w-8"
            aria-label="Copy token address"
            onClick={() => {
              navigator.clipboard?.writeText(BRAND.ca).then(() => {
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              });
            }}
          >
            {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          </button>
          <a className="px-2 text-[11px] uppercase tracking-[0.12em] opacity-70 hover:opacity-100" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </>
      ) : null}
    </div>
  );
}
