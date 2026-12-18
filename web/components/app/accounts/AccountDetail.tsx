"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Add01Icon,
  Alert02Icon,
  ArrowDataTransferHorizontalIcon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
  RefreshIcon,
  SlidersHorizontalIcon,
  UnavailableIcon,
} from "@hugeicons/core-free-icons";
import { DemoTag, DirectionTag, DisabledTag, Meter, OutcomeChip, StatusPill } from "@/components/app/bits";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { MenuButton, MenuHeader, Popover } from "@/components/ui/Popover";
import { deleteAccount, restartAccount } from "@/lib/app-data/accountActions";
import { updateAccount } from "@/lib/app-data/accountSettingsActions";
import { ROUTES } from "@/lib/routes";
import type { AccountDetailData } from "./accountDetailData";
import { ConnectionWatcher } from "./ConnectionWatcher";
import { ReconnectDialog } from "./ReconnectDialog";
import { SettingEditor, type EditTarget } from "./SettingEditor";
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

const UNREACHABLE = { ok: false as const, message: "Trill couldn't reach the server. Try again." };

/** The kebab menu: a dropdown on desktop, the bottom sheet on phones (PhoneAccountActions). */
export function AccountActions({ data }: { data: AccountDetailData }) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const open = (tab: Tab) => {
    window.location.hash = tab;
  };

  async function toggle() {
    setToggling(true);
    setToggleError(null);
    const result = await updateAccount(data.id, { field: "enabled", value: !data.enabled }).catch(() => UNREACHABLE);
    if (result.ok) setConfirmToggle(false);
    else setToggleError(result.message);
    setToggling(false);
  }

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    const result = await deleteAccount(data.id).catch(() => UNREACHABLE);
    if (result.ok) {
      router.replace(ROUTES.accounts);
      return;
    }
    setDeleteError(result.message);
    setDeleting(false);
  }

  return (
    <>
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
      <MenuButton icon={PencilEdit02Icon} label="Rename" onClick={() => setRenaming(true)} />
      {data.canReconnect && (
        <MenuButton
          icon={RefreshIcon}
          label="Reconnect"
          sub="After you change the master password"
          onClick={() => setReconnecting(true)}
        />
      )}
      {data.enabled ? (
        <MenuButton
          icon={UnavailableIcon}
          label="Disable account"
          sub="Not offered for new signals until you enable it"
          onClick={() => {
            setToggleError(null);
            setConfirmToggle(true);
          }}
        />
      ) : (
        <MenuButton
          icon={CheckmarkCircle02Icon}
          label="Enable account"
          sub="Offered for new signals again"
          onClick={() => {
            setToggleError(null);
            setConfirmToggle(true);
          }}
        />
      )}
      <MenuButton
        icon={Delete02Icon}
        label="Delete account"
        sub="Removes it from Trill and MetaApi. Its history stays."
        danger
        onClick={() => {
          setDeleteError(null);
          setConfirmDelete(true);
        }}
      />
    </Popover>
    <ConfirmDialog
      open={confirmDelete}
      title={`Delete ${data.label}?`}
      text="Trill removes it from MetaApi, so it stops costing anything, and no longer offers it for signals. Its history stays. You can connect it again later with its master password."
      confirmLabel="Delete account"
      busyLabel="Deleting…"
      busy={deleting}
      error={deleteError}
      danger
      onCancel={() => setConfirmDelete(false)}
      onConfirm={remove}
    />
    <ConfirmDialog
      open={confirmToggle}
      title={data.enabled ? `Disable ${data.label}?` : `Enable ${data.label}?`}
      text={
        data.enabled
          ? "New signals skip it until you enable it again. Orders already placed aren't touched."
          : "New signals offer it again, with its current risk settings."
      }
      confirmLabel={data.enabled ? "Disable account" : "Enable account"}
      busyLabel={data.enabled ? "Disabling…" : "Enabling…"}
      busy={toggling}
      error={toggleError}
      onCancel={() => setConfirmToggle(false)}
      onConfirm={toggle}
    />
    {renaming && <SettingEditor target={{ kind: "label" }} data={data} onClose={() => setRenaming(false)} />}
    {reconnecting && <ReconnectDialog accountId={data.id} label={data.label} onClose={() => setReconnecting(false)} />}
    </>
  );
}

/**
 * A button inside a note on the overview: Try again on an offline account (starting it costs
 * $0.08 plus running time, so only on the trader's click), Enable on a disabled one. On success
 * the server refreshes the page, which drops or changes the note.
 */
function NoteAction({
  label,
  busyLabel,
  run,
}: {
  label: string;
  busyLabel: string;
  run: () => Promise<{ ok: true } | { ok: false; message: string }>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    const result = await run().catch(() => UNREACHABLE);
    if (!result.ok) setError(result.message);
    setBusy(false);
  }

  return (
    <>
      <button type="button" className={s.noteAction} onClick={go} disabled={busy}>
        {busy ? busyLabel : label}
      </button>
      {error && (
        <p className={s.noteError} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function AccountDetail({ data }: { data: AccountDetailData }) {
  const [tab, setTab] = useTab();
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  return (
    <div className={s.page}>
      <div className={s.metaRow}>
        <span className={s.meta}>
          {data.meta}
          {data.isDemo && <DemoTag />}
          {!data.enabled && <DisabledTag />}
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
            {!data.enabled && (
              <div className={`${s.idle} ${s.withAction}`}>
                <p>Disabled. New signals skip this account.</p>
                <NoteAction
                  label="Enable"
                  busyLabel="Enabling…"
                  run={() => updateAccount(data.id, { field: "enabled", value: true })}
                />
              </div>
            )}
            {data.idleNote && <p className={s.idle}>{data.idleNote}</p>}
            {data.statusNote && (
              <div
                className={[s.idle, data.statusNote.problem && s.problemNote, (data.canRetry || data.offerPassword) && s.withAction]
                  .filter(Boolean)
                  .join(" ")}
              >
                <p role="status">{data.statusNote.text}</p>
                {data.canRetry && (
                  <NoteAction label="Try again" busyLabel="Starting…" run={() => restartAccount(data.id)} />
                )}
                {data.offerPassword && (
                  <button type="button" className={s.noteAction} onClick={() => setReconnecting(true)}>
                    Enter new password
                  </button>
                )}
              </div>
            )}
            {data.status === "connecting" && <ConnectionWatcher accountId={data.id} />}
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
            {data.risk.map(({ key, label, value, advice }) => (
              <li key={label}>
                {key ? (
                  <button type="button" className={s.listRow} onClick={() => setEditing({ kind: key })}>
                    <span className={s.listLabel}>
                      {label}
                      {/* Outside Trill's recommendation: allowed, and flagged so it isn't forgotten. */}
                      {advice && (
                        <span className={s.adviceText}>
                          <Icon icon={Alert02Icon} size={14} strokeWidth={2} className={s.adviceIcon} />
                          <span>{advice}</span>
                        </span>
                      )}
                    </span>
                    <span className={s.listValue}>{value}</span>
                    <Icon icon={ArrowRight01Icon} size={16} strokeWidth={2} className={s.chevron} />
                  </button>
                ) : (
                  // Drift tolerance is set per symbol class, and the classes come with the broker's
                  // symbol list from MetaApi; until then every account uses the default.
                  <div className={`${s.listRow} ${s.listRowStatic}`}>
                    <span className={s.listLabel}>{label}</span>
                    <span className={s.listValue}>{value}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className={s.note}>Risk is set per account. It can&apos;t be changed on a single signal.</p>
        </section>
      )}

      {tab === "symbols" && (
        <section className={s.narrow} aria-label="Symbol map">
          {data.symbols.length === 0 ? (
            <p className={s.emptyBox}>
              No symbols mapped yet. Add each symbol you trade with this broker&apos;s name for it.
            </p>
          ) : (
            <ul className={s.listCard}>
              {data.symbols.map((m) => (
                <li key={m.ours}>
                  <button type="button" className={`${s.listRow} ${s.mono}`} onClick={() => setEditing({ kind: "mapping", ours: m.ours })}>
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
          <button type="button" className={s.addButton} onClick={() => setEditing({ kind: "mapping", ours: null })}>
            <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
            Add mapping
          </button>
          <p className={s.note}>A signal on a symbol with no mapping skips this account.</p>
        </section>
      )}

      {editing && <SettingEditor target={editing} data={data} onClose={() => setEditing(null)} />}
      {reconnecting && <ReconnectDialog accountId={data.id} label={data.label} onClose={() => setReconnecting(false)} />}
    </div>
  );
}
