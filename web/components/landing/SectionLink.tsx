"use client";

import type { ComponentProps, MouseEvent } from "react";
import { isLandingMounted, scrollToAnchor } from "./scroll";
import { hrefFor, titleFor, type Anchor } from "./sections";

type Props = { anchor: Anchor } & Omit<ComponentProps<"a">, "href" | "onClick">;

/**
 * A real link to "/features" etc. On the landing page a plain click scrolls to the section
 * and pushes the path instead of loading a page, so the hero keeps running. Modified clicks
 * (new tab, etc.) and clicks from any other page fall through to normal navigation.
 */
export function SectionLink({ anchor, ...rest }: Props) {
  const href = hrefFor(anchor);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!isLandingMounted()) return;

    event.preventDefault();
    if (window.location.pathname !== href) window.history.pushState(null, "", href);
    document.title = titleFor(anchor);
    scrollToAnchor(anchor, true);
  }

  return <a {...rest} href={href} onClick={onClick} />;
}
