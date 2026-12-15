import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "@/test-utils/db";
import type { AppDatabase } from "@/db";
import { ensureSeedData } from "./seed";
import {
  getBootstrapData,
  getPublicExams,
  authorizeAndLogExamAccess,
} from "./public-portal";
import {
  createExamRecord,
  applyExamOverride,
  deleteClassGuarded,
  importClassesFromCsvText,
  getOperatorDashboardMetrics,
  listOperatorExams,
} from "./operator";
import {
  users,
  classes,
  subjects,
  semesters,
  exams,
  auditLogs,
  accessLogs,
} from "@/db/schema";
import { eq } from "drizzle-orm";

describe("Public Portal & Operator Services (Real PostgreSQL)", () => {
  let db: AppDatabase;
  let operatorId: number;
  let semesterId: number;
  let subjectId: number;
  let class7aId: number;
  let class7bId: number;

  beforeEach(async () => {
    process.env.SEED_ADMIN_PASSWORD = "TestOperator#2026";
    db = await createTestDb();
    await ensureSeedData(db);
    const [op] = await db.select().from(users).limit(1);
    const [sem] = await db.select().from(semesters).where(eq(semesters.isActive, true)).limit(1);
    const [subj] = await db.select().from(subjects).limit(1);
    const clsRows = await db.select().from(classes);
    operatorId = op.id;
    semesterId = sem.id;
    subjectId = subj.id;
    class7aId = clsRows.find((c) => c.name === "VII A")!.id;
    class7bId = clsRows.find((c) => c.name === "VII B")!.id;
  });

  it("never leaks targetUrl in public exam listing responses", async () => {
    const boot = await getBootstrapData(db);
    expect(boot.classes.length).toBeGreaterThanOrEqual(9);

    const data = await getPublicExams(db, {
      classId: class7aId,
      filter: "all",
    });
    expect(data.exams.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("targetUrl");
    expect(serialized).not.toContain("target_url");
    expect(serialized).not.toContain("docs.google.com");
    expect(serialized).not.toContain("forms.gle");
  });

  it("maps one exam to multiple classes and allows different URLs for same subject across classes", async () => {
    const now = new Date("2026-12-09T02:00:00Z");
    const createdA = await createExamRecord(db, operatorId, {
      name: "Ujian Paket A",
      subjectId,
      semesterId,
      classIds: [class7aId],
      targetUrl: "https://docs.google.com/forms/d/e/paket-a/viewform",
      startAt: new Date("2026-12-09T01:00:00Z"),
      endAt: new Date("2026-12-09T03:00:00Z"),
      accessMode: "AUTO",
    });

    const createdB = await createExamRecord(db, operatorId, {
      name: "Ujian Paket B",
      subjectId,
      semesterId,
      classIds: [class7bId],
      targetUrl: "https://docs.google.com/forms/d/e/paket-b/viewform",
      startAt: new Date("2026-12-09T01:00:00Z"),
      endAt: new Date("2026-12-09T03:00:00Z"),
      accessMode: "AUTO",
    });

    const resA = await authorizeAndLogExamAccess(db, {
      publicId: createdA.publicId,
      classId: class7aId,
      nowUtc: now,
    });
    const resB = await authorizeAndLogExamAccess(db, {
      publicId: createdB.publicId,
      classId: class7bId,
      nowUtc: now,
    });

    expect(resA).toMatchObject({
      allowed: true,
      targetUrl: "https://docs.google.com/forms/d/e/paket-a/viewform",
    });
    expect(resB).toMatchObject({
      allowed: true,
      targetUrl: "https://docs.google.com/forms/d/e/paket-b/viewform",
    });
  });

  it("validates redirect access on backend and logs GRANTED/DENIED in access_logs", async () => {
    const scheduled = await createExamRecord(db, operatorId, {
      name: "Ujian Terjadwal",
      subjectId,
      semesterId,
      classIds: [class7aId],
      targetUrl: "https://forms.gle/scheduled123",
      startAt: new Date("2026-12-09T05:00:00Z"),
      endAt: new Date("2026-12-09T07:00:00Z"),
      accessMode: "AUTO",
    });

    // Attempt before start time -> DENIED
    const denied = await authorizeAndLogExamAccess(db, {
      publicId: scheduled.publicId,
      classId: class7aId,
      nowUtc: new Date("2026-12-09T04:00:00Z"),
    });
    expect(denied.allowed).toBe(false);

    // Operator overrides to FORCE_OPEN -> GRANTED + audit log written
    await applyExamOverride(db, operatorId, {
      examId: scheduled.id,
      accessMode: "FORCE_OPEN",
      reason: "Siswa sudah siap di lab",
      expiresInMinutes: 60,
      nowUtc: new Date("2026-12-09T04:05:00Z"),
    });

    const granted = await authorizeAndLogExamAccess(db, {
      publicId: scheduled.publicId,
      classId: class7aId,
      nowUtc: new Date("2026-12-09T04:06:00Z"),
    });
    expect(granted).toMatchObject({
      allowed: true,
      targetUrl: "https://forms.gle/scheduled123",
    });

    const audits = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, String(scheduled.id)));
    expect(audits.some((a) => a.action === "EXAM_OVERRIDE")).toBe(true);

    const logs = await db
      .select()
      .from(accessLogs)
      .where(eq(accessLogs.examId, scheduled.id));
    expect(logs.map((l) => l.result)).toEqual(["DENIED", "GRANTED"]);
  });

  it("supports manual open/close and prevents deleting classes with active schedules", async () => {
    const created = await createExamRecord(db, operatorId, {
      name: "Ujian Manual Test",
      subjectId,
      semesterId,
      classIds: [class7aId, class7bId],
      targetUrl: "https://docs.google.com/forms/d/e/bulk/viewform",
      startAt: new Date("2026-12-09T08:00:00Z"),
      endAt: new Date("2026-12-09T10:00:00Z"),
      accessMode: "AUTO",
    });

    await applyExamOverride(db, operatorId, {
      examId: created.id,
      accessMode: "FORCE_CLOSE",
      reason: "Gangguan jaringan",
    });

    const [updated] = await db
      .select()
      .from(exams)
      .where(eq(exams.id, created.id));
    expect(updated.accessMode).toBe("FORCE_CLOSE");

    const delResult = await deleteClassGuarded(db, operatorId, class7aId);
    expect(delResult.ok).toBe(false);
    expect(delResult.status).toBe(409);
  });

  it("includes manually closed exams in dashboard quick control, excludes finished", async () => {
    await db.delete(exams);
    const now = new Date("2026-12-09T02:00:00Z"); // 09:00 WIB
    const base = {
      subjectId,
      semesterId,
      classIds: [class7aId],
      targetUrl: "https://forms.gle/quick-control",
    };
    await createExamRecord(db, operatorId, {
      ...base,
      name: "Ujian Dibuka",
      startAt: new Date("2026-12-09T01:00:00Z"),
      endAt: new Date("2026-12-09T03:00:00Z"),
      accessMode: "AUTO",
    });
    const closed = await createExamRecord(db, operatorId, {
      ...base,
      name: "Ujian Ditutup Manual",
      startAt: new Date("2026-12-09T01:00:00Z"),
      endAt: new Date("2026-12-09T03:00:00Z"),
      accessMode: "AUTO",
    });
    await applyExamOverride(db, operatorId, {
      examId: closed.id,
      accessMode: "FORCE_CLOSE",
      reason: "Gangguan",
      nowUtc: now,
    });
    await createExamRecord(db, operatorId, {
      ...base,
      name: "Ujian Belum Mulai",
      startAt: new Date("2026-12-09T05:00:00Z"),
      endAt: new Date("2026-12-09T07:00:00Z"),
      accessMode: "AUTO",
    });
    await createExamRecord(db, operatorId, {
      ...base,
      name: "Ujian Selesai",
      startAt: new Date("2026-12-08T20:00:00Z"),
      endAt: new Date("2026-12-08T22:00:00Z"),
      accessMode: "AUTO",
    });

    const metrics = await getOperatorDashboardMetrics(db, now);
    expect(metrics.upcomingExams.map((e) => e.name)).toEqual([
      "Ujian Dibuka",
      "Ujian Ditutup Manual",
      "Ujian Belum Mulai",
    ]);
    const closedItem = metrics.upcomingExams[1];
    expect(closedItem.effectiveStatus).toBe("CLOSED");
    expect(closedItem.reasonCode).toBe("FORCE_CLOSED");
    expect(closedItem.accessMode).toBe("FORCE_CLOSE");
  });

  it("filters operator exams by WIB date pills", async () => {
    await db.delete(exams);
    // Rabu 2026-12-09 09:00 WIB.
    const now = new Date("2026-12-09T02:00:00Z");
    const base = {
      subjectId,
      semesterId,
      classIds: [class7aId],
      targetUrl: "https://forms.gle/date-filter",
      accessMode: "AUTO" as const,
    };
    const mk = (name: string, startAt: string, endAt: string) =>
      createExamRecord(db, operatorId, {
        ...base,
        name,
        startAt: new Date(startAt),
        endAt: new Date(endAt),
      });
    await mk("Hari Ini", "2026-12-09T01:00:00Z", "2026-12-09T03:00:00Z");
    // Multi-hari: mulai kemarin, berakhir besok -> irisan hari ini & besok.
    await mk("Multi Hari", "2026-12-08T10:00:00Z", "2026-12-10T10:00:00Z");
    await mk("Besok", "2026-12-10T01:00:00Z", "2026-12-10T03:00:00Z");
    // Minggu yang sama (Senin 7 - Minggu 13 Des), bukan hari ini/besok.
    await mk("Minggu Ini Saja", "2026-12-12T01:00:00Z", "2026-12-12T03:00:00Z");
    await mk("Minggu Depan", "2026-12-15T01:00:00Z", "2026-12-15T03:00:00Z");
    await mk("Sudah Lewat", "2026-12-08T01:00:00Z", "2026-12-08T03:00:00Z");

    const names = async (dateFilter: string, date?: string) => {
      const res = await listOperatorExams(db, {
        dateFilter,
        date,
        nowUtc: now,
        pageSize: 50,
      });
      return res.items.map((i) => i.name).sort();
    };

    expect(await names("ALL")).toHaveLength(6);
    expect(await names("TODAY")).toEqual(["Hari Ini", "Multi Hari"]);
    expect(await names("TOMORROW")).toEqual(["Besok", "Multi Hari"]);
    expect(await names("THIS_WEEK")).toEqual([
      "Besok",
      "Hari Ini",
      "Minggu Ini Saja",
      "Multi Hari",
      "Sudah Lewat",
    ]);
    expect(await names("PAST")).toEqual(["Sudah Lewat"]);
    expect(await names("DATE", "2026-12-12")).toEqual(["Minggu Ini Saja"]);
    expect(await names("DATE", "2026-12-10")).toEqual(["Besok", "Multi Hari"]);
    expect(await names("DATE", "bukan-tanggal")).toEqual([]);
  });

  it("imports classes from CSV text", async () => {
    const csvRes = await importClassesFromCsvText(
      db,
      operatorId,
      "name,grade_level\nX A,X\nX B,X\nVII A,VII\n"
    );
    expect(csvRes.created).toBe(2);
    expect(csvRes.skipped).toBe(1);

    const metrics = await getOperatorDashboardMetrics(db);
    expect(metrics.totalActiveClasses).toBeGreaterThanOrEqual(11);
  });
});
