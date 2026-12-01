"use client";

import { useId } from "react";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
  Loading03Icon,
  PencilEdit02Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import type { ParseState } from "@/lib/app-data/types";
import { DIRECTION_LABEL, DIRECTIONS, type Direction } from "@/lib/domain/direction";
import type { LevelField } from "@/lib/domain/signals";
import { formatPrice, formatRatio } from "@/lib/format";
import { orderTypeLabel, type ConfirmModel, type FieldModel, type OrderChoice } from "./model";
import s from "./LevelsCard.module.css";

interface Props {
  model: ConfirmModel;
  parse: ParseState;
  direction: Direction;
  orderChoice: OrderChoice;
  onDirection: (direction: Direction) => void;
  onChange: (key: LevelField, value: string) => void;
  onUndo: (key: LevelField) => void;
  onVerify: (key: LevelField) => void;
  onOrderChoice: (choice: OrderChoice) => void;
}

/** Levels as read, editable, checked against the direction, with what follows from them (PRD §6.7 1–2). */
export function LevelsCard({ model, parse, direction, orderChoice, onDirection, onChange, onUndo, onVerify, onOrderChoice }: Props) {
  const titleId = useId();
  const listId = useId();
  const reading = parse.status === "reading";
  const { check, stats, plan, digits } = model;
  const price = (value: number) => formatPrice(value, digits);
  const points = (value: number) => `${value.toLocaleString("en-US")} points`;
  const rrNote = stats ? (stats.rr >= 10 ? "Unusually high. Check TP." : stats.rr < 0.5 ? "Unusually low. Check SL and TP." : null) : null;

  return (
    <section className={s.card} aria-labelledby={titleId}>
      <div className={s.head}>
        <h2 id={titleId} className={s.title}>
          Levels
        </h2>
        <div role="group" aria-label="Direction" className={s.segment}>
          {DIRECTIONS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={direction === d}
              className={s.segmentButton}
              onClick={() => onDirection(d)}
            >
              <Icon icon={d === "long" ? ArrowUpRight01Icon : ArrowDownRight01Icon} size={16} strokeWidth={2.2} />
              {DIRECTION_LABEL[d]}
            </button>
          ))}
        </div>
      </div>

      {reading && (
        <p className={s.banner} role="status">
          <Icon icon={Loading03Icon} size={20} className={s.spinner} />
          <span>
            <strong>Reading your chart.</strong> This usually takes under 10 seconds.
          </span>
        </p>
      )}
      {parse.status === "no_box" && (
        <div className={s.banner}>
          <p>
            <strong>We couldn&apos;t find a position box in this image.</strong> Enter the symbol and levels
            yourself. The chart stays beside them for reference.
          </p>
        </div>
      )}
      {parse.status === "unavailable" && (
        <div className={s.banner}>
          <p>
            <strong>{parse.message ?? "Auto-reading is unavailable."}</strong> Enter the symbol and levels
            yourself. The chart stays beside them for reference.
          </p>
        </div>
      )}
      {check?.kind === "other_direction" && (
        <div className={`${s.banner} ${s.bannerProblem} ${s.bannerAction}`} role="alert">
          <p>
            These numbers look like a {DIRECTION_LABEL[check.other]}. Switch to {DIRECTION_LABEL[check.other]}?
          </p>
          <button type="button" className={s.bannerButton} onClick={() => onDirection(check.other)}>
            Switch to {DIRECTION_LABEL[check.other]}
          </button>
        </div>
      )}
      {check?.kind === "out_of_order" && (
        <p className={`${s.banner} ${s.bannerProblem}`} role="alert">
          {direction === "long"
            ? "For a Long, SL must be below Entry and TP above it."
            : "For a Short, TP must be below Entry and SL above it."}
        </p>
      )}

      <div className={s.fields}>
        {model.fields.map((field) => (
          <LevelInput
            key={field.key}
            field={field}
            disabled={reading}
            listId={field.key === "symbol" ? listId : undefined}
            onChange={onChange}
            onUndo={onUndo}
            onVerify={onVerify}
          />
        ))}
        <datalist id={listId}>
          {model.knownSymbols.map((symbol) => (
            <option key={symbol} value={symbol} />
          ))}
        </datalist>
      </div>

      {check?.kind === "ok" && (
        <p className={s.fits}>
          <Icon icon={Tick02Icon} size={16} strokeWidth={2.4} />
          {direction === "long" ? "Fits a Long: SL below Entry, TP above." : "Fits a Short: TP below Entry, SL above."}
        </p>
      )}

      <dl className={s.stats}>
        <div>
          <dt>Stop</dt>
          <dd>
            <span className={s.mono}>{stats ? price(stats.stop) : "—"}</span>
            {stats && <span className={s.sub}>{points(stats.stopPoints)}</span>}
          </dd>
        </div>
        <div>
          <dt>Target</dt>
          <dd>
            <span className={s.mono}>{stats ? price(stats.target) : "—"}</span>
            {stats && <span className={s.sub}>{points(stats.targetPoints)}</span>}
          </dd>
        </div>
        <div>
          <dt>R:R</dt>
          <dd>
            <span className={s.mono}>{stats ? formatRatio(stats.rr) : "—"}</span>
            {rrNote && <span className={`${s.sub} ${s.subProblem}`}>{rrNote}</span>}
          </dd>
        </div>
        <div>
          <dt>Order</dt>
          <dd>{model.orderType ? orderTypeLabel(model.orderType) : "—"}</dd>
        </div>
      </dl>

      {plan?.near && (
        <div className={s.choice}>
          <p>Price is {price(plan.distance)} from Entry. Choose how Trill enters.</p>
          <div role="group" aria-label="Order type" className={`${s.segment} ${s.segmentOnWhite}`}>
            <button
              type="button"
              aria-pressed={orderChoice === "market"}
              className={s.segmentButton}
              onClick={() => onOrderChoice("market")}
            >
              Market
            </button>
            <button
              type="button"
              aria-pressed={orderChoice === "pending"}
              className={s.segmentButton}
              onClick={() => onOrderChoice("pending")}
            >
              {orderTypeLabel(plan.pending)}
            </button>
          </div>
        </div>
      )}
      {plan && !plan.near && (
        <p className={s.why}>
          Entry is {price(plan.distance)} {plan.above ? "above" : "below"} the current price ({price(plan.price)}), so
          Trill places a {orderTypeLabel(plan.pending).toLowerCase()}.
        </p>
      )}
    </section>
  );
}

function LevelInput({
  field,
  disabled,
  listId,
  onChange,
  onUndo,
  onVerify,
}: {
  field: FieldModel;
  disabled: boolean;
  listId?: string;
  onChange: Props["onChange"];
  onUndo: Props["onUndo"];
  onVerify: Props["onVerify"];
}) {
  const id = useId();
  const noteId = useId();
  const { note } = field;
  const toneClass = field.tone === "attention" ? s.inputAttention : field.tone === "edited" ? s.inputEdited : "";
  const noteClass =
    note?.tone === "edited" ? s.noteEdited : note?.tone === "warning" ? s.noteWarning : s.noteProblem;

  return (
    <div className={s.field}>
      <label htmlFor={id} className={s.label}>
        {field.label}
      </label>
      <input
        id={id}
        className={`${s.input} ${toneClass}`}
        type="text"
        inputMode={field.key === "symbol" ? "text" : "decimal"}
        autoCapitalize={field.key === "symbol" ? "characters" : "off"}
        autoComplete="off"
        spellCheck={false}
        list={listId}
        value={field.value}
        placeholder={disabled ? "Reading…" : field.key === "symbol" ? "Search symbols" : "0.00"}
        disabled={disabled}
        aria-invalid={field.invalid || undefined}
        aria-describedby={note ? noteId : undefined}
        onChange={(event) =>
          onChange(field.key, field.key === "symbol" ? event.target.value.toUpperCase() : event.target.value)
        }
      />
      {note && (
        <p id={noteId} className={`${s.note} ${noteClass}`}>
          {note.tone === "edited" && <Icon icon={PencilEdit02Icon} size={12} strokeWidth={2.2} />}
          <span>{note.text}</span>
          {note.action === "undo" && (
            <button type="button" className={s.noteButton} onClick={() => onUndo(field.key)}>
              Undo
            </button>
          )}
          {note.action === "verify" && (
            <button type="button" className={s.noteButton} onClick={() => onVerify(field.key)}>
              Looks right
            </button>
          )}
        </p>
      )}
    </div>
  );
}
