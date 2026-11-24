import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Connect account" };

export default function ConnectAccountPage() {
  return <ScreenPlaceholder screen="connectAccount" />;
}
