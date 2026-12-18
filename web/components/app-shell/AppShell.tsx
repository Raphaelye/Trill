import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
import { getExecutionPaused } from "@/lib/app-data/queries";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";
import { AccountMenu } from "./AccountMenu";
import { ActivityPing } from "./ActivityPing";
import { DesktopNav, DesktopNavLinks, TabBar, TabBarLinks } from "./AppNav";
import { ExecutionPill, ExecutionProvider, PausedBanner } from "./Execution";
import { PendingBackendProvider } from "./PendingBackend";
import s from "./AppShell.module.css";

/**
 * Frame for the signed-in product (design canvas "Trill Dashboard").
 *
 * Desktop: a white top bar with the five destinations, the execution pill and the account menu.
 * Phones: the same bar without links, and a bottom tab bar. A page one level down renders a
 * SubPageHeader, which replaces the phone bar with a back bar; a focused flow (FlowHeader) also
 * hides the tab bar. Each page checks the session itself (`await auth.protect()`).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    // Started here, not awaited: the pause controls stream it in, so the shell never waits on it.
    <ExecutionProvider paused={getExecutionPaused()}>
      <PendingBackendProvider>
        <ActivityPing />
        <div className={s.shell}>
          <a href="#main" className={s.skip}>
            Skip to content
          </a>
          <header className={s.bar}>
            <Link href={ROUTES.dashboard} className={s.brand} aria-label={`${BRAND_NAME} dashboard`}>
              <BrandMark className={s.brandMark} sizes="40px" />
              <span>{BRAND_NAME}</span>
            </Link>
            <Suspense fallback={<DesktopNavLinks pathname={null} />}>
              <DesktopNav />
            </Suspense>
            <div className={s.barEnd}>
              <ExecutionPill />
              <AccountMenu />
            </div>
          </header>
          <PausedBanner />
          <main id="main" className={s.main}>
            {children}
          </main>
          <Suspense fallback={<TabBarLinks pathname={null} />}>
            <TabBar />
          </Suspense>
        </div>
      </PendingBackendProvider>
    </ExecutionProvider>
  );
}
