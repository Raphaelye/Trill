import {
  Add01Icon,
  Clock01Icon,
  DashboardSquare01Icon,
  SlidersHorizontalIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { ROUTES } from "@/lib/routes";

/**
 * The five app destinations (design canvas phone menu rules): five tabs, never a sixth or a
 * "More". Desktop shows them as top-bar links; phones as a bottom tab bar with New signal as the
 * round cyan button in the middle. Each tab goes at most one level down.
 */
export interface NavScreen {
  id: "dashboard" | "newSignal" | "accounts" | "history" | "settings";
  href: string;
  label: string;
  /** Tab-bar label, when shorter than the desktop one. */
  tabLabel: string;
  icon: IconSvgElement;
}

export const NAV_SCREENS: readonly NavScreen[] = [
  { id: "dashboard", href: ROUTES.dashboard, label: "Dashboard", tabLabel: "Home", icon: DashboardSquare01Icon },
  { id: "newSignal", href: ROUTES.newSignal, label: "New signal", tabLabel: "New signal", icon: Add01Icon },
  { id: "accounts", href: ROUTES.accounts, label: "Accounts", tabLabel: "Accounts", icon: Wallet01Icon },
  { id: "history", href: ROUTES.history, label: "History", tabLabel: "History", icon: Clock01Icon },
  { id: "settings", href: ROUTES.settings, label: "Settings", tabLabel: "Settings", icon: SlidersHorizontalIcon },
];

/**
 * Which tab a path belongs to. A signal's detail page sits under History, since that is
 * where it is opened from; the steps of a new signal stay under New signal.
 */
export function currentScreen(pathname: string | null): NavScreen["id"] | null {
  if (!pathname) return null;
  if (pathname === ROUTES.newSignal || pathname.startsWith(`${ROUTES.newSignal}/`)) return "newSignal";
  if (pathname.startsWith("/signals/")) return "history";
  const match = NAV_SCREENS.find((screen) => pathname === screen.href || pathname.startsWith(`${screen.href}/`));
  return match?.id ?? null;
}
