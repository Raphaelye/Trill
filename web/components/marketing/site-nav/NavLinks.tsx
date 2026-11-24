"use client";

import { useEffect, useRef, useState } from "react";
import { SectionLink } from "@/components/marketing/landing/SectionLink";
import { SECTIONS, type SectionId } from "@/components/marketing/landing/sections";
import s from "./SiteNav.module.css";

/**
 * The section links plus a pill that slides behind the link of the section in view
 * (scroll spy). Nothing is highlighted over the hero.
 */
export function NavLinks() {
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const previous = useRef<SectionId | null>(null);
  const [active, setActive] = useState<SectionId | null>(null);

  // The section crossing a line just above the middle of the viewport is the active one.
  useEffect(() => {
    const sections = SECTIONS.map((x) => document.getElementById(x.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (sections.length === 0) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        setActive(SECTIONS.find((x) => visible.has(x.id))?.id ?? null);
      },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  // Position the indicator under the active link; keep it in place on resize.
  useEffect(() => {
    const nav = navRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return;

    const place = () => {
      const link = active ? nav.querySelector<HTMLElement>(`[data-section="${active}"]`) : null;
      if (!link) return;
      nav.style.setProperty("--x", `${link.offsetLeft}px`);
      nav.style.setProperty("--w", `${link.offsetWidth}px`);
    };

    // Appearing from nothing: fade in where it lands instead of sliding in from the left.
    if (active && !previous.current) {
      indicator.style.transitionProperty = "opacity";
      place();
      void indicator.offsetWidth;
      indicator.style.transitionProperty = "";
    } else {
      place();
    }
    previous.current = active;

    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active]);

  return (
    <nav ref={navRef} className={s.links} aria-label="Primary">
      <span
        ref={indicatorRef}
        className={s.indicator}
        data-on={active ? "" : undefined}
        aria-hidden="true"
      />
      {SECTIONS.map((section) => (
        <SectionLink
          key={section.id}
          anchor={section.id}
          className={s.link}
          data-section={section.id}
          aria-current={active === section.id ? "location" : undefined}
        >
          {section.label}
        </SectionLink>
      ))}
    </nav>
  );
}
