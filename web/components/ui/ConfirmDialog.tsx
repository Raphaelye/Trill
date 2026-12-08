"use client";

import { useEffect, useId, useRef } from "react";
import s from "./Dialog.module.css";

/**
 * A yes/no question before something that can't be undone, on the native <dialog> (focus, Esc
 * and the inert page come from the browser). A modal on desktop, a bottom sheet on phones, like
 * the final check before placing orders. Cancel takes focus, so a stray Enter does nothing.
 */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  busyLabel,
  busy = false,
  error = null,
  danger = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  busyLabel?: string;
  busy?: boolean;
  error?: string | null;
  danger?: boolean;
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
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <dialog
      ref={dialogRef}
      className={s.dialog}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClose={() => {
        if (open) cancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div className={s.body}>
        <span className={s.grabber} aria-hidden="true" />
        <div className={s.titles}>
          <h2 id={titleId} className={s.title}>
            {title}
          </h2>
          <p id={textId} className={s.text}>
            {text}
          </p>
        </div>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.buttons}>
          <button ref={cancelRef} type="button" className={s.cancel} onClick={cancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`${s.confirm} ${danger ? s.danger : ""}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
