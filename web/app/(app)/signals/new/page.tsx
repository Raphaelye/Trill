import type { Metadata } from "next";
import { ScreenPlaceholder } from "@/components/app-shell/AppShell";

export const metadata: Metadata = { title: "New signal" };

export default function NewSignalPage() {
  return <ScreenPlaceholder screen="newSignal" />;
}
