import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { HOME_TITLE } from "@/components/landing/sections";
import { SiteNav } from "@/components/site-nav/SiteNav";
import "./globals.css";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  // Variable axis: the Figma file uses in-between weights such as 450 for body copy.
  weight: "variable",
  display: "swap",
});

export const metadata: Metadata = {
  title: HOME_TITLE,
  description:
    "Go from a chart image to orders on multiple accounts in under 60 seconds.",
};

export const viewport: Viewport = {
  themeColor: "#d6d6d6",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={plex.variable}>
      <body>
        <SiteNav />
        {children}
      </body>
    </html>
  );
}
