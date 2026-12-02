import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Shared workspace packages ship TypeScript source, so Next compiles them.
  transpilePackages: ["@nikl/tokens", "@nikl/utils", "@nikl/validation", "@nikl/supabase"],
  // Development only: lets a phone on the same Wi-Fi open the dev site (the app's pay page) by the computer's IP.
  allowedDevOrigins: ["192.168.*.*"],
};

export default nextConfig;
