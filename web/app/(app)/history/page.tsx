import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return <ScreenPlaceholder screen="history" />;
}
