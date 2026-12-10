import { sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import { users } from "@/db/schema";
import { ensureSeedData } from "@/services/seed";

type GlobalBootstrapState = {
  __portalBootstrapped?: Promise<AppDatabase>;
};

const globalBoot = globalThis as unknown as GlobalBootstrapState;

export async function getRuntimeDb(): Promise<AppDatabase> {
  if (!globalBoot.__portalBootstrapped) {
    globalBoot.__portalBootstrapped = (async () => {
      const db = await getDb();
      if (
        process.env.NODE_ENV !== "production" ||
        process.env.AUTO_SEED === "true"
      ) {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(users);
        if (count === 0) {
          await ensureSeedData(db);
        }
      }
      return db;
    })();
  }
  return globalBoot.__portalBootstrapped;
}
