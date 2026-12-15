import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "@/db";
import { checkDatabaseHealth } from "@/db";
import {
  allowedDomains,
  users,
} from "@/db/schema";
import {
  clearLoginRateLimit,
  consumePasswordResetToken,
  createPasswordResetToken,
  createSessionForUser,
  getSessionByToken,
  getSessionCookieOptions,
  isLoginRateLimited,
  isOperatorRole,
  isSameOriginRequest,
  recordFailedLoginAttempt,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { probeTargetUrlSafe } from "@/lib/link-security";
import { formatJakartaDate, formatJakartaTimeRange } from "@/lib/scheduling";
import { writeAuditLog } from "@/services/audit";
import {
  authorizeAndLogExamAccess,
  getBootstrapData,
  getPublicExamDetail,
  getPublicExams,
} from "@/services/public-portal";
import { applyExamOverride } from "@/services/operator";

export function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
    },
  });
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get("cookie") || "";
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export async function requireOperatorAuth(request: Request, db: AppDatabase) {
  if (!isSameOriginRequest(request)) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: "Permintaan ditolak oleh kebijakan CSRF (Origin tidak cocok)." },
        403
      ),
    };
  }
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  const session = await getSessionByToken(db, rawToken);
  if (!session) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: "Autentikasi operator diperlukan." },
        401
      ),
    };
  }
  if (!isOperatorRole(session.user.role)) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: "Akses ditolak. Akun tidak memiliki otorisasi operator." },
        403
      ),
    };
  }
  return { ok: true as const, session, rawToken };
}

function getClientIp(request: Request): string {
  // Prefer x-real-ip: the bundled nginx sets it from $remote_addr, overwriting
  // any client-supplied value. Otherwise use the LAST x-forwarded-for entry,
  // which is the one appended by the nearest proxy; earlier entries can be
  // spoofed by the client to evade IP-based rate limiting.
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ---------- Public Handlers ----------

export async function handleHealth() {
  const dbHealth = await checkDatabaseHealth();
  return jsonNoStore(
    {
      status: dbHealth.ok ? "ok" : "degraded",
      database: dbHealth.driver,
      serverTime: new Date().toISOString(),
    },
    dbHealth.ok ? 200 : 503
  );
}

export async function handlePublicBootstrap(db: AppDatabase) {
  const data = await getBootstrapData(db);
  return NextResponse.json(data, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, must-revalidate",
    },
  });
}

export async function handlePublicTime() {
  return jsonNoStore({ serverTime: new Date().toISOString() }, 200);
}

export async function handlePublicExams(request: Request, db: AppDatabase) {
  const url = new URL(request.url);
  const rawClassId = url.searchParams.get("classId");
  const filterParam = url.searchParams.get("filter") || "today";
  const classId = Number(rawClassId);

  if (!Number.isInteger(classId) || classId <= 0) {
    return jsonNoStore({ error: "Parameter classId tidak valid." }, 400);
  }
  const filter =
    filterParam === "tomorrow" || filterParam === "all" ? filterParam : "today";

  const result = await getPublicExams(db, {
    classId,
    filter,
  });

  return jsonNoStore(result, 200);
}

export async function handlePublicExamDetail(
  request: Request,
  publicId: string,
  db: AppDatabase
) {
  const url = new URL(request.url);
  const rawClassId = url.searchParams.get("classId");
  const classId = rawClassId ? Number(rawClassId) : null;
  const result = await getPublicExamDetail(db, {
    publicId,
    classId: classId && Number.isInteger(classId) ? classId : null,
  });
  if (!result.exam) {
    return jsonNoStore({ error: "Ujian tidak ditemukan." }, 404);
  }
  return jsonNoStore(result, 200);
}

export async function handleExamAccessRedirect(
  request: Request,
  publicId: string,
  db: AppDatabase
) {
  const url = new URL(request.url);
  const rawClassId = url.searchParams.get("classId");
  const classId = rawClassId ? Number(rawClassId) : null;
  const cookies = parseCookies(request);
  const anonId = cookies["portal_anon_sid"] ?? null;

  const result = await authorizeAndLogExamAccess(db, {
    publicId,
    classId: classId && Number.isInteger(classId) ? classId : null,
    anonymousSessionId: anonId,
  });

  if (result.allowed) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: result.targetUrl,
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
      },
    });
  }

  const accept = request.headers.get("accept") || "";
  if (accept.includes("application/json")) {
    return jsonNoStore(
      {
        allowed: false,
        reasonCode: result.reasonCode,
        title: result.title,
        message: result.message,
      },
      result.statusCode
    );
  }

  const windowInfo =
    result.startAt && result.endAt
      ? `${formatJakartaDate(result.startAt, result.timezone || "Asia/Jakarta")} · ${formatJakartaTimeRange(
          result.startAt,
          result.endAt,
          result.timezone || "Asia/Jakarta"
        )}`
      : "";

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(result.title)} — Portal Ujian Sekolah</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #EFECE6; color: #24181C; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; }
    .card { max-width: 440px; width: 100%; background: #FAF9F6; border-radius: 28px; padding: 28px; }
    .badge { display: inline-block; background: #FEE2E2; color: #991B1B; font-size: 12px; font-weight: 700; padding: 6px 12px; border-radius: 9999px; margin-bottom: 14px; }
    h1 { font-size: 20px; font-weight: 800; margin: 0 0 8px 0; line-height: 1.3; }
    p { font-size: 14px; color: #5B524B; margin: 0 0 16px 0; line-height: 1.5; }
    .meta { background: #EFECE6; padding: 14px; border-radius: 16px; font-size: 13px; margin-bottom: 18px; }
    .btn { display: inline-flex; width: 100%; box-sizing: border-box; justify-content: center; align-items: center; min-height: 48px; background: #382429; color: #FAF9F6; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 9999px; font-size: 14px; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">Akses Ditolak (${escapeHtml(result.reasonCode)})</span>
    <h1>${escapeHtml(result.title)}</h1>
    <p>${escapeHtml(result.message)}</p>
    ${
      result.examName
        ? `<div class="meta"><strong>${escapeHtml(result.examName)}</strong>${
            windowInfo ? `<br/><span>Jadwal: ${escapeHtml(windowInfo)}</span>` : ""
          }</div>`
        : ""
    }
    <a class="btn" href="/">Kembali ke Portal Ujian</a>
  </main>
</body>
</html>`;

  return new NextResponse(html, {
    status: result.statusCode,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      Pragma: "no-cache",
    },
  });
}

// ---------- Auth Handlers ----------

const loginSchema = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
});

export async function handleOperatorLogin(request: Request, db: AppDatabase) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "CSRF check failed." }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonNoStore({ error: "Body JSON tidak valid." }, 400);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: "Username/email dan password wajib diisi." },
      400
    );
  }

  const identifier = parsed.data.identifier.toLowerCase();
  const ip = getClientIp(request);
  // Two layers: per IP+identifier and per identifier alone, so rotating
  // source IPs (or spoofed proxy headers) cannot reset the lockout.
  const rateKeys = [`login:${ip}:${identifier}`, `login:${identifier}`];

  const limitedResults = await Promise.all(
    rateKeys.map((key) => isLoginRateLimited(db, key))
  );
  const limited =
    limitedResults.find((result) => result.limited) ?? limitedResults[0];
  if (limited.limited) {
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${limited.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(limited.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const allMatching = await db
    .select()
    .from(users)
    .where(eq(users.isActive, true));
  const user = allMatching.find(
    (u) =>
      u.username.toLowerCase() === identifier ||
      u.email.toLowerCase() === identifier
  );

  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    await Promise.all(
      rateKeys.map((key) => recordFailedLoginAttempt(db, key))
    );
    return jsonNoStore(
      { error: "Username/email atau password salah." },
      401
    );
  }

  await Promise.all(rateKeys.map((key) => clearLoginRateLimit(db, key)));
  const { rawToken } = await createSessionForUser(db, user.id, {
    ipAddress: ip,
    userAgent: request.headers.get("user-agent"),
  });

  await writeAuditLog(db, {
    userId: user.id,
    action: "OPERATOR_LOGIN",
    entityType: "user",
    entityId: user.id,
  });

  const res = jsonNoStore(
    {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    },
    200
  );

  const ttlHours = Number(process.env.SESSION_TTL_HOURS || "12");
  res.cookies.set(
    SESSION_COOKIE_NAME,
    rawToken,
    getSessionCookieOptions(ttlHours * 3600)
  );
  return res;
}

export async function handleOperatorLogout(request: Request, db: AppDatabase) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "CSRF check failed." }, 403);
  }
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  const session = await getSessionByToken(db, rawToken);
  if (session) {
    await writeAuditLog(db, {
      userId: session.user.id,
      action: "OPERATOR_LOGOUT",
      entityType: "user",
      entityId: session.user.id,
    });
  }
  await revokeSessionByToken(db, rawToken);
  const res = jsonNoStore({ ok: true }, 200);
  res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(0));
  return res;
}

export async function handleOperatorMe(request: Request, db: AppDatabase) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;
  return jsonNoStore({ user: auth.session.user }, 200);
}

export async function handlePasswordResetRequest(
  request: Request,
  db: AppDatabase
) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "CSRF check failed." }, 403);
  }
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email) {
    return jsonNoStore({ error: "Email wajib diisi." }, 400);
  }

  // Rate limit reset requests per IP+email and per email alone (same
  // lockout table/window as login). Counted before the user lookup and
  // answered with the same generic message, so it leaks nothing about
  // whether the email is registered.
  const resetIp = getClientIp(request);
  const resetKeys = [`reset:${resetIp}:${email}`, `reset:${email}`];
  const resetLimited = (
    await Promise.all(resetKeys.map((key) => isLoginRateLimited(db, key)))
  ).some((result) => result.limited);
  await Promise.all(
    resetKeys.map((key) => recordFailedLoginAttempt(db, key))
  );
  if (resetLimited) {
    return jsonNoStore({
      ok: true,
      message: "Jika email terdaftar, instruksi reset password telah dikirim.",
    });
  }

  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), eq(users.isActive, true)))
    .limit(1);

  if (user) {
    const token = await createPasswordResetToken(db, user.id, 30);
    await writeAuditLog(db, {
      userId: user.id,
      action: "PASSWORD_RESET_REQUEST",
      entityType: "user",
      entityId: user.id,
    });
    // Never log or expose raw token in production; in dev/test only return preview flag if explicitly enabled
    if (process.env.NODE_ENV !== "production") {
      return jsonNoStore({
        ok: true,
        message: "Instruksi reset password telah dibuat.",
        devResetToken: token,
      });
    }
  }

  return jsonNoStore({
    ok: true,
    message: "Jika email terdaftar, instruksi reset password telah dikirim.",
  });
}

export async function handlePasswordResetConfirm(
  request: Request,
  db: AppDatabase
) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "CSRF check failed." }, 403);
  }
  const schema = z.object({
    token: z.string().min(10),
    newPassword: z.string().min(8),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: "Token dan password baru minimal 8 karakter wajib diisi." },
      400
    );
  }

  const res = await consumePasswordResetToken(
    db,
    parsed.data.token,
    parsed.data.newPassword
  );
  if (!res.ok) {
    return jsonNoStore({ error: res.error }, 400);
  }
  if (res.userId) {
    await writeAuditLog(db, {
      userId: res.userId,
      action: "PASSWORD_RESET_COMPLETE",
      entityType: "user",
      entityId: res.userId,
    });
  }
  return jsonNoStore({ ok: true, message: "Password berhasil diperbarui." }, 200);
}

// ---------- Core Exam Override & Link Check Handlers ----------

const overrideSchema = z.object({
  accessMode: z.enum(["AUTO", "FORCE_OPEN", "FORCE_CLOSE"]),
  reason: z.string().max(300).optional().nullable(),
  expiresInMinutes: z.number().int().min(1).max(1440).optional().nullable(),
  isPostponed: z.boolean().optional(),
});

export async function handleOperatorExamOverride(
  request: Request,
  examId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = overrideSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Payload override tidak valid." }, 400);
  }

  try {
    const updated = await applyExamOverride(db, auth.session.user.id, {
      examId,
      ...parsed.data,
    });
    return jsonNoStore({ exam: updated }, 200);
  } catch (err) {
    return jsonNoStore(
      { error: err instanceof Error ? err.message : "Gagal mengubah mode akses." },
      400
    );
  }
}

export async function handleOperatorCheckLink(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const url = typeof body?.url === "string" ? body.url : "";
  const domains = await db
    .select({ domain: allowedDomains.domain })
    .from(allowedDomains)
    .where(eq(allowedDomains.isActive, true));
  const allowlist = domains.map((d) => d.domain);

  const result = await probeTargetUrlSafe(url, allowlist);
  const status = result.reachable
    ? 200
    : result.statusCode !== undefined
      ? 200
      : 400;
  return jsonNoStore(result, status);
}

export * from "./route-handlers-operator";
