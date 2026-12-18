import Link from "next/link";
import { BRAND, explorerAddress, explorerTx } from "@/config/brand";
import { BAND_PCT, FEEDS, ROUTES, USDG, V4_POOLS } from "@/config/chainfacts";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { IsoStack } from "@/components/home/IsoStack";
import { NightGlobe } from "@/components/home/NightGlobe";
import { PegNowButton } from "@/components/home/PegNowButton";
import { RotWord } from "@/components/home/RotWord";
import { TrustCarousel, type Slide } from "@/components/home/TrustCarousel";
import { Mark } from "@/components/site/Mark";
import { ArrowRight, ClockIcon, CodeIcon, ListIcon, ScanIcon, ShieldIcon } from "@/components/site/Icons";
import { CaPill } from "@/components/site/CaPill";
import { getBoard, type Board } from "@/lib/server/board";
import { getReadings, type ReadingEvent } from "@/lib/server/readings";
import { age, short, usd8, utc } from "@/lib/format";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
// The home page names its versioned share card; without this the bare opengraph-image file convention wins.
export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const usdg = (raw: string | null) => (raw === null ? "—" : `${Math.round(Number(BigInt(raw) / 10n ** 6n)).toLocaleString("en-US")} USDG`);

async function load(): Promise<{ board: Board | null; readings: ReadingEvent[] }> {
  const [b, r] = await Promise.allSettled([getBoard(), getReadings()]);
  return { board: b.status === "fulfilled" ? b.value : null, readings: r.status === "fulfilled" ? r.value.list.slice(0, 12) : [] };
}

export default async function Home() {
  const { board, readings } = await load();
  const live = recorderLive();
  const eth = board?.feeds.find((f) => f.key === "ethUsd");
  const marquee = [
    ...ROUTES.map((r) => r.label),
    ...Object.values(FEEDS).map((f) => `Chainlink ${f.label}`),
    ...V4_POOLS.map((p) => `${p.label} (v4, display only)`),
    `USDG ${short(USDG)}`,
    "Robinhood Chain 4663",
  ];

  const slides: Slide[] = [
    {
      title: "Readings anyone can check",
      body: "record(pool) takes nothing but a pool address. The contract asks the pool for its own price history and the Chainlink feed for the quote token's dollar price, then writes the result. A reading says what any caller would have found at that block.",
      chips: [
        { label: "10 min per pool", href: undefined },
        { label: "or a 0.25% move" },
        { label: "48 h timelock on routes" },
        { label: "no fee, no pause, no upgrade" },
      ],
      coin: { big: board?.weightedE8 ? usd8(board.weightedE8, 4) : "—", small: "liquidity-weighted across the recorder's pools, read from the chain now" },
    },
    {
      title: "Feeds read with their age",
      body: "Each pool's price is in ETH or cbBTC; a Chainlink USD feed turns it into dollars. The recorder refuses a feed older than the route allows. Those feeds update on a 0.5% move or every 24 hours, so a reading can be off by about 0.5% from feed lag alone. The board says so next to every number.",
      chips: Object.values(FEEDS).map((f) => ({ label: `${f.label} ${short(f.address)}`, href: explorerAddress(f.address) })),
      coin: { big: eth?.ageSec != null ? age(eth.ageSec) : "—", small: "age of the ETH / USD answer right now" },
    },
    {
      title: "What is left out, on purpose",
      body: "A swap that goes into a pool and back out within one transaction moves the price only for that transaction. CENSUM leaves those round trips out of every price and volume figure (Uniswap v2, v3 and v4) and shows how many were dropped. v4 pools have no built-in price history, so they are shown for comparison and never recorded.",
      chips: [{ label: "same-transaction round trips: left out" }, { label: "v4: display only" }, { label: `band ±${BAND_PCT}%` }],
      coin: { big: `${ROUTES.length} + ${V4_POOLS.length}`, small: "recorded pools + v4 pools shown for comparison" },
    },
  ];

  return (
    <>
      {/* 1. HERO */}
      <section className="cs-hero flex flex-col" data-testid="hero">
        <NightGlobe />
        <div className="cs-hero-veil" />
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-8 pt-[120px] text-center">
          <Mark size={48} className="text-white" />
          <h1 className="cs-h1 mt-8 max-w-[1000px]">What one USDG buys</h1>
          <p className="mt-4 text-[26px] font-light leading-tight text-white md:text-[34px]">Pool by pool. Minute by minute.</p>
          <p className="mt-6 max-w-[740px] text-[17px] font-light leading-7 tracking-[0.02em] text-white/80 md:text-[20px]">{BRAND.slogan}</p>
          <div className="mt-10 w-full">
            <PegNowButton />
          </div>
        </div>
        <div className="cs-marquee relative z-10" aria-label="What the board reads">
          <div className="cs-marquee-track">
            {[...marquee, ...marquee].map((m, k) => (
              <span key={k} className="cs-marquee-item" aria-hidden={k >= marquee.length ? "true" : undefined}>
                <Mark size={18} />
                {m}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 2. MISSION */}
      <section className="cs-light cs-section" data-testid="mission">
        <div className="cs-wrap">
          <div className="max-w-[1010px]" data-reveal>
            <p className="cs-eyebrow">Why a peg board</p>
            <h2 className="cs-h2 mt-5">
              Most prices on Robinhood Chain assume one USDG is one dollar, in{" "}
              <RotWord words={ROUTES.map((r) => r.label)} />
            </h2>
            <p className="cs-lead mt-16 max-w-[780px] max-md:mt-8">CENSUM checks that assumption where trades happen: in each pool, against a dollar feed, with the pool&apos;s depth beside it.</p>
          </div>
          <div className="mt-16 grid grid-cols-1 gap-8 lg:grid-cols-3">
            {[
              { href: "/board", title: "The board", bg: "bg-[#111]", icon: <ListIcon size={96} />, text: "Every recorded pool with its time-weighted USDG price, the feed and its age, the USDG it holds, a minute chart, and the gap to $1. Pools outside ±0.5% are marked." },
              { href: "/method", title: "The recorder", bg: "bg-[#1c1c1c]", icon: <CodeIcon size={96} />, text: "CensumRecorder.record(pool) is open to anyone. The contract reads the pool and the feed itself and emits a Reading event. It cannot be fed a price." },
              { href: "/pools", title: "The pools", bg: "bg-[#2b2b2b]", icon: <ScanIcon size={96} />, text: "Five Uniswap pools with a USD feed for their quote token, chosen by USDG held. Adding one takes a 48-hour public timelock. v4 pools are shown, not recorded." },
            ].map((c, k) => (
              <Link key={c.href} href={c.href} className={`cs-pcard ${c.bg}`} data-reveal="fast" data-delay={200 + k * 200} data-testid="mission-card">
                <h3 className="text-[24px] leading-8">{c.title}</h3>
                <div className="relative mt-6 flex-1">
                  <div className="icon grid h-full min-h-[160px] place-items-center text-white/85">{c.icon}</div>
                  <p className="text">{c.text}</p>
                </div>
                <div className="mt-6 border-t border-white/15 pt-4 text-[14px]">
                  Read more <ArrowRight size={14} className="ml-1 inline" />
                </div>
              </Link>
            ))}
          </div>
          <p className="mt-24 max-w-[768px] text-[20px] font-light leading-[1.6] text-black/80 md:text-[24px]" data-reveal>
            A reading is a fact about a pool at a block. It is not a statement about the issuer&apos;s reserves, a small pool is easier to move, and a reading near $1 is not a
            safety guarantee.
          </p>
        </div>
      </section>

      {/* 3. TRUST CAROUSEL */}
      <section className="cs-dark cs-section" data-testid="trust">
        <div className="cs-wide" data-reveal>
          <TrustCarousel slides={slides} />
        </div>
      </section>

      {/* 4. HOW A READING IS BUILT (isometric stack) */}
      <section className="cs-light cs-section overflow-x-clip" data-testid="stack">
        <div className="cs-wrap text-center">
          <div data-reveal>
            <h2 className="cs-h2xl">
              How a reading is <strong className="font-semibold">built</strong>
            </h2>
            <div className="mx-auto mt-5 h-[3px] w-16 bg-black" />
            <p className="cs-lead mx-auto mt-6 max-w-[820px]">Three layers, all read in the same transaction. The bars standing on top are the recorder&apos;s pools, as tall as the USDG each one holds right now.</p>
          </div>
          <div className="mt-14" data-reveal data-delay={300} data-testid="iso">
            <IsoStack
              towers={ROUTES.map((r) => {
                const row = board?.routes.find((x) => x.pool === r.pool);
                return { label: r.kind === "v2" ? "v2" : r.quoteSymbol === "cbBTC" ? "cbBTC" : `${(r.fee ?? 0) / 10_000}%`, usdg: row?.usdgDepth ? Number(BigInt(row.usdgDepth) / 10n ** 6n) : null };
              })}
            />
          </div>
          <ul className="mx-auto mt-10 grid max-w-[980px] grid-cols-1 gap-3 text-left sm:grid-cols-2 lg:grid-cols-5" data-reveal>
            {ROUTES.map((r) => {
              const row = board?.routes.find((x) => x.pool === r.pool);
              return (
                <li key={r.pool} className="rounded-xl border border-black/10 bg-white p-3 text-[13px]">
                  <Link href={`/pool/${r.pool}`} className="font-medium no-underline hover:underline">
                    {r.label}
                  </Link>
                  <p className="cs-num mt-1 text-black/65">{usdg(row?.usdgDepth ?? null)}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 5. WRITE A READING */}
      <section className="cs-dark cs-section" data-testid="product">
        <div className="cs-wrap">
          <div className="text-center" data-reveal>
            <span className="cs-badge">
              <CodeIcon size={16} /> CensumRecorder
            </span>
            <h2 className="cs-h2 mx-auto mt-6 max-w-[760px]">Write a reading yourself, from your own wallet</h2>
            <p className="mx-auto mt-5 max-w-[720px] text-[18px] leading-7 text-white/75 md:text-[20px]">
              {live ? "Open any pool, press Record, sign in your wallet. You pay the gas and nothing else." : "The recorder is written and tested but not deployed yet. Until it is, every price here is read live and nothing is written on chain."}
            </p>
            <Link href="/board" className="cs-btn cs-btn-big mt-8">
              Open the board
            </Link>
          </div>
          <div className="mt-16 grid items-center gap-10 lg:grid-cols-[1fr_1.4fr_1fr]">
            <div className="grid gap-10">
              <Feature icon={<ShieldIcon size={20} />} title="Nothing to fake" text="The only input is a pool address from a fixed list. The contract computes the price; there is no field for one." />
              <Feature icon={<ClockIcon size={20} />} title="Windows that cannot be blocked" text="10 minutes per pool, but a 0.25% move is always accepted, so an early small reading never holds back a real one." />
            </div>
            <div className="cs-panel overflow-hidden p-5" data-reveal data-testid="mini-board">
              <p className="cs-label">Live, from the chain {board ? `· block ${board.block.toLocaleString("en-US")}` : ""}</p>
              <table className="cs-table mt-3">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th className="text-right">USDG</th>
                  </tr>
                </thead>
                <tbody>
                  {(board?.routes ?? []).map((r) => (
                    <tr key={r.pool}>
                      <td>
                        <Link href={`/pool/${r.pool}`} className="no-underline hover:underline">
                          {r.label}
                        </Link>
                      </td>
                      <td className="cs-num text-right">{r.priceE8 ? usd8(r.priceE8, 4) : <span className="text-white/55">{r.status.replace("-", " ")}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!board ? <p className="mt-3 text-[14px] text-white/60">The chain could not be read just now. The board retries on its own.</p> : null}
            </div>
            <div className="grid gap-10">
              <Feature icon={<ScanIcon size={20} />} title="Absent is never recorded" text="If the pool or the feed fails, or runs out of gas, the whole call reverts. A missing price cannot be written down as zero." />
              <Feature icon={<ListIcon size={20} />} title="A fixed list of pools" text="Only canonical Uniswap pools holding USDG. New ones wait 48 hours in public before anyone can add them." />
            </div>
          </div>
        </div>
      </section>

      {/* 6. LATEST READINGS */}
      <section className="cs-light cs-section" data-testid="latest">
        <div className="cs-wrap">
          <div className="text-center" data-reveal>
            <h2 className="cs-h2">Latest readings</h2>
            <p className="mx-auto mt-4 max-w-[680px] text-[18px] leading-7 text-black/70 md:text-[20px]">Reading events from CensumRecorder, newest first. Each one links to its transaction.</p>
          </div>
          <div className="cs-rail mt-12" data-reveal data-testid="rail">
            {readings.map((r) => {
              const route = ROUTES.find((x) => x.pool === r.pool);
              return (
                <article key={`${r.tx}-${r.seq}`} className="overflow-hidden rounded-md bg-black text-white" data-testid="rail-reading">
                  <div className="grid h-[191px] place-items-center bg-[#ececec] text-black">
                    <div className="text-center">
                      <p className="text-[12px] uppercase tracking-[0.14em] text-black/55">On-chain reading #{r.seq}</p>
                      <p className="cs-num mt-2 text-[40px] font-light">{usd8(r.priceE8, 4)}</p>
                    </div>
                  </div>
                  <div className="p-6">
                    <p className="text-[14px] text-white/60">block {r.block.toLocaleString("en-US")}</p>
                    <h3 className="mt-2 text-[16px] font-medium leading-6">{route?.label ?? short(r.pool)}</h3>
                    <p className="mt-2 text-[14px] text-white/60">by {short(r.recorder)}</p>
                    <a href={explorerTx(r.tx)} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-1 text-[14px] text-white/85 hover:text-white">
                      View transaction <ArrowRight size={14} />
                    </a>
                  </div>
                </article>
              );
            })}
            {readings.length === 0 ? (
              <article className="overflow-hidden rounded-md bg-black text-white" data-testid="no-readings">
                <div className="grid h-[191px] place-items-center bg-[#ececec] text-black">
                  <Mark size={56} />
                </div>
                <div className="p-6">
                  <h3 className="text-[16px] font-medium leading-6">{live ? "No reading yet" : "Recorder not deployed yet"}</h3>
                  <p className="mt-2 text-[14px] leading-5 text-white/65">
                    {live ? "Nobody has called record() since the contract was deployed." : "No on-chain reading exists yet. The cards next to this one are read live from the pools and the feeds."}
                  </p>
                  <Link href="/evidence" className="mt-6 inline-flex items-center gap-1 text-[14px] text-white/85 hover:text-white">
                    Evidence <ArrowRight size={14} />
                  </Link>
                </div>
              </article>
            ) : null}
            {readings.length < 4
              ? (board?.routes ?? []).map((r) => (
                  <article key={`now-${r.pool}`} className="overflow-hidden rounded-md bg-black text-white" data-testid="rail-now">
                    <div className="grid h-[191px] place-items-center bg-[#ececec] text-black">
                      <div className="text-center">
                        <p className="text-[12px] uppercase tracking-[0.14em] text-black/55">Read now · not recorded</p>
                        <p className="cs-num mt-2 text-[40px] font-light">{r.priceE8 ? usd8(r.priceE8, 4) : "—"}</p>
                      </div>
                    </div>
                    <div className="p-6">
                      <p className="text-[14px] text-white/60">block {board!.block.toLocaleString("en-US")}</p>
                      <h3 className="mt-2 text-[16px] font-medium leading-6">{r.label}</h3>
                      <p className="mt-2 text-[14px] text-white/60">{r.priceE8 ? usdg(r.usdgDepth) : r.note || "not readable now"}</p>
                      <Link href={`/pool/${r.pool}`} className="mt-6 inline-flex items-center gap-1 text-[14px] text-white/85 hover:text-white">
                        Open the pool <ArrowRight size={14} />
                      </Link>
                    </div>
                  </article>
                ))
              : null}
          </div>
          <p className="mt-8 text-center">
            <Link href="/evidence" className="cs-link text-[16px]">
              View all on /evidence →
            </Link>
          </p>
          {live ? (
            <p className="mt-3 text-center text-[13px] text-black/55">
              Recorder{" "}
              <a className="cs-link cs-mono" href={explorerAddress(CONTRACTS.recorder)} target="_blank" rel="noreferrer">
                {short(CONTRACTS.recorder)}
              </a>{" "}
              · read {utc(board?.time ?? null)}
            </p>
          ) : null}
        </div>
      </section>

      {/* 7. CONTACT / CTA */}
      <section className="cs-light border-t border-black/10 pb-24 pt-16" data-testid="cta">
        <div className="cs-wrap text-center" data-reveal>
          <h3 className="text-[28px] font-light md:text-[32px]">Run your own reading</h3>
          <p className="mx-auto mt-4 max-w-[680px] text-[18px] leading-7 text-black/70 md:text-[20px]">
            Read the method, check the arithmetic against the contract, and call record() from any wallet. The {BRAND.symbol} token is not needed for any of it.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link href="/method" className="cs-btn cs-btn-dark">
              Read the method
            </Link>
          </div>
          <div className="mx-auto mt-10 max-w-[520px]">
            <CaPill />
          </div>
        </div>
      </section>
    </>
  );
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div data-reveal>
      <div className="flex items-center gap-3">
        <span className="cs-feature-ico shrink-0">{icon}</span>
        <h3 className="text-[20px] font-medium leading-7">{title}</h3>
      </div>
      <p className="mt-4 text-[16px] leading-[26px] text-white/70">{text}</p>
    </div>
  );
}
