import type { NextConfig } from "next";

/**
 * A Content-Security-Policy that only reports for now (browsers log what it would block), so
 * we can tighten it without breaking pages. Google's file picker needs its scripts and frames.
 */
const reportOnlyCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  // Sign-in and the "connect an account" buttons go on to Google, Meta, TikTok and others.
  "form-action 'self' https:",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  // Nobody may show the app inside a frame (stops click-jacking on admin buttons).
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
];

const nextConfig: NextConfig = {
  // Small self-contained server bundle for the Cloud Run container.
  output: "standalone",
  devIndicators: false,
  // Load the Turso client as-is at runtime (bundling it breaks on files inside the package).
  serverExternalPackages: ["@libsql/client", "@libsql/core", "@libsql/hrana-client", "@libsql/isomorphic-fetch", "@libsql/isomorphic-ws", "libsql"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    // "Ready to post" moved from /checklist to /ready; keep old links and bookmarks working.
    return [{ source: "/checklist", destination: "/ready", permanent: true }];
  },
};

export default nextConfig;
