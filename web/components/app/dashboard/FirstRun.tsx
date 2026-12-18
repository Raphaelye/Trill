import Link from "next/link";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { PageTitle } from "@/components/app-shell/PageHeader";
import { Icon } from "@/components/ui/Icon";
import { DEFAULT_RISK_SETTINGS } from "@/lib/domain/accounts";
import { PLANS } from "@/lib/domain/plans";
import { TRIAL_DAYS } from "@/lib/domain/trial";
import { TRIAL_ENDED, planLabel, trialLine } from "@/lib/app-data/derive";
import { formatPercent } from "@/lib/format";
import type { PlanUsage } from "@/lib/app-data/types";
import { ROUTES } from "@/lib/routes";
import { PlanCard } from "./PlanCard";
import s from "./Dashboard.module.css";

const PER_PERIOD = { day: " a day", week: " a week", month: " a month", trial: "" } as const;

export const RISK_WARNING =
  "Trill places the orders you confirm on your own accounts. It doesn't give signals or advice, and trading can lose money. Start on a demo account until the numbers look right.";

export const MASTER_PASSWORD_EXPLAINER =
  "Start with a demo account. You'll need its master (trading) password, not the investor password: an investor login can't place trades. The password goes straight to MetaApi, which connects Trill to your broker, and Trill never stores it.";

/** First visit, no accounts yet (design canvas, FirstRun). */
export function FirstRun({ plan }: { plan: PlanUsage }) {
  const p = PLANS[plan.planId];
  const accounts = p.limits.accounts === 1 ? "1 account" : `${p.limits.accounts} accounts`;
  const signals = `${p.limits.signals} signals${PER_PERIOD[p.limits.signalPeriod ?? "trial"]}`;
  let welcome = `You're on the ${planLabel(plan.planId)}: ${accounts} and ${signals}.`;
  if (plan.trial?.status === "waiting") {
    welcome = `Your free trial is ${TRIAL_DAYS} days, with ${accounts} and ${signals}. It starts when your account connects.`;
  } else if (plan.trial) {
    welcome = plan.trial.status === "ended" ? TRIAL_ENDED : `Your free trial: ${trialLine(plan.trial)}, with ${accounts} and ${signals}.`;
  }
  const risk = DEFAULT_RISK_SETTINGS;
  const dailyLoss =
    risk.maxDailyLoss.unit === "percent" ? formatPercent(risk.maxDailyLoss.value) : `${risk.maxDailyLoss.value}`;

  return (
    <>
      <PageTitle
        title="Welcome to Trill"
        subtitle={welcome}
      />

      <div className={s.top}>
        <section className={`${s.card} ${s.setup}`} aria-labelledby="setup-title">
          <div className={s.setupHead}>
            <h2 id="setup-title" className={s.sectionTitle}>
              Get set up
            </h2>
            <p className={s.muted}>Three steps before your first trade.</p>
          </div>
          <ol className={s.steps}>
            <li className={`${s.step} ${s.stepCurrent}`}>
              <span className={s.stepNumber} aria-hidden="true">
                1
              </span>
              <div className={s.stepBody}>
                <h3 className={s.stepTitle}>Connect an MT4 or MT5 account</h3>
                <p className={s.stepText}>{MASTER_PASSWORD_EXPLAINER}</p>
                <Link href={ROUTES.connectAccount} className={s.primaryLink}>
                  <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
                  Connect an account
                </Link>
              </div>
            </li>
            <li className={s.step}>
              <span className={s.stepNumber} aria-hidden="true">
                2
              </span>
              <div className={s.stepBody}>
                <h3 className={s.stepTitle}>Check its risk settings</h3>
                <p className={s.stepText}>
                  Trill sizes every order from the risk you set for that account. New accounts start at{" "}
                  {formatPercent(risk.riskPct)} per trade and a {dailyLoss} daily loss limit.
                </p>
              </div>
            </li>
            <li className={s.step}>
              <span className={s.stepNumber} aria-hidden="true">
                3
              </span>
              <div className={s.stepBody}>
                <h3 className={s.stepTitle}>Paste your first chart</h3>
                <p className={s.stepText}>
                  Pick Long or Short, paste a screenshot, check the numbers Trill reads, then execute.
                </p>
              </div>
            </li>
          </ol>
        </section>

        <div className={s.sideAlways}>
          <section className={s.card} aria-labelledby="risk-title">
            <h2 id="risk-title" className={s.cardTitle}>
              Before you trade
            </h2>
            <p className={s.cardText}>{RISK_WARNING}</p>
          </section>
          <PlanCard usage={plan} linkLabel="See plans" />
        </div>
      </div>
    </>
  );
}
