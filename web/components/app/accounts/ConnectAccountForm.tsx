"use client";

import { useState } from "react";
import { usePendingBackend } from "@/components/app-shell/PendingBackend";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import type { Platform } from "@/lib/domain/accounts";
import s from "./ConnectAccountForm.module.css";

/**
 * Connect an MT4/MT5 account (PRD §6.2). The password goes to MetaApi from the server and is never
 * stored by Trill, so submitting waits for the backend; the form itself is complete.
 */
export function ConnectAccountForm({ blocked }: { blocked: string | null }) {
  const [platform, setPlatform] = useState<Platform>("mt5");
  const notify = usePendingBackend();

  return (
    <form
      className={s.form}
      onSubmit={(event) => {
        event.preventDefault();
        notify("Connecting an account");
      }}
    >
      <TextField
        id="account-label"
        name="label"
        label="Account name"
        placeholder="e.g. FTMO challenge"
        hint="Only you see this name."
        autoComplete="off"
        required
      />

      <fieldset className={s.platform}>
        <legend className={s.legend}>Platform</legend>
        <div className={s.segment}>
          {(["mt4", "mt5"] as const).map((p) => (
            <label key={p} className={s.option}>
              <input
                type="radio"
                name="platform"
                value={p}
                checked={platform === p}
                onChange={() => setPlatform(p)}
              />
              <span>{p.toUpperCase()}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={s.pair}>
        <TextField
          id="account-login"
          name="login"
          label="Login"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 51234567"
          required
        />
        <TextField
          id="account-server"
          name="server"
          label="Server"
          autoComplete="off"
          placeholder="e.g. ICMarketsSC-Demo"
          hint="As shown in MetaTrader's login window."
          required
        />
      </div>

      <TextField
        id="account-password"
        name="password"
        type="password"
        label="Master password"
        autoComplete="off"
        hint="Not the investor password. It goes to MetaApi and Trill never stores it."
        required
      />

      {blocked && (
        <p className={s.blocked} role="status">
          {blocked}
        </p>
      )}

      <Button type="submit" className={s.submit} disabled={Boolean(blocked)}>
        Connect account
      </Button>
    </form>
  );
}
