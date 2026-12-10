import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import { getMigrationsFolder, type AppDatabase } from "@/db/index";

export async function createTestDb(): Promise<AppDatabase> {
  const client = new PGlite();
  await client.waitReady;
  const db = drizzle(client, { schema }) as unknown as AppDatabase;
  await migrate(db as unknown as Parameters<typeof migrate>[0], {
    migrationsFolder: getMigrationsFolder(),
  });
  return db;
}
