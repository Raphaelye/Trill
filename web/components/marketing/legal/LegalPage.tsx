import type { ReactNode } from "react";
import s from "./LegalPage.module.css";

export type LegalSection = { id: string; heading: string; body: ReactNode };

/**
 * Terms and Privacy. The text is a draft written from the PRD (§12, §13) and must be reviewed
 * by a lawyer before launch; the page says so beside the text until `draft` is turned off.
 *
 * Desktop: the title and text on the left, and a sticky column on the right with the draft
 * notice and the contents, starting level with the title. Phones: title, notice and contents, then the text.
 */
export function LegalPage({
  title,
  summary,
  updated,
  sections,
  draft = true,
}: {
  title: string;
  summary: string;
  /** Shown as "Last updated", e.g. "24 November 2026". */
  updated: string;
  sections: readonly LegalSection[];
  draft?: boolean;
}) {
  return (
    <main className={s.page}>
      <article className={s.article} aria-labelledby="legal-title">
        <header className={s.header}>
          <h1 id="legal-title">{title}</h1>
          <p className={s.summary}>{summary}</p>
          <p className={s.updated}>Last updated {updated}</p>
        </header>

        <aside className={s.aside}>
          {draft && (
            <p className={s.draft} role="note">
              <strong>Draft.</strong> This text is pending legal review and is not yet in force.
            </p>
          )}
          <nav className={s.toc} aria-labelledby="legal-toc">
            <p id="legal-toc" className={s.tocTitle}>
              On this page
            </p>
            <ul>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.heading}</a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className={s.body}>
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className={s.section}
              aria-labelledby={`${section.id}-h`}
            >
              <h2 id={`${section.id}-h`}>{section.heading}</h2>
              {section.body}
            </section>
          ))}
        </div>
      </article>
    </main>
  );
}
