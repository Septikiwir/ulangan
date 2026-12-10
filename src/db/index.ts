import path from "node:path";
import fs from "node:fs";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { type PgDatabase, type PgQueryResultHKT } from "drizzle-orm/pg-core";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;

type GlobalDbState = {
  __portalDbPromise?: Promise<AppDatabase>;
  __portalPool?: Pool;
  __portalPglite?: PGlite;
};

const globalForDb = globalThis as unknown as GlobalDbState;

export function getMigrationsFolder(): string {
  return path.resolve(process.cwd(), "drizzle");
}

function getDatabaseUrl(): string {
  return process.env.DATABASE_URL?.trim() || "pglite://.data/pglite";
}

export async function runMigrationsOnDb(db: AppDatabase, driver: "pg" | "pglite") {
  const migrationsFolder = getMigrationsFolder();
  if (!fs.existsSync(migrationsFolder)) {
    throw new Error(`Migrations folder not found at ${migrationsFolder}`);
  }
  if (driver === "pg") {
    await migratePg(db as NodePgDatabase<typeof schema>, { migrationsFolder });
  } else {
    await migratePglite(db as PgliteDatabase<typeof schema>, { migrationsFolder });
  }
}

async function initDb(): Promise<AppDatabase> {
  const url = getDatabaseUrl();
  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    const maxPool = Number(process.env.DB_POOL_MAX ?? "25");
    const idleTimeoutMillis = Number(process.env.DB_IDLE_TIMEOUT_MS ?? "30000");
    const pool = new Pool({
      connectionString: url,
      max: Number.isFinite(maxPool) && maxPool > 0 ? maxPool : 25,
      idleTimeoutMillis:
        Number.isFinite(idleTimeoutMillis) && idleTimeoutMillis > 0
          ? idleTimeoutMillis
          : 30000,
    });
    globalForDb.__portalPool = pool;
    const db = drizzlePg(pool, { schema }) as unknown as AppDatabase;
    await runMigrationsOnDb(db, "pg");
    return db;
  }

  const dataDir = url.startsWith("pglite://")
    ? path.resolve(process.cwd(), url.slice("pglite://".length))
    : path.resolve(process.cwd(), ".data/pglite");
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  await client.waitReady;
  globalForDb.__portalPglite = client;
  const db = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  await runMigrationsOnDb(db, "pglite");
  return db;
}

export async function getDb(): Promise<AppDatabase> {
  if (!globalForDb.__portalDbPromise) {
    globalForDb.__portalDbPromise = initDb();
  }
  return globalForDb.__portalDbPromise;
}

export async function checkDatabaseHealth(): Promise<{ ok: boolean; driver: string }> {
  try {
    const db = await getDb();
    await db.select().from(schema.systemSettings).limit(1);
    const url = getDatabaseUrl();
    return {
      ok: true,
      driver:
        url.startsWith("postgres://") || url.startsWith("postgresql://")
          ? "postgres"
          : "pglite",
    };
  } catch {
    return { ok: false, driver: "unknown" };
  }
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__portalPool) {
    await globalForDb.__portalPool.end();
    globalForDb.__portalPool = undefined;
  }
  if (globalForDb.__portalPglite) {
    await globalForDb.__portalPglite.close();
    globalForDb.__portalPglite = undefined;
  }
  globalForDb.__portalDbPromise = undefined;
}
