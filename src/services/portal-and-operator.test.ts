import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "@/test-utils/db";
import type { AppDatabase } from "@/db";
import { ensureSeedData } from "./seed";
import {
  getBootstrapData,
  getPublicExamsAndAnnouncements,
  authorizeAndLogExamAccess,
} from "./public-portal";
import {
  createExamRecord,
  applyExamOverride,
  duplicateExamRecord,
  bulkUpdateExams,
  deleteClassGuarded,
  importClassesFromCsvText,
  createAnnouncementRecord,
  getOperatorDashboardMetrics,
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

    const data = await getPublicExamsAndAnnouncements(db, {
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
      publicationStatus: "PUBLISHED",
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
      publicationStatus: "PUBLISHED",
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
      publicationStatus: "PUBLISHED",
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

  it("duplicates an exam cleanly as DRAFT with a distinct publicId", async () => {
    const [existing] = await db.select().from(exams).limit(1);
    const copy = await duplicateExamRecord(db, operatorId, existing.id);
    expect(copy.id).not.toBe(existing.id);
    expect(copy.publicId).not.toBe(existing.publicId);
    expect(copy.publicationStatus).toBe("DRAFT");
    expect(copy.name).toContain("Salinan");
  });

  it("supports bulk manual open/close and prevents deleting classes with active schedules", async () => {
    const created = await createExamRecord(db, operatorId, {
      name: "Ujian Bulk Test",
      subjectId,
      semesterId,
      classIds: [class7aId, class7bId],
      targetUrl: "https://docs.google.com/forms/d/e/bulk/viewform",
      startAt: new Date("2026-12-09T08:00:00Z"),
      endAt: new Date("2026-12-09T10:00:00Z"),
      publicationStatus: "PUBLISHED",
      accessMode: "AUTO",
    });

    await bulkUpdateExams(db, operatorId, {
      examIds: [created.id],
      action: "FORCE_CLOSE",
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

  it("imports classes from CSV text and targets announcements by grade or class", async () => {
    const csvRes = await importClassesFromCsvText(
      db,
      operatorId,
      "name,grade_level\nX A,X\nX B,X\nVII A,VII\n"
    );
    expect(csvRes.created).toBe(2);
    expect(csvRes.skipped).toBe(1);

    await createAnnouncementRecord(db, operatorId, {
      title: "Darurat Kelas VII A",
      content: "Gunakan link cadangan.",
      priority: "EMERGENCY",
      audienceType: "CLASS",
      targetClassIds: [class7aId],
      targetGradeLevels: [],
      isActive: true,
    });

    const view7a = await getPublicExamsAndAnnouncements(db, {
      classId: class7aId,
      filter: "all",
    });
    const view7b = await getPublicExamsAndAnnouncements(db, {
      classId: class7bId,
      filter: "all",
    });

    expect(view7a.announcements.some((a) => a.title === "Darurat Kelas VII A")).toBe(
      true
    );
    expect(view7b.announcements.some((a) => a.title === "Darurat Kelas VII A")).toBe(
      false
    );

    const metrics = await getOperatorDashboardMetrics(db);
    expect(metrics.totalActiveClasses).toBeGreaterThanOrEqual(11);
    expect(metrics.recentAuditLogs.length).toBeLessThanOrEqual(8);
  });
});
