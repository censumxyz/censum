#!/usr/bin/env node
// Swap the starter art for the owner's files in one step:
//   node scripts/apply-owner-assets.mjs "<folder with CENSUM.png (mark, transparent), CENSUM.jpg (token logo), CENSUM_BANNER.jpg>"
// The originals are read only. Then put the printed OG_V into src/lib/seo.ts and rebuild.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/apply-owner-assets.mjs <folder>");
  process.exit(2);
}
for (const f of ["CENSUM.png", "CENSUM.jpg", "CENSUM_BANNER.jpg"]) {
  if (!existsSync(`${dir}/${f}`)) {
    console.error(`missing ${dir}/${f}`);
    process.exit(2);
  }
}
const r = spawnSync(process.execPath, [fileURLToPath(new URL("./make-assets.mjs", import.meta.url)), "--from", dir], { stdio: "inherit" });
process.exit(r.status ?? 1);
