"use client";

import { createContext, useContext, useId, useMemo, useState, type ReactNode } from "react";
import { PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";
import { Popover } from "@/components/ui/Popover";
import s from "./Execution.module.css";

/**
 * Pause all execution (PRD §6.11): the kill switch. The top-bar pill opens it on every screen,
 * the dashboard has a card for it, and a banner shows on every screen while it is paused.
 *
 * TODO(backend): today this is local state that resets on reload. It must be stored per user
 * and enforced by the execution worker, not only shown here.
 */
interface ExecutionState {
  paused: boolean;
  setPaused: (paused: boolean) => void;
}

const ExecutionContext = createContext<ExecutionState>({ paused: false, setPaused: () => {} });

export function ExecutionProvider({ initialPaused, children }: { initialPaused: boolean; children: ReactNode }) {
  const [paused, setPaused] = useState(initialPaused);
  const value = useMemo(() => ({ paused, setPaused }), [paused]);
  return <ExecutionContext.Provider value={value}>{children}</ExecutionContext.Provider>;
}

export function useExecution() {
  return useContext(ExecutionContext);
}

function helpText(paused: boolean) {
  return paused
    ? "No new orders on any account until you resume. Orders already at your broker stay as they are."
    : "Pause all stops Trill placing new orders on every account. Orders already at your broker stay as they are.";
}

function ToggleButton({ className }: { className?: string }) {
  const { paused, setPaused } = useExecution();
  return (
    <button
      type="button"
      className={`${s.toggle} ${paused ? s.toggleResume : ""} ${className ?? ""}`}
      onClick={() => setPaused(!paused)}
    >
      <Icon icon={paused ? PlayIcon : PauseIcon} size={18} strokeWidth={2} />
      {paused ? "Resume execution" : "Pause all execution"}
    </button>
  );
}

/** Top-bar pill. "full" reads "Execution on"; "short" reads "On" for the phone's sub-page bar. */
export function ExecutionPill({ size = "full" }: { size?: "full" | "short" }) {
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
  const { paused, setPaused } = useExecution();
  if (!paused) return null;
  return (
    <div className={s.banner} role="status">
      <Icon icon={PauseIcon} size={20} strokeWidth={2} />
      <p>Execution is paused. Trill won&apos;t place any orders until you resume.</p>
      <button type="button" className={s.bannerButton} onClick={() => setPaused(false)}>
        Resume execution
      </button>
    </div>
  );
}

/** The dashboard's Execution card. */
export function ExecutionCard({ className }: { className?: string }) {
  const { paused } = useExecution();
  const titleId = useId();
  return (
    <section className={`${s.card} ${className ?? ""}`} aria-labelledby={titleId}>
      <div className={s.cardHead}>
        <h2 id={titleId} className={s.cardTitle}>
          Execution
        </h2>
        <p className={s.cardState}>
          <span className={`${s.bigDot} ${paused ? s.bigDotPaused : ""}`} aria-hidden="true" />
          {paused ? "Paused" : "On"}
        </p>
      </div>
      <p className={s.help}>{helpText(paused)}</p>
      <ToggleButton className={s.cardToggle} />
    </section>
  );
}
