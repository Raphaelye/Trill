import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell/AppShell";

// Signed-in product: each page calls `await auth.protect()` (Clerk). Private, so out of search.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
