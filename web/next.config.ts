import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Keeps Playwright scene screenshots (scripts/shoot-scenes.mjs) free of the dev badge.
  devIndicators: false,
};

export default nextConfig;
