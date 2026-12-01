import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Small self-contained server bundle for the Cloud Run container.
  output: "standalone",
  devIndicators: false,
  // Load the Turso client as-is at runtime (bundling it breaks on files inside the package).
  serverExternalPackages: ["@libsql/client", "@libsql/core", "@libsql/hrana-client", "@libsql/isomorphic-fetch", "@libsql/isomorphic-ws", "libsql"],
};

export default nextConfig;
