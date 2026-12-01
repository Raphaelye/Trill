"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Image01Icon } from "@hugeicons/core-free-icons";
import { useExecution } from "@/components/app-shell/Execution";
import { usePendingBackend } from "@/components/app-shell/PendingBackend";
import { accountMeta } from "@/components/app/accounts/AccountViews";
import { Icon } from "@/components/ui/Icon";
import type { ConfirmData, SignalDraft } from "@/lib/app-data/types";
import { DIRECTION_LABEL, type Direction } from "@/lib/domain/direction";
import type { LevelField } from "@/lib/domain/signals";
import { formatMoney, formatPrice } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { ACCEPTED_IMAGES, imageProblem } from "@/lib/chart-image";
import { setDraft, useDraft, type StoredDraft } from "@/lib/signal-draft";
import { AccountChecklist } from "./AccountChecklist";
import { FinalCheck, type FinalCheckSummary } from "./FinalCheck";
import { LevelsCard } from "./LevelsCard";
import { buildModel, orderTypeLabel, startValues, type FieldValues, type OrderChoice } from "./model";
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

function ConfirmForm({
  draft,
  data,
  isSample,
  sampleResultsHref,
}: {
  draft: SignalDraft;
  data: ConfirmData;
  isSample: boolean;
  sampleResultsHref: string | null;
}) {
  const router = useRouter();
  const notify = usePendingBackend();
  const { paused } = useExecution();
  const replaceRef = useRef<HTMLInputElement>(null);

  const [direction, setDirection] = useState<Direction>(draft.direction);
  const [values, setValues] = useState<FieldValues>(() => startValues(draft.parse, data.market));
  const [verified, setVerified] = useState<ReadonlySet<LevelField>>(() => new Set());
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [orderChoice, setOrderChoice] = useState<OrderChoice>("market");
  const [checkOpen, setCheckOpen] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  // The reader answers after this screen opens: fill the form from the answer when it lands.
  // Ticks and the chosen tab stay as they are. (React's pattern for state that follows a prop.)
  const [answered, setAnswered] = useState(draft.parse);
  if (answered !== draft.parse) {
    setAnswered(draft.parse);
    setValues(startValues(draft.parse, data.market));
    setVerified(new Set());
  }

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
  });
  const canExecute = model.blocked === null;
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

  const confirm = () => {
    setCheckOpen(false);
    if (sampleResultsHref) {
      router.push(sampleResultsHref);
      return;
    }
    // TODO(backend): create the signal (with the draft's rawParse, the reader's answer as returned,
    // so edits stay measurable, PRD §15) and a fresh idempotency key (crypto.randomUUID()), lock
    // Execute until the server answers (PRD §6.8), queue one job per ticked account, then open
    // the signal's page, where per-account results arrive live. Next keeps this page mounted
    // (hidden) after leaving it, so release the lock on arrival rather than on unmount.
    notify("Placing orders");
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
                  onClick={() => setCheckOpen(true)}
                >
                  {count > 0 ? `Execute on ${plural(count)}` : "Execute"}
                </button>
              </div>
              <p className={`${s.executeNote} ${model.blockedProblem ? s.executeNoteProblem : ""}`} aria-live="polite">
                {model.blocked ?? "Orders go to your brokers as soon as you confirm. You're responsible for the trades you place."}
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
