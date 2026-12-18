import { test } from "node:test";
import assert from "node:assert/strict";
import { BRAND, DOMAIN_LIVE, TOKEN, hasGithub } from "../config/brand";

test("brand basics", () => {
  assert.equal(BRAND.name, "CENSUM");
  assert.equal(BRAND.symbol, "$CENSUM");
  assert.equal(BRAND.url, "https://censum.xyz");
});

test("the token address and the X and repository links are the official ones", () => {
  assert.equal(TOKEN.isLive, true);
  assert.equal(BRAND.ca, "0xCA0c020E9F94643e2EFBb271F93A9a0927E32495");
  assert.equal(BRAND.x, "https://x.com/censumxyz");
  assert.equal(BRAND.github, "https://github.com/censumxyz/censum");
  assert.equal(hasGithub, true);
  assert.equal(DOMAIN_LIVE, true);
});
