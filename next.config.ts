import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The game is a fully client-side experience; no server data is needed.
  poweredByHeader: false,
};

export default nextConfig;
