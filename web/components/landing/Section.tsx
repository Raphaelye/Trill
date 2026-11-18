import type { ReactNode } from "react";
import type { SectionId } from "./sections";
import s from "./Section.module.css";

/**
 * One landing section. tabIndex -1 lets SectionLink move focus here after scrolling.
 * Without children it shows a placeholder line and fills the viewport, so a nav jump to it
 * lands with its heading at the top even before it has real content.
 */
export function Section({
  id,
  title,
  children,
}: {
  id: SectionId;
  title: string;
  children?: ReactNode;
}) {
  return (
    <section
      id={id}
      className={`${s.section} ${children ? "" : s.placeholder}`}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
    >
      <div className={s.inner}>
        <h2 id={`${id}-title`} className={s.title}>
          {title}
        </h2>
        {children ?? <p className={s.note}>This section is coming soon.</p>}
      </div>
    </section>
  );
}
