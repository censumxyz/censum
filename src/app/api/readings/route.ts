import { allowPublic, tooMany } from "@/lib/guard";
import { getReadings } from "@/lib/server/readings";
import { getStore } from "@/lib/server/store";
import { fail, ok } from "@/lib/server/respond";
import { publicError } from "@/lib/server/public-error";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/readings[?pool=0x…][&limit=]: Reading events of CensumRecorder, newest first. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "readings", 30, 600))) return tooMany();
  const u = new URL(request.url);
  const pool = (u.searchParams.get("pool") ?? "").toLowerCase();
  const limit = Math.max(1, Math.min(500, Number(u.searchParams.get("limit") ?? 100) || 100));
  try {
    const r = await getReadings();
    const list = (pool ? r.list.filter((x) => x.pool === pool) : r.list).slice(0, limit);
    return ok({ live: r.live, total: r.list.length, readTo: r.readTo, gapBlocks: r.gapBlocks, list }, 15);
  } catch (e) {
    publicError("readings", e);
    return fail(e);
  }
}
