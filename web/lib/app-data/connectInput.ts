import type { Platform } from "@/lib/domain/accounts";

/**
 * The Connect account form's fields, checked the same way in the browser (to answer at once)
 * and on the server (which trusts nothing the browser sends). The password is checked for
 * presence only and goes on to MetaApi untouched.
 */
export interface ConnectInput {
  label: string;
  platform: Platform;
  login: string;
  server: string;
  password: string;
}

export type ConnectInputField = keyof ConnectInput;

export const LABEL_MAX = 40;

/** The account's name as saved: trimmed, runs of spaces made one. Also used by Rename. */
export function cleanLabel(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** What's wrong with a cleaned name, or null. */
export function labelError(label: string): string | null {
  if (!label) return "Give the account a name.";
  if (label.length > LABEL_MAX) return `Keep the name under ${LABEL_MAX} characters.`;
  return null;
}

/** What's wrong with a typed broker password, or null. Never trimmed: spaces can be part of it. */
export function passwordError(password: string): string | null {
  if (!password) return "Enter the master password.";
  return password.length > 100 ? "That password is too long." : null;
}

export function parseConnectInput(
  form: Record<ConnectInputField, unknown>,
): { ok: true; input: ConnectInput } | { ok: false; errors: Partial<Record<ConnectInputField, string>> } {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const label = cleanLabel(text(form.label));
  const platform = text(form.platform);
  // MetaTrader shows logins as digits; spaces creep in when one is copied from an email.
  const login = text(form.login).replace(/\s+/g, "");
  const server = text(form.server).trim();
  const password = text(form.password);

  const errors: Partial<Record<ConnectInputField, string>> = {};
  const badLabel = labelError(label);
  if (badLabel) errors.label = badLabel;
  if (platform !== "mt4" && platform !== "mt5") errors.platform = "Choose MT4 or MT5.";
  if (!login) errors.login = "Enter the login number.";
  else if (!/^\d{1,20}$/.test(login)) errors.login = "The login is the account number: digits only.";
  if (!server) errors.server = "Enter the server name.";
  else if (server.length > 100) errors.server = "That server name is too long.";
  const badPassword = passwordError(password);
  if (badPassword) errors.password = badPassword;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { label, platform: platform as Platform, login, server, password } };
}
