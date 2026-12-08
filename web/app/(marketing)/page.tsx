import type { Viewport } from "next";
import { Landing } from "@/components/marketing/landing/Landing";

/** "/" opens on the graphite hero, so the phone browser's bar matches it. */
export const viewport: Viewport = { themeColor: "#12100e" };

export default function HomePage() {
  return <Landing initial="top" />;
}
