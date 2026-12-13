import Link from "next/link";
import { BRAND, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { CaPill } from "@/components/site/CaPill";
import { PageHero } from "@/components/site/PageHero";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol}, the ${BRAND.name} token`,
  description: `${BRAND.symbol} on Robinhood Chain: its address once launched, what works without it (everything that runs today), and the token features that are a Concept.`,
});

export default function TokenPage() {
  const chart = TOKEN.isLive ? chartUrl(BRAND.ca) : null;
  return (
    <>
      <PageHero eyebrow="Token" title={`${BRAND.symbol}, the ${BRAND.name} token`} lead="Everything that runs today is free and never asks for the token. The token features below are a Concept, not built.">
        <div className="mx-auto mt-10 max-w-[560px]">
          <CaPill />
        </div>
      </PageHero>
      <section className="cs-light cs-section">
        <div className="cs-wrap grid gap-12 lg:grid-cols-2">
          <div data-reveal>
            <p className="cs-eyebrow">Works without the token</p>
            <ul className="mt-5 grid gap-3 text-[17px] leading-7">
              <li>The board, every pool page and the minute charts.</li>
              <li>The one-click check in your browser.</li>
              <li>record(pool) from any wallet: you pay gas, nothing else.</li>
              <li>/api/board, /api/series, /api/readings and /api/proof, within the rate limits.</li>
            </ul>
          </div>
          <div data-reveal data-delay={200}>
            <p className="cs-eyebrow">Token features · Concept</p>
            <ul className="mt-5 grid gap-3 text-[17px] leading-7">
              <li>Depeg notifications: a message when a pool you follow leaves the ±0.5% band, paid in {BRAND.symbol}. Not built.</li>
              <li>A higher-volume API key paid in {BRAND.symbol}. Not built.</li>
            </ul>
            <p className="mt-6 text-[14px] leading-6 text-black/65">
              Nothing here is a promise of value, price or return. {BRAND.symbol} gives no claim on anything and no say over the recorder.
            </p>
          </div>
        </div>
        <div className="cs-wrap mt-14 flex flex-wrap gap-4" data-reveal>
          {TOKEN.isLive ? (
            <>
              <a className="cs-btn cs-btn-dark" href={buyUrl()} target="_blank" rel="noreferrer">
                Open on the launchpad
              </a>
              {chart ? (
                <a className="cs-btn cs-btn-outline" href={chart} target="_blank" rel="noreferrer">
                  Chart on DEXTools
                </a>
              ) : null}
            </>
          ) : (
            <p className="text-[16px] text-black/70">
              Not launched. Any token using the name before this page shows an address is not ours. We never message first.
            </p>
          )}
          <Link className="cs-btn cs-btn-outline" href="/roadmap">
            Roadmap
          </Link>
        </div>
      </section>
    </>
  );
}
