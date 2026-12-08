"use client";

import { createContext, Suspense, use, useCallback, useContext, useId, useMemo, useState, type ReactNode } from "react";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { Popover } from "@/components/ui/Popover";
import { setExecutionPaused } from "@/lib/app-data/actions";
import s from "./Execution.module.css";

/**
 * Pause all execution (PRD §6.11): the kill switch. The top-bar pill opens it on every screen,
 * the dashboard has a card for it, and a banner shows on every screen while it is paused.
 *
 * The saved state streams in from the server (queries.getExecutionPaused), so each control waits
 * for it inside its own <Suspense>. A click shows the new state at once and saves it; if saving
 * fails the switch flips back and says so.
 * The execution worker reads the saved switch for every order, just before sending it, and skips
 * orders still waiting while it is paused (lib/execution/process.ts, EXECUTION_PAUSED).
 */
interface ExecutionContextValue {
  saved: Promise<boolean>;
  /** The trader's latest choice this visit, shown while and after it saves. */
  chosen: boolean | null;
  saving: boolean;
  error: string | null;
  setPaused: (paused: boolean) => void;
}

const ExecutionContext = createContext<ExecutionContextValue | null>(null);

export function ExecutionProvider({ paused, children }: { paused: Promise<boolean>; children: ReactNode }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setPausedAndSave = useCallback((next: boolean) => {
    setChosen(next);
    setSaving(true);
    setError(null);
    const fail = (message: string) => {
      setChosen(!next);
      setError(message);
    };
    setExecutionPaused(next)
      .then((result) => {
        if (!result.ok) fail(result.message);
      })
      .catch(() => fail(next ? "Couldn't pause. Try again." : "Couldn't resume. Try again."))
      .finally(() => setSaving(false));
  }, []);

  const value = useMemo(
    () => ({ saved: paused, chosen, saving, error, setPaused: setPausedAndSave }),
    [paused, chosen, saving, error, setPausedAndSave],
  );
  return <ExecutionContext.Provider value={value}>{children}</ExecutionContext.Provider>;
}

/** The switch's state. Suspends until the saved state arrives, the first time on a page load. */
export function useExecution() {
  const context = useContext(ExecutionContext);
  if (!context) throw new Error("useExecution needs an ExecutionProvider (the app shell has one).");
  const paused = context.chosen ?? use(context.saved);
  return { paused, saving: context.saving, error: context.error, setPaused: context.setPaused };
}

function helpText(paused: boolean) {
  return paused
    ? "No new orders on any account until you resume. Orders already at your broker stay as they are."
    : "Pause all stops Trill placing new orders on every account. Orders already at your broker stay as they are.";
}

function ToggleButton({ className }: { className?: string }) {
  const { paused, saving, error, setPaused } = useExecution();
  return (
    <>
      <button
        type="button"
        className={`${s.toggle} ${paused ? s.toggleResume : ""} ${className ?? ""}`}
        disabled={saving}
        aria-busy={saving || undefined}
        onClick={() => setPaused(!paused)}
      >
        <Icon icon={paused ? PlayIcon : PauseIcon} size={18} strokeWidth={2} />
        {paused ? "Resume execution" : "Pause all execution"}
      </button>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** Top-bar pill. "full" reads "Execution on"; "short" reads "On" for the phone's sub-page bar. */
export function ExecutionPill({ size = "full" }: { size?: "full" | "short" }) {
  return (
    <Suspense
      fallback={
        <span className={`${s.pill} ${s.pillWaiting}`} aria-busy="true">
          <span className={s.dot} aria-hidden="true" />
          {size === "short" ? "…" : "Execution"}
        </span>
      }
    >
      <LivePill size={size} />
    </Suspense>
  );
}

function LivePill({ size }: { size: "full" | "short" }) {
  const { paused } = useExecution();
  const words = paused ? "Execution paused" : "Execution on";
  return (
    <Popover
      triggerClassName={`${s.pill} ${paused ? s.pillPaused : ""}`}
      triggerLabel={size === "short" ? `${words}. Open pause controls` : undefined}
      label="Execution"
      trigger={
        <>
          <span className={s.dot} aria-hidden="true" />
          {size === "short" ? (paused ? "Paused" : "On") : words}
        </>
      }
    >
      <div className={s.panel}>
        <p className={s.panelTitle}>Execution</p>
        <p className={s.state}>
          <span className={`${s.bigDot} ${paused ? s.bigDotPaused : ""}`} aria-hidden="true" />
          {paused ? "Paused" : "On"}
        </p>
        <p className={s.help}>{helpText(paused)}</p>
        <ToggleButton />
      </div>
    </Popover>
  );
}

export function PausedBanner() {
  return (
    <Suspense fallback={null}>
      <LiveBanner />
    </Suspense>
  );
}

function LiveBanner() {
  const { paused, saving, setPaused } = useExecution();
  if (!paused) return null;
  return (
    <div className={s.banner} role="status">
      <Icon icon={PauseIcon} size={20} strokeWidth={2} />
      <p>Execution is paused. Trill won&apos;t place any orders until you resume.</p>
      <button type="button" className={s.bannerButton} disabled={saving} onClick={() => setPaused(false)}>
        Resume execution
      </button>
    </div>
  );
}

/** The dashboard's Execution card. */
export function ExecutionCard({ className }: { className?: string }) {
  const titleId = useId();
  return (
    <section className={`${s.card} ${className ?? ""}`} aria-labelledby={titleId}>
      <div className={s.cardHead}>
        <h2 id={titleId} className={s.cardTitle}>
          Execution
        </h2>
        <Suspense fallback={<p className={s.cardState} aria-busy="true" />}>
          <CardState />
        </Suspense>
      </div>
      <Suspense fallback={<p className={s.help}>{helpText(false)}</p>}>
        <CardBody />
      </Suspense>
    </section>
  );
}

function CardState() {
  const { paused } = useExecution();
  return (
    <p className={s.cardState}>
      <span className={`${s.bigDot} ${paused ? s.bigDotPaused : ""}`} aria-hidden="true" />
      {paused ? "Paused" : "On"}
    </p>
  );
}

function CardBody() {
  const { paused } = useExecution();
  return (
    <>
      <p className={s.help}>{helpText(paused)}</p>
      <ToggleButton className={s.cardToggle} />
    </>
  );
}
