import Link from "next/link";
import { explorerAddress, explorerTx } from "@/config/brand";
import { FEEDS, ROUTES, UNROUTED, V4_POOLS } from "@/config/chainfacts";
import { CONTRACTS, PARAMS, POWERS, recorderLive } from "@/config/contracts";
import { PageHero } from "@/components/site/PageHero";
import { getReadings, type RouteChange } from "@/lib/server/readings";
import { short, utc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/pools",
  title: "Pools and routes | CENSUM",
  description: "The pools CensumRecorder reads, the Chainlink feed and window of each, route changes behind a 48-hour timelock, v4 pools shown for comparison, and the large USDG pools left out with the reason.",
});

export default async function PoolsPage() {
  let changes: RouteChange[] = [];
  if (recorderLive()) {
    try {
      changes = (await getReadings()).changes;
    } catch {
      changes = [];
    }
  }
  return (
    <>
      <PageHero eyebrow="Pools" title="Which pools are read, and why these" lead="Pools pairing USDG with a token that has a Chainlink USD feed, chosen by the USDG they hold. The list only changes through a public 48-hour timelock." />
      <section className="cs-dark pb-24">
        <div className="cs-wrap">
          <h2 className="text-[28px] font-light">Recorded routes</h2>
          <div className="mt-5 overflow-hidden rounded-2xl border border-white/12">
            <table className="cs-table" data-testid="routes">
              <thead>
                <tr>
                  <th>Pool</th>
                  <th className="hidden sm:table-cell">Feed</th>
                  <th className="hidden md:table-cell">Window</th>
                  <th className="hidden md:table-cell">Feed age limit</th>
                </tr>
              </thead>
              <tbody>
                {ROUTES.map((r) => (
                  <tr key={r.pool}>
                    <td>
                      <Link href={`/pool/${r.pool}`} className="font-medium no-underline hover:underline">
                        {r.label}
                      </Link>
                      <div className="mt-1">
                        <a className="cs-mono text-[12px] text-white/55 hover:text-white" href={explorerAddress(r.pool)} target="_blank" rel="noreferrer">
                          {r.pool}
                        </a>
                      </div>
                    </td>
                    <td className="hidden sm:table-cell">
                      <a className="cs-link" href={explorerAddress(FEEDS[r.feed].address)} target="_blank" rel="noreferrer">
                        {FEEDS[r.feed].label}
                      </a>
                    </td>
                    <td className="hidden md:table-cell">{r.kind === "v3" ? `${r.twapSecs / 60} min (observe)` : `≥ ${r.twapSecs / 60} min since checkpoint`}</td>
                    <td className="hidden md:table-cell">{Math.round(r.maxFeedAge / 3600)} h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[13px] leading-6 text-white/55">
            The feed age limit is 25 hours: the feeds update at least every 24 hours, so a working feed always passes and a stopped one is refused within an hour of its missed
            update.
          </p>

          <h2 className="mt-16 text-[28px] font-light">Route changes</h2>
          <p className="mt-2 max-w-[780px] text-[14px] leading-6 text-white/65">
            The curator can queue a canonical Uniswap pool that holds USDG, or a new feed or window for an existing one. Every change waits {PARAMS.timelockHours} hours in public;
            then anyone can execute it, within 14 days. No pool can be removed.
          </p>
          <div className="mt-5" data-testid="changes">
            {!recorderLive() ? (
              <p className="text-white/65">The recorder is not deployed yet, so no change exists.</p>
            ) : changes.length === 0 ? (
              <p className="text-white/65">No route change has been queued since deployment.</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-white/12">
                <table className="cs-table">
                  <thead>
                    <tr>
                      <th>Pool</th>
                      <th>State</th>
                      <th className="hidden sm:table-cell">Executable from</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((c) => (
                      <tr key={`${c.id}-${c.block}`}>
                        <td className="cs-mono">{short(c.pool)}</td>
                        <td>
                          <a className="cs-link" href={explorerTx(c.tx)} target="_blank" rel="noreferrer">
                            {c.state}
                          </a>
                        </td>
                        <td className="hidden sm:table-cell">{utc(c.eta)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <h2 className="mt-16 text-[28px] font-light">Uniswap v4 pools, display only</h2>
          <ul className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {V4_POOLS.map((p) => (
              <li key={p.id} className="cs-panel p-4 text-[14px]">
                <Link href={`/pool/${p.id}`} className="font-medium no-underline hover:underline">
                  {p.label}
                </Link>
                <p className="cs-mono mt-1 text-[12px] text-white/50">{p.id}</p>
              </li>
            ))}
          </ul>

          <h2 className="mt-16 text-[28px] font-light">Large USDG pools left out</h2>
          <p className="mt-2 max-w-[780px] text-[14px] leading-6 text-white/65">
            Equity-token pools hold the most USDG on the chain, but their feeds follow market hours (24 hours, 5 days) and an equity token can trade at its own premium or discount to
            the share. Reading USDG through them would show those as USDG moves. USDG held is from the 14 Dec 2026 scan.
          </p>
          <div className="mt-5 overflow-hidden rounded-2xl border border-white/12">
            <table className="cs-table" data-testid="unrouted">
              <thead>
                <tr>
                  <th>Pool</th>
                  <th className="text-right">USDG at scan</th>
                  <th className="hidden sm:table-cell">Why not</th>
                </tr>
              </thead>
              <tbody>
                {UNROUTED.map((u) => (
                  <tr key={u.pool}>
                    <td>
                      <a className="no-underline hover:underline" href={explorerAddress(u.pool)} target="_blank" rel="noreferrer">
                        {u.pair}
                      </a>
                      <div className="mt-1 text-[12px] text-white/55 sm:hidden">{u.reason}</div>
                    </td>
                    <td className="cs-num text-right">{u.usdgAtScan.toLocaleString("en-US")}</td>
                    <td className="hidden text-white/70 sm:table-cell">{u.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="mt-16 text-[28px] font-light">Who can do what</h2>
          <ul className="mt-5 grid gap-3 text-[15px] leading-7 text-white/80">
            {POWERS.map((p) => (
              <li key={p} className="border-l border-white/25 pl-4">
                {p}
              </li>
            ))}
          </ul>
          {recorderLive() ? (
            <p className="mt-6 text-[14px] text-white/60">
              Recorder{" "}
              <a className="cs-link cs-mono" href={explorerAddress(CONTRACTS.recorder)} target="_blank" rel="noreferrer">
                {CONTRACTS.recorder}
              </a>
            </p>
          ) : null}
        </div>
      </section>
    </>
  );
}
