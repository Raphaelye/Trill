import type { Metadata } from "next";
import { Landing } from "@/components/marketing/landing/Landing";
import { titleFor } from "@/components/marketing/landing/sections";

/** The landing page, opened scrolled to this section (see components/marketing/landing/sections.ts). */
export const metadata: Metadata = { title: { absolute: titleFor("how-it-works") } };

export default function HowItWorksPage() {
  return <Landing initial="how-it-works" />;
}
