import { authorized, unauthorized } from "@/lib/auth";
import { HASHES, hdel, hset, saveSettings, setGym, type HashName } from "@/lib/db";
import { DATE_RE } from "@/lib/dates";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

const bad = (error: string) => Response.json({ error }, { status: 400 });

export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();
  const text = await req.text();
  if (text.length > 50_000) return bad("Too large");
  let body: { type?: string; date?: string; value?: unknown; on?: boolean };
  try {
    body = JSON.parse(text);
  } catch {
    return bad("Invalid JSON");
  }

  if (body.type === "settings") {
    const v = (body.value ?? {}) as Record<string, unknown>;
    const clean: Partial<Settings> = {};
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (k in v && typeof v[k] === typeof DEFAULT_SETTINGS[k]) (clean as Record<string, unknown>)[k] = v[k];
    }
    return Response.json({ settings: await saveSettings(clean) });
  }

  if (!body.date || !DATE_RE.test(body.date)) return bad("Bad date");

  if (body.type === "gym") {
    await setGym(body.date, body.on !== false);
    return Response.json({ ok: true });
  }

  if (HASHES.includes(body.type as HashName)) {
    if (body.value === null || body.value === undefined) await hdel(body.type as HashName, body.date);
    else await hset(body.type as HashName, body.date, body.value);
    return Response.json({ ok: true });
  }

  return bad("Unknown type");
}
