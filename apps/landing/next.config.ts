import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The landing lives inside the monorepo; trace dependencies from the repo root so Vercel
  // bundles the hoisted node_modules.
  outputFileTracingRoot: path.join(currentDir, '../..'),
  // The share image reads its fonts and card art from disk at request time.
  outputFileTracingIncludes: {
    '/og': ['./app/og/fonts/**/*', './public/brand/**/*'],
  },
  // Browser protections for every page: https only, no framing (so nobody can dress the pay
  // page up inside their own site), no content-type guessing, and no camera or location.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
