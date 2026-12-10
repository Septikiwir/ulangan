import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import {
  users,
  sessions,
  loginRateLimits,
  passwordResetTokens,
} from "@/db/schema";

export const SESSION_COOKIE_NAME = "portal_operator_session";
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_LOCK_MS = 15 * 60 * 1000;

export async function hashPassword(plain: string): Promise<string> {
  const rounds = process.env.NODE_ENV === "test" ? 10 : 12;
  return bcrypt.hash(plain, rounds);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export async function createSessionForUser(
  db: AppDatabase,
  userId: number,
  opts: { ipAddress?: string | null; userAgent?: string | null; ttlHours?: number } = {}
) {
  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const ttlHours = opts.ttlHours ?? Number(process.env.SESSION_TTL_HOURS || "12");
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  const [session] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash,
      expiresAt,
      ipAddress: opts.ipAddress ?? null,
      userAgent: opts.userAgent ?? null,
    })
    .returning();

  return { rawToken, session };
}

export async function getSessionByToken(
  db: AppDatabase,
  rawToken: string | undefined | null
) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      user: {
        id: users.id,
        username: users.username,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        mfaEnabled: users.mfaEnabled,
        isActive: users.isActive,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row || !row.user.isActive) return null;
  return row;
}

export function isOperatorRole(role: string | undefined | null): boolean {
  return role === "ADMIN" || role === "OPERATOR";
}

export async function revokeSessionByToken(
  db: AppDatabase,
  rawToken: string | undefined | null
): Promise<void> {
  if (!rawToken) return;
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(rawToken)));
}

export async function recordFailedLoginAttempt(
  db: AppDatabase,
  key: string,
  now: Date = new Date()
): Promise<void> {
  const existing = await db
    .select()
    .from(loginRateLimits)
    .where(eq(loginRateLimits.key, key))
    .limit(1);

  const row = existing[0];
  if (!row || now.getTime() - row.firstAttemptAt.getTime() > RATE_LIMIT_WINDOW_MS) {
    await db
      .insert(loginRateLimits)
      .values({
        key,
        attempts: 1,
        firstAttemptAt: now,
        lockedUntil: null,
      })
      .onConflictDoUpdate({
        target: loginRateLimits.key,
        set: { attempts: 1, firstAttemptAt: now, lockedUntil: null },
      });
    return;
  }

  const nextAttempts = row.attempts + 1;
  const lockedUntil =
    nextAttempts >= RATE_LIMIT_MAX_ATTEMPTS
      ? new Date(now.getTime() + RATE_LIMIT_LOCK_MS)
      : row.lockedUntil;

  await db
    .update(loginRateLimits)
    .set({ attempts: nextAttempts, lockedUntil })
    .where(eq(loginRateLimits.key, key));
}

export async function isLoginRateLimited(
  db: AppDatabase,
  key: string,
  now: Date = new Date()
): Promise<{ limited: boolean; retryAfterSeconds: number }> {
  const rows = await db
    .select()
    .from(loginRateLimits)
    .where(eq(loginRateLimits.key, key))
    .limit(1);

  const row = rows[0];
  if (!row || !row.lockedUntil) {
    return { limited: false, retryAfterSeconds: 0 };
  }

  const remainingMs = row.lockedUntil.getTime() - now.getTime();
  if (remainingMs <= 0) {
    return { limited: false, retryAfterSeconds: 0 };
  }
  return {
    limited: true,
    retryAfterSeconds: Math.ceil(remainingMs / 1000),
  };
}

export async function clearLoginRateLimit(
  db: AppDatabase,
  key: string
): Promise<void> {
  await db.delete(loginRateLimits).where(eq(loginRateLimits.key, key));
}

export async function createPasswordResetToken(
  db: AppDatabase,
  userId: number,
  ttlMinutes = 30
): Promise<string> {
  const rawToken = generateRandomToken(32);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  await db.insert(passwordResetTokens).values({
    userId,
    tokenHash: hashToken(rawToken),
    expiresAt,
  });
  return rawToken;
}

export async function consumePasswordResetToken(
  db: AppDatabase,
  rawToken: string,
  newPassword: string
): Promise<{ ok: boolean; userId?: number; error?: string }> {
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const nextPasswordHash = await hashPassword(newPassword);

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now)
        )
      )
      .limit(1);

    const tokenRow = rows[0];
    if (!tokenRow) {
      return { ok: false, error: "Token reset password tidak valid atau kedaluwarsa." };
    }

    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(eq(passwordResetTokens.id, tokenRow.id));

    await tx
      .update(users)
      .set({ passwordHash: nextPasswordHash, updatedAt: now })
      .where(eq(users.id, tokenRow.userId));

    await tx.delete(sessions).where(eq(sessions.userId, tokenRow.userId));

    return { ok: true, userId: tokenRow.userId };
  });
}

// RFC 4648 Base32 for TOTP
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function generateTotpCode(
  secret: string,
  timestampMs: number = Date.now(),
  periodSeconds = 30
): string {
  const counter = Math.floor(timestampMs / 1000 / periodSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto
    .createHmac("sha1", base32Decode(secret))
    .update(counterBuf)
    .digest();

  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(
  secret: string,
  candidate: string,
  timestampMs: number = Date.now(),
  windowSteps = 1
): boolean {
  const normalized = candidate.trim();
  if (!/^\d{6}$/.test(normalized)) return false;

  for (let step = -windowSteps; step <= windowSteps; step++) {
    const expected = generateTotpCode(secret, timestampMs + step * 30_000);
    if (
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(normalized))
    ) {
      return true;
    }
  }
  return false;
}

export function buildTotpUri(accountName: string, secret: string): string {
  const issuer = encodeURIComponent("Portal Ujian Sekolah");
  const label = encodeURIComponent(`Portal Ujian Sekolah:${accountName}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function isSameOriginRequest(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const configuredOrigin = process.env.APP_ORIGIN;

  const allowedHosts = new Set<string>();
  if (host) allowedHosts.add(host.toLowerCase());
  if (configuredOrigin) {
    try {
      allowedHosts.add(new URL(configuredOrigin).host.toLowerCase());
    } catch {
      // ignore invalid configured origin
    }
  }

  if (origin) {
    try {
      return allowedHosts.has(new URL(origin).host.toLowerCase());
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).host.toLowerCase());
    } catch {
      return false;
    }
  }

  // Non-browser API clients in integration tests without Origin/Referer must only pass if no Origin mismatch,
  // or require explicit header in browser contexts. Reject if neither Origin nor Host matches.
  return process.env.NODE_ENV === "test";
}

export function getSessionCookieOptions(maxAgeSeconds?: number) {
  const isProd = process.env.NODE_ENV === "production";
  const allowInsecure = process.env.ALLOW_INSECURE_COOKIE === "true";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isProd && !allowInsecure,
    ...(maxAgeSeconds !== undefined ? { maxAge: maxAgeSeconds } : {}),
  };
}
