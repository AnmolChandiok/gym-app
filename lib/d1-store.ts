import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

// The parts of Cloudflare's D1 API used here.
interface Stmt {
  bind(...v: unknown[]): Stmt;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

/** The few Redis commands lib/db.ts uses, on Cloudflare D1. Tables: schema.sql. */
export class D1Store {
  private sql(q: string, ...v: unknown[]): Stmt {
    const env = getCloudflareContext().env as unknown as { DB: { prepare(q: string): Stmt } };
    return env.DB.prepare(q).bind(...v);
  }

  async get<T>(key: string): Promise<T | null> {
    const r = await this.sql("SELECT v FROM kv WHERE k = ? AND (exp IS NULL OR exp > ?)", key, Date.now()).first<{ v: string }>();
    return r ? (JSON.parse(r.v) as T) : null;
  }

  async set(key: string, value: unknown, o: { ex?: number; nx?: boolean } = {}): Promise<"OK" | null> {
    const now = Date.now();
    const exp = o.ex ? now + o.ex * 1000 : null;
    const upsert = "INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT (k) DO UPDATE SET v = ?2, exp = ?3";
    const v = JSON.stringify(value ?? null);
    // One statement, so of two callers at the same moment only one can claim a key.
    const r = o.nx ? await this.sql(`${upsert} WHERE kv.exp <= ?4`, key, v, exp, now).run() : await this.sql(upsert, key, v, exp).run();
    return !o.nx || r.meta.changes > 0 ? "OK" : null;
  }

  async del(key: string) {
    await this.sql("DELETE FROM kv WHERE k = ?", key).run();
  }

  async hgetall<T extends Record<string, unknown>>(key: string): Promise<T | null> {
    const { results } = await this.sql("SELECT f, v FROM hash WHERE k = ?", key).all<{ f: string; v: string }>();
    return results.length ? (Object.fromEntries(results.map((r) => [r.f, JSON.parse(r.v)])) as T) : null;
  }

  async hset(key: string, fields: Record<string, unknown>) {
    for (const [f, v] of Object.entries(fields))
      await this.sql("INSERT INTO hash (k, f, v) VALUES (?1, ?2, ?3) ON CONFLICT (k, f) DO UPDATE SET v = ?3", key, f, JSON.stringify(v)).run();
  }

  async hdel(key: string, field: string) {
    await this.sql("DELETE FROM hash WHERE k = ? AND f = ?", key, field).run();
  }

  async lpush(key: string, value: unknown) {
    await this.sql("INSERT INTO list (k, v) VALUES (?, ?)", key, JSON.stringify(value)).run();
  }

  /** Keeps the newest items; lib/db.ts always trims from 0. */
  async ltrim(key: string, _start: 0, stop: number) {
    await this.sql("DELETE FROM list WHERE k = ?1 AND id NOT IN (SELECT id FROM list WHERE k = ?1 ORDER BY id DESC LIMIT ?2)", key, stop + 1).run();
  }

  async lrange<T>(key: string, start: number, stop: number): Promise<T[]> {
    const { results } = await this.sql("SELECT v FROM list WHERE k = ? ORDER BY id DESC LIMIT ? OFFSET ?", key, stop - start + 1, start).all<{ v: string }>();
    return results.map((r) => JSON.parse(r.v) as T);
  }
}
