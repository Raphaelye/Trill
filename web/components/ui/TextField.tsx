import type { ComponentProps, ReactNode } from "react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "./Icon";
import s from "./Field.module.css";

type Props = Omit<ComponentProps<"input">, "id"> & {
  id: string;
  label: string;
  /** A limit the field keeps (password length, file size), tied to the input for screen readers. */
  hint?: string;
  /** What's wrong with the value; shown in place of the hint and announced with the field. */
  error?: string | null;
  /**
   * A warning about a value that's allowed but unusual (a risk above the recommendation): kept
   * under the hint, announced with the field, never blocking.
   */
  note?: string | null;
  /** Extra content under the field, such as suggested values. */
  children?: ReactNode;
};

export function TextField({ id, label, hint, error, note, className, children, ...input }: Props) {
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const noteId = note && !error ? `${id}-note` : undefined;
  const describedBy = [errorId ?? hintId, noteId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={[s.input, className].filter(Boolean).join(" ")}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        {...input}
      />
      {error ? (
        <p className={s.error} id={errorId}>
          {error}
        </p>
      ) : (
        hint && (
          <p className={s.hint} id={hintId}>
            {hint}
          </p>
        )
      )}
      {noteId && (
        <p className={s.note} id={noteId}>
          <Icon icon={Alert02Icon} size={16} strokeWidth={2} className={s.noteIcon} />
          <span>{note}</span>
        </p>
      )}
      {children}
    </div>
  );
}

export function Checkbox({
  children,
  ...input
}: Omit<ComponentProps<"input">, "type"> & { children: ReactNode }) {
  return (
    <label className={s.check}>
      <input type="checkbox" {...input} />
      <span>{children}</span>
    </label>
  );
}
