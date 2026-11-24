import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "Signal" };

export default function SignalPage() {
  return <ScreenPlaceholder screen="signal" />;
}
