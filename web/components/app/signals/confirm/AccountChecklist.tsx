"use client";

import Link from "next/link";
import { useId } from "react";
import { DemoTag, StatusPill } from "@/components/app/bits";
import { formatLots, formatMoney } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { ConfirmModel, RowModel } from "./model";
import s from "./AccountChecklist.module.css";

interface Props {
  model: ConfirmModel;
  onToggle: (accountId: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
}

/**
 * Every connected account with its lots, risk and Ready or the reason it can't trade (PRD §6.7 3–4,
 * §8). Nothing is ticked for the trader, and skipped accounts stay listed with their reason.
 */
export function AccountChecklist({ model, onToggle, onSelectAll, onClear }: Props) {
  const titleId = useId();
  const { rows } = model;

  if (rows.length === 0) {
    return (
      <section className={s.card} aria-labelledby={titleId}>
        <h2 id={titleId} className={s.title}>
          Accounts
        </h2>
        <p className={s.summary}>No accounts connected yet. Connect one to execute this signal.</p>
        <Link href={ROUTES.connectAccount} className={s.connect}>
          Connect account
        </Link>
      </section>
    );
  }

  const summary = model.levels
    ? `${model.readyIds.length} of ${rows.length} ready. Tick the ones to trade on.`
    : "Lots and risk show once the levels are complete.";

  return (
    <section className={s.card} aria-labelledby={titleId}>
      <div className={s.head}>
        <div className={s.headText}>
          <h2 id={titleId} className={s.title}>
            Accounts
          </h2>
          <p className={s.summary}>{summary}</p>
        </div>
        <div className={s.headActions}>
          <button type="button" className={s.pill} onClick={onSelectAll} disabled={model.readyIds.length === 0}>
            Select all ready
          </button>
          <button type="button" className={s.pill} onClick={onClear} disabled={model.picked.length === 0}>
            Clear
          </button>
        </div>
      </div>

      <div className={s.table}>
        <div className={`${s.row} ${s.columns}`} aria-hidden="true">
          <span className={s.hName}>Account</span>
          <span className={s.hConnection}>Connection</span>
          <span className={s.hLots}>Lots</span>
          <span className={s.hRisk}>Risk</span>
        </div>
        <ul className={s.list}>
          {rows.map((row) => (
            <AccountRow key={row.id} row={row} onToggle={onToggle} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function AccountRow({ row, onToggle }: { row: RowModel; onToggle: Props["onToggle"] }) {
  const id = useId();
  const noteId = useId();
  const { account } = row.view;
  const starting = row.preview.kind === "starting" && account.status === "idle";

  return (
    <li className={`${s.row} ${row.ready ? "" : s.locked}`}>
      <span className={s.check}>
        <input
          id={id}
          type="checkbox"
          checked={row.checked}
          disabled={!row.ready}
          aria-describedby={row.note ? noteId : undefined}
          onChange={() => onToggle(row.id)}
        />
      </span>
      <label htmlFor={id} className={s.name}>
        <span className={s.nameLine}>
          <span className={s.label}>{row.label}</span>
          {row.isDemo && <DemoTag />}
        </span>
        <span className={s.meta}>{row.meta}</span>
      </label>
      <span className={s.connection}>
        <StatusPill status={account.status} small label={starting ? "Starting" : undefined} />
      </span>
      <span className={`${s.figures} ${row.lots == null ? s.figuresEmpty : ""}`}>
        <span className={s.lots}>
          {row.lots == null ? "—" : formatLots(row.lots)}
          <span className={s.unit}> lots</span>
        </span>
        <span className={s.risk}>
          {row.riskAmount == null ? "—" : formatMoney(row.riskAmount, row.view.currency)}
          <span className={s.unit}> risk</span>
        </span>
      </span>
      <span className={`${s.chip} ${row.chip.tone === "on" ? s.chipOn : ""}`}>{row.chip.label}</span>
      {row.note && (
        <p id={noteId} className={s.note}>
          {row.note.text} {row.note.action && <span className={s.action}>{row.note.action}</span>}
        </p>
      )}
    </li>
  );
}
