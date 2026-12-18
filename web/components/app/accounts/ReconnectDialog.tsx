"use client";

import { useId, useRef, useState } from "react";
import { EditDialog } from "@/components/ui/EditDialog";
import { TextField } from "@/components/ui/TextField";
import { reconnectAccount } from "@/lib/app-data/accountActions";
import { passwordError } from "@/lib/app-data/connectInput";

/**
 * The account's new master password, after the trader changed it at the broker (PRD §6.2). On
 * success the server refreshes the page, which then shows the account connecting.
 */
export function ReconnectDialog({ accountId, label, onClose }: { accountId: string; label: string; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Passwords the broker refused, kept only while this is open: MetaApi charges for repeats. */
  const refused = useRef(new Set<string>());
  const id = useId();

  async function save() {
    setError(null);
    const problem = refused.current.has(password)
      ? "Your broker already refused this password. Enter a different one."
      : passwordError(password);
    setFieldError(problem);
    if (problem) return;

    setBusy(true);
    const result = await reconnectAccount(accountId, password).catch(() => ({
      ok: false as const,
      message: "Trill couldn't reach the server. Check your connection and try again.",
      field: null,
      permanent: false,
    }));
    if (result.ok) {
      onClose();
      return;
    }
    if (result.permanent) refused.current.add(password);
    if (result.field) setFieldError(result.message);
    else setError(result.message);
    setBusy(false);
  }

  return (
    <EditDialog
      title={`Reconnect ${label}`}
      text="Enter the password you now use for this account in MetaTrader. Trill then restarts the account, which can take 10 minutes or more, and it can't place orders until it's back. Its settings and history stay."
      saveLabel="Reconnect"
      busyLabel="Checking…"
      busy={busy}
      error={error}
      onCancel={onClose}
      onSave={() => void save()}
    >
      <TextField
        id={`${id}-password`}
        type="password"
        label="New master password"
        hint="Not the investor password. It goes to MetaApi and Trill never stores it."
        autoComplete="off"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setFieldError(null);
        }}
        error={fieldError}
      />
    </EditDialog>
  );
}
