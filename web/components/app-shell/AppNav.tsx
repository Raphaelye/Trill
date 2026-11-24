"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_SCREENS } from "./screens";
import s from "./AppShell.module.css";

/** The app links; `pathname` marks the current one (null while it is unknown). */
export function AppNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav className={s.nav} aria-label="App">
      {NAV_SCREENS.map((screen) => {
        const current =
          pathname !== null &&
          (pathname === screen.href || pathname.startsWith(`${screen.href}/`));
        return (
          <Link
            key={screen.id}
            href={screen.href}
            className={s.navLink}
            aria-current={current ? "page" : undefined}
          >
            {screen.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * With Cache Components, usePathname suspends on routes with an unknown dynamic param
 * (/accounts/[accountId]), so AppShell wraps this in Suspense with <AppNavLinks pathname={null} />.
 */
export function AppNav() {
  return <AppNavLinks pathname={usePathname()} />;
}
