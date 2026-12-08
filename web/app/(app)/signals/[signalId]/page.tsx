import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { HeaderLink, SubPageHeader } from "@/components/app-shell/PageHeader";
import { SignalDetail } from "@/components/app/signals/SignalDetail";
import { outcomeTitle } from "@/lib/app-data/derive";
import { getSignal, outcomeSampleFrom } from "@/lib/app-data/queries";
import { DIRECTION_LABEL } from "@/lib/domain/direction";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Signal" };

/**
 * A signal's page, which is also where Execute lands: the heading says where its orders stand.
 * `?sample=live`, `failed` or `none` previews those outcomes on the sample data.
 *
 * `params` and `searchParams` are URL data, which the App Shell (shared by every link here) can't
 * hold, so their read sits behind this page's own <Suspense>. The fallback keeps the back bar so
 * phones don't flash the app bar in and out.
 */
export default async function SignalPage({ params, searchParams }: PageProps<"/signals/[signalId]">) {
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
      <SignalContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SignalContent({ params, searchParams }: PageProps<"/signals/[signalId]">) {
  const [{ signalId }, { sample }] = await Promise.all([params, searchParams]);
  const found = await getSignal(signalId, outcomeSampleFrom(sample));
  if (!found) notFound();
  const { signal } = found.view;

  return (
    <>
      <SubPageHeader
        backHref={ROUTES.history}
        backLabel="History"
        title={outcomeTitle(found.view.executions)}
        phoneLabel={`${signal.symbol} · ${DIRECTION_LABEL[signal.direction]}`}
        desktopActions={
          <HeaderLink href={ROUTES.newSignal} icon={Add01Icon}>
            New signal
          </HeaderLink>
        }
      />
      <SignalDetail view={found.view} now={found.now} live={found.live} />
    </>
  );
}
