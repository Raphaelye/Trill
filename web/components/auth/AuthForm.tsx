"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { GoogleIcon } from "./GoogleIcon";
import s from "./AuthForm.module.css";

/** Shown instead of signing in until auth is built (PRD milestone 2). */
const PREVIEW_MESSAGE = "This is a preview. Sign-in isn't connected yet.";

/**
 * A real form (native validation, Enter submits) that stops short of a server: submitting
 * shows the preview message in a live region. Swap onSubmit for a server action when auth lands.
 */
export function AuthForm({
  label,
  submitLabel,
  google = false,
  children,
}: {
  label: string;
  submitLabel: string;
  /** Adds "Continue with Google" (PRD §6.1). */
  google?: boolean;
  children: ReactNode;
}) {
  const [status, setStatus] = useState("");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(PREVIEW_MESSAGE);
  }

  return (
    <form className={s.form} aria-label={label} onSubmit={onSubmit}>
      {children}
      <Button type="submit" className={s.submit}>
        {submitLabel}
      </Button>
      {google && (
        <>
          <p className={s.or}>or</p>
          <Button variant="secondary" onClick={() => setStatus(PREVIEW_MESSAGE)}>
            <GoogleIcon />
            Continue with Google
          </Button>
        </>
      )}
      <p className={s.status} role="status">
        {status}
      </p>
    </form>
  );
}

/** "Keep me signed in" on the left, "Forgot password?" on the right. */
export function AuthFormRow({ children }: { children: ReactNode }) {
  return <div className={s.row}>{children}</div>;
}
