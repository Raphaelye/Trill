"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useHeroDirection } from "@/components/marketing/hero/HeroDirection";
import s from "./heroPhone.module.css";
import { cx, vars } from "./cssVars";
import { ChartFace } from "./ChartCard";
import { Cursor } from "./Cursor";
import { Keycap } from "./Keycap";
import { PhoneScreen } from "./PhoneScreen";
import { COPY, UPLOAD_POSE, type Direction } from "./heroPhone.data";

/** The animation chunk (GSAP, timeline, ambient motion). Loaded after first paint. */
const HeroPhoneMotion = dynamic(() => import("./HeroPhoneMotion"), { ssr: false });

const SIDE_BUTTONS = [
  { side: "left", y: 168, h: 22 },
  { side: "left", y: 231, h: 46 },
  { side: "left", y: 296, h: 46 },
  { side: "right", y: 236, h: 80 },
] as const;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * Decorative product demo. The server renders the static reference frame (end of the
 * Accounts scene) inside a fixed-aspect box, so there is no layout shift. After first
 * paint the motion chunk loads and continues the story from that exact frame.
 */
export function HeroPhone() {
  const { direction } = useHeroDirection();
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
  const [idle, setIdle] = useState(false);
  /** While motion runs, the markup stays on the direction it started with; GSAP swaps content. */
  const [motionDirection, setMotionDirection] = useState<Direction | null>(null);

  useEffect(() => {
    // Wait for first paint plus an idle slot before fetching the animation chunk.
    let idleId = 0;
    let timeoutId = 0;
    const raf = requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(() => setIdle(true), { timeout: 1500 });
      } else {
        timeoutId = window.setTimeout(() => setIdle(true), 300);
      }
    });
    return () => {
      cancelAnimationFrame(raf);
      if (idleId) window.cancelIdleCallback(idleId);
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, []);

  // When motion stops, its cleanup reverts GSAP's inline styles before React applies the
  // static frame for the current direction (deletions commit before sibling updates).
  const onMotionStart = useCallback((dir: Direction) => setMotionDirection(dir), []);
  const onMotionStop = useCallback(() => setMotionDirection(null), []);

  const animate = idle && !reducedMotion;
  const renderDirection = (animate && motionDirection) || direction;

  return (
    <>
      {/* data-ui: a real fragment of the product's screen, kept at its true type sizes (as in Features). */}
      <div className={s.root} ref={rootRef} aria-hidden="true" data-hero-phone="" data-ui="">
        <div className={s.stage}>
          <div className={s.shadow} data-hp="shadow" />
          <div className={s.layer} data-hp="tilt">
            <div className={s.layer} data-hp="float">
              <div className={s.layer} data-hp="bump">
                <div className={s.frame}>
                  {SIDE_BUTTONS.map((b, i) => (
                    <span
                      key={i}
                      className={cx(s.sideButton, b.side === "left" ? s.sideLeft : s.sideRight)}
                      style={vars({ y: b.y, h: b.h })}
                    />
                  ))}
                  <div className={s.bezel} />
                </div>

                <PhoneScreen direction={renderDirection} />

                <div className={s.overlay}>
                  <div
                    className={cx(s.flyer, s.hidden)}
                    data-hp="flyer"
                    style={vars({
                      x: UPLOAD_POSE.x,
                      y: UPLOAD_POSE.y,
                      w: UPLOAD_POSE.width,
                      h: UPLOAD_POSE.height,
                    })}
                  >
                    <div className={s.flyerShadow} data-hp="flyerShadow" />
                    <ChartFace direction={renderDirection} prefix="flyer" withOverlays={false} />
                  </div>
                  <Keycap />
                  <Cursor />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only">{COPY.srDescription}</p>
      {animate && (
        <HeroPhoneMotion
          rootRef={rootRef}
          direction={direction}
          onStart={onMotionStart}
          onStop={onMotionStop}
        />
      )}
    </>
  );
}
