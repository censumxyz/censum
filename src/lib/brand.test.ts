import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND, DOMAIN_LIVE, TOKEN, hasGithub } from "../config/brand";

test("brand basics", () => {
  assert.equal(BRAND.name, "CENSUM");
  assert.equal(BRAND.symbol, "$CENSUM");
  assert.equal(BRAND.url, "https://censum.xyz");
});

test("the X and repository links are the official ones, and no token address is claimed before launch", () => {
  assert.equal(TOKEN.isLive, false);
  assert.equal(BRAND.x, "https://x.com/censumxyz");
  assert.equal(BRAND.github, "https://github.com/censumxyz/censum");
  assert.equal(hasGithub, true);
  assert.equal(DOMAIN_LIVE, true);
});
