import type { ReactNode } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { BrandMark } from "@/components/brand/BrandMark";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";
import { GlassCandles } from "./GlassCandles";
import s from "./AuthShell.module.css";

const CAPTIONS = ["Paste your chart.", "Check the numbers.", "Execute on your accounts."] as const;

/**
 * Frame for log in, sign up and the Google return page (app/(auth)/layout.tsx), after the moodboard's
 * "auth design" reference: the glass-candle scene fills the page on the brand's silver
 * gradient, and the form card floats on the right. Below 1024px only the form shows.
 * Being a layout, it stays mounted between the auth pages, so the scene doesn't restart.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className={s.page}>
      <header className={s.topbar}>
        <Link href={ROUTES.home} className={s.brand} aria-label={`${BRAND_NAME} home`}>
          <BrandMark className={s.brandMark} sizes="48px" priority />
          <span>{BRAND_NAME}</span>
        </Link>
        <Link href={ROUTES.home} className={s.back}>
          <HugeiconsIcon icon={ArrowLeft01Icon} size={18} aria-hidden="true" />
          Back to site
        </Link>
      </header>

      <main className={s.card}>
        <div className={s.cardBody}>{children}</div>
        <footer className={s.cardFooter}>
          <span>© {BRAND_NAME}</span>
          <nav aria-label="Legal">
            <Link href={ROUTES.terms}>Terms</Link>
            <Link href={ROUTES.privacy}>Privacy</Link>
          </nav>
        </footer>
      </main>

      <div className={s.scene}>
        <GlassCandles />
      </div>

      <div className={s.story}>
        <p className={s.statement}>
          Chart in.
          <br />
          Trades out.
        </p>
        <p className="sr-only">{CAPTIONS.join(" ")}</p>
        <div className={s.captions} aria-hidden="true">
          <span className={s.captionStack}>
            {CAPTIONS.map((caption) => (
              <span key={caption} className={s.caption}>
                {caption}
              </span>
            ))}
            <span className={s.captionStill}>Paste, check, execute.</span>
          </span>
          <span className={s.dots}>
            {CAPTIONS.map((caption) => (
              <span key={caption} className={s.dot} />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The card's heading block. `intro` may stream in later (e.g. the plan from ?plan=). */
export function AuthHeading({ title, intro }: { title: string; intro: ReactNode }) {
  return (
    <header className={s.heading}>
      <h1>{title}</h1>
      {intro}
    </header>
  );
}

export function AuthIntro({ children }: { children: ReactNode }) {
  return <p className={s.intro}>{children}</p>;
}

/** "New to Trill? Create an account" and the like, under the form. */
export function AuthSwitch({ prompt, href, action }: { prompt: string; href: string; action: string }) {
  return (
    <p className={s.switch}>
      {prompt} <Link href={href}>{action}</Link>
    </p>
  );
}
