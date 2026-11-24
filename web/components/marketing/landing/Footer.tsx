import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { BrandMark } from "@/components/brand/BrandMark";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";
import { BackToTopLink } from "./BackToTopLink";
import { SectionLink } from "./SectionLink";
import { SECTIONS } from "./sections";
import s from "./Footer.module.css";

const FOOTER_CONTENT = {
  description: "Turn chart screenshots into orders on your MT4 or MT5 accounts.",
  explore: "Explore",
  legal: "Legal",
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  backToTop: "Back to top",
  rights: "All rights reserved.",
} as const;

/** Site footer for every marketing page (app/(marketing)/layout.tsx). */
export function Footer() {
  return (
    <footer className={s.footer} aria-labelledby="footer-title">
      <div className={s.inner}>
        <h2 className="sr-only" id="footer-title">
          {BRAND_NAME} footer
        </h2>
        <div className={s.top}>
          <div className={s.brand}>
            <SectionLink anchor="top" className={s.brandLink} aria-label={`${BRAND_NAME} home`}>
              <BrandMark className={s.brandMark} sizes="52px" />
              <span>{BRAND_NAME}</span>
            </SectionLink>
            <p>{FOOTER_CONTENT.description}</p>
          </div>
          <nav className={s.footerNav} aria-label="Footer">
            <div className={s.linkGroup}>
              <h3>{FOOTER_CONTENT.explore}</h3>
              {SECTIONS.map((section) => (
                <SectionLink key={section.id} anchor={section.id} className={s.footerLink}>
                  {section.label}
                </SectionLink>
              ))}
            </div>
            <div className={s.linkGroup}>
              <h3>{FOOTER_CONTENT.legal}</h3>
              <Link href={ROUTES.terms} className={s.footerLink}>
                {FOOTER_CONTENT.terms}
              </Link>
              <Link href={ROUTES.privacy} className={s.footerLink}>
                {FOOTER_CONTENT.privacy}
              </Link>
            </div>
          </nav>
        </div>
        <div className={s.bottom}>
          <p>© {BRAND_NAME}. {FOOTER_CONTENT.rights}</p>
          <BackToTopLink className={s.topLink}>
            <span>{FOOTER_CONTENT.backToTop}</span>
            <HugeiconsIcon icon={ArrowUp01Icon} size={18} aria-hidden="true" />
          </BackToTopLink>
        </div>
        <BrandMark
          className={s.watermark}
          sizes="(max-width: 700px) 90vw, 680px"
          aria-hidden="true"
        />
      </div>
    </footer>
  );
}
