import type { PlanId } from "@/lib/domain/plans";

/** Every app path in one place, so links and redirects can't drift apart. */
export const ROUTES = {
  home: "/",
  terms: "/terms",
  privacy: "/privacy",

  login: "/login",
  signup: "/signup",
  /** Google sends people back here to finish signing in (Clerk SSO callback). */
  ssoCallback: "/sso-callback",

  dashboard: "/dashboard",
  accounts: "/accounts",
  connectAccount: "/accounts/connect",
  newSignal: "/signals/new",
  history: "/history",
  settings: "/settings",
  settingsProfile: "/settings/profile",
  settingsSecurity: "/settings/security",
  settingsPlan: "/settings/plan",
  settingsLegal: "/settings/legal",
} as const;

export function accountHref(accountId: string): string {
  return `${ROUTES.accounts}/${encodeURIComponent(accountId)}`;
}

export function signalHref(signalId: string): string {
  return `/signals/${encodeURIComponent(signalId)}`;
}

/** Sign up or log in, carrying the plan picked on the pricing section. */
export function authHref(page: "login" | "signup", planId?: PlanId): string {
  const path = ROUTES[page];
  return planId ? `${path}?plan=${encodeURIComponent(planId)}` : path;
}
