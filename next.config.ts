import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Small self-contained server bundle for the Cloud Run container.
  output: "standalone",
  devIndicators: false,
};

export default nextConfig;
