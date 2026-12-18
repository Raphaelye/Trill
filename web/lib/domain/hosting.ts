import type { AccountConnection } from "./plans";

/**
 * When a trading account should be running on MetaApi (PRD §16). Pure: lib/app-data/accountHosting.ts
 * does the starting and stopping.
 *
 * Starting an account takes MetaApi anything from a minute to 10 minutes, and some starts never
 * finish (measured 2026-12-08 and 2026-12-16), so a trader who waits for one misses the price. And a
 * start costs as much as 6 hours of running. So accounts on "trading-week" plans run from just
 * before the markets open on Sunday until they close on Friday, unless their trader has been away.
 *
 * Type-only imports, so plain Node can load this file (see scripts/check-plan-margins.mjs).
 */

/** Currencies and metals stop trading on Friday at 17:00 New York time and open again on Sunday. */
const MARKET_TIME_ZONE = "America/New_York";
const CLOSE_HOUR = 17;
const FRIDAY = 5;
export const WEEKEND_HOURS = 48;

/** Started this long before the markets open: room for a slow start, or a failed one and a retry. */
export const WARM_UP_HOURS = 1;

/** An account is stopped once its trader hasn't used Trill for this many days of open markets. */
export const UNUSED_STOP_DAYS = 3;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const newYork = new Intl.DateTimeFormat("en-US", {
  timeZone: MARKET_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** New York's clock at that moment, as if it were UTC, so plain UTC arithmetic works on it. */
function newYorkClock(at: number): number {
  const part = Object.fromEntries(newYork.formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

/**
 * The moment New York's clock shows `clock`. Its offset is read a few hours away, which is safe for
 * Friday and Sunday at 17:00: clocks there change on Sunday at 02:00.
 */
function fromNewYorkClock(clock: number): number {
  const near = clock + 5 * HOUR_MS;
  return clock - (newYorkClock(near) - near);
}

export interface Closure {
  from: Date;
  until: Date;
}

/** The weekend that is on at `now`, or else the last one. Holidays aren't known; they cost cents. */
export function lastWeekend(now: Date): Closure {
  const clock = newYorkClock(now.getTime());
  const midnight = Math.floor(clock / DAY_MS) * DAY_MS;
  const daysSinceFriday = (new Date(midnight).getUTCDay() - FRIDAY + 7) % 7;
  let close = midnight - daysSinceFriday * DAY_MS + CLOSE_HOUR * HOUR_MS;
  if (close > clock) close -= 7 * DAY_MS;
  return {
    from: new Date(fromNewYorkClock(close)),
    until: new Date(fromNewYorkClock(close + WEEKEND_HOURS * HOUR_MS)),
  };
}

export function marketsOpen(now: Date): boolean {
  return now >= lastWeekend(now).until;
}

/** Time between two moments with the weekends taken out, so a weekend off doesn't count as unused. */
export function openMsBetween(from: Date, to: Date): number {
  let open = to.getTime() - from.getTime();
  if (open <= 0) return 0;
  for (let weekend = lastWeekend(to); weekend.until > from; weekend = lastWeekend(new Date(weekend.from.getTime() - 1))) {
    const start = Math.max(weekend.from.getTime(), from.getTime());
    const end = Math.min(weekend.until.getTime(), to.getTime());
    open -= Math.max(0, end - start);
  }
  return Math.max(0, open);
}

export interface HostingInput {
  connection: AccountConnection;
  /** A disabled account takes no signals, so it has no reason to run. */
  enabled: boolean;
  /** The trader's free trial is over and they haven't chosen a plan. */
  trialEnded: boolean;
  /** Started for a signal: runs until then whatever the plan says (a weekend crypto trade, say). */
  keepDeployedUntil: Date | null;
  /** When the trader last used Trill. */
  lastActiveAt: Date;
  now: Date;
}

/** Whether the account should be running on MetaApi at `now`. */
export function shouldRun({ connection, enabled, trialEnded, keepDeployedUntil, lastActiveAt, now }: HostingInput): boolean {
  if (!enabled || trialEnded) return false;
  if (keepDeployedUntil && keepDeployedUntil > now) return true;
  switch (connection) {
    case "always-on":
      return true;
    case "trading-week": {
      const openSoon = marketsOpen(new Date(now.getTime() + WARM_UP_HOURS * HOUR_MS));
      if (!marketsOpen(now) && !openSoon) return false;
      return openMsBetween(lastActiveAt, now) < UNUSED_STOP_DAYS * DAY_MS;
    }
  }
}
