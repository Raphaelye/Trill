"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { NAV_SCREENS, currentScreen } from "./screens";
import s from "./AppShell.module.css";

/** Desktop top-bar links; `pathname` marks the current one (null while it is unknown). */
export function DesktopNavLinks({ pathname }: { pathname: string | null }) {
  const current = currentScreen(pathname);
  return (
    <nav className={s.nav} aria-label="App">
      {NAV_SCREENS.map((screen) => (
        <Link
          key={screen.id}
          href={screen.href}
          className={s.navLink}
          aria-current={current === screen.id ? "page" : undefined}
        >
          {screen.label}
        </Link>
      ))}
    </nav>
  );
}

/** Phone bottom tab bar: four tabs around the round New signal button. */
export function TabBarLinks({ pathname }: { pathname: string | null }) {
  const current = currentScreen(pathname);
  return (
    <nav className={s.tabBar} aria-label="App">
      {NAV_SCREENS.map((screen) =>
        screen.id === "newSignal" ? (
          <Link
            key={screen.id}
            href={screen.href}
            className={s.tabNew}
            aria-label={screen.label}
            aria-current={current === screen.id ? "page" : undefined}
          >
            <Icon icon={screen.icon} size={24} strokeWidth={2.2} />
          </Link>
        ) : (
          <Link
            key={screen.id}
            href={screen.href}
            className={s.tab}
            aria-current={current === screen.id ? "page" : undefined}
          >
            <Icon icon={screen.icon} size={20} />
            {screen.tabLabel}
          </Link>
        ),
      )}
    </nav>
  );
}

/*
 * With Cache Components, usePathname suspends on routes with an unknown dynamic param
 * (/accounts/[accountId]), so AppShell wraps these in Suspense with pathname={null} fallbacks.
 */
export function DesktopNav() {
  return <DesktopNavLinks pathname={usePathname()} />;
}

export function TabBar() {
  return <TabBarLinks pathname={usePathname()} />;
}
