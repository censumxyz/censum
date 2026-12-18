import { createHash } from "node:crypto";
import { explorerAddress, explorerTx, CHAIN } from "@/config/brand";
import { FEEDS, ROUTES, USDG, V2_FACTORY, V3_FACTORY, V4_POOL_MANAGER } from "@/config/chainfacts";
import { CONTRACTS, DEPLOYED, recorderLive, TEAM_WALLETS } from "@/config/contracts";
import bytecode from "@/lib/contracts/bytecode.json";
import { PageHero } from "@/components/site/PageHero";
import { getReadings } from "@/lib/server/readings";
import { evidenceTxs, type EvidenceTx } from "@/lib/server/evidence";
import { ethFromWei, short, usd8 } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/evidence",
  title: "Evidence | CENSUM",
  description: "Every address CENSUM reads, the recorder's deployment and creation code hash, its readings, and the team transactions with gas read from their receipts.",
});

const SHA = createHash("sha256").update(Buffer.from((bytecode as { CensumRecorder: string }).CensumRecorder.slice(2), "hex")).digest("hex");

export default async function EvidencePage() {
  let txs: EvidenceTx[] = [];
  let readings: Awaited<ReturnType<typeof getReadings>> | null = null;
  try {
    txs = await evidenceTxs();
  } catch {
    txs = [];
  }
  try {
    readings = await getReadings();
  } catch {
    readings = null;
  }
  const outside = readings?.list.filter((r) => !TEAM_WALLETS.includes(r.recorder) && !txs.some((t) => t.hash.toLowerCase() === r.tx.toLowerCase())) ?? [];
  const facts: [string, string][] = [
    ["USDG", USDG],
    ["Uniswap v3 factory", V3_FACTORY],
    ["Uniswap v2 factory", V2_FACTORY],
    ["Uniswap v4 PoolManager", V4_POOL_MANAGER],
    ...Object.values(FEEDS).map((f) => [`Chainlink ${f.label}`, f.address] as [string, string]),
    ...ROUTES.map((r) => [r.label, r.pool] as [string, string]),
  ];
  return (
    <>
      <PageHero eyebrow="Evidence" title="Everything here can be checked on the explorer" lead="The addresses the site reads, the recorder's deployment, its readings, and the team's own transactions. Gas figures come from receipts, read now." />
      <section className="cs-dark pb-24">
        <div className="cs-wrap grid gap-12">
          <div>
            <h2 className="text-[28px] font-light">CensumRecorder</h2>
            <div className="cs-panel mt-5 grid gap-2 p-6 text-[14px]" data-testid="recorder-state">
              {recorderLive() ? (
                <>
                  <p>
                    Address{" "}
                    <a className="cs-link cs-mono" href={explorerAddress(CONTRACTS.recorder)} target="_blank" rel="noreferrer">
                      {CONTRACTS.recorder}
                    </a>
                  </p>
                  <p>
                    Deployed in block {DEPLOYED.deployBlock.toLocaleString("en-US")}{" "}
                    {DEPLOYED.deployTx ? (
                      <a className="cs-link" href={explorerTx(DEPLOYED.deployTx)} target="_blank" rel="noreferrer">
                        (transaction)
                      </a>
                    ) : null}
                  </p>
                  <p>Readings so far: {readings ? readings.list.length.toLocaleString("en-US") : "—"}</p>
                </>
              ) : (
                <p>Not deployed yet. The contract is written and tested; no reading exists on chain, and no gas figure is shown until real transactions exist.</p>
              )}
              <p className="mt-2">
                Creation code sha256 (this build) <span className="cs-mono break-all">{SHA}</span>
              </p>
            </div>
          </div>

          <div>
            <h2 className="text-[28px] font-light">Team transactions</h2>
            {txs.length ? (
              <div className="mt-5 overflow-hidden rounded-2xl border border-white/12">
                <table className="cs-table" data-testid="team-txs">
                  <thead>
                    <tr>
                      <th>What it shows</th>
                      <th className="text-right">Gas used</th>
                      <th className="hidden text-right sm:table-cell">Fee (ETH)</th>
                      <th>Tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    {txs.map((t) => (
                      <tr key={t.hash}>
                        <td>{t.what}</td>
                        <td className="cs-num text-right">{t.gasUsed?.toLocaleString("en-US") ?? "—"}</td>
                        <td className="cs-num hidden text-right sm:table-cell">{t.feeWei ? ethFromWei(t.feeWei, 8) : "—"}</td>
                        <td>
                          <a className="cs-link cs-mono" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">
                            {short(t.hash)}
                          </a>{" "}
                          {t.ok === false ? "(failed)" : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-4 text-white/65" data-testid="no-team-txs">
                None yet. They are prepared and will be listed here with their gas once sent.
              </p>
            )}
          </div>

          <div>
            <h2 className="text-[28px] font-light">Readings from outside wallets</h2>
            <p className="mt-4 text-white/65" data-testid="outside-readings">
              {!recorderLive()
                ? "None: the recorder is not deployed yet."
                : outside.length
                  ? `${outside.length.toLocaleString("en-US")} readings were written by transactions that are not team transactions. Latest: ${usd8(outside[0].priceE8, 4)} by ${short(outside[0].recorder)}.`
                  : "None yet."}
            </p>
          </div>

          <div>
            <h2 className="text-[28px] font-light">Addresses read</h2>
            <ul className="mt-5 grid grid-cols-1 gap-2 text-[14px] md:grid-cols-2">
              {facts.map(([k, v]) => (
                <li key={`${k}-${v}`} className="cs-panel p-4">
                  <p className="text-white/60">{k}</p>
                  <a className="cs-link cs-mono" href={explorerAddress(v)} target="_blank" rel="noreferrer">
                    {v}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[13px] text-white/55">
              Chain: {CHAIN.name}, chain id {CHAIN.id}. The same facts, machine-readable:{" "}
              <a className="cs-link" href="/api/proof">
                /api/proof
              </a>
              .
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
