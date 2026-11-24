/**
 * Single source of truth for the animated hero phone: copy, numbers, geometry and timing.
 *
 * Units
 * - Phone geometry is in "design pixels" measured from the Figma reference
 *   (assets/TradesnapUI.png at 1440 × 1024). The phone renders at exactly these sizes
 *   when it is 424px wide; everywhere else it scales via the `--u` CSS unit.
 * - Chart geometry is in the chart image's own pixels (749 × 1294).
 * - Times are in seconds on the master timeline.
 */

import type { Direction } from "@/lib/domain/direction";

export type { Direction };
export type LevelKey = "entry" | "sl" | "tp";
export type AccountId = "ftmo" | "exness";

/** Short is the default because the reference chart is a short position. */
export const DEFAULT_DIRECTION: Direction = "short";

/* ------------------------------------------------------------------ */
/* Chart                                                               */
/* ------------------------------------------------------------------ */

/** Measured from public/hero/chart-short.jpg and chart-long.jpg. */
export const CHART = {
  width: 749,
  height: 1294,
  /** Left and right edges of the TradingView position box. */
  box: { x0: 287, x1: 457 },
  /** Target markers sit on each line at the middle of the box. */
  markerX: 372,
  /** Live price tags drawn over the tags baked into the image. */
  tag: { x: 622, width: 120, height: 31, radius: 3, fontSize: 19.5 },
  symbol: "XAUUSD 2H",
} as const;

export interface Dataset {
  direction: Direction;
  image: { src: string; width: number; height: number };
  /** Values shown in the Metrics pills, as plain decimals. */
  values: Record<LevelKey, string>;
  /** Vertical centre of each line in chart-image pixels. */
  lineY: Record<LevelKey, number>;
  /** Vertical extent of the whole position box (stop zone + target zone). */
  box: { y0: number; y1: number };
}

export const DATASETS: Record<Direction, Dataset> = {
  short: {
    direction: "short",
    image: { src: "/hero/chart-short.jpg", width: 749, height: 1294 },
    values: { entry: "3928.58", sl: "3947.56", tp: "3785.22" },
    lineY: { sl: 279.5, entry: 365.5, tp: 1018.5 },
    box: { y0: 279.5, y1: 1019 },
  },
  long: {
    direction: "long",
    image: { src: "/hero/chart-long.jpg", width: 750, height: 1294 },
    // Mirrored distances: SL 18.98 below entry, TP 143.36 above it.
    values: { entry: "3928.58", sl: "3909.60", tp: "4071.94" },
    lineY: { tp: 245.5, entry: 897.5, sl: 985 },
    box: { y0: 245.5, y1: 985.5 },
  },
};

export const LEVEL_ORDER: readonly LevelKey[] = ["entry", "sl", "tp"];

export const LEVEL_LABEL: Record<LevelKey, string> = {
  entry: "Entry",
  sl: "SL",
  tp: "TP",
};

/** TradingView price-tag formatting: 3928.58 → "3,928.58". */
export function formatTag(value: string): string {
  const [whole, frac] = value.split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac}`;
}

/* ------------------------------------------------------------------ */
/* Accounts                                                            */
/* ------------------------------------------------------------------ */

export interface Account {
  id: AccountId;
  name: string;
  lots: string;
  risk: string;
  slCash: string;
  /** Selected in the story (and in the reference frame). */
  selected: boolean;
}

/** Same for both directions. */
export const ACCOUNTS: readonly Account[] = [
  { id: "ftmo", name: "FTMO Challenge", lots: "2.67", risk: "1%", slCash: "$994", selected: true },
  { id: "exness", name: "Exness Live", lots: "0.5", risk: "10%", slCash: "$79", selected: false },
];

/* ------------------------------------------------------------------ */
/* Copy                                                                */
/* ------------------------------------------------------------------ */

export const COPY = {
  zoneHint: "Paste or drop your chart",
  metrics: "Metrics",
  accounts: "Select Accounts to Execute",
  execute: "Execute",
  /** "Execute 1 account" is built as before + count + after so the 1 can roll. */
  executeReady: { before: "Execute ", after: " account" },
  orderPlaced: "Order placed",
  filled: "Filled",
  fillTime: "0.4s",
  keys: ["Ctrl", "V"] as const,
  /** Visually hidden description of the decorative animation. */
  srDescription:
    "Product demo: a TradingView chart screenshot is pasted into Trill. The app reads the entry, stop loss and take profit, you review them, select the FTMO Challenge account sized at 2.67 lots, and execute. The order is placed in under a minute.",
} as const;

/* ------------------------------------------------------------------ */
/* Phone geometry (design px)                                          */
/* ------------------------------------------------------------------ */

export const PHONE = {
  width: 424,
  height: 884.5,
  radius: 68,
  metal: 4.5,
  screen: { x: 13.5, y: 11.5, width: 397, height: 861, radius: 55 },
  island: { y: 12, width: 112, height: 33 },
} as const;

/** Screen-relative boxes, measured from the reference's Accounts-scene frame. */
export const LAYOUT = {
  logo: { x: 24, y: 72.5, height: 34 },
  stopwatch: { right: 18, y: 75.5, height: 28 },
  zone: { x: 24, y: 136, width: 349, height: 424, radius: 22 },
  chart: { x: 25.5, y: 138.5, width: 162.5 },
  /** The chart lands in the upload zone at final size ÷ 0.72, then squeezes down. */
  uploadScale: 1 / 0.72,
  metricsLabel: { x: 25.5, y: 441.6, fontSize: 17, lineHeight: 22 },
  pill: { width: 141.5, height: 44 },
  pills: {
    entry: { x: 24.5, y: 479.5 },
    sl: { x: 175.5, y: 479.5 },
    tp: { x: 24.5, y: 535 },
  } as Record<LevelKey, { x: number; y: number }>,
  accountsLabel: { x: 25, y: 600.8, fontSize: 17.75, lineHeight: 22 },
  card: { width: 152, height: 108 },
  cards: {
    ftmo: { x: 22.5, y: 636.5 },
    exness: { x: 187.5, y: 636.5 },
  } as Record<AccountId, { x: number; y: number }>,
  button: { x: 22.5, y: 769, width: 201.5, height: 52 },
  /** Keycaps float just off the phone's left edge. */
  keys: { x: -58, y: 238 },
} as const;

/** Stroke lengths of the drawn SVG strokes (check circles, spinner, ticks). */
export const SVG_LENGTHS = {
  checkCircle: 2 * Math.PI * 9.5,
  checkMark: 12.3,
  spinner: 2 * Math.PI * 13,
  buttonCheck: 22,
} as const;

/** Motion waypoints (screen design px). */
export const PATHS = {
  /** Chart flight, as offsets from where it lands (the upload pose). */
  flyer: { start: { x: 330, y: -300 }, via: { x: 205, y: -64 } },
  cursor: {
    enter: { x: 440, y: 745 },
    exit: { x: 330, y: 905 },
    /** Where the tip rests over a pill, relative to the pill centre. */
    hover: { x: 16, y: 7 },
    /** Tap point on the FTMO card. */
    ftmoTap: { x: 98.5, y: 690.5 },
    /** Tap point on the Execute button. */
    buttonTap: { x: 130, y: 799 },
    /** Resting spot after placing the order, clear of the label. */
    rest: { x: 262, y: 842 },
  },
  /** Cyan reveal circle used to wipe back to the upload state. */
  reveal: { x: 198.5, y: 348, radius: 280 },
  /** Particle burst around the button centre. */
  burst: { count: 10, from: 31, to: 52 },
} as const;

export const CHART_HEIGHT = (LAYOUT.chart.width * CHART.height) / CHART.width;

/** Where the chart sits when it lands in the upload zone (screen design px). */
export const UPLOAD_POSE = (() => {
  const scale = LAYOUT.uploadScale;
  const width = LAYOUT.chart.width * scale;
  const height = CHART_HEIGHT * scale;
  const x = LAYOUT.zone.x + (LAYOUT.zone.width - width) / 2;
  const y = LAYOUT.zone.y + (LAYOUT.zone.height - height) / 2;
  return { x, y, width, height, scale, dx: x - LAYOUT.chart.x, dy: y - LAYOUT.chart.y };
})();

/* ------------------------------------------------------------------ */
/* Timing (seconds)                                                    */
/* ------------------------------------------------------------------ */

export const SCENES = [
  "idle",
  "upload",
  "parse",
  "review",
  "accounts",
  "execute",
  "success",
  "reset",
] as const;
export type SceneLabel = (typeof SCENES)[number];

export const TIMING = {
  /** Length of one loop. */
  loop: 14,
  /** Scene start times. Every scene adds a label at its start. */
  labels: {
    idle: 0,
    upload: 0.8,
    parse: 2.6,
    review: 4.8,
    accounts: 6.4,
    execute: 8.8,
    success: 11.2,
    reset: 12.4,
  } satisfies Record<SceneLabel, number>,
  /**
   * The server-rendered static frame equals the timeline at this label
   * (end of the Accounts scene, the reference frame). Playback starts here.
   */
  handoffLabel: "execute" as SceneLabel,
  /** Stopwatch chip: 0 at `start`, `seconds` at `stop`, holds, then rolls back on reset. */
  stopwatch: { start: 0.8, stop: 10.7, seconds: 38 },

  idle: { pulse: 1.8 },

  /** Offsets from the "upload" label. */
  upload: {
    keysIn: 0,
    keysPress: 0.3,
    keysOut: 1.35,
    flyAt: 0.42,
    fly: 0.62,
    /** Card lands at flyAt + fly. */
    bracketsDelay: 0.08,
  },

  /** Offsets from the "parse" label. */
  parse: {
    scan: 1.0,
    markersAt: 0.86,
    markerStagger: 0.12,
    squeezeAt: 1.12,
    anticipation: 0.1,
    squeeze: 0.6,
    labelAt: 1.5,
    pillsAt: 1.78,
    pillFlight: 0.6,
    pillStagger: 0.12,
    digitsDelay: 0.03,
    digitSpin: 0.85,
    digitStagger: 0.04,
  },

  /** Offsets from the "review" label. */
  review: {
    cursorIn: 0.55,
    hoverAt: [0.52, 1.1, 1.72],
    move: 0.34,
    badgesOutAt: 2.1,
  },

  /** Offsets from the "accounts" label. */
  accounts: {
    labelAt: 0,
    cardsAt: 0.1,
    cardStagger: 0.12,
    cardDrop: 0.6,
    buttonAt: 0.35,
    lotsAt: 0.3,
    lotsCount: 0.9,
    metaAt: 0.62,
    cursorAt: 1.0,
    pressAt: 1.55,
    wakeAt: 1.7,
  },

  /** Offsets from the "execute" label. */
  execute: {
    cursorMove: 0.5,
    pressAt: 0.55,
    morphAt: 0.66,
    spinAt: 0.95,
    spin: 0.85,
    checkAt: 1.85,
    expandAt: 2.2,
    filledAt: 2.3,
  },

  /** Offsets from the "reset" label. */
  reset: {
    swipeAt: 0.15,
    exitStagger: 0.035,
    exit: 0.35,
    revealAt: 0.58,
    reveal: 0.85,
  },
} as const;

/** Value the stopwatch shows at a given timeline time (used for the static frame too). */
export function stopwatchSecondsAt(time: number): number {
  const { start, stop, seconds } = TIMING.stopwatch;
  if (time <= start) return 0;
  if (time >= stop) return seconds;
  return ((time - start) / (stop - start)) * seconds;
}

/* ------------------------------------------------------------------ */
/* Digit rollers                                                       */
/* ------------------------------------------------------------------ */

/**
 * "spin" strips: index 0 shows 0, 1–9 are shuffled digits (the blur of a spin),
 * 10–19 are 0–9 in order. Final digit d sits at index 10 + d.
 */
export const SPIN_STRIP_LENGTH = 20;
/** "odo" strips: 0–9 then 0 again, so 9 → 0 rolls forward. */
export const ODO_STRIP_LENGTH = 11;

/** Deterministic shuffled digits so server and client render the same strip. */
export function spinStrip(seed: number): number[] {
  let s = (seed * 9301 + 49297) % 233280;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  const middle = Array.from({ length: 9 }, () => Math.floor(rand() * 10));
  return [0, ...middle, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
}

/** Mechanical odometer: position of a column with place value `place` for a running total. */
export function odometerPosition(total: number, place: number, tick: (f: number) => number): number {
  const q = total / place;
  const whole = Math.floor(q);
  const remainder = total - whole * place;
  const lowestFrac = total - Math.floor(total);
  const carry = remainder >= place - 1 ? tick(lowestFrac) : 0;
  return whole + carry;
}
