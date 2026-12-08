/**
 * Connected MT4/MT5 accounts and their risk rules (PRD §6.2, §6.3, §10 trading_accounts).
 * The broker password is never part of this model: it goes straight to MetaApi, and we keep
 * only the MetaApi account ID.
 */
export type Platform = "mt4" | "mt5";

/**
 * "idle": stopped on MetaApi to save cost (plans with on-demand connection, lib/domain/plans.ts).
 * It starts again when the user begins a signal, so it is not a problem state like "offline".
 */
export type ConnectionStatus = "online" | "connecting" | "idle" | "offline" | "auth_failed";

export interface RiskSettings {
  /** Percent of balance lost if the stop loss is hit. Fixed per account, not per signal (§20.1). */
  riskPct: number;
  /** New trades are blocked once realised + floating loss for the day reaches this (§7.2). */
  maxDailyLoss: { unit: "percent" | "amount"; value: number };
  maxOpenTrades: number;
  /** Whitelist of our symbols. Empty means every symbol is allowed. */
  allowedSymbols: string[];
  /** Setups with a lower reward-to-risk ratio are skipped (RR_BELOW_MIN). */
  minRiskReward: number;
  /** Hard lot ceiling regardless of the calculation. null means no cap. */
  maxLot: number | null;
  /**
   * Max distance in points between the live price and Entry for market execution,
   * keyed by symbol class. The classes are still to be defined.
   */
  driftTolerance: Record<string, number>;
  /** Our symbol → this broker's symbol, e.g. { XAUUSD: "XAUUSD.r" }. */
  symbolMap: Record<string, string>;
}

/** Suggested defaults from PRD §6.3, still to be validated with users. */
export const DEFAULT_RISK_SETTINGS: RiskSettings = {
  riskPct: 1,
  maxDailyLoss: { unit: "percent", value: 3 },
  maxOpenTrades: 5,
  allowedSymbols: [],
  minRiskReward: 1,
  maxLot: null,
  driftTolerance: {},
  symbolMap: {},
};

export interface TradingAccount {
  id: string;
  userId: string;
  metaapiAccountId: string;
  label: string;
  broker: string;
  /** Broker server name, e.g. "ICMarketsSC-Demo". */
  server: string;
  platform: Platform;
  risk: RiskSettings;
  /**
   * The broker's own symbol names, last read from MetaApi; empty until the account has been
   * online once. Unmapped symbols resolve against these (brokerSymbolFor, lib/domain/symbols.ts).
   */
  brokerSymbols?: string[];
  /** Disabled accounts are never offered for execution. */
  enabled: boolean;
  status: ConnectionStatus;
}

/** Live figures shown in the account list; read from MetaApi, not stored. */
export interface AccountSnapshot {
  balance: number;
  equity: number;
  freeMargin: number;
  currency: string;
}
