import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server bundle for the container image.
  output: 'standalone',
  outputFileTracingRoot: path.join(here, '../..'),
  poweredByHeader: false,
  // Locally the API runs on its own port; in AWS the load balancer routes /api/* instead.
  async rewrites() {
    const api = process.env.API_ORIGIN;
    return api ? [{ source: '/api/:path*', destination: `${api}/api/:path*` }] : [];
  },
};

export default nextConfig;
