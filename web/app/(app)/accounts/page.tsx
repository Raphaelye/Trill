import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsPage() {
  return <ScreenPlaceholder screen="accounts" />;
}
