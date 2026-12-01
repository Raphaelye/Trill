"use client";

import { useEffect, useId, useRef } from "react";
import { ArrowDownRight01Icon, ArrowUpRight01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { DIRECTION_LABEL, type Direction } from "@/lib/domain/direction";
import s from "./FinalCheck.module.css";

export interface FinalCheckSummary {
  direction: Direction;
  symbol: string;
  accounts: string[];
  totalRisk: string;
  entry: string;
  stopLoss: string;
  takeProfit: string;
  order: string;
}

/**
 * The last look before orders go out (PRD §6.8): the four things most likely to be wrong,
 * direction, symbol, number of accounts and total risk, then the levels. A modal on desktop and a
 * bottom sheet on phones, on the native <dialog>, so focus, Esc and the inert page come from
 * the browser.
 */
export function FinalCheck({
  open,
  summary,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  summary: FinalCheckSummary;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Cancel takes focus, so an Enter pressed out of habit never places orders.
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const count = summary.accounts.length;

  return (
    <dialog
      ref={dialogRef}
      className={s.dialog}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClose={() => {
        if (open) onCancel();
      }}
      onClick={(event) => {
        // A click on the dimmed backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className={s.body}>
        <span className={s.grabber} aria-hidden="true" />
        <div className={s.titles}>
          <h2 id={titleId} className={s.title}>
            Place these orders?
          </h2>
          <p id={textId} className={s.text}>
            Trill sends them to your brokers as soon as you confirm.
          </p>
        </div>

        <dl className={s.facts}>
          <div className={s.fact}>
            <dt>Direction</dt>
            <dd className={`${s.big} ${summary.direction === "long" ? s.long : s.short}`}>
              <Icon
                icon={summary.direction === "long" ? ArrowUpRight01Icon : ArrowDownRight01Icon}
                size={20}
                strokeWidth={2.4}
              />
              {DIRECTION_LABEL[summary.direction]}
            </dd>
          </div>
          <div className={s.fact}>
            <dt>Symbol</dt>
            <dd className={s.big}>{summary.symbol}</dd>
          </div>
          <div className={s.fact}>
            <dt>Accounts</dt>
            <dd>
              <span className={s.big}>{count}</span>
              <span className={s.names}>{summary.accounts.join(", ")}</span>
            </dd>
          </div>
          <div className={s.fact}>
            <dt>Total risk</dt>
            <dd className={`${s.big} ${s.mono}`}>{summary.totalRisk}</dd>
          </div>
        </dl>

        <dl className={s.levels}>
          <div>
            <dt>Entry</dt>
            <dd className={s.mono}>{summary.entry}</dd>
          </div>
          <div>
            <dt>Stop loss</dt>
            <dd className={s.mono}>{summary.stopLoss}</dd>
          </div>
          <div>
            <dt>Take profit</dt>
            <dd className={s.mono}>{summary.takeProfit}</dd>
          </div>
          <div>
            <dt>Order</dt>
            <dd>{summary.order}</dd>
          </div>
        </dl>

        <div className={s.buttons}>
          <button ref={cancelRef} type="button" className={s.cancel} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={s.confirm} onClick={onConfirm}>
            Confirm
          </button>
        </div>
      </div>
    </dialog>
  );
}
