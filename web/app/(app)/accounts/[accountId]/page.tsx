import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Account settings" };

export default function AccountSettingsPage() {
  return <ScreenPlaceholder screen="accountSettings" />;
}
