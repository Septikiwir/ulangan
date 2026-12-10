import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "@/test-utils/db";
import type { AppDatabase } from "@/db";
import { users } from "@/db/schema";
import {
  hashPassword,
  verifyPassword,
  hashToken,
  createSessionForUser,
  getSessionByToken,
  revokeSessionByToken,
  recordFailedLoginAttempt,
  isLoginRateLimited,
  clearLoginRateLimit,
  createPasswordResetToken,
  consumePasswordResetToken,
  generateTotpSecret,
  generateTotpCode,
  verifyTotpCode,
  isSameOriginRequest,
} from "./auth";

describe("Authentication, Sessions, Rate Limiting, Password Reset & MFA", () => {
  let db: AppDatabase;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("hashes passwords with bcrypt and rejects wrong passwords", async () => {
    const hash = await hashPassword("SandiKuat#2026");
    expect(hash).not.toBe("SandiKuat#2026");
    expect(hash.startsWith("$2")).toBe(true);
    expect(await verifyPassword("SandiKuat#2026", hash)).toBe(true);
    expect(await verifyPassword("salah", hash)).toBe(false);
  });

  it("stores session token hashed in database and validates/revokes cleanly", async () => {
    const [user] = await db
      .insert(users)
      .values({
        username: "operator1",
        email: "op1@sekolah.sch.id",
        fullName: "Operator Utama",
        passwordHash: await hashPassword("Secret#123"),
        role: "ADMIN",
      })
      .returning();

    const { rawToken, session } = await createSessionForUser(db, user.id, {
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
      ttlHours: 12,
    });

    expect(session.tokenHash).toBe(hashToken(rawToken));
    expect(session.tokenHash).not.toBe(rawToken);

    const found = await getSessionByToken(db, rawToken);
    expect(found?.user.username).toBe("operator1");
    expect(found?.user.role).toBe("ADMIN");

    await revokeSessionByToken(db, rawToken);
    const afterRevoke = await getSessionByToken(db, rawToken);
    expect(afterRevoke).toBeNull();
  });

  it("rate-limits brute-force logins after 5 consecutive failures and clears on success", async () => {
    const key = "10.0.0.1:operator1";
    const now = new Date("2026-12-09T01:00:00Z");

    for (let i = 0; i < 4; i++) {
      await recordFailedLoginAttempt(db, key, now);
      const status = await isLoginRateLimited(db, key, now);
      expect(status.limited).toBe(false);
    }

    await recordFailedLoginAttempt(db, key, now);
    const locked = await isLoginRateLimited(db, key, now);
    expect(locked.limited).toBe(true);
    expect(locked.retryAfterSeconds).toBeGreaterThan(0);

    await clearLoginRateLimit(db, key);
    const unlocked = await isLoginRateLimited(db, key, now);
    expect(unlocked.limited).toBe(false);
  });

  it("creates single-use password reset token and rejects replay", async () => {
    const [user] = await db
      .insert(users)
      .values({
        username: "opreset",
        email: "reset@sekolah.sch.id",
        fullName: "Op Reset",
        passwordHash: await hashPassword("OldPass#123"),
      })
      .returning();

    const rawReset = await createPasswordResetToken(db, user.id);
    const first = await consumePasswordResetToken(db, rawReset, "NewPass#456");
    expect(first.ok).toBe(true);

    // Replay must fail
    const second = await consumePasswordResetToken(db, rawReset, "Another#789");
    expect(second.ok).toBe(false);
  });

  it("generates and verifies RFC 6238 TOTP MFA codes within time window", () => {
    const secret = generateTotpSecret();
    const t = 1796800000000;
    const code = generateTotpCode(secret, t);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, t)).toBe(true);
    expect(verifyTotpCode(secret, code, t + 30_000)).toBe(true);
    expect(verifyTotpCode(secret, "000000", t)).toBe(
      code === "000000" ? true : false
    );
  });

  it("enforces same-origin CSRF checks on mutating requests", () => {
    expect(
      isSameOriginRequest(
        new Request("https://ujian.sekolah.sch.id/api/operator/exams", {
          method: "POST",
          headers: {
            host: "ujian.sekolah.sch.id",
            origin: "https://ujian.sekolah.sch.id",
          },
        })
      )
    ).toBe(true);

    expect(
      isSameOriginRequest(
        new Request("https://ujian.sekolah.sch.id/api/operator/exams", {
          method: "POST",
          headers: {
            host: "ujian.sekolah.sch.id",
            origin: "https://evil.example.com",
          },
        })
      )
    ).toBe(false);
  });
});
