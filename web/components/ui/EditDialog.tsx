"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import s from "./Dialog.module.css";

/**
 * A small form in a dialog, for changing one setting: a modal on desktop, a bottom sheet on
 * phones, on the native <dialog> like ConfirmDialog. Opens with its first text field focused and
 * selected; Enter saves, Esc and the backdrop cancel. Mount it open and unmount it to close.
 */
export function EditDialog({
  title,
  text,
  saveLabel = "Save",
  busyLabel = "Saving…",
  busy = false,
  error = null,
  extra,
  onCancel,
  onSave,
  children,
}: {
  title: string;
  text?: string;
  saveLabel?: string;
  busyLabel?: string;
  busy?: boolean;
  /** A problem saving (not a field's own error, which goes under the field). */
  error?: string | null;
  /** A secondary action under the fields, such as removing the item. */
  extra?: { label: string; onClick: () => void };
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    const field = dialog.querySelector<HTMLInputElement>("input:not([type=radio]):not([type=checkbox]):not(:disabled)");
    if (field) {
      field.focus();
      field.select();
    }
    return () => dialog.close();
  }, []);

  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <dialog
      ref={dialogRef}
      className={s.dialog}
      aria-labelledby={titleId}
      aria-describedby={text ? textId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <form
        className={s.body}
        noValidate
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onSave();
        }}
      >
        <span className={s.grabber} aria-hidden="true" />
        <div className={s.titles}>
          <h2 id={titleId} className={s.title}>
            {title}
          </h2>
          {text && (
            <p id={textId} className={s.text}>
              {text}
            </p>
          )}
        </div>
        <fieldset className={s.fields} disabled={busy}>
          {children}
        </fieldset>
        {extra && (
          <button type="button" className={s.extra} onClick={extra.onClick} disabled={busy}>
            {extra.label}
          </button>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.buttons}>
          <button type="button" className={s.cancel} onClick={cancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={s.confirm} disabled={busy}>
            {busy ? busyLabel : saveLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
