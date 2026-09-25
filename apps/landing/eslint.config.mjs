import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

// Next.js's recommended rules, plus Core Web Vitals and TypeScript.
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The share image is drawn by next/og, which takes plain <img> tags, not next/image.
    files: ['app/og/**'],
    rules: { '@next/next/no-img-element': 'off' },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
