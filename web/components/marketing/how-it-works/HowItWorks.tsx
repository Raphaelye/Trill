"use client";

import Image from "next/image";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Scene } from "./Scene";
import s from "./HowItWorks.module.css";
import {
  ACCOUNTS,
  COPY,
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

/**
 * How It Works: a pinned scroll story in three steps beside a 3D scene of the chart, plus one
 * live control. Moving the stop loss resizes every account with the real sizing maths.
 *
 * The server renders the finished composition. With script and motion allowed, CSS turns the
 * section into a tall track with a sticky stage, and the motion chunk scrubs the scene.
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

  return (
    <section
      ref={rootRef}
      id="how-it-works"
      className={s.hiw}
      aria-labelledby="how-it-works-title"
      tabIndex={-1}
      style={{ "--hold": TIMELINE.holdScreens } as CSSProperties}
    >
      <div className={s.track} data-hiw="track">
        <div className={s.stage} data-hiw="stage">
          <div className={s.copy}>
            <h2 id="how-it-works-title" className={s.title}>
              {COPY.title.map((line, i) => (
                <span key={line} className={`${s.titleLine} ${i === 1 ? s.titleMuted : ""}`}>
                  <span data-hiw="line">{line}</span>
                  {i === 0 ? " " : null}
                </span>
              ))}
            </h2>

            <div className={s.stepsTimeline} aria-hidden="true">
              <span className={s.timelineTrack} />
              <span className={s.timelineFill} data-hiw="progress" />
              {COPY.steps.map((step, i) => (
                <span
                  key={step.title}
                  className={s.timelineMark}
                  data-step={i + 1}
                  style={{ left: `${(i / (COPY.steps.length - 1)) * 100}%` }}
                />
              ))}
            </div>
            <ol className={s.steps} aria-label="How it works">
              {COPY.steps.map((step, i) => (
                <li key={step.title} className={s.step} data-hiw="step" data-step={i + 1}>
                  <div data-hiw="stepIn">
                    <h3 className={s.stepTitle}>{step.title}</h3>
                    <p className={s.stepText}>{step.text}</p>
                    {i === COPY.steps.length - 1 && (
                      <StopControl stop={stop} onChange={setStop} sizings={sizings} />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className={s.viewport} data-hiw="viewport" data-ui="" aria-hidden="true">
            <Image className={s.plate} src="/hero/bg.jpg" width={450} height={300} sizes="50vw" alt="" />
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
function scrollToLastStep(control: HTMLElement) {
  const stage = control.closest<HTMLElement>('[data-hiw="stage"]');
  const track = control.closest<HTMLElement>('[data-hiw="track"]');
  if (!stage?.dataset.step || stage.dataset.step === String(COPY.steps.length) || !track) return;
  const span = track.offsetHeight - window.innerHeight;
  if (span <= 0) return;
  const top = track.getBoundingClientRect().top + window.scrollY;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: top + span * 0.92, behavior: reduce ? "auto" : "smooth" });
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
          if (e.currentTarget.matches(":focus-visible")) scrollToLastStep(e.currentTarget);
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
