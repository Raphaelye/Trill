/**
 * Single source of truth for the How It Works section: copy, the sample trade, the accounts,
 * the sizing maths (PRD §7.1), and every camera pose of the 3D scene.
 *
 * Units
 * - Prices and cash are integer cents, so the maths never meets a float rounding error.
 * - Scene geometry is in scene units ("w"). CSS turns them into pixels with --w, which the
 *   scene's container sets from its own size (see HowItWorks.module.css).
 * - Timeline positions are fractions of the scroll hold, 0 → 1.
 */

/* ------------------------------------------------------------------ */
/* Copy                                                                */
/* ------------------------------------------------------------------ */

export const COPY = {
  title: ["Draw it once.", "Trade it everywhere."],
  lede: "Five steps from the trade you drew on TradingView to an order on every account, done in under a minute.",
  /** The dial turns through these in order; the stop control lives in SIZING_STEP. */
  steps: [
    {
      title: "Choose Long or Short",
      text: "Open a new signal on the Long or Short tab. Direction is always your call, never read from the picture.",
    },
    {
      title: "Paste your chart",
      text: "Drop in the TradingView screenshot with the position tool drawn on it, or paste it straight from your clipboard.",
    },
    {
      title: "Trill reads your levels",
      text: "Entry, stop loss and take profit come straight off the position box, checked against your direction and open to edit.",
    },
    {
      title: "Every account sizes its own trade",
      text: "Each account applies its own risk and rounds down to its lot step. One that can’t take the trade sits out and says why.",
    },
    {
      title: "Place them all",
      text: "Confirm once and every account gets its own order, with stop loss and take profit attached. Each fill reports back live.",
    },
  ],
  pasteHint: "Paste image",
  pasteKeys: ["Ctrl", "V"],
  stopLabel: "Stop loss",
  skipped: "Skipped",
  skipReason: "Too small for 0.01 lots",
  filled: "Filled",
  /** Visually hidden description of the decorative 3D scene. */
  srScene:
    "Demo: a TradingView chart of XAUUSD is pasted in as a Short, and the position box drawn on it lifts off the screenshot. Trill reads entry 3,928.58, stop loss 3,947.56 and take profit 3,785.22, sizes the trade for three accounts, and places it on the two that can take it.",
} as const;

/* ------------------------------------------------------------------ */
/* The sample trade                                                    */
/* ------------------------------------------------------------------ */

/** The Short in public/hero/chart-short.jpg (the hero's default chart). */
export const TRADE = {
  symbol: "XAUUSD",
  entry: 392858,
  stopLoss: 394756,
  takeProfit: 378522,
  /** XAUUSD is 100 oz per lot: 1.00 of price move on 1.00 lot is $100. */
  contractSize: 100,
} as const;

/** The live stop-loss control (cents). Stop distance runs from 3.98 to 39.98. */
export const STOP_RANGE = { min: 393256, max: 396856, step: 10 } as const;

export interface Account {
  id: string;
  name: string;
  /** Whole dollars. */
  balance: number;
  /** Risk per trade in basis points (100 = 1%). */
  riskBps: number;
}

/**
 * Sample accounts (swap before launch). Chosen so the numbers tell the story: the 2.5K account
 * is skipped at the drawn stop and joins in once the stop is tighter than 12.50.
 */
export const ACCOUNTS: readonly Account[] = [
  { id: "ftmo", name: "FTMO 100K", balance: 100_000, riskBps: 100 },
  { id: "pepperstone", name: "Pepperstone Live", balance: 12_500, riskBps: 200 },
  { id: "vantage", name: "Vantage 2.5K", balance: 2_500, riskBps: 50 },
];

export interface Sizing {
  account: Account;
  /** Lot size in hundredths (52 = 0.52 lots); 0 when skipped. */
  lots: number;
  /** Cash lost at the stop with that lot size, in cents. */
  riskCents: number;
  eligible: boolean;
}

/**
 * PRD §7.1: risk_amount / (sl_distance × value per point), rounded DOWN to the 0.01 lot step.
 * Below the 0.01 minimum the account is skipped, never rounded up past its risk.
 */
export function sizeAccount(account: Account, stopCents: number): Sizing {
  const distance = Math.abs(stopCents - TRADE.entry);
  const budgetCents = (account.balance * account.riskBps) / 100;
  // lots = budget$ / (distance$ × 100) → in hundredths: budget$ / distance$ = budgetCents / distanceCents.
  const lots = distance > 0 ? Math.floor((budgetCents * 100) / (distance * TRADE.contractSize)) : 0;
  return { account, lots, riskCents: lots * distance * (TRADE.contractSize / 100), eligible: lots >= 1 };
}

export function riskReward(stopCents: number): number {
  return Math.abs(TRADE.entry - TRADE.takeProfit) / Math.abs(stopCents - TRADE.entry);
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const price = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 394756 → "3,947.56" */
export const formatPrice = (cents: number) => price.format(cents / 100);
/** 98696 → "$986.96" */
export const formatCash = (cents: number) => `$${price.format(cents / 100)}`;
/** 52 → "0.52" */
export const formatLots = (hundredths: number) => (hundredths / 100).toFixed(2);
/** 100 → "1%", 50 → "0.5%" */
export const formatRisk = (bps: number) => `${bps / 100}%`;

/* ------------------------------------------------------------------ */
/* Chart geometry (scene units)                                        */
/* ------------------------------------------------------------------ */

/**
 * The chart slab is the screenshot at 340 units wide. Lines are measured in the image's own
 * pixels (749 × 1294, same as components/hero-phone CHART) and scaled by 340 / 749.
 */
const IMAGE = { width: 749, height: 1294, box: { x0: 287, x1: 457 }, lineY: { sl: 279.5, entry: 365.5, tp: 1018.5 } };
const SCALE = 340 / IMAGE.width;

export const SLAB = {
  width: 340,
  height: IMAGE.height * SCALE,
  box: {
    left: IMAGE.box.x0 * SCALE,
    width: (IMAGE.box.x1 - IMAGE.box.x0) * SCALE,
    entryY: IMAGE.lineY.entry * SCALE,
    /** Target zone height: entry line to TP line. */
    targetHeight: (IMAGE.lineY.tp - IMAGE.lineY.entry) * SCALE,
  },
  /** Scene units per 1.00 of price (the drawn 18.98 stop is 86 image px tall). */
  unitsPerPoint: ((IMAGE.lineY.entry - IMAGE.lineY.sl) / ((TRADE.stopLoss - TRADE.entry) / 100)) * SCALE,
} as const;

/** Height of the red stop zone for a stop price, in scene units. */
export function stopZoneHeight(stopCents: number): number {
  return (Math.abs(stopCents - TRADE.entry) / 100) * SLAB.unitsPerPoint;
}

/** Box anchor points in world space (origin = slab centre). */
export const ANCHORS = (() => {
  const left = -SLAB.width / 2 + SLAB.box.left;
  const right = left + SLAB.box.width;
  const entryY = -SLAB.height / 2 + SLAB.box.entryY;
  return {
    centreX: (left + right) / 2,
    /** Pills sit this far off the box. */
    gap: 12,
    left,
    right,
    entryY,
    tpY: entryY + SLAB.box.targetHeight,
    /** Direction pill: just above the slab's top-left corner. */
    direction: { x: -SLAB.width / 2, y: -SLAB.height / 2 - 14, z: 12 },
  };
})();

/* ------------------------------------------------------------------ */
/* Camera poses                                                        */
/* ------------------------------------------------------------------ */

export interface Pose {
  /** World rotation in degrees. */
  ax: number;
  ay: number;
  az: number;
  /** World offset (scene units) and scale. */
  cx: number;
  cy: number;
  cs: number;
  /** How far the position box has lifted off the chart (scene units). */
  lift: number;
}

export type Layout = "desktop" | "phone";

/**
 * A: the slab upright and turned toward the dial (steps 1 and 2: direction, then the paste).
 * B: laid back like a table, the box lifted and its levels read (step 3).
 * C: pulled back and left, so the account cards can fan out beside it (steps 4 and 5).
 * C is also the server-rendered frame and the reduced-motion composition.
 */
export const POSES: Record<Layout, Record<"A" | "B" | "C", Pose>> = {
  desktop: {
    A: { ax: 8, ay: -18, az: 0, cx: 10, cy: 10, cs: 1, lift: 0 },
    B: { ax: 52, ay: 0, az: -22, cx: 0, cy: 40, cs: 1, lift: 80 },
    C: { ax: 46, ay: 0, az: -20, cx: -124, cy: 50, cs: 0.86, lift: 80 },
  },
  phone: {
    A: { ax: 6, ay: -16, az: 0, cx: 0, cy: 0, cs: 0.78, lift: 0 },
    B: { ax: 52, ay: 0, az: -22, cx: 0, cy: 10, cs: 0.82, lift: 80 },
    C: { ax: 46, ay: 0, az: -20, cx: -80, cy: -135, cs: 0.5, lift: 80 },
  },
};

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Account cards and the Execute pill live in camera space (they always face the viewer).
 * `origin` is where they emerge: roughly where the lifted box sits on screen.
 */
export const CARDS: Record<Layout, { origin: Point3; cards: readonly Point3[]; execute: Point3 }> = {
  desktop: {
    // Just right of the box, so the cards rise clear of its SL and Entry pills.
    origin: { x: -80, y: 10, z: -40 },
    cards: [
      { x: -46, y: -250, z: 60 },
      { x: 44, y: -150, z: 45 },
      { x: 134, y: -46, z: 30 },
    ],
    // Below the last card and clear of the slab's right edge.
    execute: { x: 170, y: 60, z: 20 },
  },
  phone: {
    origin: { x: -74, y: -150, z: 100 },
    // A column right of the slab, shallow so perspective doesn't swell the cards. The cards sit
    // at their 12px text floor on every phone, so this column is a fixed size: it is set to fit
    // the plate of a 360 × 740 screen with room to spare.
    cards: [
      { x: 48, y: -143, z: 60 },
      { x: 65, y: -29, z: 50 },
      { x: 82, y: 88, z: 40 },
    ],
    execute: { x: 68, y: 175, z: 30 },
  },
};

/* ------------------------------------------------------------------ */
/* Scroll timeline (fractions of the hold)                             */
/* ------------------------------------------------------------------ */

/** Index of the step that carries the live stop-loss control. */
export const SIZING_STEP = 3;

/**
 * Each step holds still for a stretch of scroll, then the dial turns one notch while the scene
 * moves to the next beat. `turns[n]` is the turn from step n + 1 to step n + 2.
 */
export const TIMELINE = {
  /** Scroll length of the hold, in screens (the track is this + 1 screens tall). */
  holdScreens: 4.5,
  /** Scrub smoothing in seconds: a little weight, still tied to the scrollbar. */
  scrub: 0.6,
  turns: [
    { at: 0.1, duration: 0.1 },
    { at: 0.3, duration: 0.12 },
    { at: 0.54, duration: 0.14 },
    { at: 0.8, duration: 0.1 },
  ],
  /** Step 1 → 2: the screen wakes with the pasted chart. */
  paste: { at: 0.11, duration: 0.07 },
  hintOut: 0.1,
  /** Step 2 → 3: the slab lies back, the box lifts and its levels are read. */
  directionOut: 0.3,
  toB: { at: 0.3, duration: 0.14 },
  liftShadow: { at: 0.34, duration: 0.1 },
  pills: { at: 0.4, duration: 0.05, stagger: 0.025 },
  rr: { in: 0.47, out: 0.54 },
  /** Step 3 → 4: the camera pulls back and the accounts fan out of the box. */
  toC: { at: 0.54, duration: 0.16 },
  cards: { at: 0.58, stagger: 0.03, travel: 0.16, fade: 0.1 },
  /** Step 4 → 5: Execute, then every eligible account fills. */
  execute: 0.8,
  placed: { at: 0.86, duration: 0.04, stagger: 0.015 },
} as const;
