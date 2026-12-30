import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const here = import.meta.dirname;           // this folder, wherever the command is run from

const nextConfig: NextConfig = {
  /* config options here */
  // this folder is its own project (the old static site has its own package.json one level up)
  outputFileTracingRoot: here,
  cacheComponents: true,
  partialPrefetching: true,
  // registration sends up to two ID photos, shrunk in the browser first (Vercel allows 4.5 MB per request)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // tournament posters live in the public "posters" bucket of Supabase Storage
  images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/posters/**" }] },
  turbopack: {
    root: here,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Sentry (src/sentry-options.ts): error reports. With SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT set in Vercel, the
// build also uploads source maps so the reports show the real code lines; without them nothing is uploaded.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  silent: !process.env.CI,
  telemetry: false,
});
