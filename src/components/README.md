# Components

`@/components/ui` — design-system primitives. `@/components/charts` — hand-built SVG data
graphics. `@/components/app` — the shell (`AppShell`, `Screen`, `RouteStub`, `CredoMark`).
See them all with sample values at `/app/dev/ui` (dev only).

## Rules

- Tokens only: no hex values in components. Colours, type, radii and shadows come from the
  Tailwind theme generated in `src/app/globals.css` (see "Tokens" below). Both themes must work.
- Ember (`bg-ember`, `Button variant="ember"`) is for the one screen-level action and strength
  data. Pillar colours are for data, never chrome.
- Text on colour: use `text-*-ink` (passes AA in both themes); raw `text-ember` etc. are for
  graphics. `text-3` is not for tinted backgrounds.
- Wrap each page's content in `<Screen>` (from `@/components/app/screen`) for the page transition.
- Class merging: `cn()` from `@/lib/cn` (clsx + tailwind-merge, aware of the custom scale).

## Tokens

| Group | Utilities |
|---|---|
| Surfaces | `bg-bg` `bg-surface` `bg-surface-2` `border-border` `border-border-strong` `bg-scrim` |
| Text | `text-text` `text-text-2` `text-text-3` |
| Pillars | `{bg,text,border,stroke,fill}-{ember\|strength\|cardio\|stability\|nutrition}`, plus `-ink` (text), `-tint` (soft bg), `-track` (ring track) |
| Status | `success` `warning` `danger` with `-ink` and `-tint`; `text-on-ember`, `text-on-danger` |
| Zones | `bg-zone-1` … `bg-zone-5` |
| Type | `font-display` (Instrument Serif) `font-sans` (Instrument Sans) `font-mono` (Geist Mono, tabular) · sizes `text-11 13 15 16 17 22 30 44 72 112` · `label-caps` (11 px caps +0.08em) · `display-tight` |
| Shape | `rounded-control` (10) `rounded-card` (18) `rounded-sheet` (28) `rounded-full` · `shadow-float` `shadow-sheet` |
| Space | 4 px Tailwind scale · `px-gutter` (20) |
| Safe area | `pt-safe` `pb-safe` `pl-safe` `pr-safe` `px-safe` `pb-tabbar` (clears the tab bar) · CSS vars `--safe-*`, `--tabbar-h` |
| Other | `hit-area` (≥44 px hit box on small controls) · `animate-rise` `animate-shimmer` · `ease-out` `ease-spring` |
| Theme | `dark:` variant follows `data-theme`. `useTheme()` from `@/components/providers/theme-provider` → `{ preference, resolved, setPreference("system"\|"light"\|"dark") }` |

`Tone` = `"neutral" | "ember" | "strength" | "cardio" | "stability" | "nutrition" | "success" | "warning" | "danger"`.

## UI primitives (`@/components/ui`)

- **Button** `{ variant?: "primary"|"ember"|"secondary"|"ghost"|"danger"; size?: "sm"|"md"|"lg"; block?; loading?; leadingIcon?; trailingIcon?; href? }` + button/Link props. `buttonStyles({variant,size,block})` for custom elements.
- **IconButton** `{ label (required); icon; variant?: "ghost"|"secondary"|"primary"|"ember"; size?: "sm"|"md"|"lg"; round?; loading?; href? }`
- **FavoriteButton** `{ pressed; onPressedChange; itemName; size?: "sm"|"md"; disabled? }` — heart toggle, ember when on, spring pop, `aria-pressed`.
- **Card** `{ padding?: "none"|"sm"|"md"|"lg"; muted?; href? }` + div/Link props.
- **Sheet** `{ open; onOpenChange; title; description?; headerAction?; children (body); footer?; trigger?; hideClose?; dismissible?; leaveRef? }` — bottom sheet < 768 px, centred dialog ≥ 768 px. **A sheet action that navigates unmounts the sheet first**: `useSheetLeave()` inside the sheet (or `leaveSheet(leaveRef, go)` for a footer handler defined outside) closes and unmounts it synchronously, then runs `go` (`router.push`). The previous screen stays mounted but hidden after a route change, so a sheet merely closed is left mid-close and hosts the next screen's dialogs. In-app links clicked inside a sheet do this on their own; every `ActionSheet` choice does too.
- **ConfirmDialog** `{ open; onOpenChange; title; description?; confirmLabel?; cancelLabel?; destructive?; onConfirm: () => void|Promise<void>; secondary?: {label, onSelect} }` (`secondary`: one quiet choice under the buttons, e.g. "Change date" at Finish)
- **SegmentedControl** `{ options: {value,label,href?,disabled?}[]; value; onValueChange?; label; size?: "sm"|"md" }` — radio group, or nav links when options have `href`.
- **Tabs / TabList / Tab / TabPanel** — Base UI tabs (`defaultValue` or `value` + `onValueChange` on `Tabs`; `value` on `Tab` and `TabPanel`).
- **TextField** `{ label; hint?; error?; hideLabel?; leading?; trailing? }` + input props.
- **TextArea** `{ label; hint?; error?; hideLabel? }` + textarea props (grows with content).
- **NumberField** `{ label; value: number|null; onValueChange; min?; max?; maxDecimals?; unit?; integer?; hint?; error?; hideLabel? }` — decimal keypad, accepts `,`.
- **Stepper** `{ label; value: number|null; onValueChange; step?; min?; max?; unit?; format?; placeholder?; size?: "md"|"lg"; integer?; hideLabel?; disabled? }` — 52/60 px −/value/+, tap value to type, hold to repeat.
- **Select** `{ label; options: {value,label,disabled?}[]; value: V|null; onValueChange; placeholder?; hint?; error?; hideLabel? }` — styled native select.
- **Switch** `{ checked; onCheckedChange; label?; description?; "aria-label"?; disabled? }`
- **Checkbox** `{ checked; onCheckedChange; label?; description?; indeterminate?; "aria-label"?; disabled? }`
- **Chip** `{ children; value? (in a group); pressed?; onPressedChange?; tone?: Tone; icon?; disabled? }`
- **ChipGroup** `{ label; multiple?; value: string|null | string[]; onValueChange; layout?: "wrap"|"scroll" }` — wraps `<Chip value>`s.
- **Badge** `{ tone?: Tone; variant?: "soft"|"outline" }` + span props.
- **ProgressBar** `{ value; max?; tone?; label; valueLabel?; hideLabel?; size?: "sm"|"md" }`
- **Skeleton** — div; size it with classes.
- **Toast** — `<ToastProvider>` (mounted by the shell); `toast("Saved")` or `toast({ title, description?, type?: "info"|"success"|"error", timeout?, action?: {label,onClick} })` → id; `dismissToast(id)`.
- **EmptyState** `{ icon?; title; body?; action?; variant?: "card"|"plain" }`
- **ListRow** `{ title; description?; leading?; trailing?; chevron?; destructive?; href? | onClick? }` · **ListGroup** (card of rows with hairline dividers). App lists use plain rows: leave `leading` empty unless the icon carries meaning (e.g. an insight's kind). Exercise rows use `ExerciseRow`, which leads with a picture.
- Quiet secondary actions: `Button variant="ghost" size="sm"` (text-2, darkens on hover). One ember button per screen.
- **SectionHeader** `{ title; description?; action?; as?: "h2"|"h3" }`
- **PageHeader** `{ title; eyebrow?; description?; back?: string|true; backLabel?; actions?; children?; size?: "lg"|"md"; photo? }` — 44 px serif title, compact sticky bar on scroll. `photo` puts a movement photo behind the title.
- **Stat** `{ label; value: number|string|null; unit?; delta?: {value,label?,goodWhen?: "up"|"down"|"neutral",context?}; size?: "sm"|"md"|"lg" }`
- **Disclosure** `{ title; value?; variant?: "row"|"card"|"quiet"; defaultOpen?; open?; onOpenChange?; contentClassName? }` — the one detail-on-demand pattern: a real button with `aria-expanded`/`aria-controls`, a chevron that turns (no motion under reduced motion), content rendered only while open. `row` is a 52 px list row (inside a ListGroup or card), `card` the same row in its own bordered card, `quiet` a small text-2 trigger under a paragraph or form ("Details", "How blocks and deloads work"). Use it instead of `<details>` or a hand-built toggle.
- **Divider** `{ label?; vertical? }` · **Spinner** `{ size?; label?: string|null }`
- Tone maps for custom UI: `toneSoft`, `toneInk`, `toneFill`, `toneBorder`, `toneVar`, `toneInkVar`, `toneTrackVar`.

## Charts (`@/components/charts`)

All take plain numbers, need an accessible `label` (ScoreRing builds its own), follow the theme and
respect reduced motion.

- **ScoreRing** `{ score: number|null; tier?; pillars: Partial<Record<ScoreCategory,{score: number|null; weight: number}>>; size?: 96–280; showLabel?; animate?; label? }` — one arc per category given (the ones that count: by default strength, cardio, stability, nutrition), sized by weight, filled by score; serif numeral, tier in caps.
- **StrengthWheel** `{ score: number|null; segments: {key,label,weight,value: number|null,description}[]; ring: number|null; typical?; selected?; onSelect; label }` — the Strength Score as a picture: one wedge per movement (angle = weight, length = percentile, an empty outline with no result), a dashed line at the typical result, consistency as the ring around the number. Each wedge is a button; the screen says what the selected one means.
- **Ring** `{ value; max?; size?; thickness?; tone?; label; children? (centre) }`
- **Sparkline** `{ data: (number|null)[]; height?; tone?; area?; showLast?; label }`
- **LineChart** `{ series: {label, points: {x,y}[]}; comparison?; marks?: {x,y}[]; target?: {value,label?}; height?; tone?; formatX?; formatY?; yDomain?; minSpan?; label }` — direct end label, pointer/touch/arrow-key scrubbing. `marks` are hollow dots off the line (deload sessions); `minSpan` is the smallest y range drawn, so a one-point move is not a cliff.
- **BarChart** `{ data: {label, value: number|null}[]; target?; highlightIndex?; height?; tone?; formatValue?; max?; label }`
- **PercentileBar** `{ value: number|null; tone?; label; showScale? }`
- **ZoneBar** `{ seconds: [z1..z5]; highlightZone?; showLegend?; label? }`
- **HeatStrip** `{ cells: {key, value: 0–1|null, label?, current?}[]; variant?: "strip"|"grid"; tone?; cellSize?; axisLabels?; label }`

## Shell (`@/components/app`)

- `AppShell` — used by `src/app/app/layout.tsx`. Providers (theme, toast, user data), onboarding
  gate (no profile or no `onboardedAt` → `/app/onboarding`; `/app/onboarding` and `/app/dev/*`
  are exempt), phone tab bar, desktop rail (≥1024 px). `/app/onboarding` and `/app/train/session`
  render without chrome (`isChromeless` in `nav.ts`).
- `Screen` — page-transition wrapper (`<ViewTransition>`), one per page.
- `RouteStub` — temporary placeholder; replace your route's page and stop importing it.
- `CredoMark`, `Wordmark` — the four-arc logo.

## Movement photos (`@/components/exercises/movement-photo`)

- **ExerciseThumb** `{ exercise; className? }`: 48 px square for a row, the exercise's photo or its muscle tile. Decorative; the name must be beside it.
- **MovementPhoto** `{ photo; eager?; className? }`: a photo cropped to the box `className` gives it, kept on the movement.
- **PhotoHeader** `{ photo; variant?: "cover"|"side"; mirror?; link?; className?; children }`: content over a photo. `link` `{href, label}` (cover) makes the whole photo open something, named in its corner; `PageHeader` takes it as `photoLink`. It is `data-theme="dark"`, so use the normal text tokens inside. `side` content sets the height; keep its text within the left 60% except on the last line.

- **ExerciseDemo** (`@/components/exercises/exercise-demo`) `{ exercise }`: the picture at the top of an exercise. Its photo, with "Watch demo" opening the 3D demo in the same place; only the button without a photo; nothing without either. Use this, not `MovementPhoto`, wherever someone is looking up how to do the movement.

Get a photo from `exercisePhoto(id)`, `sessionPhoto(exercises, custom)` (`sessionLead` also names the lift, and avoids photos already on screen), `programPhoto(program, custom)` or `workoutPhoto(workout, custom)` (what was done) in `src/lib/movement-photos.ts`; all return null when nothing fits, and the screen must work without one.
