import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND, DOMAIN_LIVE, TOKEN, hasGithub } from "../config/brand";

test("brand basics", () => {
  assert.equal(BRAND.name, "CENSUM");
  assert.equal(BRAND.symbol, "$CENSUM");
  assert.equal(BRAND.url, "https://censum.xyz");
});

test("nothing is claimed before it exists: no CA, no X handle, no repository link, domain not marked live", () => {
  assert.equal(TOKEN.isLive, false);
  assert.equal(BRAND.hasX, false);
  assert.equal(hasGithub, false);
  assert.equal(DOMAIN_LIVE, false);
});
