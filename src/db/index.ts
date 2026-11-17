import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * With DATABASE_URL: Neon. Without it, outside production: a Postgres that
 * runs inside the Node process (PGlite) and keeps its files in .data/, so the
 * app works on a laptop with nothing to set up.
 * LAPPEN_PGLITE=memory forces a throwaway in-memory database (used by tests).
 */
async function create(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  const pglite = process.env.LAPPEN_PGLITE;

  if (url && !pglite) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    return drizzle(new Pool({ connectionString: url }), { schema }) as unknown as Db;
  }
  if (!pglite && process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set.");
  }
  return createLocal(pglite === "memory" ? undefined : ".data/pglite");
}

/** An in-process Postgres with the migrations applied. `dir` undefined means in memory. */
export async function createLocal(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  if (dir) (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const local = drizzle(new PGlite(dir), { schema });
  await migrate(local, { migrationsFolder: "./drizzle" });
  return local as unknown as Db;
}

// One connection per server process, surviving hot reloads in development.
const holder = globalThis as { lappenDb?: Promise<Db> };

export function db(): Promise<Db> {
  return (holder.lappenDb ??= create());
}

export { schema };
