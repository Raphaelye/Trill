import Image from "next/image";
import { PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { PendingButton } from "@/components/app-shell/PendingBackend";
import { DirectionTag, OutcomeChip } from "@/components/app/bits";
import { Icon } from "@/components/ui/Icon";
import {
  ORDER_TYPE_LABEL,
  canRetry,
  executionAction,
  executionsStamp,
  isInProgress,
  nonePlaced,
  outcomeNote,
  outcomeSummary,
  riskReward,
  signalOrderType,
  skipGroups,
  stopDistance,
  totalRisk,
} from "@/lib/app-data/derive";
import type { ExecutionView, SignalView } from "@/lib/app-data/types";
import type { ExecutionStatus } from "@/lib/domain/executions";
import type { PriceLevels } from "@/lib/domain/signals";
import { formatLots, formatMoney, formatPrice, formatRatio, formatWhen } from "@/lib/format";
import { RetryButton } from "./RetryButton";
import { SignalWatcher } from "./SignalWatcher";
import s from "./SignalDetail.module.css";

const LEVELS: { key: keyof PriceLevels; label: string }[] = [
  { key: "entry", label: "Entry" },
  { key: "stopLoss", label: "Stop loss" },
  { key: "takeProfit", label: "Take profit" },
];

/** Statuses whose order reached the broker, so lots, risk and an order ID exist. */
const RAN: ReadonlySet<ExecutionStatus> = new Set(["placed", "filled", "unconfirmed", "placing", "delayed"]);

/** "FTMO Challenge and Exness Live", "A, B and C". */
function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The order line under an account: "Sell limit at 3,928.58", "Sending a sell limit…". */
function orderLine(e: ExecutionView, entry: string, price: (v: number) => string): string | null {
  const type = ORDER_TYPE_LABEL[e.orderType];
  switch (e.status) {
    case "queued":
    case "placing":
    case "delayed":
      return e.orderType === "market" ? "Sending a market order…" : `Sending a ${type.toLowerCase()}…`;
    case "filled":
      return e.fillPrice != null ? `${type} filled at ${price(e.fillPrice)}` : `${type} filled`;
    case "placed":
    case "unconfirmed":
      return e.orderType === "market" ? "Market order" : `${type} at ${entry}`;
    default:
      return null;
  }
}

/**
 * One signal and where its orders stand (design canvas, Results and PhoneSignal). After Execute
 * the trader lands here and the accounts fill in as the broker answers: while any order is on its
 * way, SignalWatcher re-renders the page as each one lands.
 *
 * `live` is a saved signal, whose failed orders retry for real; a sample's Retry says it isn't
 * connected.
 */
export function SignalDetail({ view, now, live = false }: { view: SignalView; now: Date; live?: boolean }) {
  const { signal, priceDigits } = view;
  const price = (v: number) => formatPrice(v, priceDigits);
  const orderType = signalOrderType(view);
  const risk = totalRisk(view.executions);
  const currency = view.executions[0]?.currency ?? "USD";
  const anySkipped = view.executions.some((e) => e.status === "skipped");
  const note = outcomeNote(view.executions);
  const groups = nonePlaced(view.executions) ? skipGroups(view.executions) : [];

  return (
    <div className={s.page}>
      {live && (
        <SignalWatcher
          signalId={signal.id}
          stamp={executionsStamp(view.executions)}
          inFlight={isInProgress(view.executions)}
        />
      )}
      <div className={s.intro}>
        <div className={s.summary}>
          <span className={s.summaryStart}>
            <DirectionTag direction={signal.direction} withIcon />
            <span className={s.muted}>
              {signal.symbol}
              {view.timeframe ? ` · ${view.timeframe}` : ""} · {formatWhen(new Date(signal.createdAt), now)}
            </span>
          </span>
          <span className={s.outcome} role="status">
            {outcomeSummary(view.executions)}
          </span>
        </div>
        {note && <p className={s.note}>{note}</p>}
      </div>

      {groups.length > 0 && (
        <section className={s.nonePlaced} aria-labelledby="none-placed-title">
          <div className={s.nonePlacedText}>
            <h2 id="none-placed-title" className={s.nonePlacedTitle}>
              Nothing reached your brokers
            </h2>
            {groups.map((group) => (
              <p key={group.message}>
                <strong>{group.message}</strong> Skipped on {joinNames(group.accounts)}.
                {group.action ? ` ${group.action}` : ""}
              </p>
            ))}
          </div>
          <PendingButton action="Starting again with this chart" className={s.nonePlacedButton}>
            Start again with this chart
          </PendingButton>
        </section>
      )}

      <div className={s.columns}>
        <section className={`${s.card} ${s.chartCard}`} aria-label="Chart">
          {view.imageUrl ? (
            <>
              <Image
                src={view.imageUrl}
                alt={`The ${signal.symbol}${view.timeframe ? ` ${view.timeframe}` : ""} chart this signal was read from, showing Entry ${price(signal.levels.entry)}, SL ${price(signal.levels.stopLoss)} and TP ${price(signal.levels.takeProfit)}`}
                width={750}
                height={1294}
                sizes="(min-width: 900px) 420px, 100vw"
                className={s.chart}
                priority
              />
              <a href={view.imageUrl} target="_blank" rel="noreferrer" className={s.textLink}>
                View full image
              </a>
            </>
          ) : (
            <p className={s.noImage}>The chart image isn&apos;t stored with this signal.</p>
          )}
        </section>

        <div className={s.side}>
          <section className={s.card} aria-labelledby="accounts-log-title">
            <div className={s.cardHeadRow}>
              <h2 id="accounts-log-title" className={s.cardTitle}>
                Accounts
              </h2>
              <span className={s.muted}>
                Total risk <span className={s.total}>{risk > 0 ? formatMoney(risk, currency, 0) : "—"}</span>
              </span>
            </div>
            <ul className={s.log}>
              {view.executions.map((e) => {
                // On this page the Retry button is the action for a failed order.
                const action = e.status === "failed" ? null : executionAction(e);
                const line = orderLine(e, price(signal.levels.entry), price);
                return (
                  <li key={e.id} className={s.logRow}>
                    <div className={s.logHead}>
                      <span className={s.logName}>
                        <span className={s.account}>{e.accountLabel}</span>
                        {line && <span className={s.orderLine}>{line}</span>}
                      </span>
                      <OutcomeChip status={e.status} />
                    </div>
                    {RAN.has(e.status) && (
                      <dl className={s.logFigures}>
                        <div>
                          <dt>Lots</dt>
                          <dd>{formatLots(e.lotSize)}</dd>
                        </div>
                        <div>
                          <dt>Risk</dt>
                          <dd>{formatMoney(e.riskAmount, e.currency, 0)}</dd>
                        </div>
                        <div>
                          <dt>Broker order</dt>
                          <dd>{e.brokerOrderId ?? "—"}</dd>
                        </div>
                      </dl>
                    )}
                    {e.message && (
                      <p className={`${s.reason} ${e.status === "skipped" ? "" : s.problem}`}>
                        {e.message} {action && <span className={s.action}>{action}</span>}
                      </p>
                    )}
                    {canRetry(e) &&
                      (live ? (
                        <RetryButton
                          executionId={e.id}
                          accountLabel={e.accountLabel}
                          className={s.retry}
                          errorClassName={`${s.reason} ${s.problem}`}
                        />
                      ) : (
                        <PendingButton action="Retry" className={s.retry}>
                          Retry on {e.accountLabel}
                        </PendingButton>
                      ))}
                  </li>
                );
              })}
            </ul>
            {anySkipped && (
              <p className={s.footnote}>Skipped accounts are never retried, so fix the reason first.</p>
            )}
          </section>

          <section className={s.card} aria-labelledby="levels-title">
            <h2 id="levels-title" className={s.cardTitle}>
              Levels
            </h2>
            <dl className={s.levels}>
              {LEVELS.map(({ key, label }) => {
                const value = signal.levels[key];
                const read = view.readLevels?.[key];
                const edited = read != null && read !== value;
                return (
                  <div key={key} className={s.levelRow}>
                    <dt>
                      {label}
                      {edited && (
                        <span className={s.edited}>
                          <Icon icon={PencilEdit02Icon} size={12} strokeWidth={2.2} />
                          You edited this. Trill read {price(read)}
                        </span>
                      )}
                    </dt>
                    <dd>{price(value)}</dd>
                  </div>
                );
              })}
            </dl>
            <dl className={s.stats}>
              <div>
                <dt>Stop</dt>
                <dd className={s.mono}>{price(stopDistance(signal.levels))}</dd>
              </div>
              <div>
                <dt>R:R</dt>
                <dd className={s.mono}>{formatRatio(riskReward(signal.levels))}</dd>
              </div>
              <div>
                <dt>Order</dt>
                <dd>{orderType ? ORDER_TYPE_LABEL[orderType] : "—"}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
