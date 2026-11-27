import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="dashboard" />;
}
