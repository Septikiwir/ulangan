import readline from "node:readline";
import { eq } from "drizzle-orm";
import { getDb, closeDb } from "@/db";
import { users, sessions } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { writeAuditLog } from "@/services/audit";

// Server-only operator password reset. Run by whoever has server/database
// access, e.g.:
//   docker compose exec app npm run db:reset-password -- pijah@smp4.mhs
// The new password is read from the terminal (or RESET_PASSWORD env for
// scripted use) and never stored in the repository.

function ask(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  const identifier = (process.argv[2] || "").trim().toLowerCase();
  if (!identifier) {
    console.error(
      "Usage: npm run db:reset-password -- <username-or-email>"
    );
    process.exit(1);
  }

  const newPassword =
    process.env.RESET_PASSWORD || (await ask("Password baru operator: "));
  if (!newPassword || newPassword.length < 8) {
    console.error("Password baru minimal 8 karakter.");
    process.exit(1);
  }
  if (!process.env.RESET_PASSWORD) {
    const confirm = await ask("Ulangi password baru: ");
    if (confirm !== newPassword) {
      console.error("Password tidak sama, dibatalkan.");
      process.exit(1);
    }
  }

  const db = await getDb();
  const allUsers = await db.select().from(users);
  const user = allUsers.find(
    (u) =>
      u.username.toLowerCase() === identifier ||
      u.email.toLowerCase() === identifier
  );
  if (!user) {
    console.error(`Operator "${identifier}" tidak ditemukan.`);
    await closeDb();
    process.exit(1);
  }

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword), updatedAt: new Date() })
    .where(eq(users.id, user.id));
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  await writeAuditLog(db, {
    userId: user.id,
    action: "PASSWORD_RESET_CLI",
    entityType: "user",
    entityId: user.id,
  });

  console.log(
    `Password operator ${user.username} berhasil direset. Semua sesi lama dicabut.`
  );
  await closeDb();
}

main().catch((err) => {
  console.error("Reset password gagal:", err);
  process.exit(1);
});
