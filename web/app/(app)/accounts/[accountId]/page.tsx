import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import { AccountActions, AccountDetail } from "@/components/app/accounts/AccountDetail";
import { toAccountDetail } from "@/components/app/accounts/accountDetailData";
import { getAccount, getMarketSymbols } from "@/lib/app-data/queries";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Account" };

// `params` is URL data, which the App Shell (shared by every link here) can't hold, so its read
// sits behind this page's own <Suspense>. The fallback keeps the back bar so phones don't flash
// the app bar in and out.
export default async function AccountPage({ params }: PageProps<"/accounts/[accountId]">) {
  await auth.protect();
  return (
    <Suspense
      fallback={
        <>
          <SubPageHeader backHref={ROUTES.accounts} backLabel="Accounts" title="Account" />
          <LoadingStatus />
        </>
      }
    >
      <AccountContent params={params} />
    </Suspense>
  );
}

async function AccountContent({ params }: Pick<PageProps<"/accounts/[accountId]">, "params">) {
  const { accountId } = await params;
  const found = await getAccount(accountId);
  if (!found) notFound();
  const detail = toAccountDetail(found.view, found.data, getMarketSymbols(found.data.accounts));

  return (
    <>
      <SubPageHeader
        backHref={ROUTES.accounts}
        backLabel="Accounts"
        title={detail.label}
        actions={<AccountActions data={detail} />}
      />
      <AccountDetail data={detail} />
    </>
  );
}
