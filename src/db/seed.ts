import { getDb, closeDb } from "@/db";
import { ensureSeedData } from "@/services/seed";

async function main() {
  console.log("Seeding database...");
  const db = await getDb();
  await ensureSeedData(db);
  console.log("Database seed completed.");
  await closeDb();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
