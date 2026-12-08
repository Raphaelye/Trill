/** Product name and page titles. Use these instead of typing "Trill" into components. */
export const BRAND_NAME = "Trill";

export const BRAND_DESCRIPTION =
  "Go from a chart image to orders on multiple accounts in under 60 seconds.";

export const HOME_TITLE = `${BRAND_NAME}: chart in, trades out`;

/** Root layout title template; pages export `title: "Pricing"` and get "Pricing · Trill". */
export const TITLE_TEMPLATE = `%s · ${BRAND_NAME}`;

/** The same format, for titles set on the client (document.title). */
export function pageTitle(name: string): string {
  return TITLE_TEMPLATE.replace("%s", name);
}

/** Brand mark (the T with two candles), trimmed. Intrinsic size of public/brand/mark.png. */
export const BRAND_MARK = { src: "/brand/mark.png", width: 470, height: 333 } as const;

/** The same mark with an ivory T, for dark grounds (the landing hero). Same size as BRAND_MARK. */
export const BRAND_MARK_LIGHT = { src: "/brand/mark-light.png", width: 470, height: 333 } as const;
