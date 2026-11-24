"use client";

import { useHeroDirection } from "./HeroDirection";
import s from "./DirectionToggle.module.css";
import type { Direction } from "@/components/marketing/hero-phone/heroPhone.data";

const OPTIONS: ReadonlyArray<{ value: Direction; label: string }> = [
  { value: "long", label: "Long" },
  { value: "short", label: "Short" },
];

/**
 * Long | Short segmented control. Real buttons with aria-pressed; the cyan indicator
 * slides between them on a spring (clip-path transition, so the radius never distorts).
 */
export function DirectionToggle() {
  const { direction, setDirection } = useHeroDirection();

  return (
    <div className={s.row}>
      <span className={s.label} id="direction-label">
        Direction:
      </span>
      <div className={s.track} role="group" aria-labelledby="direction-label" data-active={direction}>
        <span className={s.indicator} aria-hidden="true" />
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={s.option}
            data-option={option.value}
            aria-pressed={direction === option.value}
            onClick={() => setDirection(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
