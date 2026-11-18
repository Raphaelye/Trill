/**
 * The landing page is one scrolling page. Each section also has its own path
 * ("/features" etc.): nav links scroll to the section and put that path in the address bar,
 * and opening the path directly loads the landing page already scrolled to it.
 * Each id needs a matching app/<id>/page.tsx that renders <Landing initial="<id>" />.
 */
export const SECTIONS = [
  { id: "how-it-works", label: "How It Works" },
  { id: "features", label: "Features" },
  { id: "pricing", label: "Pricing" },
  { id: "terms", label: "Terms & Privacy" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

/** A scroll target: a section, or the top of the page ("/"). */
export type Anchor = SectionId | "top";

export const HOME_TITLE = "Trill: chart in, trades out";

export function hrefFor(anchor: Anchor): string {
  return anchor === "top" ? "/" : `/${anchor}`;
}

export function titleFor(anchor: Anchor): string {
  const section = SECTIONS.find((s) => s.id === anchor);
  return section ? `${section.label} · Trill` : HOME_TITLE;
}

/** "/" → "top", "/features" → "features"; any other path → null. */
export function anchorFromPathname(pathname: string): Anchor | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return "top";
  if (segments.length > 1) return null;
  return SECTIONS.find((s) => s.id === segments[0])?.id ?? null;
}
