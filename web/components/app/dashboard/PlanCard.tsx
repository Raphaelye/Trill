import Link from "next/link";
import { Meter } from "@/components/app/bits";
import { signalPeriodWords, trialLine } from "@/lib/app-data/derive";
import type { PlanUsage } from "@/lib/app-data/types";
import { PLANS, type PlanLimit } from "@/lib/domain/plans";
import { ROUTES } from "@/lib/routes";
import s from "./Dashboard.module.css";

function UsageRow({ label, used, limit }: { label: string; used: number; limit: PlanLimit }) {
  return (
    <div className={s.usage}>
      <div className={s.usageLine}>
        <span className={s.usageLabel}>{label}</span>
        <span className={s.usageValue}>{limit === "unlimited" ? `${used}` : `${used} of ${limit}`}</span>
      </div>
      {limit !== "unlimited" && <Meter value={used} max={limit} tone="cyan" />}
    </div>
  );
}

/**
 * "Pro · 4 of 20 signals used this week", "Free trial · 5 days left · 4 of 20 signals used": the
 * phone's one-line form of the plan card.
 */
export function planUsageLine(usage: PlanUsage): string {
  const plan = PLANS[usage.planId];
  const limit = plan.limits.signals;
  const of = limit === "unlimited" ? `${usage.signalsUsed}` : `${usage.signalsUsed} of ${limit}`;
  if (usage.trial?.status === "ended") return `${plan.name} · ${trialLine(usage.trial)}`;
  if (usage.trial?.status === "active") return `${plan.name} · ${trialLine(usage.trial)} · ${of} signals used`;
  return `${plan.name} · ${of} signals used ${signalPeriodWords(usage.planId)}`;
}

/** Plan and what is left of it (design canvas, Main and FirstRun). */
export function PlanCard({
  usage,
  linkLabel = "Change plan",
  linkHref = ROUTES.settingsPlan,
  className,
  titleId = "plan-title",
}: {
  usage: PlanUsage;
  linkLabel?: string;
  linkHref?: string;
  className?: string;
  titleId?: string;
}) {
  const plan = PLANS[usage.planId];
  const period = signalPeriodWords(usage.planId);
  return (
    <section className={`${s.card} ${s.planCard} ${className ?? ""}`} aria-labelledby={titleId}>
      <div className={s.cardHeadRow}>
        <h2 id={titleId} className={s.cardLabel}>
          Plan
        </h2>
        <Link href={linkHref} className={s.textLink}>
          {linkLabel}
        </Link>
      </div>
      <div>
        <p className={s.planName}>{plan.name}</p>
        {usage.trial && <p className={s.planTrial}>{trialLine(usage.trial)}</p>}
      </div>
      <UsageRow label={`Signals ${period}`} used={usage.signalsUsed} limit={plan.limits.signals} />
      <UsageRow label="Accounts" used={usage.accountsUsed} limit={plan.limits.accounts} />
    </section>
  );
}
