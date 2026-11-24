"use client";

import type { ComponentProps, MouseEvent } from "react";
import { HOME_TITLE } from "@/lib/brand";
import { isLandingMounted, scrollToAnchor } from "./scroll";

type Props = Omit<ComponentProps<"a">, "href" | "onClick">;

/**
 * Scrolls the current page to the top. On the landing page it also puts "/" back in the
 * address bar, as the nav links do. Without JavaScript, "#top" scrolls to the top natively.
 */
export function BackToTopLink(props: Props) {
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (isLandingMounted() && window.location.pathname !== "/") {
      window.history.pushState(null, "", "/");
      document.title = HOME_TITLE;
    }
    scrollToAnchor("top", true);
  }

  return <a {...props} href="#top" onClick={onClick} />;
}
