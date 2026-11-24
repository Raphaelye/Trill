import type { ComponentProps, ReactNode } from "react";
import s from "./Field.module.css";

type Props = Omit<ComponentProps<"input">, "id"> & {
  id: string;
  label: string;
  /** A limit the field keeps (password length, file size), tied to the input for screen readers. */
  hint?: string;
};

export function TextField({ id, label, hint, className, ...input }: Props) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={[s.input, className].filter(Boolean).join(" ")}
        aria-describedby={hintId}
        {...input}
      />
      {hint && (
        <p className={s.hint} id={hintId}>
          {hint}
        </p>
      )}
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
