import type { PlanId } from "./plans";

/**
 * The free trial (PRD §20.5): everything in Pro on one account. Nobody pays or gives a card for it.
 * Its days count from the first time an account reaches its broker, since Trill does nothing for
 * the trader before that.
 *
 * Type-only imports, so plain Node can load this file (see scripts/check-plan-margins.mjs).
 */
export const TRIAL_DAYS = 7;

/**
 * Different trading accounts one trial may connect over time, so a demo can be swapped for a real
 * account. MetaApi charges $2.13 for each new one, so it can't be unlimited.
 */
export const TRIAL_ACCOUNT_SWAPS = 3;

/**
 * Days Trill keeps a trial's account that isn't in use: disconnected after the trial ended, for a
 * trader who chooses a plan after all, or never connected since it was added. Then it is removed,
 * since MetaApi charges about $0.78 a month for it (PRD §16).
 */
export const TRIAL_ACCOUNT_KEPT_DAYS = 14;

const DAY_MS = 24 * 3_600_000;

export type TrialState =
  /** No account has connected yet, so the days haven't started. */
  | { status: "waiting" }
  /** `daysLeft` is rounded up: 1 on the last day. */
  | { status: "active"; endsAt: Date; daysLeft: number }
  /** `keptUntil`: when its account is removed from MetaApi and from Trill. */
  | { status: "ended"; endsAt: Date; keptUntil: Date };

/** Where the trial stands; null on a paid plan. */
export function trialState(plan: PlanId, startedAt: Date | null, now: Date): TrialState | null {
  if (plan !== "trial") return null;
  if (!startedAt) return { status: "waiting" };
  const endsAt = new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS);
  const left = endsAt.getTime() - now.getTime();
  if (left <= 0) {
    return { status: "ended", endsAt, keptUntil: new Date(endsAt.getTime() + TRIAL_ACCOUNT_KEPT_DAYS * DAY_MS) };
  }
  return { status: "active", endsAt, daysLeft: Math.ceil(left / DAY_MS) };
}

/**
 * When a trial's account is to be removed; null while it isn't. `neverConnectedSince` is when the
 * account was added, if it has never reached its broker: such a trial never starts, so it never
 * ends either.
 */
export function trialAccountKeptUntil(trial: TrialState | null, neverConnectedSince: Date | null): Date | null {
  if (trial?.status === "ended") return trial.keptUntil;
  if (trial?.status !== "waiting" || !neverConnectedSince) return null;
  return new Date(neverConnectedSince.getTime() + TRIAL_ACCOUNT_KEPT_DAYS * DAY_MS);
}
