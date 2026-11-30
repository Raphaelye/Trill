"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession, useUser } from "@clerk/nextjs";
import { formatAgo } from "@/lib/format";
import s from "./Settings.module.css";

type Sessions = Awaited<ReturnType<NonNullable<ReturnType<typeof useUser>["user"]>["getSessions"]>>;

function deviceName(activity: Sessions[number]["latestActivity"] | undefined): string {
  const browser = activity?.browserName || "A browser";
  const device = activity?.deviceType || (activity?.isMobile ? "a phone" : "a computer");
  return `${browser} on ${device}`;
}

function place(activity: Sessions[number]["latestActivity"] | undefined): string {
  return [activity?.city, activity?.country].filter(Boolean).join(", ");
}

/** Signed-in devices from Clerk, with log out per device and everywhere else. */
export function SignedInDevices() {
  const { user } = useUser();
  const { session: current } = useSession();
  const [sessions, setSessions] = useState<Sessions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      setError(null);
      setSessions(await user.getSessions());
    } catch {
      setError("Couldn't load your devices.");
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    user
      .getSessions()
      .then((list) => {
        if (!cancelled) setSessions(list);
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load your devices.");
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const revoke = async (ids: string[], key: string) => {
    if (!sessions) return;
    setBusy(key);
    try {
      await Promise.all(sessions.filter((x) => ids.includes(x.id)).map((x) => x.revoke()));
      await load();
    } catch {
      setError("Couldn't log that device out. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const now = new Date();
  const ordered = sessions
    ? [...sessions].sort((a, b) => (a.id === current?.id ? -1 : b.id === current?.id ? 1 : 0))
    : null;
  const others = ordered?.filter((x) => x.id !== current?.id) ?? [];

  return (
    <section className={s.card} aria-labelledby="devices-title">
      <h2 id="devices-title" className={s.cardTitle}>
        Signed-in devices
      </h2>
      {error && (
        <p className={s.error} role="alert">
          {error}{" "}
          <button type="button" className={s.small} onClick={() => void load()}>
            Retry
          </button>
        </p>
      )}
      {!ordered && !error && (
        <ul className={s.devices} aria-busy="true" aria-label="Loading devices">
          {[0, 1].map((i) => (
            <li key={i} className={s.device}>
              <span className={s.deviceText} style={{ width: "100%" }}>
                <span className={s.placeholderLine} />
                <span className={s.placeholderLine} style={{ width: "35%" }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {ordered && (
        <ul className={s.devices}>
          {ordered.map((x) => {
            const isCurrent = x.id === current?.id;
            const where = place(x.latestActivity);
            return (
              <li key={x.id} className={s.device}>
                <span className={s.deviceText}>
                  <span className={s.deviceName}>{deviceName(x.latestActivity)}</span>
                  <span className={`${s.deviceMeta} ${isCurrent ? s.current : ""}`}>
                    {isCurrent ? "This device" : `Active ${formatAgo(x.lastActiveAt, now).toLowerCase()}`}
                    {where && ` · ${where}`}
                  </span>
                </span>
                {!isCurrent && (
                  <button
                    type="button"
                    className={s.small}
                    disabled={busy !== null}
                    onClick={() => void revoke([x.id], x.id)}
                  >
                    {busy === x.id ? "Logging out…" : "Log out"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {others.length > 0 && (
        <button
          type="button"
          className={`${s.button} ${s.danger}`}
          disabled={busy !== null}
          onClick={() => void revoke(others.map((x) => x.id), "all")}
        >
          {busy === "all" ? "Logging out…" : "Log out of all other devices"}
        </button>
      )}
    </section>
  );
}
