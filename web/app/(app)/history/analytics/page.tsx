import type { Metadata } from "next";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { Analytics } from "@/components/app/history/Analytics";
import { AnalyticsOffer } from "@/components/app/history/AnalyticsOffer";
import { HistoryHeader } from "@/components/app/history/HistoryViews";
import { journalSampleFrom } from "@/lib/app-data/journalSample";
import { getAppData, getJournal } from "@/lib/app-data/queries";
import { hasDatabase } from "@/lib/db";
import { hasFeature } from "@/lib/domain/plans";

export const metadata: Metadata = { title: "Analytics" };

// `searchParams` is URL data, which the App Shell can't hold, so its read sits behind this
// page's own <Suspense>; the trades are read at request time inside it too.
export default async function AnalyticsPage({ searchParams }: PageProps<"/history/analytics">) {
  await auth.protect();
  return (
    <Suspense fallback={<LoadingStatus />}>
      <AnalyticsContent searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Premium sees its journal; the trial and Pro see what Premium adds. Previews: `?sample=busy`,
 * `few` or `none` show the journal on sample trades, `?sample=offer` the trial and Pro screen.
 */
async function AnalyticsContent({ searchParams }: Pick<PageProps<"/history/analytics">, "searchParams">) {
  const { sample } = await searchParams;
  const journalSample = journalSampleFrom(sample);

  if (sample === "offer" || (!journalSample && hasDatabase())) {
    const data = await getAppData(sample === "offer" ? "returning" : null);
    if (sample === "offer" || !hasFeature(data.plan.planId, "tradeAnalytics")) {
      return <AnalyticsOffer accountsUsed={data.accounts.length} header={<HistoryHeader current="analytics" premiumBadge />} />;
    }
  }

  const { journal, live } = await getJournal(journalSample);
  return <Analytics journal={journal} live={live} header={<HistoryHeader current="analytics" premiumBadge={false} />} />;
}
