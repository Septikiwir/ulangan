import type { AppDatabase } from "@/db";
import { auditLogs } from "@/db/schema";

type DbOrTx = Pick<AppDatabase, "insert">;

export async function writeAuditLog(
  db: DbOrTx,
  entry: {
    userId: number | null;
    action: string;
    entityType: string;
    entityId: string | number;
    previousValue?: unknown;
    newValue?: unknown;
    reason?: string | null;
  }
): Promise<void> {
  await db.insert(auditLogs).values({
    userId: entry.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: String(entry.entityId),
    previousValue: entry.previousValue ?? null,
    newValue: entry.newValue ?? null,
    reason: entry.reason ?? null,
  });
}
