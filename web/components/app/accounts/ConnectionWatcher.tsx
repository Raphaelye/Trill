"use client";

import { useEffect } from "react";
import { refreshAccountStatus } from "@/lib/app-data/accountActions";

const EVERY_MS = 4000;
/**
 * Past this the account has settled on the server side anyway: a started account times out after
 * 5 minutes (lib/metaapi/status.ts), an interrupted one is dropped after 15 (accountActions.ts).
 */
const STOP_AFTER_MS = 20 * 60_000;

/**
 * While an account is connecting, asks the server every few seconds how MetaApi is getting on.
 * The server action saves each change and refreshes the page, so the status pill, figures and
 * note update themselves; this renders nothing. Polling, because MetaApi has no way to wait for
 * a connection over REST.
 */
export function ConnectionWatcher({ accountId }: { accountId: string }) {
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();

    const tick = async () => {
      if (stopped) return;
      // A hidden tab waits; the poll resumes when it is shown again.
      if (document.visibilityState === "visible") {
        const result = await refreshAccountStatus(accountId).catch(() => undefined);
        if (stopped || result === null || (result && result.status !== "connecting")) return;
      }
      if (Date.now() - started < STOP_AFTER_MS) timer = setTimeout(tick, EVERY_MS);
    };
    timer = setTimeout(tick, 1500);

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [accountId]);

  return null;
}
