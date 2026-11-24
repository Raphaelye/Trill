"use client";

import { useState, type ComponentProps } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import s from "./Field.module.css";

type Props = Omit<ComponentProps<"input">, "id" | "type"> & {
  id: string;
  label: string;
  hint?: string;
};

/** Password input with a show/hide button inside the pill. */
export function PasswordField({ id, label, hint, ...input }: Props) {
  const [visible, setVisible] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      <div className={s.control}>
        <input
          id={id}
          type={visible ? "text" : "password"}
          className={`${s.input} ${s.withAction}`}
          aria-describedby={hintId}
          {...input}
        />
        <button
          type="button"
          className={s.action}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={id}
          onClick={() => setVisible((v) => !v)}
        >
          <HugeiconsIcon icon={visible ? ViewOffSlashIcon : ViewIcon} size={20} aria-hidden="true" />
        </button>
      </div>
      {hint && (
        <p className={s.hint} id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}
