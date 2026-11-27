import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Connect account" };

export default async function ConnectAccountPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="connectAccount" />;
}
