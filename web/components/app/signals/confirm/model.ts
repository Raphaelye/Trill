import { ORDER_TYPE_LABEL, TRIAL_ENDED, signalsUsedUp } from "@/lib/app-data/derive";
import type { AccountView, ConfirmData, LiveMarket, MarketView, ParseState } from "@/lib/app-data/types";
import type { Direction } from "@/lib/domain/direction";
import type { OrderType } from "@/lib/domain/executions";
import { PLANS } from "@/lib/domain/plans";
import { checkLevels, decimalsOf, parsePrice, type LevelsCheck } from "@/lib/domain/levels";
import { brokerSkip, planOrder, previewAccount, type AccountPreview, type OrderPlan } from "@/lib/domain/risk";
import type { LevelField, PriceLevels } from "@/lib/domain/signals";
import { SKIP_REASONS, formatSkipReason } from "@/lib/domain/skipReasons";
import { formatPrice } from "@/lib/format";

/**
 * Everything the confirmation screen shows, worked out from what the trader has typed and
 * ticked (PRD §6.6–§6.8). Pure, so every figure on the screen comes from one place.
 */

export type FieldValues = Record<LevelField, string>;
export type OrderChoice = "market" | "pending";

export const FIELD_ORDER: readonly LevelField[] = ["symbol", "entry", "stopLoss", "takeProfit"];
export const FIELD_LABEL: Record<LevelField, string> = {
  symbol: "Symbol",
  entry: "Entry",
  stopLoss: "Stop loss",
  takeProfit: "Take profit",
};

/** Below this the reader's own confidence asks the trader to check the digits (PRD §9.1). */
const VERIFY_BELOW = 0.8;
/** A level this far from the live price is more likely a misread digit than a real setup. */
const FAR_FROM_PRICE = 0.1;

export function normalizeSymbol(text: string): string {
  return text.trim().toUpperCase();
}

/** The form's first values: what the reader returned, at the symbol's precision. */
export function startValues(parse: ParseState, market: ConfirmData["market"]): FieldValues {
  if (parse.status !== "read") return { symbol: "", entry: "", stopLoss: "", takeProfit: "" };
  const r = parse.result;
  const digits = r.symbol ? market[r.symbol]?.spec.digits : undefined;
  const text = (v: number | null) => (v == null ? "" : digits != null ? v.toFixed(digits) : String(v));
  return { symbol: r.symbol ?? "", entry: text(r.entry), stopLoss: text(r.stopLoss), takeProfit: text(r.takeProfit) };
}

export type FieldTone = "plain" | "attention" | "edited";

export interface FieldNote {
  tone: "error" | "attention" | "edited" | "warning";
  text: string;
  /** "undo" restores what the reader returned; "verify" accepts a low-confidence value. */
  action: "undo" | "verify" | null;
}

export interface FieldModel {
  key: LevelField;
  label: string;
  value: string;
  tone: FieldTone;
  invalid: boolean;
  note: FieldNote | null;
}

export interface RowModel {
  id: string;
  label: string;
  meta: string;
  isDemo: boolean;
  view: AccountView;
  preview: AccountPreview;
  /** Can be ticked. */
  ready: boolean;
  checked: boolean;
  lots: number | null;
  riskAmount: number | null;
  chip: { label: string; tone: "on" | "neutral" };
  note: { text: string; action: string | null } | null;
}

export interface Stats {
  stop: number;
  target: number;
  rr: number;
  stopPoints: number;
  targetPoints: number;
}

export interface ConfirmModel {
  fields: FieldModel[];
  symbol: string;
  knownSymbols: string[];
  market: MarketView | null;
  digits: number;
  check: LevelsCheck | null;
  /** The levels when they are complete and fit the direction. */
  levels: PriceLevels | null;
  stats: Stats | null;
  plan: OrderPlan | null;
  orderType: OrderType | null;
  rows: RowModel[];
  readyIds: string[];
  picked: RowModel[];
  totalRisk: number;
  currency: string;
  /** Why Execute is off, in the trader's words; null when it can go. */
  blocked: string | null;
  /** The reason is a problem to fix (red), not just the next step (muted). */
  blockedProblem: boolean;
}

export interface ModelInput {
  data: ConfirmData;
  parse: ParseState;
  direction: Direction;
  values: FieldValues;
  verified: ReadonlySet<LevelField>;
  picked: ReadonlySet<string>;
  orderChoice: OrderChoice;
  paused: boolean;
  accountMeta: (view: AccountView) => string;
  /** The brokers' latest reading, when `data.live`; null until the first one arrives. */
  live: LiveMarket | null;
}

/** An account the screen reads from its broker while open (lib/app-data/live.ts isReadable). */
function readable(view: AccountView): boolean {
  return view.account.enabled && view.account.status === "online";
}

export function buildModel(input: ModelInput): ConfirmModel {
  const { data, parse, direction, values } = input;
  const reading = parse.status === "reading";
  const read = parse.status === "read" ? parse.result : null;

  const knownSymbols = data.symbols;
  const symbol = normalizeSymbol(values.symbol);
  const known = knownSymbols.includes(symbol);
  // Live: each account's own broker figures for this symbol, once a reading for it has arrived.
  const liveNow = data.live && input.live?.symbol === symbol ? input.live : null;
  const marketOf = (id: string): MarketView | null =>
    !known ? null : data.live ? (liveNow?.accounts[id]?.market ?? null) : (data.market[symbol] ?? null);
  const markets = data.accounts.map((view) => marketOf(view.account.id)).filter((m): m is MarketView => m != null);
  // The first account's quote sets the order type, as Execute does; levels must fit every broker's precision.
  const market = !known ? null : data.live ? (markets[0] ?? null) : (data.market[symbol] ?? null);
  const digits = markets.length > 0 ? Math.min(...markets.map((m) => m.spec.digits)) : (market?.spec.digits ?? 2);
  const loadingPrices = data.live && known && liveNow === null && data.accounts.some(readable);

  // Field by field: what blocks, what needs a look, what the trader changed.
  const prices: Partial<PriceLevels> = {};
  let fieldError = false;
  const fields = FIELD_ORDER.map((key): FieldModel => {
    const value = values[key];
    const blank = value.trim() === "";
    const readValue = read ? read[key] : null;
    let note: FieldNote | null = null;
    let tone: FieldTone = "plain";
    let error: string | null = null;

    if (key === "symbol") {
      if (!blank && !known) {
        error = `${symbol} isn't on any of your accounts. Pick a symbol from the list.`;
      }
    } else if (!blank) {
      const parsed = parsePrice(value);
      if (parsed == null) error = "Enter a price in numbers, like 3928.58.";
      else if (market && decimalsOf(value.replace(/[,\s]/g, "")) > digits) {
        error = `${symbol} is priced to ${digits} decimals.`;
      } else prices[key] = parsed;
    }

    const edited =
      readValue != null &&
      !blank &&
      (key === "symbol" ? symbol !== readValue : parsePrice(value) !== readValue);
    const mid = market ? (market.quote.bid + market.quote.ask) / 2 : null;
    const price = key === "symbol" ? undefined : prices[key];
    const far = mid != null && price != null && Math.abs(price - mid) / mid > FAR_FROM_PRICE;

    if (error) {
      fieldError = true;
      note = { tone: "error", text: error, action: null };
    } else if (read && readValue == null && blank) {
      note = {
        tone: "attention",
        text: key === "symbol" ? "Trill couldn't read the symbol. Pick it from the list." : "Trill couldn't read this. Enter it from the chart.",
        action: null,
      };
    } else if (read && !edited && !blank && read.confidence[key] < VERIFY_BELOW && !input.verified.has(key)) {
      note = { tone: "attention", text: "Please verify. Trill wasn't sure of a digit.", action: "verify" };
    } else if (far && mid != null) {
      // A likely wrong digit outranks "Edited"; Undo stays on offer when the trader typed it.
      note = {
        tone: "warning",
        text: `Far from the current price (${formatPrice(mid, digits)}). Check the digits.`,
        action: edited ? "undo" : null,
      };
    } else if (edited) {
      const shown = key === "symbol" ? String(readValue) : formatPrice(readValue as number, digits);
      note = { tone: "edited", text: `Edited. Trill read ${shown}.`, action: "undo" };
    }

    if (note && note.tone !== "edited") tone = "attention";
    else if (edited) tone = "edited";

    return { key, label: FIELD_LABEL[key], value, tone, invalid: note?.tone === "error", note };
  });

  const complete =
    !reading && !fieldError && known && prices.entry != null && prices.stopLoss != null && prices.takeProfit != null;
  const candidate = complete ? (prices as PriceLevels) : null;
  const check = candidate ? checkLevels(direction, candidate) : null;
  const levels = check?.kind === "ok" ? candidate : null;

  let stats: Stats | null = null;
  let plan: OrderPlan | null = null;
  if (levels && market) {
    const stop = Math.abs(levels.entry - levels.stopLoss);
    const target = Math.abs(levels.takeProfit - levels.entry);
    stats = {
      stop,
      target,
      rr: target / stop,
      stopPoints: Math.round(stop / market.spec.tickSize),
      targetPoints: Math.round(target / market.spec.tickSize),
    };
    plan = planOrder(direction, levels.entry, market.quote, market.driftPoints * market.spec.tickSize);
  }
  const orderType: OrderType | null = plan ? (plan.near && input.orderChoice === "market" ? "market" : plan.pending) : null;

  const rows = data.accounts.map((view): RowModel => {
    const id = view.account.id;
    const liveRow = liveNow?.accounts[id];
    // Online, and its broker hasn't answered for this symbol yet (or it came online since).
    const checking = data.live && known && readable(view) && liveRow === undefined;
    let preview: AccountPreview;
    if (!known || checking || (!data.live && !market)) {
      preview = { kind: "needs_levels", brokerSymbol: "" };
    } else {
      const gate = liveRow ? brokerSkip(liveRow.reached ? liveRow : null, null) : null;
      preview = gate
        ? { kind: "skip", code: gate }
        : previewAccount({
            account: view.account,
            // The broker's figures now; the saved ones for the sample previews. The worker
            // checks them all again just before it sends.
            balance: liveRow ? liveRow.balance : (view.snapshot?.balance ?? view.lastKnownBalance),
            openTrades: liveRow ? liveRow.openTrades : (view.openTrades ?? 0),
            dailyLossPct: liveRow ? liveRow.dailyLossPct : (view.dailyLossPct ?? 0),
            symbol,
            levels,
            spec: marketOf(id)?.spec ?? null,
          });
      if (preview.kind === "ready" && liveRow?.market && !liveRow.market.tradable) {
        preview = { kind: "skip", code: "MARKET_CLOSED" };
      }
    }
    const brokerSymbol = preview.kind === "skip" ? null : preview.brokerSymbol;
    const meta =
      input.accountMeta(view) + (brokerSymbol && brokerSymbol !== symbol ? ` · trades as ${brokerSymbol}` : "");
    const ready = preview.kind === "ready";
    let note: RowModel["note"] = null;
    let chip: RowModel["chip"] = { label: checking ? "Checking…" : "Needs levels", tone: "neutral" };
    if (preview.kind === "ready") {
      chip = { label: "Ready", tone: "on" };
      if (preview.cappedAt != null) {
        note = { text: formatSkipReason("LOT_ABOVE_MAX", { lot: preview.cappedAt.toFixed(2) }), action: SKIP_REASONS.LOT_ABOVE_MAX.action };
      }
    } else if (preview.kind === "starting") {
      chip = { label: "Not ready", tone: "neutral" };
      note =
        view.account.status === "idle"
          ? { text: "Starting for this signal. It was idle to save cost.", action: "This can take 10 minutes or more." }
          : { text: "Still connecting.", action: "You can tick it once it's online." };
    } else if (preview.kind === "skip") {
      chip = { label: "Skipped", tone: "neutral" };
      note = { text: formatSkipReason(preview.code, preview.values), action: SKIP_REASONS[preview.code].action };
    }
    return {
      id: view.account.id,
      label: view.account.label,
      meta,
      isDemo: view.isDemo,
      view,
      preview,
      ready,
      checked: ready && input.picked.has(view.account.id),
      lots: preview.kind === "ready" ? preview.lots : null,
      riskAmount: preview.kind === "ready" ? preview.riskAmount : null,
      chip,
      note,
    };
  });

  const readyIds = rows.filter((r) => r.ready).map((r) => r.id);
  const picked = rows.filter((r) => r.checked);
  const totalRisk = picked.reduce((sum, r) => sum + (r.riskAmount ?? 0), 0);
  // TODO(backend): convert to one currency before summing once accounts in other currencies exist.
  const currency = picked[0]?.view.currency ?? data.accounts[0]?.currency ?? "USD";

  // The plan's allowance (PRD §20.5); the server refuses past it too.
  const allowance = PLANS[data.plan.planId].limits.signals;
  const usedUp = allowance !== "unlimited" && data.plan.signalsUsed >= allowance;

  const reasons: [boolean, string, boolean][] = [
    [data.plan.trial?.status === "ended", TRIAL_ENDED, true],
    [usedUp, signalsUsedUp(data.plan.planId), true],
    [reading, "Waiting for Trill to read the chart.", false],
    [fieldError, "Fix the marked fields to continue.", true],
    [!candidate, "Enter the symbol, Entry, SL and TP to continue.", false],
    [!levels, "Fix the levels to continue.", true],
    [loadingPrices, "Getting live prices from your accounts…", false],
    [
      // Live only: a sample idle account never comes online.
      data.live && readyIds.length === 0 && rows.some((r) => r.preview.kind === "starting"),
      // MetaApi took 605 s to start an account on 2026-12-08, and another start never came up in 30 min.
      "Waiting for your accounts to come online. This can take 10 minutes or more.",
      false,
    ],
    [readyIds.length === 0, "No account can take this signal. The reasons are under each account.", true],
    [picked.length === 0, "Tick at least one ready account.", false],
    [input.paused, "Execution is paused. Resume it to execute.", true],
  ];
  const reason = reasons.find(([applies]) => applies);

  return {
    fields,
    symbol,
    knownSymbols,
    market,
    digits,
    check,
    levels,
    stats,
    plan,
    orderType,
    rows,
    readyIds,
    picked,
    totalRisk,
    currency,
    blocked: reason ? reason[1] : null,
    blockedProblem: reason ? reason[2] : false,
  };
}

export function orderTypeLabel(type: OrderType): string {
  return ORDER_TYPE_LABEL[type];
}
