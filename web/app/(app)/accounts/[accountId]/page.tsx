import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountSettingsPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="accountSettings" />;
}
