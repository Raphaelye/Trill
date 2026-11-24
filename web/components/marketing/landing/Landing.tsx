import type { ComponentType } from "react";
import { Hero } from "@/components/marketing/hero/Hero";
import { Features } from "@/components/marketing/features/Features";
import { HowItWorks } from "@/components/marketing/how-it-works/HowItWorks";
import { Pricing } from "@/components/marketing/pricing/Pricing";
import { InitialScroll } from "./InitialScroll";
import { SECTIONS, type Anchor, type SectionId } from "./sections";

/** Each section renders its own <section id={id}> with a heading. */
const SECTION_COMPONENTS: Record<SectionId, ComponentType> = {
  "how-it-works": HowItWorks,
  features: Features,
  pricing: Pricing,
};

/** The whole landing page: the hero, then the content sections. The footer comes from the layout. */
export function Landing({ initial }: { initial: Anchor }) {
  return (
    // data-landing: SectionLink scrolls in place only while this page is mounted.
    <main data-landing="">
      <Hero />
      {SECTIONS.map(({ id }) => {
        const Section = SECTION_COMPONENTS[id];
        return <Section key={id} />;
      })}
      {/* Last, so every section exists when its script runs. */}
      <InitialScroll section={initial === "top" ? null : initial} />
    </main>
  );
}
