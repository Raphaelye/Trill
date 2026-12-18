import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { FlowHeader } from "@/components/app-shell/PageHeader";
import { PLATE_NOTE } from "@/components/app/dashboard/Dashboard";
import s from "@/components/app/dashboard/Dashboard.module.css";
import { planUsageLine } from "@/components/app/dashboard/PlanCard";
import { NewSignalPlate } from "@/components/app/signals/NewSignalPlate";
import { TrialEnded } from "@/components/app/signals/TrialEnded";
import { getAppData } from "@/lib/app-data/queries";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "New signal" };

/**
 * Focused flow, step one: direction and chart. "Read levels" opens step two, the confirmation
 * screen (/signals/new/confirm).
 */
export default async function NewSignalPage() {
  await auth.protect();
  const data = await getAppData();
  const usage = planUsageLine(data.plan);

  return (
    <>
      <FlowHeader title="New signal" subtitle={usage} cancelHref={ROUTES.dashboard} />
      {data.accounts.length === 0 && (
        <p className={s.empty}>
          No accounts connected yet. You can read a chart now, and you&apos;ll need an account before you
          execute.{" "}
          <Link href={ROUTES.connectAccount} className={s.textLink}>
            Connect an account
          </Link>
        </p>
      )}
      <NewSignalPlate
        title="Direction and chart"
        note={PLATE_NOTE}
        usage={usage}
        blocked={data.plan.trial?.status === "ended" && <TrialEnded plan={data.plan} />}
      />
    </>
  );
}
