"use client";

import { useEffect } from "react";
import { anchorFromPathname, titleFor, type SectionId } from "./sections";

/**
 * Opening "/features" directly: an inline script scrolls to the section while the HTML is
 * still parsing, before the first paint, so the hero never flashes first
 * (pattern from Next's "Preventing flash before hydration" guide). The script only runs on
 * the server-rendered HTML; on the client it renders as inert text/plain.
 *
 * It also keeps the tab title in step with the path on back/forward. The browser restores
 * the scroll position of those history entries itself.
 */
export function InitialScroll({ section }: { section: SectionId | null }) {
  useEffect(() => {
    const onPopState = () => {
      const anchor = anchorFromPathname(window.location.pathname);
      if (anchor) document.title = titleFor(anchor);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (!section) return null;

  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{
        // Also switch the fixed header to its scrolled pill so it doesn't morph on arrival.
        __html: `document.getElementById(${JSON.stringify(section)})?.scrollIntoView({block:"start"});document.querySelector("[data-site-header]")?.setAttribute("data-scrolled","")`,
      }}
    />
  );
}
