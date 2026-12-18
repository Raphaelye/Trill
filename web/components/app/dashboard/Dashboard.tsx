import Link from "next/link";
import type { CSSProperties } from "react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { ExecutionCard } from "@/components/app-shell/Execution";
import { PageTitle } from "@/components/app-shell/PageHeader";
import { AccountCard, AccountRows, idleExplainer } from "@/components/app/accounts/AccountViews";
import { ConnectionWatcher } from "@/components/app/accounts/ConnectionWatcher";
import { NewSignalPlate } from "@/components/app/signals/NewSignalPlate";
import { TrialEnded } from "@/components/app/signals/TrialEnded";
import { SignalList, SignalTable } from "@/components/app/signals/SignalLists";
import { Icon } from "@/components/ui/Icon";
import { accountsSummary } from "@/lib/app-data/derive";
import { toSignalRow } from "@/lib/app-data/rows";
import type { AccountView, AppData, PlanUsage } from "@/lib/app-data/types";
import { ROUTES } from "@/lib/routes";
import { PlanCard, planUsageLine } from "./PlanCard";
import s from "./Dashboard.module.css";

const RECENT_SIGNALS = 4;

export const PLATE_NOTE = "Trill reads the symbol, Entry, SL and TP. You check every number before anything is placed.";

/**
 * Card columns from the number of accounts, so a row never ends with an orphan:
 * up to four across on wide screens (three when there are three), two on tablets.
 */
export function accountGridStyle(count: number): CSSProperties {
  const wide = count === 3 ? 3 : Math.min(Math.max(count, 1), 4);
  return { "--cols": wide, "--cols-md": Math.min(Math.max(count, 1), 2) } as CSSProperties;
}

export function AccountsBlock({ accounts, plan }: { accounts: readonly AccountView[]; plan: PlanUsage }) {
  return (
    <>
      <div className={s.accountCards} style={accountGridStyle(accounts.length)}>
        {accounts.map((view) => (
          <AccountCard key={view.account.id} view={view} />
        ))}
      </div>
      <div className={s.accountRows}>
        <AccountRows accounts={accounts} />
      </div>
      {/* One line under the block rather than a note in the idle card, so the cards end level. */}
      {accounts.some((a) => a.account.status === "idle" && a.account.enabled) && (
        <p className={s.aside}>{idleExplainer(plan)}</p>
      )}
      {accounts
        .filter((a) => a.account.status === "connecting")
        .map((a) => (
          <ConnectionWatcher key={a.account.id} accountId={a.account.id} />
        ))}
    </>
  );
}

/** Returning trader (design canvas, Main and Phone). */
export function Dashboard({ data }: { data: AppData }) {
  const rows = data.signals.slice(0, RECENT_SIGNALS).map((view) => toSignalRow(view, data.now));

  return (
    <>
      <PageTitle title="Dashboard" subtitle={accountsSummary(data.accounts)} />

      <div className={s.top}>
        <NewSignalPlate
          className={s.plate}
          title="New signal"
          note={PLATE_NOTE}
          usage={planUsageLine(data.plan)}
          blocked={data.plan.trial?.status === "ended" && <TrialEnded plan={data.plan} />}
        />
        <div className={s.side}>
          <ExecutionCard />
          <PlanCard usage={data.plan} className={s.grow} />
        </div>
      </div>

      <section className={s.section} aria-labelledby="accounts-title">
        <div className={s.sectionHead}>
          <h2 id="accounts-title" className={s.sectionTitle}>
            Accounts
          </h2>
          <div className={s.sectionActions}>
            <Link href={ROUTES.accounts} className={s.pillLink}>
              Manage
            </Link>
            <Link href={ROUTES.connectAccount} className={`${s.pillLink} ${s.desktopOnly}`}>
              <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
              Connect account
            </Link>
          </div>
        </div>
        <AccountsBlock accounts={data.accounts} plan={data.plan} />
      </section>

      <section className={s.section} aria-labelledby="signals-title">
        <div className={s.sectionHead}>
          <h2 id="signals-title" className={s.sectionTitle}>
            Recent signals
          </h2>
          <Link href={ROUTES.history} className={s.pillLink}>
            <span className={s.desktopOnly}>View history</span>
            <span className={s.phoneOnly}>History</span>
          </Link>
        </div>
        {rows.length === 0 ? (
          <p className={s.empty}>No signals yet. Your first one shows here once you execute it.</p>
        ) : (
          <>
            <div className={s.wideOnly}>
              <SignalTable rows={rows} />
            </div>
            <div className={s.narrowOnly}>
              <SignalList rows={rows} />
            </div>
          </>
        )}
      </section>

      <ExecutionCard className={s.execPhone} />
    </>
  );
}
