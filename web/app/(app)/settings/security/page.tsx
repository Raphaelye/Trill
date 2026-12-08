import type { Metadata } from "next";
import { Suspense } from "react";
import { auth, currentUser } from "@clerk/nextjs/server";
import { LoadingStatus } from "@/components/app-shell/LoadingStatus";
import { PendingButton } from "@/components/app-shell/PendingBackend";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import s from "@/components/app/settings/Settings.module.css";
import { SignedInDevices } from "@/components/app/settings/SignedInDevices";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Security & sessions" };

export default async function SecurityPage() {
  await auth.protect();
  return (
    <>
      <SubPageHeader backHref={ROUTES.settings} backLabel="Settings" title="Security & sessions" />
      {/* currentUser() is an uncached fetch to Clerk, so it waits behind this boundary; outside one it
          blocks the whole route under Cache Components. The header above shows straight away. */}
      <Suspense fallback={<LoadingStatus />}>
        <SecurityContent />
      </Suspense>
    </>
  );
}

async function SecurityContent() {
  const user = await currentUser();
  const email = user?.primaryEmailAddress?.emailAddress;
  const google = user?.externalAccounts.some((a) => a.provider.includes("google")) ?? false;
  const twoStep = user?.twoFactorEnabled ?? false;

  return (
    <div className={s.stack}>
      <section className={s.card} aria-labelledby="signin-title">
        <h2 id="signin-title" className={s.cardTitle}>
          How you sign in
        </h2>
        <p className={s.text}>
          With a 6-digit code sent to {email ? <span className={s.strong}>{email}</span> : "your email"}
          {google ? ", or with your Google account" : ""}. Trill has no password to forget.
        </p>
      </section>

      <section className={s.card} aria-labelledby="two-step-title">
        <div className={s.cardHeadRow}>
          <h2 id="two-step-title" className={s.cardTitle}>
            Two-step verification
          </h2>
          <span className={`${s.badge} ${twoStep ? s.badgeOn : ""}`}>{twoStep ? "On" : "Off"}</span>
        </div>
        <p className={s.text}>
          Recommended, because Trill can place trades on your accounts. After the email code, you also enter a
          code from an authenticator app.
        </p>
        {!twoStep && (
          <PendingButton action="Two-step verification" className={`${s.button} ${s.primary} ${s.cardButton}`}>
            Turn on
          </PendingButton>
        )}
      </section>

      <SignedInDevices />
    </div>
  );
}
