import type { Metadata } from "next";
import { Landing } from "@/components/marketing/landing/Landing";
import { titleFor } from "@/components/marketing/landing/sections";

/** The landing page, opened scrolled to this section (see components/marketing/landing/sections.ts). */
export const metadata: Metadata = { title: { absolute: titleFor("features") } };

export default function FeaturesPage() {
  return <Landing initial="features" />;
}
