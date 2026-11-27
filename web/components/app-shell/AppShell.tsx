import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { BrandMark } from "@/components/brand/BrandMark";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";
import { AppNav, AppNavLinks } from "./AppNav";
import { SCREENS, type ScreenId } from "./screens";
import s from "./AppShell.module.css";

/**
 * Frame for the signed-in product. Placeholder until the app UI is designed (PRD milestone 1).
 * Each page checks the session itself (`await auth.protect()`); the shell only offers log out.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className={s.shell}>
      <header className={s.bar}>
        <Link href={ROUTES.dashboard} className={s.brand} aria-label={`${BRAND_NAME} dashboard`}>
          <BrandMark className={s.brandMark} sizes="40px" />
          <span>{BRAND_NAME}</span>
        </Link>
        <Suspense fallback={<AppNavLinks pathname={null} />}>
          <AppNav />
        </Suspense>
        <span className={s.preview}>Preview</span>
        <SignOutButton redirectUrl={ROUTES.home}>
          <button type="button" className={s.signOut}>
            Log out
          </button>
        </SignOutButton>
      </header>
      <main className={s.main}>{children}</main>
    </div>
  );
}

/** Stands in for a screen that is not designed yet, listing what PRD says it will hold. */
export function ScreenPlaceholder({ screen }: { screen: ScreenId }) {
  const { label, prd, contains } = SCREENS[screen];
  return (
    <section className={s.placeholder} aria-labelledby="screen-title">
      <h1 id="screen-title">{label}</h1>
      <p className={s.note}>Not designed yet. Planned in PRD {prd}.</p>
      <ul>
        {contains.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
