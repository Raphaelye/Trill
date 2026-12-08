import { cleanLabel, labelError } from "./connectInput";

/**
 * Changing an account's name, its on/off switch and its risk rules (PRD §6.2, §6.3). Pure, so the
 * editors check a value as soon as it's saved and the server action checks it again, trusting
 * nothing the browser sends.
 *
 * Risk is the trader's call (PRD §20.9): Trill refuses only values that can't work (no risk at
 * all, more than the whole balance, half a trade) or don't fit the database, and shows its
 * recommendations beside each field, with a warning when a value is outside them.
 */
export const LIMITS = {
  riskPct: { min: 0.01, max: 100 },
  dailyLossPercent: { min: 0.01, max: 100 },
  dailyLossAmount: { min: 0.01, max: 1_000_000_000_000 },
  maxOpenTrades: { min: 1, max: 10_000 },
  minRiskReward: { min: 0, max: 1000 },
  maxLot: { min: 0.01, max: 1_000_000 },
  allowedSymbols: 500,
  symbolMap: 1000,
} as const;

/** Trill's recommendations: shown as hints and warned about, never enforced. */
export const RECOMMENDED = {
  riskPctMax: 2,
  dailyLossPctMax: 5,
  maxOpenTradesMax: 10,
  minRiskRewardMin: 1,
} as const;

export type DailyLossUnit = "percent" | "amount";

export type AccountEdit =
  | { field: "label"; value: string }
  | { field: "enabled"; value: boolean }
  | { field: "riskPct"; value: number }
  | { field: "maxDailyLoss"; unit: DailyLossUnit; value: number }
  | { field: "maxOpenTrades"; value: number }
  | { field: "minRiskReward"; value: number }
  /** null: no cap. */
  | { field: "maxLot"; value: number | null }
  /** Empty: every symbol. */
  | { field: "allowedSymbols"; value: string[] }
  | { field: "symbolMap"; value: Record<string, string> };

export type AccountEditField = AccountEdit["field"];

export type EditCheck = { ok: true; edit: AccountEdit } | { ok: false; message: string };

const ok = (edit: AccountEdit): EditCheck => ({ ok: true, edit });
const bad = (message: string): EditCheck => ({ ok: false, message });

/**
 * A number typed by the trader ("1.5", "1,5", " 2 ") or sent as one. Only plain non-negative
 * decimals: no signs, exponents or thousands separators. null when it isn't one.
 */
export function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(text) || /^\.\d+$/.test(text) ? Number(text) : null;
}

function decimalPlaces(n: number): number {
  const text = String(n);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

const plain = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/**
 * A number within the hard limits, to two decimal places at most (what the database keeps), or a
 * whole number. `low` covers blanks and anything under the range, `high` anything over it.
 */
function checkNumber(
  value: unknown,
  range: { min: number; max: number },
  messages: { low: string; high: string },
  whole = false,
): { ok: true; value: number } | { ok: false; message: string } {
  const n = readNumber(value);
  if (n == null || n < range.min) return { ok: false, message: messages.low };
  if (n > range.max) return { ok: false, message: messages.high };
  if (whole && !Number.isInteger(n)) return { ok: false, message: "Enter a whole number." };
  if (decimalPlaces(n) > 2) return { ok: false, message: "Use two decimal places at most." };
  return { ok: true, value: n };
}

const PERCENT = { low: "Enter a percent above 0.", high: "That's more than the whole balance: enter 100 or less." };

/** Trill's own symbol names: "XAUUSD", "NAS100", "BTCUSD". */
const OUR_SYMBOL = /^[A-Z0-9][A-Z0-9._-]{1,19}$/;
/** Brokers' names vary ("XAUUSDm", "EURUSD.r", "US30.cash", "#AAPL"): any visible characters. */
const BROKER_SYMBOL = /^[\x21-\x7E]{1,32}$/;

export function cleanSymbol(text: string): string {
  return text.trim().toUpperCase();
}

export function symbolError(symbol: string): string | null {
  if (!symbol) return "Enter a symbol.";
  return OUR_SYMBOL.test(symbol) ? null : `“${symbol.slice(0, 24)}” isn't a symbol name. Use letters and digits, like XAUUSD.`;
}

export function brokerSymbolError(name: string): string | null {
  if (!name) return "Enter the broker's name for it.";
  return BROKER_SYMBOL.test(name) ? null : "Copy the name exactly as MetaTrader's Market Watch shows it, without spaces.";
}

/** Checks one change to an account. `input` is whatever the browser sent. */
export function checkAccountEdit(input: unknown): EditCheck {
  if (!input || typeof input !== "object") return bad("Nothing to change.");
  const { field, value, unit } = input as { field?: unknown; value?: unknown; unit?: unknown };

  switch (field) {
    case "label": {
      if (typeof value !== "string") return bad("Give the account a name.");
      const label = cleanLabel(value);
      const error = labelError(label);
      return error ? bad(error) : ok({ field, value: label });
    }
    case "enabled":
      return typeof value === "boolean" ? ok({ field, value }) : bad("Choose on or off.");
    case "riskPct": {
      const n = checkNumber(value, LIMITS.riskPct, PERCENT);
      return n.ok ? ok({ field, value: n.value }) : bad(n.message);
    }
    case "maxDailyLoss": {
      if (unit !== "percent" && unit !== "amount") return bad("Choose a percent or an amount.");
      const n =
        unit === "percent"
          ? checkNumber(value, LIMITS.dailyLossPercent, PERCENT)
          : checkNumber(value, LIMITS.dailyLossAmount, { low: "Enter an amount above 0.", high: "That amount is too large." });
      return n.ok ? ok({ field, unit, value: n.value }) : bad(n.message);
    }
    case "maxOpenTrades": {
      const n = checkNumber(
        value,
        LIMITS.maxOpenTrades,
        { low: "Enter 1 or more.", high: `Enter ${plain(LIMITS.maxOpenTrades.max)} or fewer.` },
        true,
      );
      return n.ok ? ok({ field, value: n.value }) : bad(n.message);
    }
    case "minRiskReward": {
      const n = checkNumber(value, LIMITS.minRiskReward, {
        low: "Enter 0 or more, like 1.5.",
        high: `Enter ${plain(LIMITS.minRiskReward.max)} or less.`,
      });
      return n.ok ? ok({ field, value: n.value }) : bad(n.message);
    }
    case "maxLot": {
      if (value === null) return ok({ field, value: null });
      const n = checkNumber(value, LIMITS.maxLot, {
        low: "Enter a lot size above 0.",
        high: `Enter ${plain(LIMITS.maxLot.max)} lots or fewer.`,
      });
      return n.ok ? ok({ field, value: n.value }) : bad(n.message);
    }
    case "allowedSymbols": {
      if (!Array.isArray(value)) return bad("Add symbols, or allow every symbol.");
      const symbols = [...new Set(value.map((v) => cleanSymbol(String(v))))];
      if (symbols.length > LIMITS.allowedSymbols) return bad(`Allow ${LIMITS.allowedSymbols} symbols at most.`);
      for (const symbol of symbols) {
        const error = symbolError(symbol);
        if (error) return bad(error);
      }
      return ok({ field, value: symbols.sort() });
    }
    case "symbolMap": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return bad("Nothing to map.");
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length > LIMITS.symbolMap) return bad(`Map ${LIMITS.symbolMap} symbols at most.`);
      const map: Record<string, string> = {};
      for (const [rawOurs, rawBroker] of entries) {
        const ours = cleanSymbol(rawOurs);
        const broker = typeof rawBroker === "string" ? rawBroker.trim() : "";
        const error = symbolError(ours) ?? brokerSymbolError(broker);
        if (error) return bad(error);
        if (ours in map) return bad(`${ours} is mapped twice.`);
        map[ours] = broker;
      }
      return ok({ field, value: Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b))) });
    }
    default:
      return bad("That setting can't be changed.");
  }
}

/** What some warnings weigh a value against: the account's other rules and its balance. */
export interface AdviceContext {
  riskPct: number;
  maxDailyLoss: { unit: DailyLossUnit; value: number };
  /** Last known balance; null until the account has reached its broker. */
  balance: number | null;
}

const percent = (n: number) => `${plain(n)}%`;

/** The daily loss limit as a percent of the balance; null for an amount while the balance is unknown. */
export function dailyLossPercent(limit: AdviceContext["maxDailyLoss"], balance: number | null): number | null {
  if (limit.unit === "percent") return limit.value;
  return balance != null && balance > 0 ? (limit.value / balance) * 100 : null;
}

/** A warning for a risk per trade outside the recommendation, in what it would cost. */
export function riskAdvice(riskPct: number, context: AdviceContext): string | null {
  const notes: string[] = [];
  if (riskPct > RECOMMENDED.riskPctMax) {
    // Trill sizes each order on the balance at the time, so losses compound.
    const fiveLosses = (1 - (1 - Math.min(riskPct, 100) / 100) ** 5) * 100;
    notes.push(
      `Above the recommended ${percent(RECOMMENDED.riskPctMax)}: five losing trades in a row would cost about ${percent(Math.round(fiveLosses))} of the balance.`,
    );
  }
  const limit = dailyLossPercent(context.maxDailyLoss, context.balance);
  if (limit != null && riskPct >= limit) {
    notes.push(`One losing trade would reach the daily loss limit (${percent(limit)}) and stop new trades for the day.`);
  }
  return notes.join(" ") || null;
}

export function dailyLossAdvice(limit: AdviceContext["maxDailyLoss"], context: AdviceContext): string | null {
  const share = dailyLossPercent(limit, context.balance);
  if (share == null) return null;
  const notes: string[] = [];
  if (share > RECOMMENDED.dailyLossPctMax) {
    notes.push(
      limit.unit === "percent"
        ? `Above the recommended ${percent(RECOMMENDED.dailyLossPctMax)} of the balance.`
        : `That's ${percent(share)} of the balance, above the recommended ${percent(RECOMMENDED.dailyLossPctMax)}.`,
    );
  }
  if (share <= context.riskPct) {
    notes.push(`At or below the risk per trade (${percent(context.riskPct)}): one losing trade would stop new trades for the day.`);
  }
  return notes.join(" ") || null;
}

export function openTradesAdvice(maxOpenTrades: number, context: AdviceContext): string | null {
  if (maxOpenTrades <= RECOMMENDED.maxOpenTradesMax) return null;
  const together = maxOpenTrades * context.riskPct;
  return `Above the recommended ${RECOMMENDED.maxOpenTradesMax}. If ${maxOpenTrades} trades at ${percent(context.riskPct)} risk all hit their stop loss, ${
    together >= 100 ? "the account could lose its whole balance." : `the account would lose about ${percent(together)}.`
  }`;
}

export function minRiskRewardAdvice(minRiskReward: number): string | null {
  if (minRiskReward >= RECOMMENDED.minRiskRewardMin) return null;
  return minRiskReward === 0
    ? "0 accepts every setup, including ones where a win makes less than a loss costs."
    : `Below ${RECOMMENDED.minRiskRewardMin}, Trill accepts setups where a win makes less than a loss costs.`;
}
