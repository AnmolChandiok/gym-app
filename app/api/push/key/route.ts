import { vapidPublicKey } from "@/lib/push";

export const dynamic = "force-dynamic";

/** The public half of the push key pair. Safe to share; the browser needs it to subscribe. */
export async function GET() {
  return Response.json({ publicKey: vapidPublicKey });
}
