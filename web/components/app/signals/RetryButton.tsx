"use client";

import { useState } from "react";
import { retryExecution } from "@/lib/app-data/signalActions";

/**
 * Retry on one account's failed or unconfirmed order (PRD §6.10). The server queues it again and
 * re-renders the page, whose watcher then follows it; this only shows that it is on its way, or
 * why it couldn't be.
 */
export function RetryButton({
  executionId,
  accountLabel,
  className,
  errorClassName,
}: {
  executionId: string;
  accountLabel: string;
  className?: string;
  errorClassName?: string;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={sending}
        aria-busy={sending || undefined}
        onClick={async () => {
          setSending(true);
          setError(null);
          try {
            const result = await retryExecution(executionId);
            if (!result.ok) setError(result.message);
          } catch {
            setError("Couldn't reach Trill. Try again.");
          } finally {
            setSending(false);
          }
        }}
      >
        {sending ? "Retrying…" : `Retry on ${accountLabel}`}
      </button>
      {error && (
        <p className={errorClassName} role="alert">
          {error}
        </p>
      )}
    </>
  );
}
