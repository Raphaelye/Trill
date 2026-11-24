import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <ScreenPlaceholder screen="settings" />;
}
