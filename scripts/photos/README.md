# Movement photos

`src/assets/photos/<slug>.webp` (900 x 1125) and `<slug>-thumb.webp` (144 x 144) are Credo's own
photo set. **They are AI-generated (Canva, December 2026): nobody pictured is a real person**, so
never caption one as a member, a coach or a result. `photos.json` is the one list of photos and the
exercises each one shows.

**The look.** One studio (dark warm concrete), one soft side light, one outfit: plain
burnt-orange shirt in the ember colour, black shorts or leggings, no logos. Adults of mixed ages,
40s to 60s as often as 20s and 30s, who look like the faces of a premium sportswear campaign: lean,
toned, photogenic, well groomed. The shirt is the only saturated colour in the frame.

**The rule.** A photo teaches the movement, so it must show it correctly: the right equipment, the
right position, feet on the floor, hands on the bar. If a generated image gets the form wrong, leave
the exercise without a photo (it shows its muscle tile). A variation that looks different from the
photo gets no photo either.

## Adding one

1. Make a 4:5 image, at least 900 x 1125, with this prompt and look at it at full size:

   > Editorial documentary photograph, side view, of a strikingly good-looking, lean, toned [age, person] performing [movement, with
   > the exact position of hands, feet, bar and joints]. Plain burnt-orange (#E8501A) t-shirt and
   > black shorts, flat black shoes. Full body visible, anatomically correct form. Dark warm
   > charcoal studio-gym with concrete wall, single soft side light, gentle rim light, subtle film
   > grain, shallow depth of field, muted warm neutral palette where the orange shirt is the only
   > saturated colour. No text, no logos, no watermark.

   Canva limits how many images it makes, not what is in them, so ask for four at once: "A 2x2 grid
   of four separate photographs of equal size, divided by thin plain white lines", then one
   sentence per movement. Export the sheet at full size (1824 x 2272) and cut it with
   `node scripts/photos/split.mjs <sheet.jpg> <folder> <slug> <slug> <slug> <slug>`, with `-` for
   any that got the form wrong. Six or nine to a sheet would be too small.
2. Save it as `<slug>.jpg` in a folder, and add it to `photos.json`: `crop` is the square thumbnail
   (`[x, y, size]` on a 480 x 600 grid), `focusY` the vertical `object-position` (%) that keeps the
   movement in view when the photo is cropped, `exercises` the catalogue ids it shows.
3. `node scripts/photos/build.mjs <that folder>` writes the two files and regenerates
   `src/lib/movement-photos.generated.ts`. Slugs without an original in the folder keep their files;
   run it without a folder after changing only `photos.json` text.
