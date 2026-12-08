"use client";

import Image from "next/image";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Scene } from "./Scene";
import s from "./HowItWorks.module.css";
import {
  ACCOUNTS,
  COPY,
  SIZING_STEP,
  STOP_RANGE,
  TIMELINE,
  TRADE,
  formatLots,
  formatPrice,
  riskReward,
  sizeAccount,
  stopZoneHeight,
  type Sizing,
} from "./howItWorks.data";

/** "01" … "05": the dial's marks, as in the reference the user chose (an explicit override of the no-numbering rule). taste-skill-ignore: user-chosen dial numbering */
const stepNumber = (index: number) => String(index + 1).padStart(2, "0"); // taste-skill-ignore: the dial's 01–05, user-chosen

/**
 * How It Works. The section opens on a long fade out of the graphite hero, carrying the heading;
 * then a pinned scroll story: a dial on the left turns through the five steps while the 3D scene
 * on the right plays each one. One live control: moving the stop loss resizes every account with
 * the real sizing maths.
 *
 * The server renders the finished composition. With script and motion allowed, CSS turns the
 * track into a tall scroll with a sticky stage, and the motion chunk scrubs the dial and scene.
 * The scene's slab and box are redrawn in WebGL (howItWorks.gl.ts) once the section is near.
 */
export function HowItWorks() {
  const rootRef = useRef<HTMLElement>(null);
  const [stop, setStop] = useState<number>(TRADE.stopLoss);

  const sizings = useMemo(() => ACCOUNTS.map((a) => sizeAccount(a, stop)), [stop]);
  const executeCount = sizings.filter((x) => x.eligible).length;

  // Load the scroll motion once the page has painted. gsap.matchMedia inside it handles
  // reduced motion and the desktop/phone switch; browsers without (scripting) get the static page.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !window.matchMedia("(scripting: enabled)").matches) return;
    let destroy: (() => void) | null = null;
    let cancelled = false;
    import("./howItWorks.motion").then(({ createHowItWorksMotion }) => {
      if (!cancelled) destroy = createHowItWorksMotion(root);
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, []);

  // The WebGL scene (three.js) loads only as the section comes within a couple of screens.
  useEffect(() => {
    const root = rootRef.current;
    const viewport = root?.querySelector<HTMLElement>('[data-hiw="viewport"]');
    const canvas = root?.querySelector<HTMLCanvasElement>('[data-hiw="gl"]');
    const tilt = root?.querySelector<HTMLElement>('[data-hiw="tilt"]');
    const world = root?.querySelector<HTMLElement>('[data-hiw="world"]');
    if (!viewport || !canvas || !tilt || !world) return;
    let destroy: (() => void) | null = null;
    let cancelled = false;
    // Set up in idle time, so creating the context never lands in the middle of a scroll frame.
    const whenIdle = (fn: () => void) => {
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 600 });
      else setTimeout(fn, 60);
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        import("./howItWorks.gl").then(({ createSceneGL }) =>
          whenIdle(() => {
            if (cancelled) return;
            const gl = createSceneGL({ viewport, canvas, tilt, world }, () => {
              viewport.dataset.gl = "on";
            });
            destroy = gl ? () => gl.destroy() : null;
          }),
        );
      },
      { rootMargin: "200% 0px" },
    );
    near.observe(viewport);
    return () => {
      cancelled = true;
      near.disconnect();
      destroy?.();
      delete viewport.dataset.gl;
    };
  }, []);

  return (
    <section
      ref={rootRef}
      id="how-it-works"
      className={s.hiw}
      aria-labelledby="how-it-works-title"
      tabIndex={-1}
      style={{ "--hold": TIMELINE.holdScreens } as CSSProperties}
    >
      {/* The hero's graphite fades out here. The marker is where the site header turns back
          from ivory to ink (components/marketing/site-nav/StickyHeader.tsx). */}
      <div className={s.intro} data-hiw="intro">
        <span className={s.toneEnd} data-tone-end="" aria-hidden="true" />
        <h2 id="how-it-works-title" className={s.title}>
          {COPY.title.map((line, i) => (
            <span key={line} className={s.titleLine}>
              <span data-hiw="line">{line}</span>
              {i === 0 ? " " : null}
            </span>
          ))}
        </h2>
        <p className={s.lede} data-hiw="lede">
          {COPY.lede}
        </p>
      </div>

      <div className={s.track} data-hiw="track">
        <div className={s.stage} data-hiw="stage">
          <div className={s.dialArea}>
            <div className={s.dial} data-hiw="dial" aria-hidden="true">
              <div className={s.wheel} data-hiw="wheel">
                <svg className={s.arc} viewBox="0 0 100 100" preserveAspectRatio="none">
                  <circle cx="50" cy="50" r="49.9" vectorEffect="non-scaling-stroke" />
                </svg>
                {COPY.steps.map((step, i) => (
                  <span key={step.title} className={s.mark} style={{ "--i": i } as CSSProperties}>
                    <span className={s.markDot} />
                    <span className={s.markNum}>{stepNumber(i)}</span>
                  </span>
                ))}
              </div>
            </div>

            <ol className={s.steps} aria-label="How it works">
              {COPY.steps.map((step, i) => (
                <li key={step.title} className={s.step} data-hiw="step" data-step={i + 1}>
                  <div className={s.stepIn} data-hiw="stepIn">
                    <span className={s.stepNum} aria-hidden="true">
                      {stepNumber(i)}
                    </span>
                    <div className={s.stepBody}>
                      <h3 className={s.stepTitle}>{step.title}</h3>
                      <p className={s.stepText}>{step.text}</p>
                      {i === SIZING_STEP && <StopControl stop={stop} onChange={setStop} sizings={sizings} />}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className={s.viewport} data-hiw="viewport" data-ui="" aria-hidden="true">
            <Image className={s.plate} src="/hero/bg.jpg" width={450} height={300} sizes="50vw" alt="" />
            <canvas className={s.gl} data-hiw="gl" />
            <Scene
              stop={stop}
              stopZone={stopZoneHeight(stop)}
              rr={riskReward(stop)}
              sizings={sizings}
              executeCount={executeCount}
            />
          </div>
          <p className="sr-only">{COPY.srScene}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * Keyboard focus on the stop control before the story reaches its step: scroll to that step, so
 * the accounts it resizes are on screen. Only in the live layout (the stage carries data-step).
 */
function scrollToSizingStep(control: HTMLElement) {
  const stage = control.closest<HTMLElement>('[data-hiw="stage"]');
  const track = control.closest<HTMLElement>('[data-hiw="track"]');
  const step = String(SIZING_STEP + 1);
  if (!stage?.dataset.step || stage.dataset.step === step || !track) return;
  const span = track.offsetHeight - window.innerHeight;
  if (span <= 0) return;
  // Halfway through the hold between the turn into this step and the turn out of it.
  const into = TIMELINE.turns[SIZING_STEP - 1];
  const out = TIMELINE.turns[SIZING_STEP];
  const at = (into.at + into.duration + out.at) / 2;
  const top = track.getBoundingClientRect().top + window.scrollY;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: top + span * at, behavior: reduce ? "auto" : "smooth" });
}

function StopControl({
  stop,
  onChange,
  sizings,
}: {
  stop: number;
  onChange: (stop: number) => void;
  sizings: readonly Sizing[];
}) {
  const id = useId();
  const distance = formatPrice(Math.abs(stop - TRADE.entry));
  const summary = sizings
    .map((x) => `${x.account.name}: ${x.eligible ? `${formatLots(x.lots)} lots` : `skipped, ${COPY.skipReason.toLowerCase()}`}`)
    .join(". ");

  // Announce the result once the thumb settles, not on every step of a drag.
  const [announced, setAnnounced] = useState("");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = window.setTimeout(() => setAnnounced(summary), 450);
    return () => window.clearTimeout(timer);
  }, [summary]);

  return (
    <div className={s.control}>
      <label className={s.controlLabel} htmlFor={id}>
        {COPY.stopLabel}
      </label>
      <input
        id={id}
        className={s.range}
        type="range"
        min={STOP_RANGE.min}
        max={STOP_RANGE.max}
        step={STOP_RANGE.step}
        value={stop}
        aria-valuetext={`${formatPrice(stop)}, ${distance} above entry`}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) scrollToSizingStep(e.currentTarget);
        }}
      />
      <output className={s.controlValue} htmlFor={id}>
        {formatPrice(stop)}
      </output>
      <span className="sr-only" aria-live="polite">
        {announced}
      </span>
    </div>
  );
}
