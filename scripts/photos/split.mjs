/**
 * Cuts a 2 x 2 sheet of photos into four originals for build.mjs. See README.md here.
 *
 *   node scripts/photos/split.mjs <sheet.jpg> <folder> <slug> <slug> <slug> <slug>
 *
 * Slugs go top left, top right, bottom left, bottom right; `-` skips a photo that got the form
 * wrong. The photos must be divided by white lines, which are found and trimmed off.
 */
import { join } from "node:path";
import sharp from "sharp";

const [sheet, folder, ...slugs] = process.argv.slice(2);
if (slugs.length !== 4) throw new Error("Give four slugs (`-` to skip one)");

const { data, info } = await sharp(sheet).greyscale().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;

/** The white line nearest the middle: [first, last] row or column. */
function line(length, across, at) {
  const white = (i) => {
    let light = 0;
    for (let j = 0; j < across; j += 4) if (at(i, j) > 170) light += 4;
    return light > across * 0.9;
  };
  const from = Math.round(length * 0.44);
  const to = Math.round(length * 0.56);
  let first = from;
  while (first < to && !white(first)) first++;
  if (first === to) throw new Error("No white dividing line near the middle of the sheet");
  let last = first;
  while (white(last + 1)) last++;
  // The line's soft edges.
  return [first - 3, last + 3];
}
const [x0, x1] = line(width, height, (x, y) => data[(y * width + x) * info.channels]);
const [y0, y1] = line(height, width, (y, x) => data[(y * width + x) * info.channels]);

// Exported sheets can have a hairline round the outside.
const EDGE = 4;
const columns = [[EDGE, x0], [x1 + 1, width - EDGE]];
const rows = [[EDGE, y0], [y1 + 1, height - EDGE]];
const boxes = rows.flatMap(([top, bottom]) =>
  columns.map(([left, right]) => ({ left, top, width: right - left, height: bottom - top })),
);
for (const [i, slug] of slugs.entries()) {
  if (slug === "-") continue;
  await sharp(sheet).extract(boxes[i]).jpeg({ quality: 95 }).toFile(join(folder, `${slug}.jpg`));
  console.log(slug, `${boxes[i].width} x ${boxes[i].height}`);
}
