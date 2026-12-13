import { allowPublic, tooMany } from "@/lib/guard";
import { getSeries } from "@/lib/server/series";
import { getStore } from "@/lib/server/store";
import { bad, fail, ok } from "@/lib/server/respond";
import { publicError } from "@/lib/server/public-error";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/series?a=<pool address or v4 pool id>&m=60..180: minute series from the pool's swaps, round trips left out. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "series", 30, 600))) return tooMany();
  const u = new URL(request.url);
  const a = (u.searchParams.get("a") ?? "").toLowerCase();
  if (!/^0x([0-9a-f]{40}|[0-9a-f]{64})$/.test(a)) return bad("a must be a pool address or a v4 pool id.");
  const m = Number(u.searchParams.get("m") ?? 60);
  try {
    const s = await getSeries(a, Number.isFinite(m) ? m : 60);
    if (!s) return bad("Not a pool this site reads.");
    return ok(s, 20);
  } catch (e) {
    publicError("series", e);
    return fail(e);
  }
}
