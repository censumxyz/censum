import { createHash } from "node:crypto";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { BAND_PCT, FEEDS, ROUTES, USDG, V4_POOLS } from "@/config/chainfacts";
import { CONTRACTS, EVIDENCE_TXS, PARAMS, POWERS, recorderLive } from "@/config/contracts";
import bytecode from "@/lib/contracts/bytecode.json";
import { allowPublic, tooMany } from "@/lib/guard";
import { getBoard } from "@/lib/server/board";
import { getReadings } from "@/lib/server/readings";
import { getStore } from "@/lib/server/store";
import { ok } from "@/lib/server/respond";
import { classify } from "@/lib/server/public-error";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const SHA = createHash("sha256").update(Buffer.from((bytecode as { CensumRecorder: string }).CensumRecorder.slice(2), "hex")).digest("hex");

/* GET /api/proof: everything the site claims, with the address or number that backs it. Nothing here is typed in by hand. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 400))) return tooMany();
  const [board, readings] = await Promise.all([getBoard().catch((e) => classify(e)), getReadings().catch((e) => classify(e))]);
  return ok(
    {
      project: BRAND.name,
      what: BRAND.description,
      chain: { name: CHAIN.name, id: CHAIN.id },
      latestBlock: typeof board === "string" ? null : board.block,
      usdg: USDG,
      method: {
        v3: "mean tick from observe([twapSecs, 0]) -> 1.0001^tick -> quote per USDG -> times the quote token's Chainlink USD answer",
        v2: "mean price from the pair's cumulative price between the recorder's checkpoint and now -> times the feed answer",
        feeds: Object.values(FEEDS).map((f) => ({ label: f.label, address: f.address, heartbeatSec: f.heartbeat, deviationPct: f.deviationPct })),
        feedNote: "Chainlink updates these feeds when the price moves 0.5% or every 24 hours, so any reading through ETH or cbBTC can be off by up to about 0.5% from feed lag alone.",
        bandPct: BAND_PCT,
        roundTrips: "Swap series leave out every transaction that swaps both ways in the same pool (Uniswap v4 flash accounting makes these common) and report how many were left out.",
        notAClaim: "A reading is what one USDG bought in that pool at that time. It is not a statement about the issuer's reserves, and a reading near $1 is not a safety guarantee. Data, not advice.",
      },
      routes: ROUTES.map((r) => ({ pool: r.pool, kind: r.kind, label: r.label, feed: FEEDS[r.feed].address, twapSecs: r.twapSecs, maxFeedAgeSec: r.maxFeedAge })),
      v4DisplayOnly: V4_POOLS.map((p) => ({ id: p.id, label: p.label, hooks: p.hooks })),
      board: typeof board === "string" ? `unavailable: ${board}` : { block: board.block, weightedE8: board.weightedE8, routes: board.routes.map((r) => ({ pool: r.pool, priceE8: r.priceE8, status: r.status, usdgDepth: r.usdgDepth })) },
      recorder: {
        deployed: recorderLive(),
        address: recorderLive() ? CONTRACTS.recorder : null,
        deployBlock: recorderLive() ? CONTRACTS.deployBlock : null,
        creationCodeSha256: SHA,
        constructorArgs: { usdg: PARAMS.usdg, v3Factory: PARAMS.v3Factory, v2Factory: PARAMS.v2Factory, genesis: PARAMS.genesis },
        rules: { minGapSec: PARAMS.minGap, moveBps: PARAMS.moveBps, timelockHours: PARAMS.timelockHours },
        powers: POWERS,
        readings: typeof readings === "string" ? `unavailable: ${readings}` : readings.live ? { count: readings.list.length, readToBlock: readings.readTo, gapBlocks: readings.gapBlocks } : "none: the recorder is not deployed yet",
        teamTransactions: EVIDENCE_TXS,
      },
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.NEXT_PUBLIC_COMMIT || null,
      source: hasGithub ? { repository: BRAND.github } : null,
      links: { board: "/board", pools: "/pools", method: "/method", evidence: "/evidence", llms: "/llms.txt", health: "/api/health" },
    },
    15,
  );
}
