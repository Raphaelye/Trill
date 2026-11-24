import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell/AppShell";

// Signed-in product. Auth is not wired yet (PRD milestone 2), so keep these out of search.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
