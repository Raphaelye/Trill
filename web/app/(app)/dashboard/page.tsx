import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return <ScreenPlaceholder screen="dashboard" />;
}
