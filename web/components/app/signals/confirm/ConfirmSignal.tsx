"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Image01Icon } from "@hugeicons/core-free-icons";
import { useExecution } from "@/components/app-shell/Execution";
import { accountMeta } from "@/components/app/accounts/AccountViews";
import { ConnectionWatcher } from "@/components/app/accounts/ConnectionWatcher";
import { Icon } from "@/components/ui/Icon";
import type { ConfirmData, LiveMarket, SignalDraft } from "@/lib/app-data/types";
import { DIRECTION_LABEL, type Direction } from "@/lib/domain/direction";
import type { LevelField } from "@/lib/domain/signals";
import { readConfirmMarket } from "@/lib/app-data/marketActions";
import { executeSignal } from "@/lib/app-data/signalActions";
import { formatMoney, formatPrice } from "@/lib/format";
import { ROUTES, signalHref } from "@/lib/routes";
import { ACCEPTED_IMAGES, imageProblem } from "@/lib/chart-image";
import { setDraft, useDraft, type StoredDraft } from "@/lib/signal-draft";
import { AccountChecklist } from "./AccountChecklist";
import { FinalCheck, type FinalCheckSummary } from "./FinalCheck";
import { LevelsCard } from "./LevelsCard";
import { buildModel, normalizeSymbol, orderTypeLabel, startValues, type FieldValues, type OrderChoice } from "./model";
import s from "./ConfirmSignal.module.css";

interface Props {
  data: ConfirmData;
  /** A sample draft from `?sample=…`; otherwise the chart handed over by New signal. */
  sampleDraft: SignalDraft | null;
  /** Where Confirm goes in a sample run. */
  sampleResultsHref: string | null;
}

function fromStored(stored: StoredDraft): SignalDraft {
  return {
    direction: stored.direction,
    imageUrl: stored.url,
    imageAlt: `Your ${DIRECTION_LABEL[stored.direction]} chart${stored.file.name ? `, ${stored.file.name}` : ""}`,
    // "reading" until the chart reader answers (lib/signal-draft.ts); then read, no box, or
    // manual entry when it couldn't (PRD §9.1).
    parse: stored.parse,
  };
}

/**
 * Confirmation screen (design canvas, Confirm and PhoneConfirm): the chart beside its levels,
 * every account with its lots and risk, and Execute, which opens the final check.
 */
export function ConfirmSignal({ data, sampleDraft, sampleResultsHref }: Props) {
  const stored = useDraft();
  const draft = sampleDraft ?? (stored ? fromStored(stored) : null);
  if (!draft) return <NoChart />;
  return (
    <ConfirmForm
      key={sampleDraft ? "sample" : `draft-${stored?.id}`}
      draft={draft}
      rawParse={sampleDraft ? null : (stored?.rawParse ?? null)}
      data={data}
      isSample={sampleDraft != null}
      sampleResultsHref={sampleResultsHref}
    />
  );
}

function NoChart() {
  return (
    <section className={s.empty} aria-labelledby="no-chart-title">
      <span className={s.emptyIcon} aria-hidden="true">
        <Icon icon={Image01Icon} size={26} />
      </span>
      <h2 id="no-chart-title" className={s.emptyTitle}>
        No chart to confirm
      </h2>
      <p className={s.emptyText}>Add your chart on New signal and Trill brings it here with its levels.</p>
      <Link href={ROUTES.newSignal} className={s.emptyLink}>
        Add a chart
      </Link>
    </section>
  );
}

const plural = (count: number) => `${count} ${count === 1 ? "account" : "accounts"}`;

/** Prices move: the brokers are asked again this often while the screen is open and visible. */
const LIVE_EVERY_MS = 5000;

/**
 * Each online account's figures, spec and quote for `symbol`, from its broker, refreshed every few
 * seconds (readConfirmMarket). `accountsKey` changes when an account comes online, so it is read
 * straight away rather than at the next refresh.
 */
function useLiveMarket(enabled: boolean, symbol: string | null, accountsKey: string): LiveMarket | null {
  const [live, setLive] = useState<LiveMarket | null>(null);
  useEffect(() => {
    if (!enabled || !symbol) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (document.visibilityState === "visible") {
        const result = await readConfirmMarket(symbol).catch(() => null);
        if (stopped) return;
        if (result) setLive(result);
      }
      timer = setTimeout(tick, LIVE_EVERY_MS);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [enabled, symbol, accountsKey]);
  return enabled ? live : null;
}

function ConfirmForm({
  draft,
  rawParse,
  data,
  isSample,
  sampleResultsHref,
}: {
  draft: SignalDraft;
  /** The reader's JSON as returned, saved with the signal (PRD §15). */
  rawParse: unknown;
  data: ConfirmData;
  isSample: boolean;
  sampleResultsHref: string | null;
}) {
  const router = useRouter();
  const { paused } = useExecution();
  const replaceRef = useRef<HTMLInputElement>(null);

  const [direction, setDirection] = useState<Direction>(draft.direction);
  const [values, setValues] = useState<FieldValues>(() => startValues(draft.parse, data.market));
  const [verified, setVerified] = useState<ReadonlySet<LevelField>>(() => new Set());
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [orderChoice, setOrderChoice] = useState<OrderChoice>("market");
  const [checkOpen, setCheckOpen] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  /**
   * The saved signal, once Execute has gone through. Next keeps this page mounted (hidden) after
   * leaving it, so this lock is still on if the trader comes Back: the same chart can't be sent
   * twice from here.
   */
  const [sentId, setSentId] = useState<string | null>(null);
  /** One idempotency key per confirmation: sending the same one again (a lost answer) is one signal. */
  const keyRef = useRef<{ key: string; fingerprint: string } | null>(null);

  // The reader answers after this screen opens: fill the form from the answer when it lands.
  // Ticks and the chosen tab stay as they are. (React's pattern for state that follows a prop.)
  const [answered, setAnswered] = useState(draft.parse);
  if (answered !== draft.parse) {
    setAnswered(draft.parse);
    setValues(startValues(draft.parse, data.market));
    setVerified(new Set());
  }

  const typedSymbol = normalizeSymbol(values.symbol);
  const live = useLiveMarket(
    data.live,
    data.symbols.includes(typedSymbol) ? typedSymbol : null,
    data.accounts.map((a) => `${a.account.id}:${a.account.status}`).join(","),
  );

  const model = buildModel({
    data,
    parse: draft.parse,
    direction,
    values,
    verified,
    picked,
    orderChoice,
    paused,
    accountMeta: (view) => accountMeta(view.account),
    live,
  });
  const canExecute = model.blocked === null && !sending && sentId === null;
  const count = model.picked.length;
  const price = (value: number) => formatPrice(value, model.digits);

  const summary: FinalCheckSummary | null =
    model.levels && model.orderType
      ? {
          direction,
          symbol: model.symbol,
          accounts: model.picked.map((row) => row.label),
          totalRisk: formatMoney(model.totalRisk, model.currency),
          entry: price(model.levels.entry),
          stopLoss: price(model.levels.stopLoss),
          takeProfit: price(model.levels.takeProfit),
          order: orderTypeLabel(model.orderType),
        }
      : null;

  const confirm = async () => {
    setCheckOpen(false);
    if (sampleResultsHref) {
      router.push(sampleResultsHref);
      return;
    }
    if (!model.levels || sending || sentId) return;
    const read = draft.parse.status === "read" ? draft.parse.result : null;
    const order = {
      direction,
      symbol: model.symbol,
      levels: model.levels,
      orderChoice,
      accountIds: model.picked.map((row) => row.id),
    };
    // A new key only when what is being confirmed changed; otherwise a resend reuses it.
    const fingerprint = JSON.stringify(order);
    if (keyRef.current?.fingerprint !== fingerprint) keyRef.current = { key: crypto.randomUUID(), fingerprint };

    setSending(true);
    setSendError(null);
    try {
      const result = await executeSignal({
        ...order,
        idempotencyKey: keyRef.current.key,
        timeframe: read?.timeframe ?? null,
        read: read ? { symbol: read.symbol, entry: read.entry, stopLoss: read.stopLoss, takeProfit: read.takeProfit } : null,
        rawParse,
      });
      if (result.ok) {
        setSentId(result.value.signalId);
        router.push(signalHref(result.value.signalId));
      } else {
        setSendError(result.message);
      }
    } catch {
      setSendError("Couldn't reach Trill. Try again: the same confirmation is never sent twice.");
    } finally {
      setSending(false);
    }
  };

  const replaceImage = (file: File) => {
    const problem = imageProblem(file);
    setImageError(problem);
    if (problem) return;
    // A new chart is a new reading, so the form starts over for it.
    setDraft(direction, file);
    if (isSample) router.replace(ROUTES.confirmSignal);
  };

  const readValues = () => startValues(draft.parse, data.market);

  return (
    <>
      {/* Accounts started for this signal: each is checked until it is online (or gives up). */}
      {data.live &&
        data.accounts
          .filter((view) => view.account.status === "connecting")
          .map((view) => <ConnectionWatcher key={view.account.id} accountId={view.account.id} />)}
      <div className={s.columns}>
        <section className={s.chartCard} aria-label="Chart">
          {/* The trader's own file (an object URL) or a sample image; next/image can't optimise the first. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={draft.imageUrl} alt={draft.imageAlt} className={s.chart} />
          <div className={s.chartLinks}>
            <a href={draft.imageUrl} target="_blank" rel="noreferrer" className={s.textLink}>
              View full image
            </a>
            <button type="button" className={s.textLink} onClick={() => replaceRef.current?.click()}>
              Replace image
            </button>
          </div>
          <input
            ref={replaceRef}
            type="file"
            accept={ACCEPTED_IMAGES.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) replaceImage(file);
            }}
          />
          {imageError && (
            <p className={s.imageError} role="alert">
              {imageError}
            </p>
          )}
        </section>

        <div className={s.side}>
          <LevelsCard
            model={model}
            parse={draft.parse}
            direction={direction}
            orderChoice={orderChoice}
            onDirection={setDirection}
            onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))}
            onUndo={(key) => setValues((current) => ({ ...current, [key]: readValues()[key] }))}
            onVerify={(key) => setVerified((current) => new Set(current).add(key))}
            onOrderChoice={setOrderChoice}
          />

          <AccountChecklist
            model={model}
            onToggle={(id) =>
              setPicked((current) => {
                const next = new Set(current);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onSelectAll={() => setPicked(new Set(model.readyIds))}
            onClear={() => setPicked(new Set())}
          />

          {data.accounts.length > 0 && (
            <section className={s.execute} aria-label="Execute">
              <div className={s.executeRow}>
                <p className={s.total}>
                  <span className={s.totalLabel}>Selected</span>
                  <span className={s.totalValue}>{count === 0 ? "No accounts" : plural(count)}</span>
                </p>
                <p className={`${s.total} ${s.totalRisk}`}>
                  <span className={s.totalLabel}>Total risk</span>
                  <span className={`${s.totalValue} ${s.mono}`}>
                    {count === 0 || !model.levels ? "—" : formatMoney(model.totalRisk, model.currency)}
                  </span>
                </p>
                <button
                  type="button"
                  className={s.executeButton}
                  disabled={!canExecute}
                  aria-busy={sending || undefined}
                  onClick={() => setCheckOpen(true)}
                >
                  {sentId ? "Sent" : sending ? "Sending…" : count > 0 ? `Execute on ${plural(count)}` : "Execute"}
                </button>
              </div>
              <p
                className={`${s.executeNote} ${sendError || (!sentId && model.blockedProblem) ? s.executeNoteProblem : ""}`}
                aria-live="polite"
              >
                {sentId ? (
                  <>
                    Sent to the queue.{" "}
                    <Link href={signalHref(sentId)} className={s.textLink}>
                      See where the orders stand
                    </Link>
                  </>
                ) : (
                  (sendError ??
                  model.blocked ??
                  "Orders go to your brokers as soon as you confirm. You're responsible for the trades you place.")
                )}
              </p>
            </section>
          )}
        </div>
      </div>

      {summary && (
        <FinalCheck
          open={checkOpen && canExecute}
          summary={summary}
          onCancel={() => setCheckOpen(false)}
          onConfirm={confirm}
        />
      )}
    </>
  );
}
