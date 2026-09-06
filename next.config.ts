import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Next 16 no longer runs ESLint as part of `next build`. Linting is an
  // independent CI job (see .github/workflows/ci.yml) precisely so it cannot
  // be silently skipped.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
