import type { CSSProperties } from "react";

/** Inline CSS custom properties, e.g. vars({ x: 24.5, y: 479.5 }) → { "--x": 24.5, "--y": 479.5 }. */
export function vars(values: Record<string, number | string>): CSSProperties {
  const style: Record<string, number | string> = {};
  for (const [key, value] of Object.entries(values)) style[`--${key}`] = value;
  return style as CSSProperties;
}

/** Joins class names, skipping falsy ones. */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}
