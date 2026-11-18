import type { Metadata } from "next";
import { Landing } from "@/components/landing/Landing";
import { titleFor } from "@/components/landing/sections";

/** The landing page, opened scrolled to this section (see components/landing/sections.ts). */
export const metadata: Metadata = { title: { absolute: titleFor("features") } };

export default function FeaturesPage() {
  return <Landing initial="features" />;
}
