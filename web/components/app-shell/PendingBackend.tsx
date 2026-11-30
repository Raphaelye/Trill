"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentProps } from "react";
import s from "./PendingBackend.module.css";

/**
 * Controls whose work needs the Trill backend (MetaApi, the database, the chart reader) are
 * drawn as designed but, until it exists, only say so in a short notice. Search the code for
 * PendingButton / usePendingBackend to find every one when wiring the backend.
 */
const NotifyContext = createContext<(action: string) => void>(() => {});

export function PendingBackendProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((action: string) => {
    if (timer.current) clearTimeout(timer.current);
    setNotice({ text: `${action} isn't connected yet. It arrives with the Trill backend.`, key: Date.now() });
    timer.current = setTimeout(() => setNotice(null), 4000);
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      <div className={s.region} role="status" aria-live="polite">
        {notice && (
          <p key={notice.key} className={s.notice}>
            {notice.text}
          </p>
        )}
      </div>
    </NotifyContext.Provider>
  );
}

export function usePendingBackend() {
  return useContext(NotifyContext);
}

/** A button drawn as designed that, for now, explains it needs the backend. */
export function PendingButton({
  action,
  onClick,
  ...props
}: ComponentProps<"button"> & {
  /** What the button does, in a few words: "Rename", "Turn on two-step verification". */
  action: string;
}) {
  const notify = usePendingBackend();
  return (
    <button
      type="button"
      onClick={(event) => {
        onClick?.(event);
        notify(action);
      }}
      {...props}
    />
  );
}
