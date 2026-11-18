import Image from "next/image";
import { SectionLink } from "@/components/landing/SectionLink";
import { NavLinks } from "./NavLinks";
import { StickyHeader } from "./StickyHeader";
import s from "./SiteNav.module.css";

/**
 * Site header, rendered once in the root layout and fixed to the top of the window.
 * At the top of the page it sits exactly where the Figma reference puts it over the hero;
 * once the page scrolls it morphs into a floating blurred pill (see SiteNav.module.css).
 * Below 1024px the section links are hidden and visitors simply scroll; there is no menu.
 */
export function SiteNav() {
  return (
    <StickyHeader className={s.header}>
      <div className={s.bar}>
        <SectionLink anchor="top" className={s.brand} aria-label="Trill home">
          <Image
            className={s.brandMark}
            src="/hero/logo.png"
            width={470}
            height={333}
            sizes="64px"
            alt=""
            loading="eager"
            fetchPriority="high"
          />
          <span className={s.brandName}>Trill</span>
        </SectionLink>
        <NavLinks />
        <a className={s.cta} href="#get-started">
          Get Started
        </a>
      </div>
    </StickyHeader>
  );
}
