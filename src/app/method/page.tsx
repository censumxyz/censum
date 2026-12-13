import { PageHero } from "@/components/site/PageHero";
import { BAND_PCT, THIN_USDG } from "@/config/chainfacts";
import { PARAMS, POWERS } from "@/config/contracts";
import { LIMITS, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/method",
  title: "Method | CENSUM",
  description: "How CENSUM turns a pool price and a Chainlink feed into what one USDG buys, what the recorder refuses, what is left out on purpose, and the limits of a reading.",
});

const STEPS: { h: string; p: string }[] = [
  {
    h: "1. The pool's own average price",
    p: "Uniswap v3 pools keep a price history. The recorder calls observe([900, 0]) and takes the mean tick over the last 15 minutes, rounded down as Uniswap's own library does. A pool whose history is shorter than the window is refused, not guessed. Uniswap v2 pairs keep a cumulative price; the recorder stores a checkpoint and later averages between it and now (at least 15 minutes, at most 3 hours apart). The first call on a pair only stores the checkpoint.",
  },
  {
    h: "2. Into dollars with a Chainlink feed",
    p: "The average gives ETH or cbBTC per USDG. The quote token's Chainlink USD feed turns that into dollars. The recorder refuses an answer that is zero or negative, dated in the future, or older than the route's limit (25 hours; the feeds update at least every 24 hours).",
  },
  {
    h: "3. Depth beside every number",
    p: `Every reading carries the USDG the pool holds at that block. Pools under ${THIN_USDG.toLocaleString("en-US")} USDG are marked thin. The board's single figure weights each pool's price by its USDG, so a small pool moves it little.`,
  },
  {
    h: "4. The reading",
    p: `record(pool) writes a Reading event with the price (8 decimals), the quote amount per USDG, the feed answer and its time, the USDG held, the window and the caller. One reading per pool every ${PARAMS.minGap / 60} minutes, unless the price moved at least ${PARAMS.moveBps / 100}% since the last one.`,
  },
];

const HOSTILE: { h: string; p: string }[] = [
  { h: "No caller-chosen inputs", p: "The only argument is a pool address from the recorder's list. There is no price, tick, feed answer or window to pass in." },
  { h: "No stale proofs", p: "Every value is read inside the same call: the pool's history, the feed answer and its time. A feed past its age limit reverts the call." },
  { h: "Starved sub-calls do not read as absent", p: "Calls to the pool, the pair or the feed are not wrapped in try/catch. If one fails, for any reason including too little gas, the whole transaction reverts and nothing is written." },
  { h: "A small reading cannot block a real one", p: `The ${PARAMS.minGap / 60}-minute window per pool gives way to any move of ${PARAMS.moveBps / 100}% or more. Recording early with a tiny change does not hold back a real change.` },
  { h: "v2 windows cannot be held open", p: "A v2 checkpoint is only replaced by a reading or when it is older than 3 hours, so nobody can keep resetting a pair to stop it being read." },
  { h: "A fixed list", p: `Adding a pool takes a ${PARAMS.timelockHours}-hour public timelock; the contract checks it is the canonical Uniswap pool for its tokens and that it holds USDG. No pool can be removed.` },
];

export default function MethodPage() {
  return (
    <>
      <PageHero eyebrow="Method" title="How a reading is built" lead="Pool price, feed, depth. Each step is something any caller can check against the chain at the same block." />
      <section className="cs-light cs-section">
        <div className="cs-wrap grid max-w-[980px] gap-10">
          {STEPS.map((s, k) => (
            <div key={s.h} data-reveal data-delay={k * 100}>
              <h2 className="text-[26px] font-light">{s.h}</h2>
              <p className="mt-3 text-[17px] leading-8 text-black/75">{s.p}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="cs-dark cs-section">
        <div className="cs-wrap">
          <h2 className="cs-h2 text-center" data-reveal>
            What the recorder refuses
          </h2>
          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {HOSTILE.map((h, k) => (
              <div key={h.h} className="cs-panel p-6" data-reveal="fast" data-delay={k * 100}>
                <h3 className="text-[20px] font-medium">{h.h}</h3>
                <p className="mt-3 text-[15px] leading-7 text-white/70">{h.p}</p>
              </div>
            ))}
          </div>
          <p className="mx-auto mt-10 max-w-[760px] text-center text-[14px] text-white/55">Each rule has its own hostile test in the contract test suite.</p>
        </div>
      </section>
      <section className="cs-light cs-section">
        <div className="cs-wrap grid max-w-[980px] gap-10">
          <div data-reveal>
            <h2 className="text-[26px] font-light">Left out on purpose</h2>
            <p className="mt-3 text-[17px] leading-8 text-black/75">
              Same-transaction round trips: when one transaction swaps into a pool and back out of the same pool, every leg of it is left out of the minute charts and the volume
              figures, for Uniswap v2, v3 and v4 alike, and the number of round trips and their USDG volume are shown under each chart. The recorder itself uses the pool&apos;s
              time-weighted price, which a single transaction can barely move.
            </p>
            <p className="mt-3 text-[17px] leading-8 text-black/75">
              Uniswap v4 pools: v4 keeps no built-in price history, so their prices are spot prices. They are shown for comparison and never recorded or weighted.
            </p>
            <p className="mt-3 text-[17px] leading-8 text-black/75">
              Equity-token pools: their feeds follow market hours and the token can trade at its own premium to the share, which would look like a USDG move.
            </p>
          </div>
          <div data-reveal>
            <h2 className="text-[26px] font-light">The ±{BAND_PCT}% band and feed lag</h2>
            <p className="mt-3 text-[17px] leading-8 text-black/75">
              Pools further than {BAND_PCT}% from $1 are marked. The ETH and cbBTC feeds update when the market moves {BAND_PCT}% or every 24 hours, so feed lag alone can account
              for a gap of about that size. A pool outside the band is a reason to look, not a conclusion.
            </p>
          </div>
          <div data-reveal>
            <h2 className="text-[26px] font-light">Limits</h2>
            <p className="mt-3 text-[17px] leading-8 text-black/75">{LIMITS}</p>
          </div>
          <div data-reveal>
            <h2 className="text-[26px] font-light">Who can do what</h2>
            <ul className="mt-3 grid gap-3 text-[16px] leading-7 text-black/75">
              {POWERS.map((p) => (
                <li key={p} className="border-l border-black/25 pl-4">
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
