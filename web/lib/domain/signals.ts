import type { Direction } from "./direction";

/**
 * A signal is one chart image turned into levels, confirmed by the user and sent to the
 * accounts they selected (PRD §6.4–§6.8, §10 signals and signal_accounts).
 */
export interface PriceLevels {
  entry: number;
  stopLoss: number;
  takeProfit: number;
}

export type LevelField = "symbol" | keyof PriceLevels;

/**
 * What the vision model returns (§6.5). Unreadable values are null, and each field carries a
 * 0–1 confidence so low-confidence digits can be marked "Please verify".
 */
export interface ParseResult {
  symbol: string | null;
  entry: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  confidence: Record<LevelField, number>;
  timeframe: string | null;
  notes: string | null;
}

/** What the chart reader read for a signal, null where it couldn't read a value (kept to mark edits). */
export interface ReadLevels {
  symbol: string | null;
  entry: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
}

/** Provisional: the PRD names a status column but not its values. */
export type SignalStatus = "draft" | "executing" | "completed";

export interface Signal {
  id: string;
  userId: string;
  direction: Direction;
  symbol: string;
  levels: PriceLevels;
  /** Private bucket key; served through short-lived signed URLs only. */
  imageKey: string;
  /** The model's output exactly as returned, kept to measure the parser correction rate. */
  rawParse: unknown;
  wasEdited: boolean;
  /** Generated when the user confirms (§6.8); repeats are rejected as DUPLICATE_SIGNAL. */
  idempotencyKey: string;
  status: SignalStatus;
  /** Accounts the user ticked on the confirmation screen. None is pre-selected (§20.2). */
  accountIds: string[];
  createdAt: string;
}
