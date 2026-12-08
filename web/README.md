# Trill web

The Trill web app: the marketing site, sign-in, and the signed-in product from `../PRD Trill.md`.
Next.js 16 (App Router, Cache Components) + TypeScript strict + CSS modules. The backend lives here too:
server actions, Neon Postgres (Drizzle), Clerk, MetaApi for broker accounts and orders, OpenAI for
reading charts, and an order queue in Postgres drained by a worker inside the Next.js server.

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck    # run these one at a time on a low-memory machine
npm run lint
npm run build
```

## Layout

```
app/
  layout.tsx            fonts, title template ("Pricing · Trill"), global CSS
  globals.css           reset and the --trill-* design tokens
  (marketing)/          site header + footer: the landing, /terms, /privacy
  (auth)/               /login, /signup, /forgot-password inside AuthShell
  (app)/                the signed-in screens (stubs, noindex): /dashboard, /accounts,
                        /accounts/connect, /accounts/[accountId], /signals/new,
                        /signals/[signalId], /history, /settings
components/
  brand/                BrandMark: the logo mark, paired with the live-text wordmark; ChromeCandles
  ui/                   shared controls: Button, TextField, Checkbox, PasswordField
  marketing/            hero, hero-phone, how-it-works, features, pricing, landing, site-nav, legal
  auth/                 AuthShell, AuthForm, AuthScene
  app-shell/            AppShell, the screen list (screens.ts) and the placeholder
lib/
  brand.ts              product name, page titles, the mark's file
  routes.ts             every path, plus accountHref / signalHref / authHref
  domain/               PRD types: direction (Long/Short), plans, accounts and risk settings,
                        signals, executions, skip reasons (§8 catalogue)
  app-data/             what the signed-in screens read (queries.ts) and write (server actions)
  execution/            the order queue and worker, the broker interface, the MetaApi broker
  metaapi/              MetaApi's REST APIs: accounts (api.ts), trading reads and orders (trading.ts)
```

Rules of thumb:

- Write "Trill" as `BRAND_NAME` and paths as `ROUTES.*`, never as literals.
- Product facts (plan limits, skip reasons, risk defaults) live in `lib/domain/`. Marketing copy about
  them lives next to the component that shows it (e.g. `marketing/pricing/pricingConfig.ts`).
- Direction is Long / Short everywhere. Only broker order types keep MetaTrader's names (buy limit, sell stop).
- Colours come from the tokens in `app/globals.css`.

## Landing sections and paths

The landing is one scrolling page (`components/marketing/landing/Landing.tsx`): the hero, then
How It Works, Features and Pricing. The footer comes from `app/(marketing)/layout.tsx`. Below
1024px the nav links are hidden and visitors scroll, so there is no menu button.

Each section also has a path, and all four paths render the same page:

| Path | File |
| --- | --- |
| `/` | `app/(marketing)/page.tsx` |
| `/how-it-works`, `/features`, `/pricing` | `app/(marketing)/<id>/page.tsx`, opened scrolled to that section |

- **Nav click** (`SectionLink`): smooth-scrolls to the section and pushes its path, with no page load,
  so the hero keeps running. Ctrl/Cmd-click opens the path in a new tab as usual.
- **Direct visit or refresh**: an inline script scrolls to the section while the HTML parses, so the
  hero never flashes first.
- **Back/forward**: the browser restores each entry's scroll position. Other paths return a real 404.

The section list lives in `components/marketing/landing/sections.ts`. To add a section, add an entry
there, its component to `SECTION_COMPONENTS` in `Landing.tsx`, and an `app/(marketing)/<id>/page.tsx`
like the others. How It Works is built in `components/marketing/how-it-works/`; its scroll story has a
static fallback for reduced motion or disabled scripting, and the stop-loss slider recalculates the
sample account sizes.

The header is `components/marketing/site-nav/SiteNav.tsx`, rendered by the marketing layout.
Standalone icons use Hugeicons via `@hugeicons/react` and `@hugeicons/core-free-icons`.

## Terms and Privacy

`/terms` and `/privacy` render `components/marketing/legal/LegalPage.tsx` with the text in
`terms.content.tsx` and `privacy.content.tsx`. Both are **drafts** written from PRD §12–13 and say so on
the page; highlighted `[brackets]` mark what a lawyer must complete. Pass `draft={false}` once reviewed.

## Sign-in pages

`app/(auth)/layout.tsx` wraps every auth page in `AuthShell`: the glass-candle scene on the silver
gradient, with the form card on the right. Below 1024px only the form shows. It is a layout, so moving between
log in and sign up doesn't restart the scene.

- `AuthScene` is pure HTML/CSS: the brand's chrome candles (`components/brand/ChromeCandles`, the same
  ones as the landing hero) standing in a Long position box. Geometry and the sample XAUUSD levels are
  at the top of `AuthScene.tsx`. Reduced motion shows a still frame.
- `AuthForm` is a real form with native validation, but submitting only shows "This is a preview":
  replace its `onSubmit` with a server action when auth is built.
- `?plan=pro` (from the pricing cards) is read inside `<Suspense>`, as Cache Components requires, and
  carried across the log in / sign up switch.

## The app screens

`components/app-shell/screens.ts` lists each signed-in screen with its PRD section and what it will hold.
Each `app/(app)/**/page.tsx` renders that placeholder until the screen is designed. With Cache
Components, anything that reads a dynamic param (`[accountId]`, `[signalId]`) or `usePathname` under one
must sit inside `<Suspense>`; see `AppShell.tsx`.

## Placing orders

Execute (`lib/app-data/signalActions.ts`) checks the signal and every ticked account again on the server,
then saves the signal and one queued `executions` row per account in one transaction. Those rows are the
queue: `lib/execution/` takes due jobs with `FOR UPDATE SKIP LOCKED` and a lease, re-checks each account
with the broker's figures, works out the lots again, writes `sent_at`, and sends. An answer that never comes
is looked up by the order's client ID, never sent again on a guess. The signal's page polls while orders
are on their way.

Orders go to MetaApi (`lib/execution/metaapi.ts`, behind the interface in `lib/execution/broker.ts`).
Without `METAAPI_TOKEN`, Execute says placing orders isn't connected and saves nothing. There is no
pretend broker: every order Execute queues reaches the account's real broker, demo or live.

Live figures come from each account's own broker, never from sample data:

- The confirmation screen polls `readConfirmMarket` every 5 seconds while it's visible: balance, open
  trades, today's loss, the symbol's spec and quote, and whether its session is open, per account.
- Execute reads them all again on the server, and the worker once more just before sending.
- Symbols resolve through the account's symbol map, else the broker's own list, read when an account
  connects and every 24 hours (`XAUUSD` → `XAUUSDm` at Exness). A mapped name the broker doesn't list
  skips the account rather than wait on MetaApi's slow 404.

On plans that connect on demand (Free, Pro), accounts sleep until they're needed:

- Reading a chart on New signal starts the trader's idle accounts (`startAccountsForSignal`, a
  $0.08 start each) and keeps them up for `IDLE_DISCONNECT_HOURS` (6 hours) from the last signal.
- `lib/app-data/accountUpkeep.ts` stops them after that, every 5 minutes, unless an order is on
  its way. It runs inside the server process (`instrumentation.ts`), so it only stops accounts
  while the server is up.
- Adding an account or Try again connects it once to check it, then stops it again.

Tests that need the real database or MetaApi run on request:

```bash
DB_LIVE=1 npx vitest run db.live              # pause switch, user rows
DB_LIVE=1 npx vitest run execution.live       # Execute → queue → a test broker → Retry, pause, plan limit
METAAPI_LIVE=1 npx vitest run metaapi         # MetaApi, read-only: token, accounts, one deployed account's
                                              # figures, symbols, gold's spec and price, margin, order lookup
```

`metaapi.live` reads the first deployed, connected account on the token (or `METAAPI_TEST_ACCOUNT`), and
skips when none is up. It never starts, stops or trades anything. `execution.live` drains the whole queue, so run it on a development database only.

## Animated hero phone

The phone on the right tells the product story in a 14 second loop:
idle → upload → parse → review → accounts → execute → success → reset.

| File | What it holds |
| --- | --- |
| `components/marketing/hero-phone/heroPhone.data.ts` | **Single source of truth**: copy, prices, accounts, chart geometry, layout, waypoints, every timing |
| `components/marketing/hero-phone/heroPhone.timeline.ts` | `buildTimeline(refs, data)`: one function and one label per scene |
| `components/marketing/hero-phone/heroPhone.driver.ts` | Playback around the timeline: float, pointer tilt, pause off-screen or in a hidden tab, rebuild on resize, Long/Short replays |
| `components/marketing/hero-phone/HeroPhone.tsx` and siblings | The phone UI as real HTML/CSS/SVG (`PhoneScreen`, `ChartCard`, `MetricPill`, `DigitRoller`, `AccountCard`, `ExecuteButton`, `Cursor`, `Keycap`, `Stopwatch`) |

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
