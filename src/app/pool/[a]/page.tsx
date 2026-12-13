import Link from "next/link";
import { notFound } from "next/navigation";
import { explorerAddress, explorerTx } from "@/config/brand";
import { BAND_PCT, FEEDS, ROUTES, V4_POOLS, V4_POOL_MANAGER } from "@/config/chainfacts";
import { recorderLive } from "@/config/contracts";
import { MinuteChart } from "@/components/board/MinuteChart";
import { RecordButton } from "@/components/board/RecordButton";
import { PageHero } from "@/components/site/PageHero";
import { getBoard, type Board } from "@/lib/server/board";
import { getReadings, type ReadingEvent } from "@/lib/server/readings";
import { age, short, usd8, utc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ a: string }> };

export async function generateMetadata({ params }: Props) {
  const a = (await params).a.toLowerCase();
  const label = ROUTES.find((r) => r.pool === a)?.label ?? V4_POOLS.find((p) => p.id === a)?.label;
  if (!label) return { title: "Pool not read", robots: { index: false } };
  return pageMeta({ path: `/pool/${a}`, title: `${label}: what one USDG buys | CENSUM`, description: `USDG in USD in the ${label} pool on Robinhood Chain, read from the pool and a Chainlink feed, with its minute chart and on-chain readings.` });
}

const usdg = (raw: string | null) => (raw === null ? "—" : `${Math.round(Number(BigInt(raw) / 10n ** 6n)).toLocaleString("en-US")} USDG`);

export default async function PoolPage({ params }: Props) {
  const a = (await params).a.toLowerCase();
  const route = ROUTES.find((r) => r.pool === a);
  const v4 = V4_POOLS.find((p) => p.id === a);
  if (!route && !v4) notFound();
  let board: Board | null = null;
  let readings: ReadingEvent[] = [];
  try {
    board = await getBoard();
  } catch {
    board = null;
  }
  if (route && recorderLive()) {
    try {
      readings = (await getReadings()).list.filter((r) => r.pool === a).slice(0, 50);
    } catch {
      readings = [];
    }
  }

  if (v4) {
    const row = board?.v4.find((p) => p.id === a);
    return (
      <>
        <PageHero eyebrow="Uniswap v4 · display only" title={v4.label} lead="Shown for comparison. v4 pools keep no price history the recorder could average, so this pool is never recorded or weighted." />
        <section className="cs-dark pb-24">
          <div className="cs-wrap grid gap-8 lg:grid-cols-[1fr_1.3fr]">
            <div className="cs-panel grid content-start gap-3 p-6 text-[14px]">
              <p className="cs-label">Spot price now</p>
              <p className="cs-num text-[40px] font-light leading-none">{row?.spotE8 ? usd8(row.spotE8, 4) : "—"}</p>
              <p className="text-white/60">ETH per USDG from the pool&apos;s current price (PoolManager storage), times Chainlink ETH / USD. A spot price can be moved inside one transaction.</p>
              <p>
                Pool id <span className="cs-mono break-all">{v4.id}</span>
              </p>
              <p>
                PoolManager{" "}
                <a className="cs-link cs-mono" href={explorerAddress(V4_POOL_MANAGER)} target="_blank" rel="noreferrer">
                  {short(V4_POOL_MANAGER)}
                </a>
              </p>
              <p>
                Fee {v4.fee === 0x800000 ? "dynamic (set by the hook)" : `${v4.fee / 10_000}%`} · tick spacing {v4.tickSpacing}
              </p>
              <p>
                Hook{" "}
                {/^0x0{40}$/.test(v4.hooks) ? (
                  "none"
                ) : (
                  <a className="cs-link cs-mono" href={explorerAddress(v4.hooks)} target="_blank" rel="noreferrer">
                    {v4.hooks}
                  </a>
                )}
              </p>
            </div>
            <div className="cs-panel p-6">
              <MinuteChart a={v4.id} />
            </div>
          </div>
        </section>
      </>
    );
  }

  const r = route!;
  const row = board?.routes.find((x) => x.pool === a) ?? null;
  const feed = board?.feeds.find((f) => f.key === r.feed) ?? null;
  return (
    <>
      <PageHero eyebrow={`Uniswap ${r.kind} · recorded`} title={r.label} lead={`What one USDG buys in this pool, in dollars: the pool's ${r.twapSecs / 60}-minute average price times Chainlink ${FEEDS[r.feed].label}.`} />
      <section className="cs-dark pb-24">
        <div className="cs-wrap grid gap-8 lg:grid-cols-[1fr_1.3fr]">
          <div className="grid content-start gap-6">
            <div className="cs-panel p-6" data-testid="pool-price">
              <p className="cs-label">USDG price now</p>
              <p className="cs-num mt-2 text-[44px] font-light leading-none">{row?.priceE8 ? usd8(row.priceE8, 4) : "—"}</p>
              {row?.outsideBand ? <span className="cs-out mt-3">outside ±{BAND_PCT}%</span> : null}
              {row && row.status !== "ok" ? <p className="mt-3 text-[14px] text-white/70">{row.note}</p> : null}
              {row?.thin ? <p className="mt-3 text-[14px] text-white/70">Thin pool: under 25,000 USDG, so its price is easier to move.</p> : null}
            </div>
            <div className="cs-panel p-6">
              <p className="cs-label">Step by step, as the recorder computes it</p>
              <ol className="mt-3 grid list-decimal gap-2 pl-5 text-[14px] leading-6 text-white/85">
                {r.kind === "v3" ? (
                  <li>
                    observe([{r.twapSecs}, 0]) on the pool → mean tick <span className="cs-num">{row?.meanTick ?? "—"}</span> (rounded down)
                  </li>
                ) : (
                  <li>The pair&apos;s cumulative price now minus the recorder&apos;s checkpoint, divided by the seconds between them (at least {r.twapSecs / 60} minutes, at most 3 hours).</li>
                )}
                <li>
                  {r.quoteSymbol} per USDG: <span className="cs-num">{row?.quotePerUsdg != null ? row.quotePerUsdg.toPrecision(8) : "—"}</span>
                </li>
                <li>
                  Chainlink {FEEDS[r.feed].label}: <span className="cs-num">{feed?.answer ? usd8(feed.answer, 2) : "—"}</span>, updated {age(feed?.ageSec)} ago (limit {Math.round(r.maxFeedAge / 3600)} h)
                </li>
                <li>
                  Product, 8 decimals: <span className="cs-num">{row?.priceE8 ? usd8(row.priceE8, 6) : "—"}</span>
                </li>
                <li>
                  USDG held by the pool (shown with every reading): <span className="cs-num">{usdg(row?.usdgDepth ?? null)}</span>
                </li>
              </ol>
              <p className="mt-4 text-[13px] text-white/55">
                Spot right now, for reference only: {row?.spotE8 ? usd8(row.spotE8, 4) : "—"}. Feed lag can account for up to about 0.5% on its own.
              </p>
            </div>
            <div className="cs-panel grid gap-2 p-6 text-[14px]">
              <p>
                Pool{" "}
                <a className="cs-link cs-mono" href={explorerAddress(r.pool)} target="_blank" rel="noreferrer">
                  {r.pool}
                </a>
              </p>
              <p>
                Feed{" "}
                <a className="cs-link cs-mono" href={explorerAddress(FEEDS[r.feed].address)} target="_blank" rel="noreferrer">
                  {FEEDS[r.feed].address}
                </a>
              </p>
              <p>
                {r.quoteSymbol}{" "}
                <a className="cs-link cs-mono" href={explorerAddress(r.quote)} target="_blank" rel="noreferrer">
                  {short(r.quote)}
                </a>
              </p>
            </div>
            <div className="cs-panel p-6">
              <p className="cs-label mb-3">Write a reading</p>
              <RecordButton pool={r.pool} />
              {row?.nextAt ? <p className="mt-3 text-[13px] text-white/55">Next reading allowed from {utc(row.nextAt)} (earlier if the price moved 0.25%).</p> : null}
            </div>
          </div>
          <div className="grid content-start gap-6">
            <div className="cs-panel p-6">
              <MinuteChart a={r.pool} />
            </div>
            <div className="cs-panel p-6" data-testid="pool-readings">
              <p className="cs-label">On-chain readings</p>
              {readings.length ? (
                <table className="cs-table mt-3">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th className="text-right">Price</th>
                      <th className="hidden sm:table-cell">Recorder</th>
                      <th>Tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readings.map((x) => (
                      <tr key={`${x.tx}-${x.seq}`}>
                        <td className="cs-num">{x.seq}</td>
                        <td className="cs-num text-right">{usd8(x.priceE8, 4)}</td>
                        <td className="cs-mono hidden sm:table-cell">{short(x.recorder)}</td>
                        <td>
                          <a className="cs-link" href={explorerTx(x.tx)} target="_blank" rel="noreferrer">
                            {x.block.toLocaleString("en-US")}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-3 text-[14px] text-white/65">{recorderLive() ? "No reading for this pool yet." : "The recorder is not deployed yet, so no reading exists."}</p>
              )}
            </div>
            <p className="text-[13px] leading-6 text-white/55">
              A reading is about this pool at one block. It is not a statement about the issuer&apos;s reserves, and a price near $1 is not a safety guarantee. Data, not advice.{" "}
              <Link className="cs-link" href="/method">
                Method
              </Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
