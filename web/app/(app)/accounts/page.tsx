import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { PageTitle } from "@/components/app-shell/PageHeader";
import { AccountsBlock } from "@/components/app/dashboard/Dashboard";
import { MASTER_PASSWORD_EXPLAINER } from "@/components/app/dashboard/FirstRun";
import s from "@/components/app/dashboard/Dashboard.module.css";
import { Icon } from "@/components/ui/Icon";
import { accountsSummary, limitLabel, planLabel } from "@/lib/app-data/derive";
import { getAppData } from "@/lib/app-data/queries";
import { PLANS } from "@/lib/domain/plans";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  await auth.protect();
  const data = await getAppData();
  const limit = PLANS[data.plan.planId].limits.accounts;

  return (
    <>
      <PageTitle
        title="Accounts"
        subtitle={accountsSummary(data.accounts)}
        actions={
          <Link href={ROUTES.connectAccount} className={s.pillLink}>
            <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
            Connect account
          </Link>
        }
      />

      {data.accounts.length === 0 ? (
        <section className={s.card} aria-labelledby="no-accounts">
          <h2 id="no-accounts" className={s.cardTitle}>
            No accounts connected yet
          </h2>
          <p className={s.cardText}>{MASTER_PASSWORD_EXPLAINER}</p>
          <Link href={ROUTES.connectAccount} className={s.primaryLink}>
            <Icon icon={Add01Icon} size={16} strokeWidth={2.2} />
            Connect an account
          </Link>
        </section>
      ) : (
        <section className={s.section} aria-label="Connected accounts">
          <AccountsBlock accounts={data.accounts} plan={data.plan} />
        </section>
      )}

      <p className={s.aside}>
        {planLabel(data.plan.planId)}: {data.plan.accountsUsed} of {limitLabel(limit)} accounts.{" "}
        <Link href={ROUTES.settingsPlan} className={s.textLink}>
          Change plan
        </Link>
      </p>
    </>
  );
}
