/**
 * Runs the hero phone: the master timeline plus everything around it (ambient float,
 * pointer tilt, pause when off-screen or hidden, rebuild on resize, direction changes).
 * Lives in the lazily loaded motion chunk.
 */
import { gsap } from "gsap";
import { collectRefs, type HeroPhoneRefs } from "./heroPhone.refs";
import { buildTimeline } from "./heroPhone.timeline";
import {
  DATASETS,
  LEVEL_ORDER,
  PHONE,
  TIMING,
  UPLOAD_POSE,
  type Direction,
  type SceneLabel,
} from "./heroPhone.data";

type ContextSafe = <T extends (...args: never[]) => unknown>(fn: T) => T;

export interface DriverOptions {
  direction: Direction;
  /** ?t= freeze time, or null to play. */
  freezeAt: number | null;
  contextSafe: ContextSafe;
}

export interface HeroPhoneDriver {
  timeline(): gsap.core.Timeline;
  direction(): Direction;
  setDirection(next: Direction): void;
  play(): void;
  pause(): void;
  isPaused(): boolean;
  seek(position: number | SceneLabel): void;
  setSpeed(speed: number): void;
  speed(): number;
  destroy(): void;
}

const TILT_MAX = 6;
const FLOAT_Y = 6;
const FLOAT_ROTATION = 0.6;

export function createDriver(root: HTMLElement, options: DriverOptions): HeroPhoneDriver {
  const { contextSafe } = options;
  const r: HeroPhoneRefs = collectRefs(root);
  const frozen = options.freezeAt !== null;

  let direction = options.direction;
  let master = buildTimeline(r, DATASETS[direction]);
  let speed = 1;
  let userPaused = frozen;
  let onScreen = true;
  let tabVisible = !document.hidden;
  let bridge: gsap.core.Timeline | null = null;
  let width = root.offsetWidth;
  let ambient: gsap.core.Tween[] = [];
  const ramps: gsap.core.Tween[] = [];
  const cleanups: Array<() => void> = [];

  const unit = () => root.offsetWidth / PHONE.width;

  // ------------------------------------------------------------------
  // Start from the server-rendered frame (end of Accounts) and keep going.
  // ------------------------------------------------------------------
  master.seek(options.freezeAt ?? TIMING.labels[TIMING.handoffLabel]);
  if (frozen) {
    gsap.set(r.cursorHandoff, { autoAlpha: 1 });
  } else {
    gsap.to(r.cursorHandoff, { autoAlpha: 1, duration: 0.4, delay: 0.1, ease: "power1.out" });
    buildAmbient();
  }

  // ------------------------------------------------------------------
  // Ambient float, independent of the master timeline.
  // ------------------------------------------------------------------
  function buildAmbient() {
    const progress = ambient.map((t) => t.progress());
    ambient.forEach((t) => t.kill());
    const u = unit();
    ambient = [
      gsap.fromTo(r.float, { y: -FLOAT_Y * u }, { y: FLOAT_Y * u, duration: 2.8, ease: "sine.inOut", yoyo: true, repeat: -1 }),
      gsap.fromTo(r.float, { rotation: -FLOAT_ROTATION }, { rotation: FLOAT_ROTATION, duration: 3.7, ease: "sine.inOut", yoyo: true, repeat: -1 }),
      // Shadow tightens as the phone rises, spreads as it sinks.
      gsap.fromTo(r.shadow, { scale: 0.92, opacity: 0.72 }, { scale: 1.04, opacity: 1, duration: 2.8, ease: "sine.inOut", yoyo: true, repeat: -1 }),
      gsap.fromTo(r.zonePulse, { scale: 1, autoAlpha: 0.7 }, { scale: 1.6, autoAlpha: 0, duration: TIMING.idle.pulse, ease: "power1.out", repeat: -1 }),
    ];
    // Start mid-swing (y = 0, rotation = 0) so the first frame matches the static one.
    ambient.forEach((t, i) => t.progress(progress[i] ?? (i < 3 ? 0.5 : 0)));
  }

  // ------------------------------------------------------------------
  // Pointer parallax (desktop, fine pointer only).
  // ------------------------------------------------------------------
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 1024px)");
  const tiltX = gsap.quickTo(r.tilt, "rotationX", { duration: 0.9, ease: "power3.out" });
  const tiltY = gsap.quickTo(r.tilt, "rotationY", { duration: 0.9, ease: "power3.out" });
  const bgX = r.heroBg ? gsap.quickTo(r.heroBg, "x", { duration: 1.2, ease: "power3.out" }) : null;
  const bgY = r.heroBg ? gsap.quickTo(r.heroBg, "y", { duration: 1.2, ease: "power3.out" }) : null;

  const onPointerMove = (e: PointerEvent) => {
    if (frozen || e.pointerType !== "mouse" || !finePointer.matches) return;
    const box = root.getBoundingClientRect();
    const span = (r.hero ?? root).getBoundingClientRect();
    const nx = gsap.utils.clamp(-1, 1, (e.clientX - (box.left + box.width / 2)) / (span.width / 2));
    const ny = gsap.utils.clamp(-1, 1, (e.clientY - (box.top + box.height / 2)) / (span.height / 2));
    tiltY(nx * TILT_MAX);
    tiltX(-ny * TILT_MAX);
    bgX?.(-nx * 10);
    bgY?.(-ny * 6);
  };
  const resetTilt = () => {
    tiltX(0);
    tiltY(0);
    bgX?.(0);
    bgY?.(0);
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", resetTilt);
  finePointer.addEventListener("change", resetTilt);
  cleanups.push(() => {
    window.removeEventListener("pointermove", onPointerMove);
    document.documentElement.removeEventListener("pointerleave", resetTilt);
    finePointer.removeEventListener("change", resetTilt);
  });

  // ------------------------------------------------------------------
  // Pause when off-screen or the tab is hidden; resume with a short ramp.
  // ------------------------------------------------------------------
  const applyRunState = contextSafe(() => {
    const ambientRuns = onScreen && tabVisible && !frozen;
    const masterRuns = ambientRuns && !userPaused && !bridge;
    ramps.splice(0).forEach((t) => t.kill());
    setRunning(master, masterRuns, speed);
    ambient.forEach((t) => setRunning(t, ambientRuns, 1));
  });

  function setRunning(anim: gsap.core.Animation, run: boolean, scale: number) {
    if (!run) {
      anim.pause();
      return;
    }
    if (anim.paused()) {
      anim.timeScale(0).play();
      ramps.push(gsap.to(anim, { timeScale: scale, duration: 0.5, ease: "power1.inOut" }));
    } else {
      anim.timeScale(scale);
    }
  }

  const io = new IntersectionObserver(
    ([entry]) => {
      onScreen = entry.isIntersecting;
      applyRunState();
    },
    { threshold: 0 },
  );
  io.observe(r.hero ?? root);
  const onVisibility = () => {
    tabVisible = !document.hidden;
    applyRunState();
  };
  document.addEventListener("visibilitychange", onVisibility);
  cleanups.push(() => {
    io.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
  });

  // ------------------------------------------------------------------
  // Rebuild on resize (all distances are in CSS px), keeping the playhead.
  // ------------------------------------------------------------------
  const rebuild = contextSafe((dir: Direction, time = master.time()) => {
    master.kill();
    master = buildTimeline(r, DATASETS[dir]);
    master.timeScale(speed).seek(time);
    applyRunState();
  });

  let resizeTimer = 0;
  const ro = new ResizeObserver(() => {
    const w = root.offsetWidth;
    if (Math.abs(w - width) < 0.5) return;
    width = w;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(
      contextSafe(() => {
        if (bridge) return; // the bridge rebuilds when it finishes
        rebuild(direction);
        if (!frozen) buildAmbient();
        applyRunState();
      }),
      120,
    );
  });
  ro.observe(root);
  cleanups.push(() => {
    ro.disconnect();
    window.clearTimeout(resizeTimer);
  });

  // ------------------------------------------------------------------
  // Direction change: flip the chart and replay from the Parse scene.
  // ------------------------------------------------------------------
  const setDirection = contextSafe((next: Direction) => {
    if (next === direction) return;
    const prev = direction;
    direction = next;
    bridge?.kill();
    bridge = null;

    const t = master.time();
    const landed = TIMING.labels.upload + TIMING.upload.flyAt + TIMING.upload.fly;
    const leaving = TIMING.labels.reset + TIMING.reset.swipeAt;
    if (frozen || t < landed || t >= leaving) {
      // No chart on screen to flip: swap the data in place.
      rebuild(next, t);
      return;
    }

    master.pause();
    const u = unit();
    const below = [
      r.metricsLabel,
      ...LEVEL_ORDER.map((l) => r.pills[l].flight),
      r.accountsLabel,
      r.accounts.ftmo.flight,
      r.accounts.exness.flight,
      r.btn.flight,
    ];
    const transient = [
      r.cursor,
      r.scan,
      r.boxGlow.short,
      r.boxGlow.long,
      r.cardFlash,
      r.keys,
      r.zone,
      ...LEVEL_ORDER.flatMap((l) => [r.markers[l].dot, r.markers[l].ring]),
    ];

    const flipAt = 0.62;
    const swapAt = flipAt + 0.16;
    bridge = gsap.timeline({
      defaults: { overwrite: "auto" },
      onComplete: contextSafe(() => {
        bridge = null;
        master.kill();
        master = buildTimeline(r, DATASETS[next]);
        master.timeScale(speed).seek(TIMING.labels.parse);
        applyRunState();
      }),
    });
    bridge
      .to(below, { autoAlpha: 0, y: `-=${10 * u}`, duration: 0.24, ease: "power2.in", stagger: 0.02 }, 0)
      .to(transient, { autoAlpha: 0, duration: 0.18, ease: "none" }, 0)
      .to(
        r.cardPose,
        { x: UPLOAD_POSE.dx * u, y: UPLOAD_POSE.dy * u, scale: UPLOAD_POSE.scale, rotation: 0, autoAlpha: 1, duration: 0.6, ease: "expo.inOut" },
        0.1,
      )
      .to(r.brackets, { autoAlpha: 1, scale: 1, duration: 0.4, ease: "back.out(2.4)", stagger: 0.03 }, 0.5)
      // The position box flips: the card turns edge-on, swaps chart and tags, turns back.
      .to(r.cardFlip, { rotationX: 90, transformPerspective: 700 * u, duration: 0.16, ease: "power2.in" }, flipAt)
      .set([r.cardImg[prev], r.cardTags[prev]], { autoAlpha: 0 }, swapAt)
      .set([r.cardImg[next], r.cardTags[next]], { autoAlpha: 1 }, swapAt)
      .set(r.cardFlip, { rotationX: -90 }, swapAt)
      .to(r.cardFlip, { rotationX: 0, duration: 0.5, ease: "back.out(1.7)" }, swapAt);
    LEVEL_ORDER.forEach((l) => bridge?.set(r.markers[l].group, { y: DATASETS[next].lineY[l] }, swapAt));
    applyRunState();
  });

  // ------------------------------------------------------------------
  // Public API (also used by the ?debug=1 panel).
  // ------------------------------------------------------------------
  applyRunState();

  return {
    timeline: () => master,
    direction: () => direction,
    setDirection,
    play: () => {
      userPaused = false;
      applyRunState();
    },
    pause: () => {
      userPaused = true;
      applyRunState();
    },
    isPaused: () => userPaused,
    seek: (position) => {
      master.seek(position);
    },
    setSpeed: (value) => {
      speed = value;
      applyRunState();
    },
    speed: () => speed,
    destroy: () => {
      cleanups.forEach((fn) => fn());
      bridge?.kill();
      ramps.forEach((t) => t.kill());
      ambient.forEach((t) => t.kill());
      master.kill();
    },
  };
}
