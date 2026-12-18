import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Keeps Playwright scene screenshots (scripts/shoot-scenes.mjs) free of the dev badge.
  devIndicators: false,
  // In development Next prints every server action with its arguments. Connecting an account sends
  // the broker password as one, and that must never be logged (PRD §12).
  logging: { serverFunctions: false },
};

export default nextConfig;
