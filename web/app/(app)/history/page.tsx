import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "History" };

export default async function HistoryPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="history" />;
}
