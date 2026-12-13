import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CHAIN } from "@/config/brand";
import { ROUTES, FEEDS } from "@/config/chainfacts";
import { PARAMS } from "@/config/contracts";
import { DeployPanel } from "@/components/deploy/DeployPanel";
import bytecode from "@/lib/contracts/bytecode.json";

export const dynamic = "force-dynamic";
export const metadata = { title: "Deploy CensumRecorder (local)", robots: { index: false, follow: false } };

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const SHA = createHash("sha256").update(Buffer.from((bytecode as { CensumRecorder: string }).CensumRecorder.slice(2), "hex")).digest("hex");

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <div className="cs-dark min-h-screen pb-16 pt-28">
      <div className="cs-wrap max-w-[960px]">
        <h1 className="text-[40px] font-light">Deploy CensumRecorder</h1>
        <p className="mt-3 text-white/70">
          Local owner tool. Sends the creation code from src/lib/contracts/bytecode.json with the constructor arguments below to {CHAIN.name} (chain id {CHAIN.id}) from your own
          wallet, which becomes the curator. After deployment, put the address, block and tx in src/config/contracts.ts (DEPLOYED), run the explorer kit, verify, then delete
          this page.
        </p>
        <div className="mt-6 grid gap-2 rounded-2xl border border-white/15 p-5 text-[14px]">
          <p>usdg <span className="cs-mono break-all">{PARAMS.usdg}</span></p>
          <p>v3Factory <span className="cs-mono break-all">{PARAMS.v3Factory}</span></p>
          <p>v2Factory <span className="cs-mono break-all">{PARAMS.v2Factory}</span></p>
          <p>curator <span className="cs-mono">the connected wallet</span></p>
          {ROUTES.map((r) => (
            <p key={r.pool}>
              genesis {r.label} <span className="cs-mono break-all">{r.pool}</span> {r.kind} · {FEEDS[r.feed].label} · {r.twapSecs}s window · feed age ≤ {r.maxFeedAge}s
            </p>
          ))}
          <p>
            creation code sha256 <span className="cs-mono break-all" data-testid="creation-sha">{SHA}</span>
          </p>
        </div>
        <DeployPanel />
      </div>
    </div>
  );
}
