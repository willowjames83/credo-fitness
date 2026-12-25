/**
 * Builds src/assets/photos from full-size originals: `<slug>.webp` (900 x 1125) and
 * `<slug>-thumb.webp` (144 x 144, cropped per crops.json). See README.md here.
 *
 *   node scripts/photos/build.mjs <folder of <slug>.jpg originals>
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const from = process.argv[2];
if (!from) throw new Error("usage: node scripts/photos/build.mjs <folder of originals>");
const out = join(import.meta.dirname, "../../src/assets/photos");
mkdirSync(out, { recursive: true });
const crops = JSON.parse(readFileSync(join(import.meta.dirname, "crops.json"), "utf8"));

for (const [slug, [x, y, size]] of Object.entries(crops)) {
  const src = join(from, `${slug}.jpg`);
  if (!existsSync(src)) {
    console.log(`skipped ${slug}: no original`);
    continue;
  }
  const full = await sharp(src).resize(900, 1125, { fit: "cover" }).toBuffer();
  await sharp(full).webp({ quality: 74, effort: 6 }).toFile(join(out, `${slug}.webp`));
  // Crops are written on a 480 x 600 grid.
  const k = 900 / 480;
  await sharp(full)
    .extract({ left: Math.round(x * k), top: Math.round(y * k), width: Math.round(size * k), height: Math.round(size * k) })
    .resize(144, 144)
    .webp({ quality: 78, effort: 6 })
    .toFile(join(out, `${slug}-thumb.webp`));
}
