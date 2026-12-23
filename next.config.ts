import type { NextConfig } from 'next';
import { generateConsoleIndex } from './scripts/console-index.mjs';

generateConsoleIndex();

const nextConfig: NextConfig = {
  // PGlite (local dev database) ships WASM and must stay a plain Node package.
  serverExternalPackages: ['@electric-sql/pglite'],
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
