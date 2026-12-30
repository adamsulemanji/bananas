import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page runs in the browser, so production is just static files.
  output: "export",
  eslint: {
    ignoreDuringBuilds: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
