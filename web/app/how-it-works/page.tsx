import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";
import { titleFor } from "@/components/landing/sections";

/** The landing page, opened scrolled to this section (see components/landing/sections.ts). */
export const metadata: Metadata = { title: { absolute: titleFor("how-it-works") } };

export default function HowItWorksPage() {
  return <Landing initial="how-it-works" />;
}
