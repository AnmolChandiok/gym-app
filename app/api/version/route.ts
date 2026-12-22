export const dynamic = "force-dynamic";

/** The live build, so an already-open Home Screen app can tell it's out of date. */
export async function GET() {
  return Response.json(
    { build: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || process.env.NEXT_PUBLIC_BUILD_ID || "dev" },
    { headers: { "cache-control": "no-store" } },
  );
}
