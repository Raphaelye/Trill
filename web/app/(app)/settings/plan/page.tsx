import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { hrefFor } from "@/components/marketing/landing/sections";
import { PendingButton } from "@/components/app-shell/PendingBackend";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import { PlanCard } from "@/components/app/dashboard/PlanCard";
import s from "@/components/app/settings/Settings.module.css";
import { getAppData } from "@/lib/app-data/queries";
import { PLANS } from "@/lib/domain/plans";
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
  if (price === null) billing = `${plan.name} pricing isn't set yet.`;
  else if (price === 0) billing = `${plan.name} costs nothing.`;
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
          <PendingButton action="Billing" className={`${s.button} ${s.cardButton}`}>
            Manage billing
          </PendingButton>
        </section>
      </div>
    </>
  );
}
