import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { PageTitle } from "@/components/app-shell/PageHeader";
import { HistoryView } from "@/components/app/history/HistoryView";
import { getAppData } from "@/lib/app-data/queries";
import { toSignalRow } from "@/lib/app-data/rows";

export const metadata: Metadata = { title: "History" };

export default async function HistoryPage() {
  await auth.protect();
  const data = await getAppData();
  const rows = data.signals.map((view) => toSignalRow(view, data.now));
  const accounts = data.accounts.map((a) => ({ id: a.account.id, label: a.account.label }));

  return (
    <>
      <PageTitle title="History" />
      <HistoryView rows={rows} accounts={accounts} />
    </>
  );
}
