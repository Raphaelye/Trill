import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { BRAND_DESCRIPTION, HOME_TITLE, TITLE_TEMPLATE } from "@/lib/brand";
import "./globals.css";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  // Variable axis: the Figma file uses in-between weights such as 450 for body copy.
  weight: "variable",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: HOME_TITLE, template: TITLE_TEMPLATE },
  description: BRAND_DESCRIPTION,
};

export const viewport: Viewport = {
  themeColor: "#d6d6d6",
};

/**
 * Root layout shared by the three route groups:
 *   (marketing)  landing sections, legal pages; site header and footer
 *   (auth)       log in, sign up, password reset
 *   (app)        the signed-in product (PRD §19 screens)
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${plex.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
