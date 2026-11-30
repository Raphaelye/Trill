import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import { SignalDetail } from "@/components/app/signals/SignalDetail";
import { getSignal } from "@/lib/app-data/queries";
import { DIRECTION_LABEL } from "@/lib/domain/direction";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Signal" };

// `params` is URL data, which the App Shell (shared by every link here) can't hold, so its read
// sits behind this page's own <Suspense>. The fallback keeps the back bar so phones don't flash
// the app bar in and out.
export default async function SignalPage({ params }: PageProps<"/signals/[signalId]">) {
  await auth.protect();
  return (
    <Suspense
      fallback={
        <>
          <SubPageHeader backHref={ROUTES.history} backLabel="History" title="Signal" />
          <LoadingStatus />
        </>
      }
    >
      <SignalContent params={params} />
    </Suspense>
  );
}

async function SignalContent({ params }: Pick<PageProps<"/signals/[signalId]">, "params">) {
  const { signalId } = await params;
  const found = await getSignal(signalId);
  if (!found) notFound();
  const { signal } = found.view;

  return (
    <>
      <SubPageHeader
        backHref={ROUTES.history}
        backLabel="History"
        title={`${signal.symbol} · ${DIRECTION_LABEL[signal.direction]}`}
      />
      <SignalDetail view={found.view} now={found.data.now} />
    </>
  );
}
