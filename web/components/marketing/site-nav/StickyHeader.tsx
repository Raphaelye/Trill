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
      // Over a dark hero the bar turns ivory; the CSS covers the top of the page on its own
      // (body:has), this covers the scrolled pill until the dark ground ends. That is the hero's
      // bottom edge, or a [data-tone-end] marker further down when the dark fades out slowly
      // (How It Works' intro). Read both rects before writing either attribute, so a frame never
      // forces layout twice.
      const hero = document.querySelector('[data-hero][data-tone="dark"]');
      const toneEnd = hero && document.querySelector("[data-tone-end]");
      const bar = header.firstElementChild;
      const darkEnd = toneEnd ? toneEnd.getBoundingClientRect().top : hero?.getBoundingClientRect().bottom;
      const overHero = darkEnd !== undefined && bar !== null && darkEnd > bar.getBoundingClientRect().bottom - 8;
      header.toggleAttribute("data-scrolled", window.scrollY > 8);
      header.toggleAttribute("data-over-hero", overHero);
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
