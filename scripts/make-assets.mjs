#!/usr/bin/env node
// Brand art. Three ways in:
//   node scripts/make-assets.mjs
//     draws the starter art itself (vector, no third-party images): the CENSUM mark, the token tile and the banner, written
//     to public/brand/*.webp, then the favicon set and the share image. Used until the owner's files arrive.
//   node scripts/make-assets.mjs --from "<folder with CENSUM.png, CENSUM.jpg, CENSUM_BANNER.jpg>"
//     (or scripts/apply-owner-assets.mjs) converts the owner's originals (never edited) into the same public/brand/*.webp
//     and rebuilds the icons and share image from them.
//   node scripts/make-assets.mjs --keep   rebuilds icons and share image from the existing public/brand/*.webp.
// Prints OG_V for src/lib/seo.ts.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const p = (x) => fileURLToPath(new URL(`../${x}`, import.meta.url));
mkdirSync(p("public/brand"), { recursive: true });
const FIELD = "#000000";

const MARK = (stroke = "#ffffff") => `<g fill="none" stroke="${stroke}">
  <circle cx="16" cy="16" r="13.5" stroke-width="2.2"/><circle cx="16" cy="16" r="7.2" stroke-width="1.6" opacity=".55"/>
  <path d="M1.5 16h29" stroke-width="2.2"/></g><circle cx="16" cy="16" r="2.6" fill="${stroke}"/>`;

const fromIdx = process.argv.indexOf("--from");
if (fromIdx > 0) {
  const src = process.argv[fromIdx + 1];
  // Mark: trim the transparent canvas so the glyph fills its box, keep it white with alpha.
  await sharp(`${src}/CENSUM.png`).ensureAlpha().trim({ threshold: 1 }).resize({ height: 1024 }).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/censum-mark.webp"));
  await sharp(`${src}/CENSUM.jpg`).resize(1024, 1024).webp({ quality: 90 }).toFile(p("public/brand/censum-logo.webp"));
  await sharp(`${src}/CENSUM_BANNER.jpg`).resize(2400).webp({ quality: 86 }).toFile(p("public/brand/censum-banner.webp"));
  console.log("brand .webp written from the owner's files");
} else if (!process.argv.includes("--keep")) {
  const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
  await sharp(svg(1024, 1024, `<g transform="translate(32 32) scale(30)">${MARK()}</g>`)).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/censum-mark.webp"));
  await sharp(
    svg(1024, 1024, `<defs><radialGradient id="g" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="#2a2a2a"/><stop offset="1" stop-color="#000"/></radialGradient></defs>
    <rect width="1024" height="1024" fill="url(#g)"/><g transform="translate(192 192) scale(20)">${MARK()}</g>`),
  ).webp({ quality: 90 }).toFile(p("public/brand/censum-logo.webp"));
  // Banner: a dotted horizon (the hero globe's language) under the mark and the wordmark.
  let dots = "";
  for (let i = 0; i < 1400; i++) {
    const a = (i / 1400) * Math.PI;
    const r = 1500 + (i % 7) * 26;
    const x = 1200 + Math.cos(a) * r * 1.1;
    const y = 1900 - Math.sin(a) * r * 0.62;
    if (y < 800 && x > -10 && x < 2410) dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="#fff" opacity="${(0.12 + ((i * 37) % 10) / 22).toFixed(2)}"/>`;
  }
  await sharp(
    svg(2400, 800, `<rect width="2400" height="800" fill="#000"/>${dots}
    <g transform="translate(715 300) scale(4.4)">${MARK()}</g>
    <text x="885" y="410" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="150" font-weight="300" letter-spacing="14" fill="#fff">CENSUM</text>`),
  ).webp({ quality: 86 }).toFile(p("public/brand/censum-banner.webp"));
  console.log("starter brand .webp drawn (replace with the owner's files via scripts/apply-owner-assets.mjs)");
}

const logo = readFileSync(p("public/brand/censum-logo.webp"));
const banner = readFileSync(p("public/brand/censum-banner.webp"));

// App icons: the owner's logo tile cropped towards the mark so it still reads at 16 and 32 px.
const { width: LW } = await sharp(logo).metadata();
const cropIcon = (keep) => {
  const side = Math.round(LW * keep);
  const off = Math.round((LW - side) / 2);
  return sharp(logo).extract({ left: off, top: off, width: side, height: side });
};
await cropIcon(0.78).resize(192, 192).png().toFile(p("src/app/icon.png"));
await cropIcon(0.78).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));

// favicon.ico with 16, 32 and 48 px PNG images, cropped tighter (the mark fills most of the square).
const sizes = [16, 32, 48];
const icoSrc = await cropIcon(0.72).png().toBuffer();
const pngs = await Promise.all(sizes.map((s) => sharp(icoSrc).resize(s, s, { kernel: "lanczos3" }).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));
// Previews for checking the small sizes by eye.
if (process.argv.includes("--preview")) for (const [i, s] of sizes.entries()) writeFileSync(p(`../referensi/recon-ui-1-1/favicon-${s}.png`), pngs[i]);

// Share image 1200x630: the banner (mark and wordmark), the line underneath. No numbers.
const bg = await sharp(banner).resize(1200, 630, { fit: "cover", position: "centre" }).toBuffer();
const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs><linearGradient id="s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${FIELD}" stop-opacity="0"/><stop offset=".45" stop-color="${FIELD}" stop-opacity=".82"/><stop offset="1" stop-color="${FIELD}" stop-opacity=".92"/></linearGradient></defs>
  <rect y="400" width="1200" height="230" fill="url(#s)"/>
  <text x="600" y="508" text-anchor="middle" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="50" font-weight="300" letter-spacing="-1" fill="#ffffff">What one USDG buys, pool by pool</text>
  <text x="600" y="556" text-anchor="middle" font-family="Menlo, monospace" font-size="17" letter-spacing="2" fill="#d4d4d4">POOL PRICE HISTORY · CHAINLINK USD FEED · ROBINHOOD CHAIN</text>
</svg>`);
await sharp(bg).composite([{ input: text }]).jpeg({ quality: 88 }).toFile(p("src/app/opengraph-image.jpg"));
const v = createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8);
console.log(`assets written; OG_V = "${v}"`);
