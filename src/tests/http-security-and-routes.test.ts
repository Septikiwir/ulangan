import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "@/test-utils/db";
import type { AppDatabase } from "@/db";
import { ensureSeedData } from "@/services/seed";
import { createExamRecord } from "@/services/operator";
import { users, semesters, subjects, classes } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  handlePublicBootstrap,
  handlePublicExams,
  handleExamAccessRedirect,
  handleOperatorLogin,
  handleOperatorClassesList,
  handleOperatorExamOverride,
  handleOperatorCheckLink,
} from "@/lib/route-handlers";

describe("HTTP Route Handlers & Security Enforcement", () => {
  let db: AppDatabase;
  let operatorId: number;
  let semesterId: number;
  let subjectId: number;
  let class7aId: number;

  beforeEach(async () => {
    process.env.SEED_ADMIN_PASSWORD = "TestOperator#2026";
    db = await createTestDb();
    await ensureSeedData(db);
    const [op] = await db.select().from(users).limit(1);
    const [sem] = await db
      .select()
      .from(semesters)
      .where(eq(semesters.isActive, true))
      .limit(1);
    const [subj] = await db.select().from(subjects).limit(1);
    const [cls] = await db
      .select()
      .from(classes)
      .where(eq(classes.name, "VII A"))
      .limit(1);
    operatorId = op.id;
    semesterId = sem.id;
    subjectId = subj.id;
    class7aId = cls.id;
  });

  it("blocks unauthenticated requests to operator endpoints with 401", async () => {
    const req = new Request("http://localhost:3000/api/operator/classes");
    const res = await handleOperatorClassesList(req, db);
    expect(res.status).toBe(401);
  });

  it("blocks cross-origin mutations with 403 CSRF protection", async () => {
    const loginReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        identifier: "pijah@smp4.mhs",
        password: process.env.SEED_ADMIN_PASSWORD || "TestOperator#2026",
      }),
    });
    const loginRes = await handleOperatorLogin(loginReq, db);
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get("set-cookie") || "";
    const cookieHeader = setCookie.split(";")[0];

    const evilReq = new Request(
      "http://localhost:3000/api/operator/exams/check-link",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "https://attacker.example",
          cookie: cookieHeader,
        },
        body: JSON.stringify({ url: "https://docs.google.com/forms/d/1" }),
      }
    );
    const evilRes = await handleOperatorCheckLink(evilReq, db);
    expect(evilRes.status).toBe(403);
  });

  it("returns 429 after 5 failed login attempts (brute-force protection)", async () => {
    for (let i = 0; i < 5; i++) {
      const badReq = new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.99",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ identifier: "pijah@smp4.mhs", password: "wrong-password" }),
      });
      const r = await handleOperatorLogin(badReq, db);
      expect(r.status).toBe(401);
    }

    const sixthReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.99",
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        identifier: "pijah@smp4.mhs",
        password: process.env.SEED_ADMIN_PASSWORD || "TestOperator#2026",
      }),
    });
    const blocked = await handleOperatorLogin(sixthReq, db);
    expect(blocked.status).toBe(429);
  });

  it("public exams endpoint omits targetUrl and redirect endpoint enforces Cache-Control: no-store", async () => {
    const exam = await createExamRecord(db, operatorId, {
      name: "Ujian Redirect Test",
      subjectId,
      semesterId,
      classIds: [class7aId],
      targetUrl: "https://docs.google.com/forms/d/e/redirect-check/viewform",
      startAt: new Date(Date.now() - 60_000),
      endAt: new Date(Date.now() + 600_000),
      publicationStatus: "PUBLISHED",
      accessMode: "AUTO",
    });

    const listReq = new Request(
      `http://localhost:3000/api/public/exams?classId=${class7aId}&filter=today`
    );
    const listRes = await handlePublicExams(listReq, db);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get("cache-control")).toContain("no-store");
    const listText = await listRes.text();
    expect(listText).not.toContain("redirect-check");
    expect(listText).not.toContain("targetUrl");

    // Redirect when OPEN -> 302 with Location & no-store
    const accessReq = new Request(
      `http://localhost:3000/exam/${exam.publicId}/access?classId=${class7aId}`
    );
    const accessRes = await handleExamAccessRedirect(
      accessReq,
      exam.publicId,
      db
    );
    expect(accessRes.status).toBe(302);
    expect(accessRes.headers.get("location")).toBe(
      "https://docs.google.com/forms/d/e/redirect-check/viewform"
    );
    expect(accessRes.headers.get("cache-control")).toContain("no-store");

    // Login as operator and FORCE_CLOSE
    const loginRes = await handleOperatorLogin(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          identifier: "pijah@smp4.mhs",
          password: process.env.SEED_ADMIN_PASSWORD || "TestOperator#2026",
        }),
      }),
      db
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const overrideRes = await handleOperatorExamOverride(
      new Request(`http://localhost:3000/api/operator/exams/${exam.id}/override`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
          cookie,
        },
        body: JSON.stringify({ accessMode: "FORCE_CLOSE", reason: "Uji tutup" }),
      }),
      exam.id,
      db
    );
    expect(overrideRes.status).toBe(200);

    // Closed redirect must return 403 and NEVER redirect
    const closedRes = await handleExamAccessRedirect(
      accessReq,
      exam.publicId,
      db
    );
    expect(closedRes.status).toBe(403);
    expect(closedRes.headers.get("location")).toBeNull();
  });

  it("rejects SSRF internal URL in link checker endpoint", async () => {
    const loginRes = await handleOperatorLogin(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          identifier: "pijah@smp4.mhs",
          password: process.env.SEED_ADMIN_PASSWORD || "TestOperator#2026",
        }),
      }),
      db
    );
    const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

    const ssrfRes = await handleOperatorCheckLink(
      new Request("http://localhost:3000/api/operator/exams/check-link", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "localhost:3000",
          origin: "http://localhost:3000",
          cookie,
        },
        body: JSON.stringify({ url: "https://169.254.169.254/latest/meta-data" }),
      }),
      db
    );
    expect(ssrfRes.status).toBe(400);
    const body = await ssrfRes.json();
    expect(body.reachable).toBe(false);
  });

  it("serves bootstrap payload with classes and school info", async () => {
    const res = await handlePublicBootstrap(db);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.school.name).toBeTruthy();
    expect(data.classes.length).toBeGreaterThanOrEqual(9);
  });
});
