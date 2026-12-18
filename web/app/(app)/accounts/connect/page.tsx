import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { FlowHeader } from "@/components/app-shell/PageHeader";
import { ConnectAccountForm } from "@/components/app/accounts/ConnectAccountForm";
import s from "@/components/app/dashboard/Dashboard.module.css";
import { MASTER_PASSWORD_EXPLAINER, RISK_WARNING } from "@/components/app/dashboard/FirstRun";
import { PlanCard } from "@/components/app/dashboard/PlanCard";
import { TRIAL_ENDED, planAllows } from "@/lib/app-data/derive";
import { getAppData } from "@/lib/app-data/queries";
import { PLANS } from "@/lib/domain/plans";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Connect account" };

export default async function ConnectAccountPage() {
  await auth.protect();
  const data = await getAppData();
  const { planId, accountsUsed, trial } = data.plan;
  const limit = PLANS[planId].limits.accounts;
  let blocked: string | null = null;
  if (trial?.status === "ended") blocked = TRIAL_ENDED;
  else if (limit !== "unlimited" && accountsUsed >= limit) {
    blocked = `${planAllows(planId)}, and you have ${accountsUsed}. Change plan or remove an account first.`;
  }

  return (
    <>
      <FlowHeader
        title="Connect account"
        subtitle="Link an MT4 or MT5 account so Trill can place your orders on it."
        cancelHref={ROUTES.accounts}
      />
      <div className={s.top}>
        <section className={`${s.card} ${s.setup}`} aria-labelledby="connect-title">
          <div className={s.setupHead}>
            <h2 id="connect-title" className={s.sectionTitle}>
              Account details
            </h2>
            <p className={s.cardText}>{MASTER_PASSWORD_EXPLAINER}</p>
          </div>
          <ConnectAccountForm blocked={blocked} />
        </section>
        <div className={s.sideAlways}>
          <section className={s.card} aria-labelledby="risk-title">
            <h2 id="risk-title" className={s.cardTitle}>
              Before you trade
            </h2>
            <p className={s.cardText}>{RISK_WARNING}</p>
          </section>
          <PlanCard usage={data.plan} />
        </div>
      </div>
    </>
  );
}
