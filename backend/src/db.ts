import { mkdir, readdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";

export type Row = Record<string, any>;
/** The slice of `pg` and PGlite we use; both return `{ rows }`. */
export interface Queryable { query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> }
export interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** `postgres://…` uses a pg pool; `pglite:memory` / `pglite:<dir>` runs Postgres in-process (dev and tests). */
export async function connect(url: string): Promise<Db> {
  if (url.startsWith("pglite:")) {
    const location = url.slice("pglite:".length);
    if (location !== "memory") await mkdir(dirname(location), { recursive: true }); // PGlite only creates the last folder
    const lite = location === "memory" ? new PGlite() : new PGlite(location);
    return {
      query: (sql, params) => lite.query(sql, params) as any,
      transaction: (fn) => lite.transaction((tx) => fn({ query: (sql, params) => tx.query(sql, params) as any })),
      close: () => lite.close(),
    };
  }
  const pool = new pg.Pool({ connectionString: url });
  return {
    query: (sql, params) => pool.query(sql, params as any[]) as any,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await fn({ query: (sql, params) => client.query(sql, params as any[]) as any });
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** Applies `migrations/*.sql` in name order, once each. */
export async function migrate(db: Db, dir = new URL("../migrations/", import.meta.url)): Promise<void> {
  await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const applied = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (applied.has(name)) continue;
    const sql = await readFile(new URL(name, dir), "utf8");
    await db.transaction(async (tx) => {
      for (const statement of sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await tx.query(statement);
      await tx.query("insert into schema_migrations (name) values ($1)", [name]);
    });
  }
}
