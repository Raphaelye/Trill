import "server-only";
import { createHash } from "node:crypto";
import { and, count, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { TRIAL_ACCOUNT_SWAPS, trialAccountKeptUntil, trialState } from "@/lib/domain/trial";
import type { AccountRow } from "./accounts";
import type { UserRow } from "./users";

/** The free trial's server side: when it starts and ends, and one trial per trading account. */

export function trialEnded(user: Pick<UserRow, "plan" | "trialStartedAt">, now: Date): boolean {
  return trialState(user.plan, user.trialStartedAt, now)?.status === "ended";
}

/**
 * Whether a trial's account is to be removed now: the trial ended, or the account was added and
 * never connected, TRIAL_ACCOUNT_KEPT_DAYS ago. A start still under way gets to finish first.
 */
export function trialAccountExpired(
  user: Pick<UserRow, "plan" | "trialStartedAt">,
  account: Pick<AccountRow, "status" | "createdAt" | "connectedAt">,
  now: Date,
): boolean {
  const trial = trialState(user.plan, user.trialStartedAt, now);
  const keptUntil = trialAccountKeptUntil(trial, account.connectedAt ? null : account.createdAt);
  if (!keptUntil || now < keptUntil) return false;
  return trial?.status === "ended" || account.status !== "connecting";
}

/** Starts the trial's days, once: an account of theirs has reached its broker. */
export async function startTrial(userId: string, now: Date): Promise<void> {
  const { id, plan, trialStartedAt } = schema.users;
  const started = await db()
    .update(schema.users)
    .set({ trialStartedAt: now })
    .where(and(eq(id, userId), eq(plan, "trial"), isNull(trialStartedAt)))
    .returning({ id });
  if (started.length > 0) console.info(JSON.stringify({ event: "trial_started", userId }));
}

type Login = { login: string; server: string };

/** The same for one trading account however its server is typed. Migration 0005 computes it in SQL too. */
export function accountFingerprint({ login, server }: Login): string {
  return createHash("sha256").update(`${server.trim().toLowerCase()}|${login.trim()}`).digest("hex");
}

/**
 * Why this trader's free trial can't have this trading account; null when it can. Checked before
 * the account is added, which is what costs money.
 */
export async function trialRefusal(userId: string, account: Login): Promise<string | null> {
  const { fingerprint, userId: owner } = schema.accountFingerprints;
  const [seen] = await db()
    .select({ owner })
    .from(schema.accountFingerprints)
    .where(eq(fingerprint, accountFingerprint(account)))
    .limit(1);
  if (seen) {
    return seen.owner === userId
      ? null
      : "This trading account has already been used on Trill, so it can't have a free trial. Try another account.";
  }
  const [used] = await db().select({ value: count() }).from(schema.accountFingerprints).where(eq(owner, userId));
  return (used?.value ?? 0) >= TRIAL_ACCOUNT_SWAPS
    ? `Your free trial has connected ${TRIAL_ACCOUNT_SWAPS} different accounts, which is its limit. Connect one of those again.`
    : null;
}

/**
 * Remembers that MetaApi accepted this account, on any plan. Only then: a wrong password must not
 * use up someone else's account.
 */
export async function rememberAccount(userId: string, account: Login): Promise<void> {
  await db()
    .insert(schema.accountFingerprints)
    .values({ fingerprint: accountFingerprint(account), userId })
    .onConflictDoNothing();
}
