"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SCENES, TIMING } from "./heroPhone.data";
import type { HeroPhoneDriver } from "./heroPhone.driver";
import s from "./DebugPanel.module.css";

const SPEEDS = [0.25, 0.5, 1] as const;

/** ?debug=1 — play/pause, scrubber, scene jumps and speed. Dev builds only. */
export default function DebugPanel({ driver }: { driver: HeroPhoneDriver }) {
  const [time, setTime] = useState(0);
  const [paused, setPaused] = useState(driver.isPaused());
  const [speed, setSpeed] = useState(driver.speed());
  // Uncontrolled slider: the playhead is written straight to the DOM every frame. A
  // controlled value re-rendered at 60fps swallowed React's onChange for user input.
  const sliderRef = useRef<HTMLInputElement>(null);
  const scrubbing = useRef(false);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const t = driver.timeline().time();
      setTime(t);
      if (sliderRef.current && !scrubbing.current) sliderRef.current.value = String(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [driver]);

  const current = [...SCENES].reverse().find((label) => time >= TIMING.labels[label]) ?? "idle";

  const togglePlay = () => {
    if (driver.isPaused()) driver.play();
    else driver.pause();
    setPaused(driver.isPaused());
  };

  return createPortal(
    <div className={s.panel} role="region" aria-label="Hero phone timeline debugger">
      <div className={s.row}>
        <button type="button" className={s.btn} onClick={togglePlay}>
          {paused ? "Play" : "Pause"}
        </button>
        <output className={s.time}>
          {time.toFixed(2)}s · {current}
        </output>
      </div>
      <input
        ref={sliderRef}
        className={s.range}
        type="range"
        min={0}
        max={TIMING.loop}
        step={0.01}
        defaultValue={0}
        aria-label="Scrub timeline"
        onPointerDown={() => (scrubbing.current = true)}
        onPointerUp={() => (scrubbing.current = false)}
        onInput={(e) => {
          driver.pause();
          setPaused(true);
          driver.seek(Number(e.currentTarget.value));
        }}
      />
      <div className={s.row}>
        {SCENES.map((label) => (
          <button
            key={label}
            type="button"
            className={s.chip}
            aria-pressed={current === label}
            onClick={() => driver.seek(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={s.row}>
        <span className={s.label}>Speed</span>
        {SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            className={s.chip}
            aria-pressed={speed === value}
            onClick={() => {
              driver.setSpeed(value);
              setSpeed(value);
            }}
          >
            {value}×
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
