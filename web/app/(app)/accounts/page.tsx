import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="accounts" />;
}
