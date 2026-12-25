# TalktoFit player (vendored)

The WebGL exercise player from [talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises)
(`web/src/player`, commit f28f0b3), MIT, © 2026 Mustafa Cihat Aykaş (`LICENSE`). It is not on npm.
Its data is in `public/demos` (built by `scripts/demos`). It is not linted or type-checked here.

Our only changes, so an update is easy to redo:

- `asset.ts`: skins are `.webp`.
- `index.ts`: no zoom, and `touch-action: pan-y`, so the player never traps the page's scroll.
- `// @ts-nocheck` on the first line of each file.

Use it only through `ExerciseDemo` (`src/components/exercises/exercise-demo.tsx`), which loads it, and
three.js with it, when someone opens a demo.
