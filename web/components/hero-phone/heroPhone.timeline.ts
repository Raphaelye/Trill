/**
 * The hero phone's master timeline: one GSAP timeline with a label per scene.
 *
 * Rules that keep it seekable (debug scrubber, ?t=, looping, direction replays):
 * - sceneIdle sets every animated property at t = 0, so any frame can be rebuilt from zero.
 * - After that only `set` and `to` are used, so each property's values form one
 *   continuous chain (GSAP restores the recorded start values when seeking backwards).
 *   The exception is odometer digits, which use fromTo with raw values that continue
 *   the previous tween's end (see `odometer`).
 * - No callbacks drive visuals (seek() suppresses them); odometers use modifiers instead.
 * - Only transform, opacity/visibility, clip-path, filter and SVG stroke-dashoffset change.
 */
import { gsap } from "gsap";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import {
  ACCOUNTS,
  CHART,
  CHART_HEIGHT,
  LAYOUT,
  LEVEL_ORDER,
  ODO_STRIP_LENGTH,
  odometerPosition,
  PATHS,
  PHONE,
  SPIN_STRIP_LENGTH,
  SVG_LENGTHS,
  TIMING,
  UPLOAD_POSE,
  type Dataset,
  type Direction,
  type LevelKey,
} from "./heroPhone.data";
import type { HeroPhoneRefs } from "./heroPhone.refs";

gsap.registerPlugin(MotionPathPlugin);

type Timeline = gsap.core.Timeline;
interface Point {
  x: number;
  y: number;
}

interface Ctx {
  r: HeroPhoneRefs;
  d: Dataset;
  /** Design px → CSS px at the phone's current size. */
  U: (n: number) => number;
  P: (p: Point) => Point;
}

const L = TIMING.labels;
const DIRECTIONS: readonly Direction[] = ["short", "long"];
const PILL_TILT: Record<LevelKey, number> = { entry: -9, sl: 7, tp: -6 };
/** Sideways bow of each pill's flight (fraction of distance; sign picks the side). */
const PILL_BEND: Record<LevelKey, number> = { entry: 0.24, sl: -0.2, tp: 0.26 };

export function buildTimeline(refs: HeroPhoneRefs, data: Dataset): Timeline {
  const u = refs.root.offsetWidth / PHONE.width;
  const c: Ctx = {
    r: refs,
    d: data,
    U: (n) => n * u,
    P: (p) => ({ x: p.x * u, y: p.y * u }),
  };

  const tl = gsap.timeline({
    paused: true,
    repeat: -1,
    defaults: { ease: "power3.out", duration: 0.4, lazy: false },
  });

  sceneIdle(tl, c);
  sceneUpload(tl, c);
  sceneParse(tl, c);
  sceneReview(tl, c);
  sceneAccounts(tl, c);
  sceneExecute(tl, c);
  sceneSuccess(tl, c);
  sceneReset(tl, c);

  // Pin the loop length. A tween that overruns would silently lengthen the loop.
  tl.set({}, {}, TIMING.loop);
  if (process.env.NODE_ENV !== "production" && Math.abs(tl.duration() - TIMING.loop) > 1e-6) {
    throw new Error(`HeroPhone timeline is ${tl.duration()}s, expected ${TIMING.loop}s`);
  }
  return tl;
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

/** Marker on a chart line, in screen design px, with the card at its final pose. */
export function markerPoint(d: Dataset, level: LevelKey): Point {
  return {
    x: LAYOUT.chart.x + (CHART.markerX / CHART.width) * LAYOUT.chart.width,
    y: LAYOUT.chart.y + (d.lineY[level] / CHART.height) * CHART_HEIGHT,
  };
}

function pillCenter(level: LevelKey): Point {
  const p = LAYOUT.pills[level];
  return { x: p.x + LAYOUT.pill.width / 2, y: p.y + LAYOUT.pill.height / 2 };
}

function hoverPoint(level: LevelKey): Point {
  const c = pillCenter(level);
  return { x: c.x + PATHS.cursor.hover.x, y: c.y + PATHS.cursor.hover.y };
}

/** Pill flight start: its marker on the chart, relative to the pill's resting centre. */
function pillStart(d: Dataset, level: LevelKey): Point {
  const m = markerPoint(d, level);
  const c = pillCenter(level);
  return { x: m.x - c.x, y: m.y - c.y };
}

/** Cubic Bézier from a to b that bows sideways by bend × distance (an arc, not a line). */
function arc(a: Point, b: Point, bend: number): Point[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const nx = -dy * bend;
  const ny = dx * bend;
  return [
    a,
    { x: a.x + dx * 0.3 + nx, y: a.y + dy * 0.3 + ny },
    { x: a.x + dx * 0.78 + nx * 0.55, y: a.y + dy * 0.78 + ny * 0.55 },
    b,
  ];
}

function along(c: Ctx, points: Point[]) {
  return { path: points.map(c.P), type: "cubic" as const };
}

function zoneClip(c: Ctx, mode: "full" | "card"): string {
  const { U } = c;
  if (mode === "full") return `inset(0px 0px 0px 0px round ${U(LAYOUT.zone.radius)}px)`;
  const top = UPLOAD_POSE.y - LAYOUT.zone.y;
  const left = UPLOAD_POSE.x - LAYOUT.zone.x;
  const right = LAYOUT.zone.width - left - UPLOAD_POSE.width;
  const bottom = LAYOUT.zone.height - top - UPLOAD_POSE.height;
  return `inset(${U(top)}px ${U(right)}px ${U(bottom)}px ${U(left)}px round ${U(4)}px)`;
}

function revealClip(c: Ctx, radius: number): string {
  const { x, y } = PATHS.reveal;
  return `circle(${c.U(radius)}px at ${c.U(x - LAYOUT.zone.x)}px ${c.U(y - LAYOUT.zone.y)}px)`;
}

function buttonClip(c: Ctx, mode: "pill" | "circle"): string {
  const { width, height } = LAYOUT.button;
  const side = mode === "pill" ? 0 : (width - height) / 2;
  return `inset(0px ${c.U(side)}px 0px ${c.U(side)}px round ${c.U(height / 2)}px)`;
}

/** Cyan wake-up wipe, centred where the button is nearest the FTMO tap. */
function wipeClip(c: Ctx, radius: number): string {
  const x = PATHS.cursor.ftmoTap.x - LAYOUT.button.x;
  return `circle(${c.U(radius)}px at ${c.U(x)}px 0px)`;
}

/** Time at which an eased 0→1 tween reaches `value` (for syncing to the scan line). */
function easeTimeAt(ease: gsap.EaseFunction, value: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (ease(mid) < value) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function digitsOf(value: string): number[] {
  return value.replace(/\D/g, "").split("").map(Number);
}

/* ------------------------------------------------------------------ */
/* Digit rollers                                                       */
/* ------------------------------------------------------------------ */

/** Seconds tick: hold, then roll in the last quarter of each second. */
const STEP_TICK = (f: number) => {
  const t = Math.min(1, Math.max(0, (f - 0.72) / 0.28));
  return t * t * (3 - 2 * t);
};
const SMOOTH_TICK = (f: number) => f;

function odoPercent(raw: number, place: number, tick: (f: number) => number): number {
  const pos = odometerPosition(raw, place, tick);
  const wrapped = pos - 10 * Math.floor(pos / 10);
  return -(wrapped / ODO_STRIP_LENGTH) * 100;
}

/**
 * Mechanical odometer: every column tweens the same raw total and a modifier maps it to
 * that column's strip position. Modifiers run on every render, including seeks.
 */
function odometer(
  tl: Timeline,
  strips: HTMLElement[],
  from: number,
  to: number,
  vars: gsap.TweenVars,
  position: number,
  tick: (f: number) => number,
) {
  for (const strip of strips) {
    const place = Number(strip.dataset.place) || 1;
    tl.fromTo(
      strip,
      { yPercent: from },
      {
        ...vars,
        yPercent: to,
        immediateRender: false,
        modifiers: { yPercent: gsap.utils.unitize((raw: number) => odoPercent(raw, place, tick)) },
      },
      position,
    );
  }
}

/** Raw odometer total for a decimal string: "2.67" → 267. */
function odoTotal(value: string): number {
  return Number(value.replace(/\D/g, ""));
}

/** Cursor press: squeeze about the tip and flash the logo's click ticks. */
function press(tl: Timeline, c: Ctx, at: number) {
  const { r } = c;
  tl.to(r.cursorPress, { scale: 0.82, duration: 0.08, ease: "power2.out" }, at);
  tl.to(r.cursorPress, { scale: 1, duration: 0.36, ease: "back.out(2.5)" }, at + 0.1);
  tl.set(r.cursorTicks, { autoAlpha: 1, scale: 0.6 }, at + 0.04);
  tl.to(r.cursorTicks, { autoAlpha: 0, scale: 1.3, duration: 0.4, ease: "power2.out" }, at + 0.045);
}

/** Small whole-phone bump on impacts. */
function bump(tl: Timeline, c: Ctx, at: number, amount: number) {
  tl.to(c.r.bump, { scale: 1 + amount, duration: 0.1, ease: "power2.out" }, at);
  tl.to(c.r.bump, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.55)" }, at + 0.1);
}

/* ------------------------------------------------------------------ */
/* Scene 0: Idle (0.0 – 0.8)                                           */
/* ------------------------------------------------------------------ */

/** Logo and an empty dashed upload zone. Defines every element's state at t = 0. */
function sceneIdle(tl: Timeline, c: Ctx) {
  const { r, d, U } = c;
  const at = L.idle;
  tl.addLabel("idle", at);
  const set = (targets: gsap.TweenTarget, vars: gsap.TweenVars) => tl.set(targets, vars, at);

  set(r.bump, { scale: 1 });
  set(r.content, { y: 0 });
  set(r.stopwatch, { scale: 1 });
  set(r.stopwatchTint, { autoAlpha: 0 });
  set(r.stopwatchStrips, { y: 0, yPercent: 0 });

  set(r.zone, { autoAlpha: 1, clipPath: revealClip(c, PATHS.reveal.radius) });
  set(r.zoneInner, { clipPath: zoneClip(c, "full") });
  set(r.zoneDashed, { autoAlpha: 1 });
  set(r.zoneSolid, { autoAlpha: 0 });
  set(r.zoneHint, { autoAlpha: 1, scale: 1 });

  set(r.keys, { autoAlpha: 0, scale: 0.6, y: U(12), rotation: -9 });
  set(r.keyFaces, { y: 0, scaleX: 1, scaleY: 1 });

  for (const dir of DIRECTIONS) {
    const on = dir === d.direction ? 1 : 0;
    set([r.cardImg[dir], r.flyerImg[dir], r.cardTags[dir], r.flyerTags[dir]], { autoAlpha: on });
    set(r.boxGlow[dir], { autoAlpha: 0 });
  }
  set(r.flyer, {
    autoAlpha: 0,
    x: U(PATHS.flyer.start.x),
    y: U(PATHS.flyer.start.y),
    scale: 1.15,
    rotation: 8,
    filter: "blur(2px)",
  });
  set(r.flyerShadow, { opacity: 1 });
  set(r.cardPose, {
    autoAlpha: 0,
    transformOrigin: "0 0",
    x: U(UPLOAD_POSE.dx),
    y: U(UPLOAD_POSE.dy),
    scale: UPLOAD_POSE.scale,
    rotation: 0,
  });
  set(r.cardSquash, { scaleX: 1, scaleY: 1 });
  set(r.cardFlip, { rotationX: 0 });
  set([r.cardShadow, r.cardFlash], { autoAlpha: 0 });
  set(r.brackets, { autoAlpha: 0, scale: 1.4 });
  set(r.scan, { autoAlpha: 0, y: 0 });
  for (const level of LEVEL_ORDER) {
    const m = r.markers[level];
    set(m.group, { y: d.lineY[level] });
    set(m.dot, { autoAlpha: 0, scale: 0, svgOrigin: "0 0" });
    set(m.ring, { autoAlpha: 0, scale: 0.4, svgOrigin: "0 0" });
  }

  set(r.metricsLabel, { autoAlpha: 0, x: U(-14) });
  for (const level of LEVEL_ORDER) {
    const p = r.pills[level];
    const start = pillStart(d, level);
    set(p.flight, { autoAlpha: 0, x: U(start.x), y: U(start.y), scale: 0.25, rotation: PILL_TILT[level] });
    set(p.squash, { scaleX: 1, scaleY: 1 });
    set(p.lift, { y: 0 });
    set([p.shadow, p.ripple], { autoAlpha: 0, scale: 1 });
    set(p.badge, { autoAlpha: 0, scale: 0 });
    if (p.dot) set(p.dot, { autoAlpha: 1 });
    set(p.strips, { y: 0, yPercent: 0 });
  }
  set(r.pencil, { autoAlpha: 0 });

  set(r.accountsLabel, { autoAlpha: 0, y: U(12) });
  for (const account of ACCOUNTS) {
    const a = r.accounts[account.id];
    set(a.flight, { autoAlpha: 0, y: U(72), rotation: account.id === "ftmo" ? -3 : 3 });
    set(a.squash, { scaleX: 1, scaleY: 1 });
    set(a.dim, { opacity: 0.6 });
    set(a.ring, { autoAlpha: 0 });
    set(a.meta, { autoAlpha: 0, y: U(6) });
    set(a.filled, { autoAlpha: 0, y: U(8) });
    set(a.lotsStrips, { y: 0, yPercent: 0 });
    set(a.chk.gray, { autoAlpha: 1 });
    set(a.chk.fill, { autoAlpha: 0, scale: 0, svgOrigin: "10.5 10.5" });
    set(a.chk.circle, { autoAlpha: 0, strokeDashoffset: SVG_LENGTHS.checkCircle });
    set(a.chk.markWhite, { autoAlpha: 0, strokeDashoffset: SVG_LENGTHS.checkMark });
    set(a.chk.markCyan, { autoAlpha: 0 });
  }

  set(r.btn.flight, { autoAlpha: 0, y: U(26) });
  set(r.btn.squash, { scaleX: 1, scaleY: 1 });
  set(r.btn.shape, { clipPath: buttonClip(c, "pill") });
  set(r.btn.cyan, { clipPath: wipeClip(c, 0) });
  set(r.btn.labelIdle, { autoAlpha: 1, yPercent: 0 });
  set(r.btn.labelReady, { autoAlpha: 0, yPercent: 100, scale: 1 });
  set(r.btn.labelDone, { autoAlpha: 0, scale: 0.9 });
  set(r.btn.countStrips, { y: 0, yPercent: 0 });
  set(r.btn.spinner, { autoAlpha: 0, rotation: 0, scale: 1 });
  set(r.btn.arc, { strokeDashoffset: SVG_LENGTHS.spinner * 0.92 });
  set(r.btn.check, { autoAlpha: 0, scale: 1 });
  set(r.btn.checkPath, { strokeDashoffset: SVG_LENGTHS.buttonCheck });
  set(r.btn.particles, { autoAlpha: 0, x: 0, y: 0, rotation: 0, scaleX: 1 });

  set(r.cursor, { autoAlpha: 0, x: U(PATHS.cursor.enter.x), y: U(PATHS.cursor.enter.y) });
  set(r.cursorPress, { scale: 1 });
  set(r.cursorTicks, { autoAlpha: 0, scale: 0.6, svgOrigin: "0 0" });
  set(r.home, { autoAlpha: 0, y: 0 });
  set(r.revealRing, { autoAlpha: 0, scale: 0 });
}

/* ------------------------------------------------------------------ */
/* Scene 1: Upload (0.8 – 2.6)                                         */
/* ------------------------------------------------------------------ */

/** Ctrl V, the screenshot flies in on an arc, lands with a squash and gets "snapped". */
function sceneUpload(tl: Timeline, c: Ctx) {
  const { r, U } = c;
  const T = TIMING.upload;
  const at = L.upload;
  tl.addLabel("upload", at);

  // Keycaps pop in, then each face presses: squash down, spring back.
  tl.to(r.keys, { autoAlpha: 1, duration: 0.16, ease: "power1.out" }, at + T.keysIn);
  tl.to(r.keys, { scale: 1, y: 0, rotation: -4, duration: 0.5, ease: "back.out(1.7)" }, at + T.keysIn);
  r.keyFaces.forEach((face, i) => {
    const t = at + T.keysPress + i * 0.07;
    tl.to(face, { y: U(3.5), scaleX: 1.05, scaleY: 0.92, duration: 0.09, ease: "power2.in" }, t);
    tl.to(face, { y: 0, scaleX: 1, scaleY: 1, duration: 0.5, ease: "elastic.out(1, 0.55)" }, t + 0.1);
  });
  tl.to(r.keys, { autoAlpha: 0, y: U(-10), scale: 0.92, duration: 0.3, ease: "power2.in" }, at + T.keysOut);

  // The screenshot travels an arc from outside the phone's top-right corner.
  const fly = at + T.flyAt;
  const land = fly + T.fly;
  const { start, via } = PATHS.flyer;
  tl.to(r.flyer, { autoAlpha: 1, duration: 0.12, ease: "none" }, fly);
  tl.to(
    r.flyer,
    {
      motionPath: { path: [c.P(start), c.P(via), { x: 0, y: 0 }], curviness: 1.15 },
      duration: T.fly,
      ease: "power3.out",
    },
    fly,
  );
  tl.to(r.flyer, { scale: 1, duration: T.fly, ease: "power2.out" }, fly);
  tl.to(r.flyer, { rotation: -1.5, duration: T.fly * 0.78, ease: "power2.out" }, fly);
  tl.to(r.flyer, { rotation: 0, duration: 0.3, ease: "power1.inOut" }, fly + T.fly * 0.78);
  tl.to(r.flyer, { filter: "blur(0px)", duration: T.fly * 0.7, ease: "power2.out" }, fly);
  tl.to(r.flyerShadow, { opacity: 0.18, duration: T.fly, ease: "power2.in" }, fly);

  // Impact: hand over to the in-screen card (same pose), squash and rebound.
  tl.set(r.flyer, { autoAlpha: 0 }, land);
  tl.set(r.cardPose, { autoAlpha: 1 }, land);
  tl.set(r.cardShadow, { autoAlpha: 0.18 }, land);
  tl.to(r.cardShadow, { autoAlpha: 0, duration: 0.45, ease: "power2.out" }, land + 0.01);
  tl.to(r.cardSquash, { scaleX: 1.08, scaleY: 0.9, duration: 0.08, ease: "power2.out" }, land);
  tl.to(r.cardSquash, { scaleX: 1, scaleY: 1, duration: 0.6, ease: "elastic.out(1, 0.55)" }, land + 0.08);
  bump(tl, c, land, 0.015);

  // The dashed zone turns solid, tightens to the card and disappears under it.
  tl.to(r.zoneHint, { autoAlpha: 0, scale: 0.92, duration: 0.18, ease: "power2.in" }, land - 0.14);
  // Border flashes solid at full size, then the fill tightens (clip radius 22 → 4) under the card.
  tl.to(r.zoneDashed, { autoAlpha: 0, duration: 0.1, ease: "none" }, land);
  tl.to(r.zoneSolid, { autoAlpha: 1, duration: 0.08, ease: "none" }, land);
  tl.to(r.zoneSolid, { autoAlpha: 0, duration: 0.14, ease: "power1.in" }, land + 0.1);
  tl.to(r.zoneInner, { clipPath: zoneClip(c, "card"), duration: 0.36, ease: "expo.inOut" }, land + 0.06);
  tl.to(r.zone, { autoAlpha: 0, duration: 0.15, ease: "power1.in" }, land + 0.32);

  // Viewfinder brackets snap onto the corners with a quick cyan flash.
  const snap = land + T.bracketsDelay;
  tl.to(r.brackets, { autoAlpha: 1, duration: 0.08, ease: "none", stagger: 0.03 }, snap);
  tl.to(r.brackets, { scale: 1, duration: 0.42, ease: "back.out(2.6)", stagger: 0.03 }, snap);
  tl.to(r.cardFlash, { autoAlpha: 1, duration: 0.06, ease: "none" }, snap + 0.05);
  tl.to(r.cardFlash, { autoAlpha: 0, duration: 0.35, ease: "power2.out" }, snap + 0.11);
}

/* ------------------------------------------------------------------ */
/* Scene 2: Parse (2.6 – 4.8)                                          */
/* ------------------------------------------------------------------ */

/** Scan, markers, squeeze, then the three values fly out of the chart into Metrics. */
function sceneParse(tl: Timeline, c: Ctx) {
  const { r, d, U } = c;
  const T = TIMING.parse;
  const at = L.parse;
  tl.addLabel("parse", at);

  // Scan line sweeps top to bottom; the position box brightens as it passes.
  const travel = CHART.height + 20;
  const scanEase = "power2.inOut";
  tl.to(r.scan, { autoAlpha: 1, duration: 0.12, ease: "none" }, at);
  tl.to(r.scan, { y: travel, duration: T.scan, ease: scanEase }, at);
  tl.to(r.scan, { autoAlpha: 0, duration: 0.15, ease: "power1.in" }, at + T.scan - 0.12);
  const ease = gsap.parseEase(scanEase);
  const glowIn = at + easeTimeAt(ease, d.box.y0 / travel) * T.scan;
  const glowOut = at + easeTimeAt(ease, d.box.y1 / travel) * T.scan;
  const glow = r.boxGlow[d.direction];
  tl.to(glow, { autoAlpha: 0.14, duration: (glowOut - glowIn) * 0.45, ease: "sine.inOut" }, glowIn);
  tl.to(glow, { autoAlpha: 0, duration: (glowOut - glowIn) * 0.75, ease: "sine.inOut" }, glowIn + (glowOut - glowIn) * 0.45);

  // Target markers pop onto the SL, Entry and TP lines, top to bottom, with ring pulses.
  const byHeight = [...LEVEL_ORDER].sort((a, b) => d.lineY[a] - d.lineY[b]);
  byHeight.forEach((level, i) => {
    const t = at + T.markersAt + i * T.markerStagger;
    const m = r.markers[level];
    tl.to(m.dot, { autoAlpha: 1, duration: 0.05, ease: "none" }, t);
    tl.to(m.dot, { scale: 1, duration: 0.38, ease: "back.out(2.4)" }, t);
    tl.set(m.ring, { autoAlpha: 0.9, scale: 0.4 }, t);
    tl.to(m.ring, { autoAlpha: 0, scale: 2.8, duration: 0.65, ease: "power2.out" }, t + 0.005);
  });

  // Anticipation (a small push the other way), then squeeze up to make room.
  const sq = at + T.squeezeAt;
  tl.to(
    r.cardPose,
    { x: U(UPLOAD_POSE.dx + 2), y: U(UPLOAD_POSE.dy + 5), scale: UPLOAD_POSE.scale * 1.012, duration: T.anticipation, ease: "power2.out" },
    sq,
  );
  tl.to(r.cardPose, { x: 0, y: 0, scale: 1, duration: T.squeeze, ease: "expo.inOut" }, sq + T.anticipation);
  tl.to(r.brackets, { autoAlpha: 0, scale: 1.2, duration: 0.25, ease: "power2.in", stagger: 0.02 }, sq + 0.06);

  tl.to(r.metricsLabel, { autoAlpha: 1, x: 0, duration: 0.45, ease: "power3.out" }, at + T.labelAt);

  // Pills launch from their markers along arcs, land with a squash, digits spin into place.
  LEVEL_ORDER.forEach((level, i) => {
    const t = at + T.pillsAt + i * T.pillStagger;
    const p = r.pills[level];
    const m = r.markers[level];
    const start = pillStart(d, level);
    tl.to(m.dot, { autoAlpha: 0, scale: 0, duration: 0.2, ease: "power2.in" }, t);
    tl.to(p.flight, { autoAlpha: 1, duration: 0.1, ease: "none" }, t);
    tl.to(p.flight, { motionPath: along(c, arc(start, { x: 0, y: 0 }, PILL_BEND[level])), duration: T.pillFlight, ease: "power3.out" }, t);
    tl.to(p.flight, { scale: 1, duration: T.pillFlight * 0.9, ease: "power2.out" }, t);
    tl.to(p.flight, { rotation: 0, duration: T.pillFlight, ease: "power2.out" }, t);

    const landAt = t + T.pillFlight * 0.72;
    tl.to(p.squash, { scaleX: 1.1, scaleY: 0.88, duration: 0.08, ease: "power2.out" }, landAt);
    tl.to(p.squash, { scaleX: 1, scaleY: 1, duration: 0.5, ease: "elastic.out(1, 0.55)" }, landAt + 0.08);

    digitsOf(d.values[level]).forEach((digit, j) => {
      tl.to(
        p.strips[j],
        { yPercent: -((10 + digit) / SPIN_STRIP_LENGTH) * 100, duration: T.digitSpin, ease: "power3.out" },
        t + T.digitsDelay + j * T.digitStagger,
      );
    });
  });
}

/* ------------------------------------------------------------------ */
/* Scene 3: Review (4.8 – 6.4)                                         */
/* ------------------------------------------------------------------ */

/** The cursor checks each value: lift, verified badge; a pencil hints SL is editable. */
function sceneReview(tl: Timeline, c: Ctx) {
  const { r, U } = c;
  const T = TIMING.review;
  const at = L.review;
  tl.addLabel("review", at);

  tl.to(r.cursor, { autoAlpha: 1, duration: 0.15, ease: "none" }, at);
  tl.to(r.cursor, { motionPath: along(c, arc(PATHS.cursor.enter, hoverPoint("entry"), 0.18)), duration: T.cursorIn, ease: "power3.out" }, at);

  LEVEL_ORDER.forEach((level, i) => {
    const p = r.pills[level];
    const t = at + T.hoverAt[i];
    if (i > 0) {
      const prev = LEVEL_ORDER[i - 1];
      tl.to(r.cursor, { motionPath: along(c, arc(hoverPoint(prev), hoverPoint(level), -0.22)), duration: T.move, ease: "power2.inOut" }, t - T.move);
    }
    tl.to(p.lift, { y: U(-2), duration: 0.22, ease: "power2.out" }, t);
    tl.to(p.shadow, { autoAlpha: 1, duration: 0.22, ease: "power2.out" }, t);
    tl.to(p.badge, { autoAlpha: 1, duration: 0.05, ease: "none" }, t + 0.08);
    tl.to(p.badge, { scale: 1, duration: 0.38, ease: "back.out(2.2)" }, t + 0.08);

    const leave = i < LEVEL_ORDER.length - 1 ? at + T.hoverAt[i + 1] - T.move + 0.05 : t + 0.5;
    tl.to(p.lift, { y: 0, duration: 0.25, ease: "power2.inOut" }, leave);
    tl.to(p.shadow, { autoAlpha: 0, duration: 0.25, ease: "power2.inOut" }, leave);
  });

  // SL: the status dot gives way to a pencil while hovered.
  const sl = r.pills.sl;
  const slIn = at + T.hoverAt[1];
  const slOut = at + T.hoverAt[2] - T.move;
  if (sl.dot) tl.to(sl.dot, { autoAlpha: 0, duration: 0.15, ease: "none" }, slIn);
  tl.to(r.pencil, { autoAlpha: 1, duration: 0.2, ease: "power1.out" }, slIn + 0.05);
  tl.to(r.pencil, { autoAlpha: 0, duration: 0.18, ease: "power1.in" }, slOut);
  if (sl.dot) tl.to(sl.dot, { autoAlpha: 1, duration: 0.2, ease: "none" }, slOut + 0.12);

  // Last pill: a quick ring ripple.
  const tp = r.pills.tp;
  const rippleAt = at + T.hoverAt[2] + 0.12;
  tl.set(tp.ripple, { autoAlpha: 0.85, scale: 1 }, rippleAt);
  tl.to(tp.ripple, { autoAlpha: 0, scale: 1.16, duration: 0.6, ease: "power2.out" }, rippleAt + 0.005);

  // Verified badges clear before the reference frame.
  tl.to(
    LEVEL_ORDER.map((l) => r.pills[l].badge),
    { autoAlpha: 0, scale: 0.5, duration: 0.25, ease: "power2.in", stagger: 0.06 },
    at + T.badgesOutAt,
  );
}

/* ------------------------------------------------------------------ */
/* Scene 4: Accounts (6.4 – 8.8)                                       */
/* ------------------------------------------------------------------ */

/** Accounts rise in, lots count up, FTMO is tapped and selected, Execute wakes up. */
function sceneAccounts(tl: Timeline, c: Ctx) {
  const { r } = c;
  const T = TIMING.accounts;
  const at = L.accounts;
  tl.addLabel("accounts", at);

  tl.to(r.accountsLabel, { autoAlpha: 1, y: 0, duration: 0.45, ease: "power3.out" }, at + T.labelAt);

  ACCOUNTS.forEach((account, i) => {
    const a = r.accounts[account.id];
    const t = at + T.cardsAt + i * T.cardStagger;
    tl.to(a.flight, { autoAlpha: 1, duration: 0.18, ease: "none" }, t);
    tl.to(a.flight, { y: 0, rotation: 0, duration: T.cardDrop, ease: "back.out(1.3)" }, t);
    const landAt = t + T.cardDrop * 0.55;
    tl.to(a.squash, { scaleX: 1.04, scaleY: 0.95, duration: 0.08, ease: "power2.out" }, landAt);
    tl.to(a.squash, { scaleX: 1, scaleY: 1, duration: 0.5, ease: "elastic.out(1, 0.55)" }, landAt + 0.08);

    odometer(tl, a.lotsStrips, 0, odoTotal(account.lots), { duration: T.lotsCount, ease: "power2.out" }, at + T.lotsAt + i * T.cardStagger, SMOOTH_TICK);
    tl.to(a.meta, { autoAlpha: 1, y: 0, duration: 0.3, ease: "power2.out" }, at + T.metaAt + i * T.cardStagger);
  });

  // Disabled Execute button arrives with the cards.
  tl.to(r.btn.flight, { autoAlpha: 1, y: 0, duration: 0.5, ease: "back.out(1.4)" }, at + T.buttonAt);

  // Cursor glides to FTMO and presses: 0.96 → 1.03 → 1.
  const tap = PATHS.cursor.ftmoTap;
  tl.to(r.cursor, { motionPath: along(c, arc(hoverPoint("tp"), tap, -0.2)), duration: 0.5, ease: "power3.inOut" }, at + T.cursorAt);
  const pr = at + T.pressAt;
  press(tl, c, pr);
  const f = r.accounts.ftmo;
  tl.to(f.squash, { scale: 0.96, duration: 0.1, ease: "power2.out" }, pr);
  tl.to(f.squash, { scale: 1.03, duration: 0.15, ease: "power2.out" }, pr + 0.1);
  tl.to(f.squash, { scale: 1, duration: 0.4, ease: "elastic.out(1, 0.55)" }, pr + 0.25);

  // Selected: undim, ring flash, check circle draws and fills, then settles to the
  // reference look (cyan outline and tick on white).
  const sel = pr + 0.06;
  tl.to(f.dim, { opacity: 1, duration: 0.25, ease: "power1.out" }, sel);
  tl.to(f.ring, { autoAlpha: 1, duration: 0.15, ease: "power1.out" }, sel);
  tl.to(f.ring, { autoAlpha: 0, duration: 0.4, ease: "power2.in" }, sel + 0.3);
  tl.to(f.chk.gray, { autoAlpha: 0, duration: 0.12, ease: "none" }, sel);
  tl.set(f.chk.circle, { autoAlpha: 1 }, sel);
  tl.to(f.chk.circle, { strokeDashoffset: 0, duration: 0.35, ease: "power2.out" }, sel + 0.005);
  tl.to(f.chk.fill, { autoAlpha: 1, duration: 0.05, ease: "none" }, sel + 0.12);
  tl.to(f.chk.fill, { scale: 1, duration: 0.3, ease: "back.out(2.2)" }, sel + 0.12);
  tl.set(f.chk.markWhite, { autoAlpha: 1 }, sel + 0.2);
  tl.to(f.chk.markWhite, { strokeDashoffset: 0, duration: 0.25, ease: "power2.out" }, sel + 0.205);
  tl.to(f.chk.fill, { autoAlpha: 0, scale: 0, duration: 0.25, ease: "power2.in" }, sel + 0.5);
  tl.to(f.chk.markWhite, { autoAlpha: 0, duration: 0.15, ease: "none" }, sel + 0.55);
  tl.to(f.chk.markCyan, { autoAlpha: 1, duration: 0.15, ease: "none" }, sel + 0.55);

  // Execute wakes: a cyan circular wipe from the side nearest the tap, label flips,
  // and the "1" rolls in like the digits.
  const wake = at + T.wakeAt;
  const wipeRadius = Math.hypot(LAYOUT.button.width - (tap.x - LAYOUT.button.x), LAYOUT.button.height) + 4;
  tl.to(r.btn.cyan, { clipPath: wipeClip(c, wipeRadius), duration: 0.55, ease: "power2.inOut" }, wake);
  tl.to(r.btn.labelIdle, { yPercent: -100, autoAlpha: 0, duration: 0.3, ease: "power2.in" }, wake + 0.05);
  tl.to(r.btn.labelReady, { autoAlpha: 1, duration: 0.1, ease: "none" }, wake + 0.2);
  tl.to(r.btn.labelReady, { yPercent: 0, duration: 0.45, ease: "back.out(1.6)" }, wake + 0.2);
  odometer(tl, r.btn.countStrips, 0, 1, { duration: 0.4, ease: "back.out(2)" }, wake + 0.22, SMOOTH_TICK);
}

/* ------------------------------------------------------------------ */
/* Scene 5: Execute (8.8 – 11.2)                                       */
/* ------------------------------------------------------------------ */

/** Press, morph to a circle with a progress ring, check + burst, expand to "Order placed". */
function sceneExecute(tl: Timeline, c: Ctx) {
  const { r, U } = c;
  const T = TIMING.execute;
  const at = L.execute;
  tl.addLabel("execute", at);

  tl.to(r.cursor, { motionPath: along(c, arc(PATHS.cursor.ftmoTap, PATHS.cursor.buttonTap, 0.28)), duration: T.cursorMove, ease: "power3.inOut" }, at);
  const pr = at + T.pressAt;
  press(tl, c, pr);
  tl.to(r.btn.squash, { scaleX: 0.92, scaleY: 0.9, duration: 0.1, ease: "power2.out" }, pr);
  tl.to(r.btn.squash, { scaleX: 1, scaleY: 1, duration: 0.5, ease: "elastic.out(1, 0.55)" }, pr + 0.12);

  // Width collapses to height (clip-path, no layout), label fades.
  tl.to(r.btn.labelReady, { autoAlpha: 0, scale: 0.9, duration: 0.15, ease: "power2.in" }, at + T.morphAt - 0.04);
  tl.to(r.btn.shape, { clipPath: buttonClip(c, "circle"), duration: 0.45, ease: "expo.inOut" }, at + T.morphAt);

  // Spinning progress ring that completes.
  const spin = at + T.spinAt;
  tl.to(r.btn.spinner, { autoAlpha: 1, duration: 0.15, ease: "none" }, spin);
  tl.to(r.btn.spinner, { rotation: 600, duration: T.spin + 0.1, ease: "power1.inOut" }, spin);
  tl.to(r.btn.arc, { strokeDashoffset: 0, duration: T.spin, ease: "power2.inOut" }, spin);

  // Ring becomes a drawn check, particles burst, the phone bumps.
  const check = at + T.checkAt;
  tl.to(r.btn.spinner, { autoAlpha: 0, scale: 0.6, duration: 0.18, ease: "power2.in" }, check - 0.05);
  tl.set(r.btn.check, { autoAlpha: 1 }, check);
  tl.to(r.btn.checkPath, { strokeDashoffset: 0, duration: 0.3, ease: "power2.out" }, check + 0.005);
  const { count, from, to } = PATHS.burst;
  r.btn.particles.forEach((particle, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2 + (i % 2 ? 0.16 : 0);
    const reach = to + (i % 3) * 4;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    tl.set(particle, { autoAlpha: 1, x: U(cos * from), y: U(sin * from), rotation: (angle * 180) / Math.PI, scaleX: 1 }, check + 0.02);
    tl.to(particle, { autoAlpha: 0, x: U(cos * reach), y: U(sin * reach), scaleX: 0.3, duration: 0.55, ease: "power3.out" }, check + 0.025);
  });
  bump(tl, c, check, 0.012);

  // Back to a pill reading "Order placed"; FTMO shows Filled.
  const expand = at + T.expandAt;
  tl.to(r.btn.check, { autoAlpha: 0, scale: 0.7, duration: 0.18, ease: "power2.in" }, expand);
  tl.to(r.btn.shape, { clipPath: buttonClip(c, "pill"), duration: 0.5, ease: "expo.inOut" }, expand);
  tl.to(r.btn.labelDone, { autoAlpha: 1, scale: 1, duration: 0.35, ease: "back.out(1.6)" }, expand + 0.22);
  tl.to(r.cursor, { motionPath: along(c, arc(PATHS.cursor.buttonTap, PATHS.cursor.rest, 0.2)), duration: 0.5, ease: "power2.inOut" }, expand + 0.05);

  const f = r.accounts.ftmo;
  const filled = at + T.filledAt;
  tl.to(f.meta, { autoAlpha: 0, y: U(-6), duration: 0.22, ease: "power2.in" }, filled);
  tl.to(f.filled, { autoAlpha: 1, y: 0, duration: 0.4, ease: "back.out(1.7)" }, filled + 0.15);
}

/* ------------------------------------------------------------------ */
/* Scene 6: Success (11.2 – 12.4)                                      */
/* ------------------------------------------------------------------ */

/**
 * Hold on the placed order. The stopwatch chip has ticked since the upload and stops
 * when the order fills (≈ 00:38, the headline's "under 60 seconds").
 */
function sceneSuccess(tl: Timeline, c: Ctx) {
  const { r } = c;
  const { start, stop, seconds } = TIMING.stopwatch;
  tl.addLabel("success", L.success);

  odometer(tl, r.stopwatchStrips, 0, seconds, { duration: stop - start, ease: "none" }, start, STEP_TICK);
  tl.to(r.stopwatchTint, { autoAlpha: 1, duration: 0.25, ease: "power1.out" }, stop);
  tl.to(r.stopwatch, { scale: 1.1, duration: 0.12, ease: "power2.out" }, stop);
  tl.to(r.stopwatch, { scale: 1, duration: 0.6, ease: "elastic.out(1, 0.5)" }, stop + 0.12);
}

/* ------------------------------------------------------------------ */
/* Scene 6b: Reset (12.4 – 14.0)                                       */
/* ------------------------------------------------------------------ */

/** Home-indicator swipe, staggered exits, cyan circular reveal back to the empty zone. */
function sceneReset(tl: Timeline, c: Ctx) {
  const { r, U } = c;
  const T = TIMING.reset;
  const at = L.reset;
  tl.addLabel("reset", at);

  tl.to(r.cursor, { autoAlpha: 0, x: U(PATHS.cursor.exit.x), y: U(PATHS.cursor.exit.y), duration: 0.4, ease: "power2.in" }, at);

  const swipe = at + T.swipeAt;
  tl.to(r.home, { autoAlpha: 1, duration: 0.15, ease: "none" }, at);
  tl.to(r.home, { y: U(-40), duration: 0.45, ease: "power3.in" }, swipe);
  tl.to(r.home, { autoAlpha: 0, duration: 0.12, ease: "none" }, swipe + 0.33);
  tl.to(r.content, { y: U(-60), duration: 0.55, ease: "power3.in" }, swipe);

  const exits = [
    r.cardPose,
    r.metricsLabel,
    r.pills.entry.flight,
    r.pills.sl.flight,
    r.pills.tp.flight,
    r.accountsLabel,
    r.accounts.ftmo.flight,
    r.accounts.exness.flight,
    r.btn.flight,
  ];
  exits.forEach((el, i) => {
    tl.to(
      el,
      { autoAlpha: 0, y: U(-30), scale: 0.86, rotation: i % 2 ? 3 : -3, duration: T.exit, ease: "power2.in" },
      swipe + i * T.exitStagger,
    );
  });

  // Stopwatch rolls back to 00:00.
  odometer(tl, r.stopwatchStrips, TIMING.stopwatch.seconds, 0, { duration: 0.55, ease: "power2.inOut" }, at + 0.2, SMOOTH_TICK);
  tl.to(r.stopwatchTint, { autoAlpha: 0, duration: 0.3, ease: "power1.in" }, at + 0.2);

  // Once every exit has finished, put the (invisible) content layer back.
  const exitsDone = swipe + (exits.length - 1) * T.exitStagger + T.exit;
  tl.set(r.content, { y: 0 }, exitsDone + 0.01);

  // The empty upload zone (outside the content layer) is revealed behind an expanding
  // cyan ring while the last cards are still leaving. The end state equals t = 0.
  const reveal = at + T.revealAt;
  const prep = reveal - 0.01;
  const revealEase = "power3.inOut";
  tl.set(r.zone, { autoAlpha: 1, clipPath: revealClip(c, 0) }, prep);
  tl.set(r.zoneInner, { clipPath: zoneClip(c, "full") }, prep);
  tl.set(r.zoneDashed, { autoAlpha: 1 }, prep);
  tl.set(r.zoneSolid, { autoAlpha: 0 }, prep);
  tl.set(r.zoneHint, { autoAlpha: 1, scale: 1 }, prep);
  tl.to(r.zone, { clipPath: revealClip(c, PATHS.reveal.radius), duration: T.reveal, ease: revealEase }, reveal);
  tl.set(r.revealRing, { autoAlpha: 1 }, reveal);
  tl.to(r.revealRing, { scale: 1, duration: T.reveal, ease: revealEase }, reveal + 0.005);
  tl.to(r.revealRing, { autoAlpha: 0, duration: 0.3, ease: "power1.in" }, reveal + T.reveal - 0.25);
}

/** Label times, for the debug panel. */
export const SCENE_TIMES = L;
