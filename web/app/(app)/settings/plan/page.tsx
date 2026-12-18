import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { hrefFor } from "@/components/marketing/landing/sections";
import { PendingButton } from "@/components/app-shell/PendingBackend";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import { PlanCard } from "@/components/app/dashboard/PlanCard";
import s from "@/components/app/settings/Settings.module.css";
import { TRIAL_ENDED, trialKeptLine } from "@/lib/app-data/derive";
import { getAppData } from "@/lib/app-data/queries";
import { PLANS, type PlanId } from "@/lib/domain/plans";
import { formatMoney } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Plan & billing" };

export default async function PlanPage() {
  await auth.protect();
  const data = await getAppData();
  const plan = PLANS[data.plan.planId];
  const price = plan.pricePerAccount;
  const count = data.plan.accountsUsed;

  let billing: string;
  if (data.plan.trial) {
    const price = (id: PlanId) => formatMoney(PLANS[id].pricePerAccount ?? 0, "USD", 0);
    const ended = data.plan.trial.status === "ended";
    const kept = trialKeptLine(data.plan);
    billing = [
      ended ? TRIAL_ENDED : "Your free trial costs nothing, and nothing is charged when it ends.",
      ...(kept ? [kept] : []),
      `Pro is ${price("pro")} per connected account a month, and Premium ${price("premium")}.`,
    ].join(" ");
  } else if (price === null) billing = `${plan.name} pricing isn't set yet.`;
  else
    billing = `${plan.name} is ${formatMoney(price, "USD", 0)} per connected account a month. With ${count} ${count === 1 ? "account" : "accounts"} that's ${formatMoney(price * count, "USD", 0)} a month.`;

  return (
    <>
      <SubPageHeader backHref={ROUTES.settings} backLabel="Settings" title="Plan & billing" />
      <div className={s.stack}>
        <PlanCard usage={data.plan} linkLabel="Compare plans" linkHref={hrefFor("pricing")} />
        <section className={s.card} aria-labelledby="billing-title">
          <h2 id="billing-title" className={s.cardTitle}>
            Billing
          </h2>
          <p className={s.text}>{billing}</p>
          <PendingButton action={data.plan.trial ? "Choosing a plan" : "Billing"} className={`${s.button} ${s.cardButton}`}>
            {data.plan.trial ? "Choose a plan" : "Manage billing"}
          </PendingButton>
        </section>
      </div>
    </>
  );
}
