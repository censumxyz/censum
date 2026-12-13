import { allowPublic, tooMany } from "@/lib/guard";
import { getBoard } from "@/lib/server/board";
import { getStore } from "@/lib/server/store";
import { fail, ok } from "@/lib/server/respond";
import { publicError } from "@/lib/server/public-error";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/* GET /api/board: every route's USDG price from the chain now, the feeds, the v4 spot prices and the last on-chain readings. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "board", 60, 1200))) return tooMany();
  try {
    return ok(await getBoard(), 10);
  } catch (e) {
    publicError("board", e);
    return fail(e);
  }
}
