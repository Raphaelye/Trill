"use client";

import { useId, useMemo, useState } from "react";
import { ArrowDown01Icon, Search01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { usePendingBackend } from "@/components/app-shell/PendingBackend";
import { SignalList, SignalTable } from "@/components/app/signals/SignalLists";
import { Icon } from "@/components/ui/Icon";
import { Popover } from "@/components/ui/Popover";
import type { SignalRow } from "@/lib/app-data/rows";
import s from "./HistoryView.module.css";

type Filter = "all" | "long" | "short" | "attention";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "long", label: "Long" },
  { id: "short", label: "Short" },
  { id: "attention", label: "Needs attention" },
];

/**
 * History (design canvas, PhoneHistory): search by symbol, filter by direction or by what needs
 * the trader, narrow to one account, grouped by day. Filtering runs on the rows already loaded;
 * "Show earlier signals" needs paging from the backend.
 */
export function HistoryView({
  rows,
  accounts,
}: {
  rows: readonly SignalRow[];
  accounts: readonly { id: string; label: string }[];
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [accountId, setAccountId] = useState<string | null>(null);
  const notify = usePendingBackend();

  const shown = useMemo(() => {
    const q = query.trim().toUpperCase();
    return rows.filter((row) => {
      if (q && !row.symbol.includes(q)) return false;
      if (filter === "long" || filter === "short") {
        if (row.direction !== filter) return false;
      }
      if (filter === "attention" && !row.attention) return false;
      if (accountId && !row.results.some((r) => r.accountId === accountId)) return false;
      return true;
    });
  }, [rows, query, filter, accountId]);

  const groups = useMemo(() => {
    const out: { day: string; rows: SignalRow[] }[] = [];
    for (const row of shown) {
      const last = out[out.length - 1];
      if (last && last.day === row.dayGroup) last.rows.push(row);
      else out.push({ day: row.dayGroup, rows: [row] });
    }
    return out;
  }, [shown]);

  const accountLabel = accounts.find((a) => a.id === accountId)?.label ?? "All";
  const filtered = query !== "" || filter !== "all" || accountId !== null;

  return (
    <div className={s.view}>
      <div className={s.controls}>
        <div className={s.search}>
          <label htmlFor={searchId} className="sr-only">
            Search by symbol
          </label>
          <Icon icon={Search01Icon} size={18} strokeWidth={2} className={s.searchIcon} />
          <input
            id={searchId}
            type="search"
            className={s.searchInput}
            placeholder="Search symbol, e.g. XAUUSD"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div className={s.filterRow}>
          <div role="group" aria-label="Show" className={s.segment}>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={s.segmentButton}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <Popover
            triggerClassName={s.accountFilter}
            label="Filter by account"
            align="start"
            trigger={
              <>
                Accounts: {accountLabel}
                <Icon icon={ArrowDown01Icon} size={14} strokeWidth={2.2} />
              </>
            }
          >
            <div className={s.options}>
              {[{ id: null, label: "All accounts" }, ...accounts].map((a) => (
                <button
                  key={a.id ?? "all"}
                  type="button"
                  data-close=""
                  className={s.option}
                  aria-pressed={accountId === a.id}
                  onClick={() => setAccountId(a.id)}
                >
                  {a.label}
                  {accountId === a.id && <Icon icon={Tick02Icon} size={18} strokeWidth={2} />}
                </button>
              ))}
            </div>
          </Popover>
        </div>
      </div>

      <p className={s.count} role="status">
        {shown.length === rows.length
          ? `${rows.length} ${rows.length === 1 ? "signal" : "signals"}`
          : `${shown.length} of ${rows.length} signals`}
      </p>

      {groups.length === 0 ? (
        <div className={s.empty}>
          <p>{rows.length === 0 ? "No signals yet. Executed signals show here." : "No signals match these filters."}</p>
          {filtered && (
            <button
              type="button"
              className={s.clear}
              onClick={() => {
                setQuery("");
                setFilter("all");
                setAccountId(null);
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className={s.groups}>
          {groups.map((g, i) => (
            <section key={g.day} className={s.group} aria-label={g.day}>
              <h2 className={s.day}>{g.day}</h2>
              <div className={s.wideOnly}>
                <SignalTable rows={g.rows} head={i === 0} />
              </div>
              <div className={s.narrowOnly}>
                <SignalList rows={g.rows} time="time" />
              </div>
            </section>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <button type="button" className={s.more} onClick={() => notify("Loading earlier signals")}>
          Show earlier signals
        </button>
      )}
    </div>
  );
}
