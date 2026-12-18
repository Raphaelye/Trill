import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { HistoryView } from "@/components/app/history/HistoryView";
import { HistoryHeader } from "@/components/app/history/HistoryViews";
import { getAppData } from "@/lib/app-data/queries";
import { toSignalRow } from "@/lib/app-data/rows";
import { hasFeature } from "@/lib/domain/plans";

export const metadata: Metadata = { title: "History" };

export default async function HistoryPage() {
  await auth.protect();
  const data = await getAppData();
  const rows = data.signals.map((view) => toSignalRow(view, data.now));
  const accounts = data.accounts.map((a) => ({ id: a.account.id, label: a.account.label }));

  return (
    <>
      <HistoryHeader current="signals" premiumBadge={!hasFeature(data.plan.planId, "tradeAnalytics")} />
      <HistoryView rows={rows} accounts={accounts} />
    </>
  );
}
