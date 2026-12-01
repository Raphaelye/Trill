import type { Metadata } from "next";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { FlowHeader } from "@/components/app-shell/PageHeader";
import { planUsageLine } from "@/components/app/dashboard/PlanCard";
import { ConfirmSignal } from "@/components/app/signals/confirm/ConfirmSignal";
import { draftSampleFrom, getConfirmData } from "@/lib/app-data/queries";
import { SAMPLE_RESULTS_SIGNAL_ID, sampleDraft } from "@/lib/app-data/sample";
import { ROUTES, signalHref } from "@/lib/routes";

export const metadata: Metadata = { title: "Confirm signal" };

/**
 * Focused flow, step two (PRD §6.6–§6.8): check the levels, tick accounts, execute. The chart
 * arrives from New signal in the browser; `?sample=read` (or verify, wrong-tab, no-box, reading,
 * near) previews the sample XAUUSD Short instead.
 *
 * `searchParams` is URL data, which the App Shell can't hold, so its read sits behind this
 * page's own <Suspense>. The fallback keeps the flow header so phones don't flash the tab bar.
 */
export default async function ConfirmSignalPage({ searchParams }: PageProps<"/signals/new/confirm">) {
  await auth.protect();
  return (
    <Suspense
      fallback={
        <>
          <FlowHeader title="Confirm signal" cancelHref={ROUTES.dashboard} />
          <LoadingStatus />
        </>
      }
    >
      <ConfirmContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ConfirmContent({ searchParams }: Pick<PageProps<"/signals/new/confirm">, "searchParams">) {
  const { sample } = await searchParams;
  const kind = draftSampleFrom(sample);
  const data = await getConfirmData(kind);

  return (
    <>
      <FlowHeader title="Confirm signal" subtitle={planUsageLine(data.plan)} cancelHref={ROUTES.dashboard} />
      <ConfirmSignal
        data={data}
        sampleDraft={kind ? sampleDraft(kind) : null}
        sampleResultsHref={kind ? `${signalHref(SAMPLE_RESULTS_SIGNAL_ID)}?sample=live` : null}
      />
    </>
  );
}
