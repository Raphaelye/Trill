import type { Direction } from "./heroPhone.data";

/**
 * Dev tooling (?debug=1 panel, ?t= freeze, ?dir=) is compiled out of production builds,
 * unless the build sets NEXT_PUBLIC_HERO_DEVTOOLS=1 (useful for screenshotting a build).
 */
export const DEV_TOOLS =
  process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_HERO_DEVTOOLS === "1";

export interface DevParams {
  debug: boolean;
  /** ?t=SECONDS: seek the timeline there and pause (no float, no tilt). */
  t: number | null;
  /** ?dir=long|short: starting direction. */
  dir: Direction | null;
}

export function readDevParams(): DevParams {
  if (!DEV_TOOLS || typeof window === "undefined") return { debug: false, t: null, dir: null };
  const q = new URLSearchParams(window.location.search);
  const t = q.get("t");
  const dir = q.get("dir");
  const seconds = t === null ? NaN : Number(t);
  return {
    debug: q.get("debug") === "1",
    t: Number.isFinite(seconds) ? seconds : null,
    dir: dir === "long" || dir === "short" ? dir : null,
  };
}
