import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the open app notice a newer deployment and reload itself.
  // The Coach API reads Mukesh sir's transcripts from disk; ship them with that function.
  outputFileTracingIncludes: { "/api/coach": ["./data/coach/**"] },
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "dev" },
};

export default nextConfig;
