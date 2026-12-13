import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FEEDS, ROUTES, USDG } from "@/config/chainfacts";
import { PARAMS } from "@/config/contracts";

const cfg = JSON.parse(readFileSync(new URL("../../keeper/routes.json", import.meta.url), "utf8"));

test("the keeper's route list equals the site's and the deploy arguments", () => {
  assert.equal(cfg.usdg, USDG);
  assert.equal(cfg.routes.length, ROUTES.length);
  ROUTES.forEach((r, i) => {
    const k = cfg.routes[i];
    assert.deepEqual([k.pool, k.kind, k.feed, k.twapSecs, k.maxFeedAge], [r.pool, r.kind, r.feed, r.twapSecs, r.maxFeedAge]);
    assert.equal(cfg.feeds[k.feed], FEEDS[r.feed].address);
    assert.equal(PARAMS.genesis[i].pool.toLowerCase(), r.pool);
  });
});
