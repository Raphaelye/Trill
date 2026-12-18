import Link from "next/link";
import { DemoTag, DisabledTag, Meter, StatusPill } from "@/components/app/bits";
import {
  accountBalance,
  atOpenTradeLimit,
  dailyLossLimitPct,
  trialKeptLine,
} from "@/lib/app-data/derive";
import type { AccountView, PlanUsage } from "@/lib/app-data/types";
import { PLANS, type AccountConnection } from "@/lib/domain/plans";
import { formatMoney, formatPercent } from "@/lib/format";
import { accountHref } from "@/lib/routes";
import s from "./AccountViews.module.css";

export const PLATFORM_LABEL = { mt4: "MT4", mt5: "MT5" } as const;

/** Why an account is idle and when it runs again, by its plan's hours (lib/domain/hosting.ts). */
const IDLE: Record<AccountConnection, { why: string; again: string }> = {
  "trading-week": { why: "while markets are closed", again: "an hour before they open on Sunday, or when you begin a signal" },
  "always-on": { why: "for now", again: "by itself within a few minutes" },
};

/** On an idle account's own page. */
export function idleNote(plan: PlanUsage): string {
  const kept = trialKeptLine(plan);
  if (kept) return `Disconnected because your free trial has ended. Orders already at your broker stay there. ${kept}`;
  const { connection } = PLANS[plan.planId];
  return `Stopped ${IDLE[connection].why}. It starts again ${IDLE[connection].again}.`;
}

/** Under a list with idle accounts in it. */
export function idleExplainer(plan: PlanUsage): string {
  const kept = trialKeptLine(plan);
  if (kept) return `Your account is disconnected because your free trial has ended. ${kept}`;
  const { connection } = PLANS[plan.planId];
  return `Idle accounts are stopped ${IDLE[connection].why}. They start again ${IDLE[connection].again.replace("by itself", "by themselves")}.`;
}

/** The figures under an account's name: "MT5 · 0.5% risk". The name itself says which account. */
export function accountMeta(account: AccountView["account"]): string {
  return `${PLATFORM_LABEL[account.platform]} · ${formatPercent(account.risk.riskPct, 2)} risk`;
}

function money(view: AccountView, amount: number | null | undefined): string {
  return amount == null || !view.currency ? "—" : formatMoney(amount, view.currency);
}

/** Desktop account card (design canvas, Main): status, money, and the limits that can block a trade. */
export function AccountCard({ view }: { view: AccountView }) {
  const { account } = view;
  const atLimit = atOpenTradeLimit(view);
  const limitPct = dailyLossLimitPct(view);
  return (
    <article className={s.card}>
      <div className={s.cardHead}>
        <div className={s.cardName}>
          <h3 className={s.name}>
            <Link href={accountHref(account.id)} className={s.cardLink}>
              {account.label}
            </Link>
          </h3>
          {/* The Demo tag rides with the figures so the name keeps the full width beside the pill. */}
          <p className={s.meta}>
            {accountMeta(account)}
            {view.isDemo && <DemoTag />}
            {!account.enabled && <DisabledTag />}
          </p>
        </div>
        <StatusPill status={account.status} />
      </div>

      <dl className={s.money}>
        <div>
          <dt>Balance</dt>
          <dd>{money(view, accountBalance(view))}</dd>
        </div>
        <div>
          <dt>Equity</dt>
          <dd>{money(view, view.snapshot?.equity)}</dd>
        </div>
      </dl>

      <dl className={s.limits}>
        <div className={s.limitRow}>
          <dt>Open trades</dt>
          <dd className={atLimit ? s.atLimit : undefined}>
            {view.openTrades ?? "—"} of {account.risk.maxOpenTrades}
            {atLimit && " · at limit"}
          </dd>
        </div>
        <div className={s.limitRow}>
          <dt>Daily loss</dt>
          <dd>
            {view.dailyLossPct == null ? "—" : formatPercent(view.dailyLossPct)}
            {limitPct != null && ` of ${formatPercent(limitPct, 2)}`}
          </dd>
        </div>
        {limitPct != null && view.dailyLossPct != null && <Meter value={view.dailyLossPct} max={limitPct} />}
      </dl>
    </article>
  );
}

/** Phone account rows (design canvas, Phone): name, one line of context, balance and status. */
export function AccountRows({ accounts }: { accounts: readonly AccountView[] }) {
  return (
    <ul className={s.rows}>
      {accounts.map((view) => {
        const { account } = view;
        const atLimit = atOpenTradeLimit(view);
        return (
          <li key={account.id} className={s.row}>
            <div className={s.rowMain}>
              <span className={s.rowName}>
                <Link href={accountHref(account.id)} className={s.cardLink}>
                  {account.label}
                </Link>
                {view.isDemo && <DemoTag />}
                {!account.enabled && <DisabledTag />}
              </span>
              <span className={`${s.rowMeta} ${atLimit ? s.atLimit : ""}`}>
                {atLimit
                  ? `At open-trade limit (${view.openTrades} of ${account.risk.maxOpenTrades})`
                  : accountMeta(account)}
              </span>
            </div>
            <div className={s.rowEnd}>
              <span className={s.rowBalance}>{money(view, accountBalance(view))}</span>
              <StatusPill status={account.status} small />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
