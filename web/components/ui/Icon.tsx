import { HugeiconsIcon, type HugeiconsIconProps } from "@hugeicons/react";

/**
 * A Hugeicons glyph as decoration: hidden from screen readers, so the control it sits in
 * must carry the words (visible text or an aria-label). Every app icon goes through here.
 */
export function Icon({ size = 20, strokeWidth = 1.8, ...props }: HugeiconsIconProps) {
  return (
    <HugeiconsIcon size={size} strokeWidth={strokeWidth} aria-hidden="true" focusable="false" {...props} />
  );
}
