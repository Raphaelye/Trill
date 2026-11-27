import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "New signal" };

export default async function NewSignalPage() {
  await auth.protect();
  return <ScreenPlaceholder screen="newSignal" />;
}
