import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
import { SectionLink } from "@/components/marketing/landing/SectionLink";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";
import { NavLinks } from "./NavLinks";
import { StickyHeader } from "./StickyHeader";
import s from "./SiteNav.module.css";

/**
 * Marketing header, rendered once by app/(marketing)/layout.tsx and fixed to the top of the window.
 * At the top of the page it sits exactly where the Figma reference puts it over the hero;
 * once the page scrolls it morphs into a floating blurred pill (see SiteNav.module.css).
 * Over the landing's dark hero it turns ivory (the "dark" tone in SiteNav.module.css).
 * Below 1024px the section links are hidden and visitors simply scroll; there is no menu.
 */
export function SiteNav() {
  return (
    <StickyHeader className={s.header}>
      <div className={s.bar}>
        <SectionLink anchor="top" className={s.brand} aria-label={`${BRAND_NAME} home`}>
          {/* Both tones load, stacked; CSS crossfades to the light one over the dark hero. */}
          <span className={s.markSlot}>
            <BrandMark className={s.brandMark} sizes="64px" loading="eager" fetchPriority="high" />
            <BrandMark
              className={`${s.brandMark} ${s.brandMarkLight}`}
              tone="light"
              sizes="64px"
              loading="eager"
              fetchPriority="high"
            />
          </span>
          <span className={s.brandName}>{BRAND_NAME}</span>
        </SectionLink>
        <NavLinks />
        <Link href={ROUTES.signup} className={s.cta}>
          Get Started
        </Link>
      </div>
    </StickyHeader>
  );
}
