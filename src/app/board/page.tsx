import { BoardTable } from "@/components/board/BoardTable";
import { MinuteChart } from "@/components/board/MinuteChart";
import { PageHero } from "@/components/site/PageHero";
import { PegNowButton } from "@/components/home/PegNowButton";
import { BAND_PCT, ROUTES } from "@/config/chainfacts";
import { getBoard, type Board } from "@/lib/server/board";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/board",
  title: "USDG peg board | CENSUM",
  description: "What one USDG buys in each Robinhood Chain pool: time-weighted Uniswap prices times checked Chainlink USD feeds, the USDG each pool holds, minute charts and a liquidity-weighted figure.",
});

export default async function BoardPage() {
  let board: Board | null = null;
  try {
    board = await getBoard();
  } catch {
    board = null;
  }
  return (
    <>
      <PageHero eyebrow="Board" title="USDG, priced in every pool" lead={`Each price is the pool's own time-weighted price times a Chainlink USD feed. Pools more than ${BAND_PCT}% from $1 are marked. Numbers refresh every 30 seconds.`}>
        <div className="mt-10">
          <PegNowButton />
        </div>
      </PageHero>
      <section className="cs-dark pb-24">
        <div className="cs-wrap">
          <BoardTable initial={board} />
          <h2 className="mt-16 text-[28px] font-light">Last hour, minute by minute</h2>
          <p className="mt-2 max-w-[760px] text-[14px] leading-6 text-white/60">
            Built from each pool&apos;s swaps: the last swap of each minute, priced with the feed round current at that swap. Same-transaction round trips (in and out of the pool in one
            transaction) are left out and counted under each chart.
          </p>
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {ROUTES.slice(0, 4).map((r) => (
              <div key={r.pool} className="cs-panel p-5">
                <p className="mb-2 font-medium">{r.label}</p>
                <MinuteChart a={r.pool} />
              </div>
            ))}
          </div>
          <p className="mt-10 max-w-[860px] text-[13px] leading-6 text-white/55">
            The ETH and cbBTC feeds update on a 0.5% move or every 24 hours, so a pool can read up to about 0.5% off from feed lag alone. A thin pool (under 25,000 USDG) is easier
            to move. A price is about the pool, not about the issuer&apos;s reserves, and a price near $1 is not a safety guarantee. Data, not advice.
          </p>
        </div>
      </section>
    </>
  );
}
