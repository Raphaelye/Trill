"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { TextField } from "@/components/ui/TextField";
import { abandonConnect, connectAccount, type ConnectResult } from "@/lib/app-data/accountActions";
import type { AddStage } from "@/lib/metaapi/status";
import { LABEL_MAX, parseConnectInput, type ConnectInput, type ConnectInputField } from "@/lib/app-data/connectInput";
import { accountHref } from "@/lib/routes";
import s from "./ConnectAccountForm.module.css";

/** How long to keep asking MetaApi about a login it is still checking before giving up. */
const PENDING_LIMIT_MS = 3 * 60_000;

const EMPTY: ConnectInput = { label: "", platform: "mt5", login: "", server: "", password: "" };

const PLATFORMS = [
  { value: "mt4", label: "MT4" },
  { value: "mt5", label: "MT5" },
] as const;

/** "settings" and "login" are what MetaApi says it is busy with (AddStage). */
type Phase = "idle" | "sending" | AddStage;

const PROGRESS: Record<Exclude<Phase, "idle">, string> = {
  sending: "Sending the login to MetaApi…",
  settings: "MetaApi is reading your broker's server settings. This can take a few minutes.",
  login: "MetaApi is checking the login with your broker.",
};

/** Show the time waited once the wait is long enough to wonder about. */
const SHOW_ELAPSED_AFTER_MS = 10_000;

/** Same login, server and password: the browser's memory only, never sent or stored. */
function fingerprint(v: ConnectInput): string {
  return JSON.stringify([v.login, v.server, v.password]);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 75000 → "1:15" */
function minutesAndSeconds(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Milliseconds since `since`, ticking every second; null while `since` is null. */
function useElapsed(since: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since == null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return since == null ? null : Math.max(0, now - since);
}

/**
 * Connect an MT4/MT5 account (PRD §6.2). The password goes to MetaApi from the server and is
 * never stored by Trill. MetaApi reads the broker server's settings and checks the login before it
 * answers, which took 2 minutes for the first real account; the form says which of the two it is
 * on, shows the time, and asks again meanwhile. A refused login isn't sent again unchanged,
 * because MetaApi charges for repeated failures (PRD §16).
 */
export function ConnectAccountForm({ blocked }: { blocked: string | null }) {
  const router = useRouter();
  const [values, setValues] = useState<ConnectInput>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<ConnectInputField, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const elapsed = useElapsed(startedAt);
  const refused = useRef(new Map<string, string>());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const set = (field: ConnectInputField) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (field === "server") setSuggestions([]);
  };

  function show(result: Exclude<ConnectResult, { kind: "connected" } | { kind: "pending" }>, sent: ConnectInput) {
    if (result.kind === "invalid") {
      setErrors(result.errors);
      return;
    }
    const { failure } = result;
    if (failure.permanent) refused.current.set(fingerprint(sent), failure.message);
    if (failure.field) setErrors({ [failure.field]: failure.message });
    else setMessage(failure.message);
    setSuggestions(failure.suggestions);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== "idle" || blocked) return;
    setMessage(null);
    setSuggestions([]);

    const parsed = parseConnectInput(values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    const sent = parsed.input;
    const earlier = refused.current.get(fingerprint(sent));
    if (earlier) {
      setMessage(`${earlier} Change the login, server or password before trying again.`);
      return;
    }

    setErrors({});
    setPhase("sending");
    const started = Date.now();
    setStartedAt(started);
    const stop = () => {
      setPhase("idle");
      setStartedAt(null);
    };
    let resumeId: string | null = null;
    try {
      for (;;) {
        const result = await connectAccount(sent, resumeId);
        if (!alive.current) return;
        if (result.kind === "connected") {
          router.push(accountHref(result.accountId));
          return;
        }
        if (result.kind !== "pending") {
          show(result, sent);
          stop();
          return;
        }
        resumeId = result.accountId;
        setPhase(result.stage);
        if (Date.now() - started > PENDING_LIMIT_MS) {
          // The account page keeps watching: MetaApi may still finish on its own.
          const { kept } = await abandonConnect(result.accountId);
          if (!alive.current) return;
          if (kept) {
            router.push(accountHref(result.accountId));
            return;
          }
          setMessage("MetaApi is taking too long to check this login. Try again in a few minutes.");
          stop();
          return;
        }
        await wait(result.retryAfterSec * 1000);
        if (!alive.current) return;
      }
    } catch {
      if (!alive.current) return;
      setMessage("Trill couldn't reach the server. Check your connection and try again.");
      stop();
    }
  }

  const busy = phase !== "idle";

  return (
    <form className={s.form} onSubmit={submit} noValidate aria-busy={busy}>
      <TextField
        id="account-label"
        name="label"
        label="Account name"
        placeholder="e.g. FTMO challenge"
        hint="Only you see this name."
        autoComplete="off"
        maxLength={LABEL_MAX}
        value={values.label}
        onChange={set("label")}
        error={errors.label}
        disabled={busy}
        required
      />

      <Segmented
        legend="Platform"
        name="platform"
        value={values.platform}
        options={PLATFORMS}
        onChange={(platform) => setValues((v) => ({ ...v, platform }))}
        disabled={busy}
      />

      <div className={s.pair}>
        <TextField
          id="account-login"
          name="login"
          label="Login"
          inputMode="numeric"
          autoComplete="off"
          placeholder="e.g. 51234567"
          value={values.login}
          onChange={set("login")}
          error={errors.login}
          disabled={busy}
          required
        />
        <TextField
          id="account-server"
          name="server"
          label="Server"
          autoComplete="off"
          placeholder="e.g. ICMarketsSC-Demo"
          hint="As shown in MetaTrader's login window."
          value={values.server}
          onChange={set("server")}
          error={errors.server}
          disabled={busy}
          required
        >
          {suggestions.length > 0 && (
            <ul className={s.suggestions} aria-label="Servers MetaApi knows">
              {suggestions.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    className={s.suggestion}
                    onClick={() => {
                      setValues((v) => ({ ...v, server: name }));
                      setErrors((e) => ({ ...e, server: undefined }));
                      setSuggestions([]);
                    }}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TextField>
      </div>

      <TextField
        id="account-password"
        name="password"
        type="password"
        label="Master password"
        autoComplete="off"
        hint="Not the investor password. It goes to MetaApi and Trill never stores it."
        value={values.password}
        onChange={set("password")}
        error={errors.password}
        disabled={busy}
        required
      />

      {blocked && (
        <p className={s.blocked} role="status">
          {blocked}
        </p>
      )}
      {message && (
        <p className={s.message} role="alert">
          {message}
        </p>
      )}

      <div className={s.actions}>
        <Button type="submit" className={s.submit} disabled={Boolean(blocked) || busy}>
          {busy ? "Connecting…" : "Connect account"}
        </Button>
        <p className={s.progress} role="status">
          {phase !== "idle" && PROGRESS[phase]}
        </p>
        {phase !== "idle" && elapsed != null && elapsed >= SHOW_ELAPSED_AFTER_MS && (
          // Outside the status region, so screen readers don't hear every second.
          <span className={s.elapsed}>{minutesAndSeconds(elapsed)}</span>
        )}
      </div>
    </form>
  );
}
