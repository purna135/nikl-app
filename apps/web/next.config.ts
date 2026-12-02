import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Shared workspace packages ship TypeScript source, so Next compiles them.
  transpilePackages: ["@nikl/tokens", "@nikl/utils", "@nikl/validation", "@nikl/supabase"],
  // Development only: lets a phone on the same Wi-Fi or hotspot open the dev site (the app's pay page)
  // by the computer's private address (192.168.x.x, 10.x.x.x or 172.16–31.x.x).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
};

export default nextConfig;
