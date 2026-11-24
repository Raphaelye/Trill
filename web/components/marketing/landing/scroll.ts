import type { Anchor } from "./sections";

/** The landing page's <main> carries data-landing (components/marketing/landing/Landing.tsx). */
export function isLandingMounted(): boolean {
  return document.querySelector("[data-landing]") !== null;
}

/**
 * Scrolls to a section (or the top) and moves focus there, as a native anchor jump would,
 * so keyboard and screen reader users continue from the section.
 */
export function scrollToAnchor(anchor: Anchor, smooth: boolean): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = smooth && !reduceMotion ? "smooth" : "auto";

  if (anchor === "top") {
    window.scrollTo({ top: 0, behavior });
    return;
  }

  const section = document.getElementById(anchor);
  if (!section) return;
  section.scrollIntoView({ behavior, block: "start" });
  section.focus({ preventScroll: true });
}
