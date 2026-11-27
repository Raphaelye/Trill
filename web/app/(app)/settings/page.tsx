import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="settings" />;
}
