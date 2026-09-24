import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The landing lives inside the monorepo; trace dependencies from the repo root so Vercel
  // bundles the hoisted node_modules.
  outputFileTracingRoot: path.join(__dirname, '../..'),
  // The share image reads its fonts and card art from disk at request time.
  outputFileTracingIncludes: {
    '/og': ['./app/og/fonts/**/*', './public/brand/**/*'],
  },
};

export default nextConfig;
