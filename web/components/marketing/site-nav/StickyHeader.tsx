"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Fixed header that toggles data-scrolled once the page leaves the very top; the CSS morphs
 * the bar into a floating blurred pill from that attribute. The attribute is written straight
 * to the DOM (no React state), so scrolling never re-renders, and the inline script in
 * components/marketing/landing/InitialScroll.tsx can set it before the first paint on a direct visit
 * to "/features" etc.
 */
export function StickyHeader({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const header = ref.current;
    if (!header) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      header.toggleAttribute("data-scrolled", window.scrollY > 8);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <header ref={ref} className={className} data-site-header="" suppressHydrationWarning>
      {children}
    </header>
  );
}
