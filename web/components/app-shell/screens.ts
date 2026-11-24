import { ROUTES } from "@/lib/routes";

/**
 * The signed-in screens from PRD §19, each a stub until it is designed. The list drives the
 * app navigation and each placeholder page, so adding a screen is one entry here plus its page.
 */
export const SCREENS = {
  dashboard: {
    href: ROUTES.dashboard,
    label: "Dashboard",
    inNav: true,
    prd: "§19.2",
    contains: ["Connected accounts with balance, equity and status", "Recent signals and their outcomes", "Pause all execution"],
  },
  newSignal: {
    href: ROUTES.newSignal,
    label: "New signal",
    inNav: true,
    prd: "§6.4–6.8, §19.5–19.7",
    contains: [
      "Long / Short tabs, then upload or paste the chart",
      "Confirmation: editable levels beside the image, R:R, account checklist with skip reasons, total risk",
      "Final check dialog: direction, symbol, accounts, total risk",
    ],
  },
  accounts: {
    href: ROUTES.accounts,
    label: "Accounts",
    inNav: true,
    prd: "§6.2, §19.2",
    contains: ["Label, broker, platform, balance, equity, currency", "Status: Online, Connecting, Offline, Auth failed", "Enable, disable, delete"],
  },
  connectAccount: {
    href: ROUTES.connectAccount,
    label: "Connect account",
    inNav: false,
    prd: "§6.2, §19.3",
    contains: ["Label, MT4/MT5, login, server, password", "Why the master password is needed, not the investor password", "Demo-first prompt and risk warning"],
  },
  accountSettings: {
    href: ROUTES.accounts,
    label: "Account settings",
    inNav: false,
    prd: "§6.3, §19.4",
    contains: ["Risk per trade, max daily loss, max open trades", "Allowed symbols, minimum R:R, max lot, drift tolerance", "Symbol map"],
  },
  signal: {
    href: ROUTES.history,
    label: "Signal",
    inNav: false,
    prd: "§6.9–6.10, §19.8–19.9",
    contains: ["Live per-account status: Queued, Placing, Placed, Filled, Skipped, Failed", "Retry for retryable failures", "Original image, read values versus final values, execution log"],
  },
  history: {
    href: ROUTES.history,
    label: "History",
    inNav: true,
    prd: "§6.10, §19.9",
    contains: ["Signals with thumbnail, symbol, direction, levels", "Accounts used and the outcome on each"],
  },
  settings: {
    href: ROUTES.settings,
    label: "Settings",
    inNav: true,
    prd: "§6.1, §6.11",
    contains: ["Plan and usage", "Two-factor authentication, sessions, log out everywhere", "Pause all execution"],
  },
} as const satisfies Record<
  string,
  { href: string; label: string; inNav: boolean; prd: string; contains: readonly string[] }
>;

export type ScreenId = keyof typeof SCREENS;

export const NAV_SCREENS = (Object.keys(SCREENS) as ScreenId[])
  .filter((id) => SCREENS[id].inNav)
  .map((id) => ({ id, href: SCREENS[id].href, label: SCREENS[id].label }));
