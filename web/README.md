# Trill landing

Next.js (App Router) + TypeScript strict. The hero matches the Figma reference
(`../assets/TradesnapUI.png`) at 1440 × 1024 and stacks below 1024px.

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck && npm run lint
npm run build
```

## Sections and paths

The landing is one scrolling page (`components/landing/Landing.tsx`): the hero, then the sections
How It Works, Features, Pricing and Terms & Privacy. Below 1024px the nav links are hidden and
visitors scroll, so there is no menu button.

Each section also has a path, and all five paths render the same page:

| Path | File |
| --- | --- |
| `/` | `app/page.tsx` |
| `/how-it-works`, `/features`, `/pricing`, `/terms` | `app/<id>/page.tsx`, opened scrolled to that section |

- **Nav click** (`SectionLink`): smooth-scrolls to the section and pushes its path, with no page load,
  so the hero keeps running. Ctrl/Cmd-click opens the path in a new tab as usual.
- **Direct visit or refresh**: an inline script scrolls to the section while the HTML parses, so the
  hero never flashes first.
- **Back/forward**: the browser restores each entry's scroll position. Other paths return a real 404.

The section list lives in `components/landing/sections.ts`. To add a section, add an entry there and an
`app/<id>/page.tsx` like the others. Sections show a full-screen placeholder until you pass content to
`<Section>` as children in `Landing.tsx`.

The header is `components/site-nav/SiteNav.tsx`, rendered once in `app/layout.tsx`.

## Animated hero phone

The phone on the right tells the product story in a 14 second loop:
idle → upload → parse → review → accounts → execute → success → reset.

| File | What it holds |
| --- | --- |
| `components/hero-phone/heroPhone.data.ts` | **Single source of truth**: copy, prices, accounts, chart geometry, layout, waypoints, every timing |
| `components/hero-phone/heroPhone.timeline.ts` | `buildTimeline(refs, data)`: one function and one label per scene |
| `components/hero-phone/heroPhone.driver.ts` | Playback around the timeline: float, pointer tilt, pause off-screen or in a hidden tab, rebuild on resize, Long/Short replays |
| `components/hero-phone/HeroPhone.tsx` and siblings | The phone UI as real HTML/CSS/SVG (`PhoneScreen`, `ChartCard`, `MetricPill`, `DigitRoller`, `AccountCard`, `ExecuteButton`, `Cursor`, `Keycap`, `Stopwatch`) |

How it loads:

- The server renders the **end of the Accounts scene** (the reference frame) in a fixed-aspect box, so there is no layout shift.
- After first paint and an idle slot, `HeroPhoneMotion` loads GSAP and the timeline as a separate chunk. It seeks to `TIMING.handoffLabel`, which matches the static frame pixel for pixel, and keeps playing from there.
- Under `prefers-reduced-motion: reduce` the chunk never loads. The static frame stays, and the Long/Short toggle swaps its numbers and chart.

### Tuning timings

All times live in `TIMING` in `heroPhone.data.ts`.

- `TIMING.labels` sets when each scene starts. Every per-scene block (`upload`, `parse`, `review`, …) holds offsets from that scene's label, so moving a label moves the whole scene.
- `TIMING.loop` is the loop length. In development, `buildTimeline` throws if any tween runs past it, so an overrun can't silently stretch the loop.
- The Accounts scene must be fully settled by `labels.execute`, because that frame is the server-rendered one. If you lengthen it, move `execute` later or the handoff will jump.
- Eases and squash amounts sit next to each tween in `heroPhone.timeline.ts`. Read the rules at the top of that file before adding tweens:
  - `sceneIdle` sets every property at t = 0.
  - After that, use only `set` and `to`, so scrubbing and looping stay deterministic.
  - Never drive visuals from callbacks, because `seek()` suppresses them.

### Editing the data

- **Prices.** Edit `DATASETS.short.values` and `DATASETS.long.values`. Keep the same number of digits per value, because the digit strips are rendered once. The chart price tags are formatted from these same values.
- **Chart images.** Files are `public/hero/chart-short.jpg` and `chart-long.jpg`. If you re-export them, re-measure `lineY` (the centre of each line, in image pixels) and `box`. Live tags are drawn over the baked TradingView tags, so a re-export doesn't need correct tags.
- **Accounts.** Edit `ACCOUNTS`: name, lots, risk, SL in cash, and which one is selected. The button's "Execute N account" count is derived from it.
- **Copy.** Edit `COPY`. It includes the visually hidden description of the animation for screen readers.
- **Positions.** `LAYOUT` and `PATHS` are in design pixels measured from the reference. The phone renders at exactly those sizes when it is 424px wide, and scales through the `--u` unit everywhere else.

### Dev tools

These are compiled out of production builds unless you build with `NEXT_PUBLIC_HERO_DEVTOOLS=1`.

| URL | Effect |
| --- | --- |
| `/?debug=1` | Panel with play/pause, scrubber, scene jumps and 0.25× / 0.5× / 1× speed |
| `/?t=4.6` | Seek to 4.6s and freeze, with no float and no tilt |
| `/?dir=long` | Start on Long |

Scene screenshots and a diff against the reference use the locally installed Google Chrome:

```bash
npm run dev                      # or: NEXT_PUBLIC_HERO_DEVTOOLS=1 npm run build && npm start
npm run shoot -- --url http://localhost:3000 [--dir long] [--static] [--mobile] [--only 3-review]
```

This writes `screenshots/<dir>-<scene>.png` plus `accounts-end-diff.png`, and fails if the page logs any console error or warning.
