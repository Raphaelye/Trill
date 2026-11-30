import type { Metadata } from "next";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { Dashboard } from "@/components/app/dashboard/Dashboard";
import { FirstRun } from "@/components/app/dashboard/FirstRun";
import { getAppData, scenarioFrom } from "@/lib/app-data/queries";

export const metadata: Metadata = { title: "Dashboard" };

// `searchParams` is URL data, which the App Shell (shared by every link here) can't hold, so its
// read sits behind this page's own <Suspense>.
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  await auth.protect();
  return (
    <Suspense fallback={<LoadingStatus />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardContent({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  const { sample } = await searchParams;
  const data = await getAppData(scenarioFrom(sample));
  return data.accounts.length === 0 ? <FirstRun plan={data.plan} /> : <Dashboard data={data} />;
}
