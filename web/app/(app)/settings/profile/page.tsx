import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import { ProfileForm } from "@/components/app/settings/ProfileForm";
import s from "@/components/app/settings/Settings.module.css";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  await auth.protect();
  return (
    <>
      <SubPageHeader backHref={ROUTES.settings} backLabel="Settings" title="Profile" />
      <div className={s.stack}>
        <ProfileForm />
      </div>
    </>
  );
}
