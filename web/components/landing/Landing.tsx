import { Hero } from "@/components/hero/Hero";
import { InitialScroll } from "./InitialScroll";
import { Section } from "./Section";
import { SECTIONS, type Anchor } from "./sections";

/** The whole landing page: the hero, then every nav section in nav order. */
export function Landing({ initial }: { initial: Anchor }) {
  return (
    // data-landing: SectionLink scrolls in place only while this page is mounted.
    <main data-landing="">
      <Hero />
      {SECTIONS.map((section) => (
        <Section key={section.id} id={section.id} title={section.label} />
      ))}
      {/* Last, so every section exists when its script runs. */}
      <InitialScroll section={initial === "top" ? null : initial} />
    </main>
  );
}
