import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Signal" };

export default async function SignalPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="signal" />;
}
