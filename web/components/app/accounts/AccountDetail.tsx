"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Add01Icon,
  ArrowDataTransferHorizontalIcon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
  RefreshIcon,
  SlidersHorizontalIcon,
  UnavailableIcon,
} from "@hugeicons/core-free-icons";
import { usePendingBackend } from "@/components/app-shell/PendingBackend";
import { DemoTag, DirectionTag, Meter, OutcomeChip, StatusPill } from "@/components/app/bits";
import { Icon } from "@/components/ui/Icon";
import { MenuButton, MenuHeader, Popover } from "@/components/ui/Popover";
import type { AccountDetailData } from "./accountDetailData";
import s from "./AccountDetail.module.css";

type Tab = "overview" | "risk" | "symbols";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "risk", label: "Risk" },
  { id: "symbols", label: "Symbol map" },
];

function tabFromHash(): Tab {
  const hash = window.location.hash.slice(1);
  return TABS.some((t) => t.id === hash) ? (hash as Tab) : "overview";
}

/** Sections live in the URL hash (#risk, #symbols) so the actions menu and links can open them. */
function useTab(): [Tab, (tab: Tab) => void] {
  const [tab, setTab] = useState<Tab>("overview");
  useEffect(() => {
    const sync = () => setTab(tabFromHash());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return [
    tab,
    (next) => {
      setTab(next);
      history.replaceState(null, "", next === "overview" ? window.location.pathname : `#${next}`);
    },
  ];
}

/** The kebab menu: a dropdown on desktop, the bottom sheet on phones (PhoneAccountActions). */
export function AccountActions({ data }: { data: AccountDetailData }) {
  const notify = usePendingBackend();
  const open = (tab: Tab) => {
    window.location.hash = tab;
  };
  return (
    <Popover
      triggerClassName={s.kebab}
      triggerLabel={`Actions for ${data.label}`}
      label={`Actions for ${data.label}`}
      trigger={<Icon icon={MoreHorizontalIcon} size={20} />}
    >
      <MenuHeader title={data.label} meta={data.sheetMeta} />
      <MenuButton icon={SlidersHorizontalIcon} label="Risk settings" sub={data.riskSummary} onClick={() => open("risk")} />
      <MenuButton
        icon={ArrowDataTransferHorizontalIcon}
        label="Symbol map"
        sub={`${data.symbols.length} ${data.symbols.length === 1 ? "symbol" : "symbols"} mapped`}
        onClick={() => open("symbols")}
      />
      <MenuButton icon={PencilEdit02Icon} label="Rename" onClick={() => notify("Rename")} />
      <MenuButton
        icon={RefreshIcon}
        label="Reconnect"
        sub="After you change the master password"
        onClick={() => notify("Reconnect")}
      />
      <MenuButton
        icon={UnavailableIcon}
        label="Disable account"
        sub="Not offered for new signals until you enable it"
        onClick={() => notify("Disable account")}
      />
      <MenuButton
        icon={Delete02Icon}
        label="Delete account"
        sub="Removes it from Trill and MetaApi. Its history stays."
        danger
        onClick={() => notify("Delete account")}
      />
    </Popover>
  );
}

export function AccountDetail({ data }: { data: AccountDetailData }) {
  const [tab, setTab] = useTab();
  const notify = usePendingBackend();

  return (
    <div className={s.page}>
      <div className={s.metaRow}>
        <span className={s.meta}>
          {data.meta}
          {data.isDemo && <DemoTag />}
        </span>
        <StatusPill status={data.status} small />
      </div>

      <div role="group" aria-label="Account sections" className={s.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={s.tab}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <section className={s.overview} aria-label="Overview">
          <div className={s.card}>
            <dl className={s.figures}>
              {data.figures.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
            {data.idle && (
              <p className={s.idle}>Stopped to save cost. It starts again when you begin a signal.</p>
            )}
            <dl className={s.limits}>
              <div className={s.limitRow}>
                <dt>Open trades</dt>
                <dd className={data.atLimit ? s.problem : undefined}>
                  {data.openTrades}
                  {data.atLimit && " · at limit"}
                </dd>
              </div>
              <div className={s.limitRow}>
                <dt>Daily loss</dt>
                <dd>{data.dailyLoss}</dd>
              </div>
              {data.dailyLossMax != null && <Meter value={data.dailyLossValue} max={data.dailyLossMax} />}
            </dl>
          </div>

          <div className={`${s.card} ${s.recentCard}`}>
            <h2 className={s.cardTitle}>Recent signals on {data.label}</h2>
            {data.recent.length === 0 ? (
              <p className={s.note}>No signals on this account yet.</p>
            ) : (
              <ul className={s.recent}>
                {data.recent.map((r) => (
                  <li key={r.id} className={s.recentRow}>
                    <div className={s.recentMain}>
                      <span className={s.recentTitle}>
                        <Link href={r.href} className={s.rowLink}>
                          {r.symbol}
                        </Link>
                        <DirectionTag direction={r.direction} small />
                      </span>
                      <span className={s.recentOrder}>{r.order}</span>
                    </div>
                    <div className={s.recentEnd}>
                      <OutcomeChip status={r.status} />
                      <span className={s.recentWhen}>{r.when}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {tab === "risk" && (
        <section className={s.narrow} aria-label="Risk">
          <ul className={s.listCard}>
            {data.risk.map((row) => (
              <li key={row.label}>
                <button type="button" className={s.listRow} onClick={() => notify(`Editing ${row.label.toLowerCase()}`)}>
                  <span className={s.listLabel}>{row.label}</span>
                  <span className={s.listValue}>{row.value}</span>
                  <Icon icon={ArrowRight01Icon} size={16} strokeWidth={2} className={s.chevron} />
                </button>
              </li>
            ))}
          </ul>
          <p className={s.note}>Risk is set per account. It can&apos;t be changed on a single signal.</p>
        </section>
      )}

      {tab === "symbols" && (
        <section className={s.narrow} aria-label="Symbol map">
          {data.symbols.length === 0 ? (
            <p className={s.emptyBox}>No symbols mapped yet. Trill uses each symbol&apos;s own name until you add one.</p>
          ) : (
            <ul className={s.listCard}>
              {data.symbols.map((m) => (
                <li key={m.ours}>
                  <button type="button" className={`${s.listRow} ${s.mono}`} onClick={() => notify(`Editing the ${m.ours} mapping`)}>
                    <span className={s.symbolOurs}>{m.ours}</span>
                    <Icon icon={ArrowRight02Icon} size={16} strokeWidth={2} className={s.chevron} />
                    <span className={s.symbolBroker}>
                      <span className="sr-only">maps to </span>
                      {m.broker}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={s.addButton} onClick={() => notify("Add mapping")}>
            <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
            Add mapping
          </button>
          <p className={s.note}>
            Trill suggests a match for each symbol. A signal on a symbol with no match skips this account.
          </p>
        </section>
      )}
    </div>
  );
}
