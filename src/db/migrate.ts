import { getDb, closeDb } from "./index";

async function main() {
  console.log("Applying PostgreSQL migrations...");
  await getDb();
  console.log("Database migrations applied successfully.");
  await closeDb();
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
