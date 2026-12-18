/**
 * Display formatting for the signed-in app. Fixed decimals per kind of figure: money 2 (0 for a
 * risk total), prices at the symbol's own precision, percentages as set, counts none.
 */

const moneyFormatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency: string, decimals = 2): string {
  const key = `${currency}:${decimals}`;
  let format = moneyFormatters.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    moneyFormatters.set(key, format);
  }
  return format.format(amount);
}

/** A price level at the symbol's precision: 3,928.58 or 1.08420. */
export function formatPrice(value: number, digits: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** 0.5 → "0.5%", 3 → "3%". Trailing zeros are dropped: risk settings are typed as whole tenths. */
export function formatPercent(value: number, maxDecimals = 1): string {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })}%`;
}

export function formatLots(lots: number): string {
  return lots.toFixed(2);
}

/** Reward-to-risk to one decimal: 7.6. */
export function formatRatio(ratio: number): string {
  return ratio.toFixed(1);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Whole calendar days between two dates (0 = same day). */
export function daysBetween(earlier: Date, later: Date): number {
  return Math.round((startOfDay(later).getTime() - startOfDay(earlier).getTime()) / 86_400_000);
}

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const weekdayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
const weekdayLong = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function formatTime(date: Date): string {
  return timeFormat.format(date);
}

/** "6 Jan". */
export function formatDayMonth(date: Date): string {
  return dayMonth.format(date);
}

/** The day in words for recency: "Today", "Yesterday", "Mon", then "21 Nov" after a week. */
export function formatDay(date: Date, now: Date): string {
  const days = daysBetween(date, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return weekdayShort.format(date);
  return dayMonth.format(date);
}

/** "Today, 13:05", "Mon, 09:15", "21 Nov, 16:20". */
export function formatWhen(date: Date, now: Date): string {
  return `${formatDay(date, now)}, ${formatTime(date)}`;
}

/** Heading for a day group in History: "Today", "Yesterday", "Monday", then "Earlier". */
export function dayGroupLabel(date: Date, now: Date): string {
  const days = daysBetween(date, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return weekdayLong.format(date);
  return "Earlier";
}

/** The time column of a History row: the clock time this week, the date before that. */
export function formatRowTime(date: Date, now: Date): string {
  return daysBetween(date, now) < 7 ? formatTime(date) : dayMonth.format(date);
}

/** "2 hours ago", "3 days ago", "Just now". */
export function formatAgo(date: Date, now: Date): string {
  const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 2) return "Just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}
