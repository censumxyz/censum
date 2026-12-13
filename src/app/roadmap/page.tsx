import { PageHero } from "@/components/site/PageHero";
import { recorderLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/roadmap", title: "Roadmap | CENSUM", description: "What runs on CENSUM now and what is planned, labelled as such." });

const NOW = [
  "The board: every recorded pool's USDG price from the pool's own average and a Chainlink USD feed, the USDG each pool holds, and a liquidity-weighted figure.",
  "Minute charts from each pool's swaps, with same-transaction round trips left out and counted.",
  "The one-click browser check: your browser reads the pools and feeds and does the recorder's arithmetic.",
  "CensumRecorder: written and tested (unit, hostile, fuzz, invariant and mainnet-fork tests).",
  "A keeper script that records every route every 15 minutes, for the team to run on its own server.",
];

const PLANNED = [
  "Deploy CensumRecorder on Robinhood Chain and run the keeper for at least seven days of readings every 15 minutes.",
  "A reading from a wallet outside the team, shown on /evidence.",
  "A history page per pool built from on-chain readings (daily and weekly views).",
  "More routes through the 48-hour timelock as new USDG pools with a USD feed grow.",
  "Token features (Concept): depeg notifications and a higher-volume API paid in $CENSUM.",
];

export default function RoadmapPage() {
  return (
    <>
      <PageHero eyebrow="Roadmap" title="Running now, and planned" lead="Planned means not built. Nothing below has a date." />
      <section className="cs-light cs-section">
        <div className="cs-wrap grid gap-12 lg:grid-cols-2">
          <div data-reveal>
            <p className="cs-eyebrow">Running now</p>
            <ul className="mt-5 grid gap-4">
              {NOW.map((n) => (
                <li key={n} className="rounded-2xl bg-white p-5 text-[16px] leading-7 shadow-[0_1px_0_rgba(0,0,0,0.06)]">
                  {n}
                </li>
              ))}
            </ul>
          </div>
          <div data-reveal data-delay={200}>
            <p className="cs-eyebrow">Planned</p>
            <ul className="mt-5 grid gap-4">
              {PLANNED.map((n) => (
                <li key={n} className="rounded-2xl border border-dashed border-black/25 p-5 text-[16px] leading-7">
                  <span className="cs-chip mr-2 align-middle">planned</span>
                  {n}
                </li>
              ))}
            </ul>
            {recorderLive() ? <p className="mt-4 text-[14px] text-black/60">The recorder is deployed; the first planned item is in progress.</p> : null}
          </div>
        </div>
      </section>
    </>
  );
}
