import crypto from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import type { AppDatabase } from "@/db";
import {
  academicYears,
  accessLogs,
  allowedDomains,
  announcements,
  announcementTargets,
  auditLogs,
  classes,
  examClasses,
  exams,
  semesters,
  subjects,
  systemSettings,
  users,
} from "@/db/schema";
import { evaluateExamAccess, getJakartaDateKey } from "@/lib/scheduling";
import { validateTargetUrl } from "@/lib/link-security";
import { broadcastPortalEvent } from "@/lib/events";
import { writeAuditLog } from "./audit";

export function generateExamPublicId(): string {
  return crypto.randomBytes(9).toString("base64url");
}

async function getActiveAllowlist(db: AppDatabase): Promise<string[]> {
  const rows = await db
    .select({ domain: allowedDomains.domain })
    .from(allowedDomains)
    .where(eq(allowedDomains.isActive, true));
  return rows.map((r) => r.domain);
}

export async function getDefaultOverrideExpiryMinutes(
  db: AppDatabase
): Promise<number> {
  const [settings] = await db.select().from(systemSettings).limit(1);
  return settings?.defaultOverrideExpiryMinutes ?? 180;
}

export async function createExamRecord(
  db: AppDatabase,
  operatorId: number,
  input: {
    name: string;
    subjectId: number;
    semesterId: number;
    description?: string | null;
    platformName?: string | null;
    targetUrl: string;
    startAt: Date;
    endAt: Date;
    timezone?: string;
    publicationStatus?: "DRAFT" | "PUBLISHED" | "CANCELLED" | "ARCHIVED";
    accessMode?: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
    overrideExpiresAt?: Date | null;
    isPostponed?: boolean;
    classIds: number[];
  }
) {
  if (input.endAt.getTime() <= input.startAt.getTime()) {
    throw new Error("Jam tutup ujian harus lebih akhir daripada jam buka.");
  }
  if (input.classIds.length === 0) {
    throw new Error("Pilih minimal satu kelas peserta.");
  }

  const allowlist = await getActiveAllowlist(db);
  const urlCheck = validateTargetUrl(input.targetUrl, allowlist);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.error);
  }

  const uniqueClassIds = [...new Set(input.classIds)];
  const publicId = generateExamPublicId();

  const created = await db.transaction(async (tx) => {
    let overrideExpiresAt = input.overrideExpiresAt ?? null;
    if (input.accessMode === "FORCE_OPEN" && !overrideExpiresAt) {
      const [settings] = await tx.select().from(systemSettings).limit(1);
      const mins = settings?.defaultOverrideExpiryMinutes ?? 180;
      overrideExpiresAt = new Date(Date.now() + mins * 60 * 1000);
    }

    const [row] = await tx
      .insert(exams)
      .values({
        publicId,
        name: input.name.trim(),
        subjectId: input.subjectId,
        semesterId: input.semesterId,
        description: input.description?.trim() || null,
        platformName: input.platformName?.trim() || null,
        targetUrl: urlCheck.normalizedUrl,
        startAt: input.startAt,
        endAt: input.endAt,
        timezone: input.timezone || "Asia/Jakarta",
        publicationStatus: input.publicationStatus ?? "DRAFT",
        accessMode: input.accessMode ?? "AUTO",
        overrideExpiresAt,
        isPostponed: input.isPostponed ?? false,
        createdBy: operatorId,
        updatedBy: operatorId,
      })
      .returning();

    await tx.insert(examClasses).values(
      uniqueClassIds.map((classId) => ({
        examId: row.id,
        classId,
      }))
    );

    await writeAuditLog(tx, {
      userId: operatorId,
      action: "EXAM_CREATE",
      entityType: "exam",
      entityId: row.id,
      newValue: {
        name: row.name,
        publicationStatus: row.publicationStatus,
        accessMode: row.accessMode,
        classIds: uniqueClassIds,
      },
    });

    return row;
  });

  broadcastPortalEvent({
    type: "exam_updated",
    classIds: uniqueClassIds,
    examPublicId: created.publicId,
  });

  return created;
}

export async function updateExamRecord(
  db: AppDatabase,
  operatorId: number,
  examId: number,
  input: {
    name?: string;
    subjectId?: number;
    semesterId?: number;
    description?: string | null;
    platformName?: string | null;
    targetUrl?: string;
    startAt?: Date;
    endAt?: Date;
    timezone?: string;
    publicationStatus?: "DRAFT" | "PUBLISHED" | "CANCELLED" | "ARCHIVED";
    accessMode?: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
    overrideExpiresAt?: Date | null;
    isPostponed?: boolean;
    classIds?: number[];
    reason?: string | null;
  }
) {
  const [existing] = await db
    .select()
    .from(exams)
    .where(eq(exams.id, examId))
    .limit(1);

  if (!existing) {
    throw new Error("Jadwal ujian tidak ditemukan.");
  }

  const nextStart = input.startAt ?? existing.startAt;
  const nextEnd = input.endAt ?? existing.endAt;
  if (nextEnd.getTime() <= nextStart.getTime()) {
    throw new Error("Jam tutup ujian harus lebih akhir daripada jam buka.");
  }

  let normalizedUrl = existing.targetUrl;
  if (input.targetUrl !== undefined) {
    const allowlist = await getActiveAllowlist(db);
    const urlCheck = validateTargetUrl(input.targetUrl, allowlist);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error);
    }
    normalizedUrl = urlCheck.normalizedUrl;
  }

  const existingClasses = await db
    .select({ classId: examClasses.classId })
    .from(examClasses)
    .where(eq(examClasses.examId, examId));
  const affectedClassIds = new Set(existingClasses.map((c) => c.classId));

  const updated = await db.transaction(async (tx) => {
    const nextPub = input.publicationStatus ?? existing.publicationStatus;
    const archivedAt =
      nextPub === "ARCHIVED"
        ? existing.archivedAt ?? new Date()
        : input.publicationStatus
          ? null
          : existing.archivedAt;

    const [row] = await tx
      .update(exams)
      .set({
        name: input.name !== undefined ? input.name.trim() : existing.name,
        subjectId: input.subjectId ?? existing.subjectId,
        semesterId: input.semesterId ?? existing.semesterId,
        description:
          input.description !== undefined
            ? input.description?.trim() || null
            : existing.description,
        platformName:
          input.platformName !== undefined
            ? input.platformName?.trim() || null
            : existing.platformName,
        targetUrl: normalizedUrl,
        startAt: nextStart,
        endAt: nextEnd,
        timezone: input.timezone ?? existing.timezone,
        publicationStatus: nextPub,
        accessMode: input.accessMode ?? existing.accessMode,
        overrideExpiresAt:
          input.overrideExpiresAt !== undefined
            ? input.overrideExpiresAt
            : existing.overrideExpiresAt,
        isPostponed: input.isPostponed ?? existing.isPostponed,
        archivedAt,
        updatedBy: operatorId,
        updatedAt: new Date(),
      })
      .where(eq(exams.id, examId))
      .returning();

    if (input.classIds) {
      if (input.classIds.length === 0) {
        throw new Error("Pilih minimal satu kelas peserta.");
      }
      const uniqueClassIds = [...new Set(input.classIds)];
      for (const cid of uniqueClassIds) affectedClassIds.add(cid);
      await tx.delete(examClasses).where(eq(examClasses.examId, examId));
      await tx.insert(examClasses).values(
        uniqueClassIds.map((classId) => ({ examId, classId }))
      );
    }

    await writeAuditLog(tx, {
      userId: operatorId,
      action: "EXAM_UPDATE",
      entityType: "exam",
      entityId: examId,
      previousValue: {
        name: existing.name,
        publicationStatus: existing.publicationStatus,
        accessMode: existing.accessMode,
        startAt: existing.startAt.toISOString(),
        endAt: existing.endAt.toISOString(),
      },
      newValue: {
        name: row.name,
        publicationStatus: row.publicationStatus,
        accessMode: row.accessMode,
        startAt: row.startAt.toISOString(),
        endAt: row.endAt.toISOString(),
      },
      reason: input.reason ?? null,
    });

    return row;
  });

  broadcastPortalEvent({
    type: "exam_updated",
    classIds: [...affectedClassIds],
    examPublicId: updated.publicId,
  });

  return updated;
}

export async function applyExamOverride(
  db: AppDatabase,
  operatorId: number,
  opts: {
    examId: number;
    accessMode: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
    reason?: string | null;
    expiresInMinutes?: number | null;
    isPostponed?: boolean;
    nowUtc?: Date;
  }
) {
  const nowUtc = opts.nowUtc ?? new Date();
  const [existing] = await db
    .select()
    .from(exams)
    .where(eq(exams.id, opts.examId))
    .limit(1);

  if (!existing) {
    throw new Error("Jadwal ujian tidak ditemukan.");
  }

  const defaultExpiry = await getDefaultOverrideExpiryMinutes(db);
  const expiresMinutes =
    opts.accessMode === "FORCE_OPEN"
      ? opts.expiresInMinutes ?? defaultExpiry
      : null;
  const overrideExpiresAt =
    expiresMinutes && expiresMinutes > 0
      ? new Date(nowUtc.getTime() + expiresMinutes * 60 * 1000)
      : null;

  const assignedClasses = await db
    .select({ classId: examClasses.classId })
    .from(examClasses)
    .where(eq(examClasses.examId, opts.examId));

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(exams)
      .set({
        accessMode: opts.accessMode,
        overrideExpiresAt,
        overrideReason: opts.reason?.trim() || null,
        isPostponed:
          opts.isPostponed !== undefined
            ? opts.isPostponed
            : opts.accessMode === "FORCE_OPEN"
              ? false
              : existing.isPostponed,
        updatedBy: operatorId,
        updatedAt: nowUtc,
      })
      .where(eq(exams.id, opts.examId))
      .returning();

    await writeAuditLog(tx, {
      userId: operatorId,
      action: "EXAM_OVERRIDE",
      entityType: "exam",
      entityId: opts.examId,
      previousValue: {
        accessMode: existing.accessMode,
        overrideExpiresAt: existing.overrideExpiresAt?.toISOString() ?? null,
      },
      newValue: {
        accessMode: row.accessMode,
        overrideExpiresAt: row.overrideExpiresAt?.toISOString() ?? null,
      },
      reason: opts.reason?.trim() || null,
    });

    return row;
  });

  broadcastPortalEvent({
    type: "exam_updated",
    classIds: assignedClasses.map((c) => c.classId),
    examPublicId: updated.publicId,
  });

  return updated;
}

export async function duplicateExamRecord(
  db: AppDatabase,
  operatorId: number,
  examId: number
) {
  const [source] = await db
    .select()
    .from(exams)
    .where(eq(exams.id, examId))
    .limit(1);

  if (!source) {
    throw new Error("Jadwal ujian sumber tidak ditemukan.");
  }

  const assignedClasses = await db
    .select({ classId: examClasses.classId })
    .from(examClasses)
    .where(eq(examClasses.examId, examId));

  const created = await db.transaction(async (tx) => {
    const [copy] = await tx
      .insert(exams)
      .values({
        publicId: generateExamPublicId(),
        name: `${source.name} (Salinan)`,
        subjectId: source.subjectId,
        semesterId: source.semesterId,
        description: source.description,
        platformName: source.platformName,
        targetUrl: source.targetUrl,
        startAt: source.startAt,
        endAt: source.endAt,
        timezone: source.timezone,
        publicationStatus: "DRAFT",
        accessMode: "AUTO",
        overrideExpiresAt: null,
        isPostponed: false,
        createdBy: operatorId,
        updatedBy: operatorId,
      })
      .returning();

    if (assignedClasses.length > 0) {
      await tx.insert(examClasses).values(
        assignedClasses.map((c) => ({
          examId: copy.id,
          classId: c.classId,
        }))
      );
    }

    await writeAuditLog(tx, {
      userId: operatorId,
      action: "EXAM_DUPLICATE",
      entityType: "exam",
      entityId: copy.id,
      previousValue: { sourceExamId: source.id },
      newValue: { name: copy.name, publicationStatus: copy.publicationStatus },
    });

    return copy;
  });

  return created;
}

export async function bulkUpdateExams(
  db: AppDatabase,
  operatorId: number,
  opts: {
    examIds: number[];
    action: "FORCE_OPEN" | "FORCE_CLOSE" | "AUTO" | "PUBLISH" | "ARCHIVE";
    reason?: string | null;
    nowUtc?: Date;
  }
) {
  const uniqueIds = [...new Set(opts.examIds)];
  if (uniqueIds.length === 0) return { updatedCount: 0 };

  const nowUtc = opts.nowUtc ?? new Date();
  const defaultMins = await getDefaultOverrideExpiryMinutes(db);
  const classLinks = await db
    .select({ classId: examClasses.classId })
    .from(examClasses)
    .where(inArray(examClasses.examId, uniqueIds));

  await db.transaction(async (tx) => {
    if (opts.action === "FORCE_OPEN") {
      await tx
        .update(exams)
        .set({
          accessMode: "FORCE_OPEN",
          overrideExpiresAt: new Date(nowUtc.getTime() + defaultMins * 60 * 1000),
          overrideReason: opts.reason ?? null,
          isPostponed: false,
          updatedBy: operatorId,
          updatedAt: nowUtc,
        })
        .where(inArray(exams.id, uniqueIds));
    } else if (opts.action === "FORCE_CLOSE") {
      await tx
        .update(exams)
        .set({
          accessMode: "FORCE_CLOSE",
          overrideExpiresAt: null,
          overrideReason: opts.reason ?? null,
          updatedBy: operatorId,
          updatedAt: nowUtc,
        })
        .where(inArray(exams.id, uniqueIds));
    } else if (opts.action === "AUTO") {
      await tx
        .update(exams)
        .set({
          accessMode: "AUTO",
          overrideExpiresAt: null,
          overrideReason: null,
          isPostponed: false,
          updatedBy: operatorId,
          updatedAt: nowUtc,
        })
        .where(inArray(exams.id, uniqueIds));
    } else if (opts.action === "PUBLISH") {
      await tx
        .update(exams)
        .set({
          publicationStatus: "PUBLISHED",
          archivedAt: null,
          updatedBy: operatorId,
          updatedAt: nowUtc,
        })
        .where(inArray(exams.id, uniqueIds));
    } else if (opts.action === "ARCHIVE") {
      await tx
        .update(exams)
        .set({
          publicationStatus: "ARCHIVED",
          archivedAt: nowUtc,
          updatedBy: operatorId,
          updatedAt: nowUtc,
        })
        .where(inArray(exams.id, uniqueIds));
    }

    await writeAuditLog(tx, {
      userId: operatorId,
      action: `EXAM_BULK_${opts.action}`,
      entityType: "exam",
      entityId: uniqueIds.join(","),
      newValue: { examIds: uniqueIds, action: opts.action },
      reason: opts.reason ?? null,
    });
  });

  broadcastPortalEvent({
    type: "exam_updated",
    classIds: [...new Set(classLinks.map((c) => c.classId))],
  });

  return { updatedCount: uniqueIds.length };
}

export async function listOperatorExams(
  db: AppDatabase,
  opts: {
    page?: number;
    pageSize?: number;
    q?: string;
    publicationStatus?: string;
    classId?: number;
    subjectId?: number;
    includeArchived?: boolean;
    nowUtc?: Date;
  } = {}
) {
  const nowUtc = opts.nowUtc ?? new Date();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, opts.pageSize ?? 15));

  const conditions = [];
  if (!opts.includeArchived && opts.publicationStatus !== "ARCHIVED") {
    conditions.push(isNull(exams.archivedAt));
  }
  if (opts.publicationStatus && opts.publicationStatus !== "ALL") {
    conditions.push(eq(exams.publicationStatus, opts.publicationStatus));
  }
  if (opts.subjectId) {
    conditions.push(eq(exams.subjectId, opts.subjectId));
  }
  if (opts.q?.trim()) {
    const pattern = `%${opts.q.trim().toLowerCase()}%`;
    conditions.push(sql`lower(${exams.name}) like ${pattern}`);
  }
  if (opts.classId) {
    const matchingExamIds = await db
      .select({ examId: examClasses.examId })
      .from(examClasses)
      .where(eq(examClasses.classId, opts.classId));
    const ids = matchingExamIds.map((m) => m.examId);
    if (ids.length === 0) {
      return { items: [], total: 0, page, pageSize, serverTime: nowUtc.toISOString() };
    }
    conditions.push(inArray(exams.id, ids));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(exams)
    .where(whereClause);

  const rows = await db
    .select({
      exam: exams,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      semesterName: semesters.name,
    })
    .from(exams)
    .innerJoin(subjects, eq(exams.subjectId, subjects.id))
    .innerJoin(semesters, eq(exams.semesterId, semesters.id))
    .where(whereClause)
    .orderBy(desc(exams.startAt), desc(exams.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const examIds = rows.map((r) => r.exam.id);
  const classMappings =
    examIds.length > 0
      ? await db
          .select({
            examId: examClasses.examId,
            classId: classes.id,
            className: classes.name,
          })
          .from(examClasses)
          .innerJoin(classes, eq(examClasses.classId, classes.id))
          .where(inArray(examClasses.examId, examIds))
      : [];

  const clickRows =
    examIds.length > 0
      ? await db
          .select({
            examId: accessLogs.examId,
            clicks: sql<number>`count(*)::int`,
          })
          .from(accessLogs)
          .where(
            and(
              inArray(accessLogs.examId, examIds),
              eq(accessLogs.result, "GRANTED")
            )
          )
          .groupBy(accessLogs.examId)
      : [];

  const classesByExam = new Map<number, Array<{ id: number; name: string }>>();
  for (const m of classMappings) {
    const list = classesByExam.get(m.examId) ?? [];
    list.push({ id: m.classId, name: m.className });
    classesByExam.set(m.examId, list);
  }
  const clicksByExam = new Map<number, number>(
    clickRows.map((c) => [c.examId, c.clicks])
  );

  const items = rows.map(({ exam, subjectName, subjectCode, semesterName }) => {
    const evalRes = evaluateExamAccess(exam, nowUtc);
    return {
      id: exam.id,
      publicId: exam.publicId,
      name: exam.name,
      subjectId: exam.subjectId,
      subjectName,
      subjectCode,
      semesterId: exam.semesterId,
      semesterName,
      description: exam.description,
      platformName: exam.platformName,
      targetUrl: exam.targetUrl,
      startAt: exam.startAt.toISOString(),
      endAt: exam.endAt.toISOString(),
      timezone: exam.timezone,
      publicationStatus: exam.publicationStatus,
      accessMode: exam.accessMode,
      overrideExpiresAt: exam.overrideExpiresAt?.toISOString() ?? null,
      isPostponed: exam.isPostponed,
      effectiveStatus: evalRes.effectiveStatus,
      accessible: evalRes.accessible,
      classes: classesByExam.get(exam.id) ?? [],
      clickCount: clicksByExam.get(exam.id) ?? 0,
      archivedAt: exam.archivedAt?.toISOString() ?? null,
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    serverTime: nowUtc.toISOString(),
  };
}

export async function deleteClassGuarded(
  db: AppDatabase,
  operatorId: number,
  classId: number
): Promise<{ ok: boolean; status: number; message: string }> {
  const [cls] = await db
    .select()
    .from(classes)
    .where(eq(classes.id, classId))
    .limit(1);

  if (!cls) {
    return { ok: false, status: 404, message: "Kelas tidak ditemukan." };
  }

  const linkedExams = await db
    .select({ id: exams.id, publicationStatus: exams.publicationStatus, archivedAt: exams.archivedAt })
    .from(examClasses)
    .innerJoin(exams, eq(examClasses.examId, exams.id))
    .where(eq(examClasses.classId, classId));

  const hasActiveExam = linkedExams.some(
    (e) => e.archivedAt === null && e.publicationStatus !== "ARCHIVED"
  );
  if (hasActiveExam) {
    return {
      ok: false,
      status: 409,
      message:
        "Kelas masih memiliki jadwal ujian aktif. Nonaktifkan atau arsipkan kelas alih-alih menghapus langsung.",
    };
  }

  if (linkedExams.length > 0) {
    await db
      .update(classes)
      .set({ isActive: false, archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(classes.id, classId));
    await writeAuditLog(db, {
      userId: operatorId,
      action: "CLASS_ARCHIVE",
      entityType: "class",
      entityId: classId,
      previousValue: { isActive: cls.isActive },
      newValue: { isActive: false, archived: true },
    });
    broadcastPortalEvent({ type: "settings_updated" });
    return {
      ok: true,
      status: 200,
      message: "Kelas memiliki riwayat arsip ujian sehingga diarsipkan dengan aman.",
    };
  }

  await db.delete(classes).where(eq(classes.id, classId));
  await writeAuditLog(db, {
    userId: operatorId,
    action: "CLASS_DELETE",
    entityType: "class",
    entityId: classId,
    previousValue: { name: cls.name, gradeLevel: cls.gradeLevel },
  });
  broadcastPortalEvent({ type: "settings_updated" });
  return { ok: true, status: 200, message: "Kelas berhasil dihapus." };
}

function parseCsvRows(csvText: string): Array<{ name: string; gradeLevel: string }> {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const results: Array<{ name: string; gradeLevel: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i]
      .split(/[,;]/)
      .map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cols.length < 2) continue;
    const [col1, col2] = cols;
    if (
      i === 0 &&
      /^(name|nama|kelas)$/i.test(col1) &&
      /^(grade|grade_level|tingkat|tingkatan)$/i.test(col2)
    ) {
      continue;
    }
    if (col1 && col2) {
      results.push({ name: col1, gradeLevel: col2 });
    }
  }
  return results;
}

async function upsertImportedClasses(
  db: AppDatabase,
  operatorId: number,
  rows: Array<{ name: string; gradeLevel: string }>,
  academicYearId?: number
) {
  let targetYearId = academicYearId;
  if (!targetYearId) {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true))
      .limit(1);
    if (!activeYear) {
      throw new Error("Tidak ada tahun ajaran aktif untuk mengimpor kelas.");
    }
    targetYearId = activeYear.id;
  }

  let created = 0;
  let skipped = 0;

  await db.transaction(async (tx) => {
    for (const row of rows) {
      const existing = await tx
        .select({ id: classes.id })
        .from(classes)
        .where(
          and(
            eq(classes.academicYearId, targetYearId),
            eq(classes.name, row.name)
          )
        )
        .limit(1);
      if (existing.length > 0) {
        skipped++;
        continue;
      }
      await tx.insert(classes).values({
        academicYearId: targetYearId,
        name: row.name,
        gradeLevel: row.gradeLevel,
        isActive: true,
      });
      created++;
    }

    await writeAuditLog(tx, {
      userId: operatorId,
      action: "CLASS_IMPORT",
      entityType: "class",
      entityId: String(targetYearId),
      newValue: { created, skipped, totalRows: rows.length },
    });
  });

  if (created > 0) {
    broadcastPortalEvent({ type: "settings_updated" });
  }
  return { created, skipped };
}

export async function importClassesFromCsvText(
  db: AppDatabase,
  operatorId: number,
  csvText: string,
  academicYearId?: number
) {
  const rows = parseCsvRows(csvText);
  return upsertImportedClasses(db, operatorId, rows, academicYearId);
}

export async function importClassesFromExcelBuffer(
  db: AppDatabase,
  operatorId: number,
  buffer: ArrayBuffer | Uint8Array,
  academicYearId?: number
) {
  const workbook = new ExcelJS.Workbook();
  const buf = Buffer.isBuffer(buffer)
    ? buffer
    : buffer instanceof ArrayBuffer
      ? Buffer.from(buffer)
      : Buffer.from(buffer);
  await workbook.xlsx.load(buf as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return { created: 0, skipped: 0 };
  }
  const rows: Array<{ name: string; gradeLevel: string }> = [];
  sheet.eachRow((row, rowNumber) => {
    const col1 = String(row.getCell(1).value ?? "").trim();
    const col2 = String(row.getCell(2).value ?? "").trim();
    if (!col1 || !col2) return;
    if (
      rowNumber === 1 &&
      /^(name|nama|kelas)$/i.test(col1) &&
      /^(grade|grade_level|tingkat|tingkatan)$/i.test(col2)
    ) {
      return;
    }
    rows.push({ name: col1, gradeLevel: col2 });
  });
  return upsertImportedClasses(db, operatorId, rows, academicYearId);
}

export async function createAnnouncementRecord(
  db: AppDatabase,
  operatorId: number,
  input: {
    title: string;
    content: string;
    priority: "INFO" | "WARNING" | "EMERGENCY";
    audienceType: "ALL" | "GRADE" | "CLASS";
    publishAt?: Date;
    expireAt?: Date | null;
    isActive?: boolean;
    targetGradeLevels?: string[];
    targetClassIds?: number[];
  }
) {
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(announcements)
      .values({
        title: input.title.trim(),
        content: input.content.trim(),
        priority: input.priority,
        audienceType: input.audienceType,
        publishAt: input.publishAt ?? new Date(),
        expireAt: input.expireAt ?? null,
        isActive: input.isActive ?? true,
        createdBy: operatorId,
      })
      .returning();

    if (input.audienceType === "GRADE" && input.targetGradeLevels?.length) {
      await tx.insert(announcementTargets).values(
        [...new Set(input.targetGradeLevels)].map((gradeLevel) => ({
          announcementId: row.id,
          gradeLevel,
        }))
      );
    } else if (input.audienceType === "CLASS" && input.targetClassIds?.length) {
      await tx.insert(announcementTargets).values(
        [...new Set(input.targetClassIds)].map((classId) => ({
          announcementId: row.id,
          classId,
        }))
      );
    }

    await writeAuditLog(tx, {
      userId: operatorId,
      action: "ANNOUNCEMENT_CREATE",
      entityType: "announcement",
      entityId: row.id,
      newValue: { title: row.title, priority: row.priority, audienceType: row.audienceType },
    });

    return row;
  });

  broadcastPortalEvent({
    type: "announcement_updated",
    classIds: input.targetClassIds,
  });

  return created;
}

export async function getOperatorDashboardMetrics(
  db: AppDatabase,
  nowUtc: Date = new Date()
) {
  const [{ totalActiveClasses }] = await db
    .select({ totalActiveClasses: sql<number>`count(*)::int` })
    .from(classes)
    .where(and(eq(classes.isActive, true), isNull(classes.archivedAt)));

  const [{ totalActiveSubjects }] = await db
    .select({ totalActiveSubjects: sql<number>`count(*)::int` })
    .from(subjects)
    .where(eq(subjects.isActive, true));

  const allNonArchivedExams = await db
    .select({
      id: exams.id,
      publicId: exams.publicId,
      name: exams.name,
      startAt: exams.startAt,
      endAt: exams.endAt,
      timezone: exams.timezone,
      publicationStatus: exams.publicationStatus,
      accessMode: exams.accessMode,
      overrideExpiresAt: exams.overrideExpiresAt,
      isPostponed: exams.isPostponed,
      archivedAt: exams.archivedAt,
      subjectName: subjects.name,
    })
    .from(exams)
    .innerJoin(subjects, eq(exams.subjectId, subjects.id))
    .where(isNull(exams.archivedAt))
    .orderBy(asc(exams.startAt));

  const todayKey = getJakartaDateKey(nowUtc);
  let todayCount = 0;
  let openCount = 0;
  let scheduledCount = 0;
  let closedCount = 0;

  const upcomingExams: Array<{
    id: number;
    publicId: string;
    name: string;
    subjectName: string;
    startAt: string;
    endAt: string;
    effectiveStatus: string;
    accessMode: string;
    classes: Array<{ id: number; name: string }>;
  }> = [];

  for (const exam of allNonArchivedExams) {
    const evalRes = evaluateExamAccess(exam, nowUtc);
    const startKey = getJakartaDateKey(exam.startAt, exam.timezone || "Asia/Jakarta");
    if (startKey === todayKey) {
      todayCount++;
    }
    if (evalRes.effectiveStatus === "OPEN") openCount++;
    else if (evalRes.effectiveStatus === "SCHEDULED") scheduledCount++;
    else if (evalRes.effectiveStatus === "CLOSED") closedCount++;

    if (
      (evalRes.effectiveStatus === "OPEN" || evalRes.effectiveStatus === "SCHEDULED") &&
      upcomingExams.length < 6
    ) {
      upcomingExams.push({
        id: exam.id,
        publicId: exam.publicId,
        name: exam.name,
        subjectName: exam.subjectName,
        startAt: exam.startAt.toISOString(),
        endAt: exam.endAt.toISOString(),
        effectiveStatus: evalRes.effectiveStatus,
        accessMode: exam.accessMode,
        classes: [],
      });
    }
  }

  if (upcomingExams.length > 0) {
    const upIds = upcomingExams.map((u) => u.id);
    const classLinks = await db
      .select({
        examId: examClasses.examId,
        classId: classes.id,
        className: classes.name,
      })
      .from(examClasses)
      .innerJoin(classes, eq(examClasses.classId, classes.id))
      .where(inArray(examClasses.examId, upIds))
      .orderBy(asc(classes.name));

    const classMap = new Map<number, Array<{ id: number; name: string }>>();
    for (const row of classLinks) {
      const list = classMap.get(row.examId) ?? [];
      list.push({ id: row.classId, name: row.className });
      classMap.set(row.examId, list);
    }
    for (const u of upcomingExams) {
      u.classes = classMap.get(u.id) ?? [];
    }
  }

  // Clicks in last 24 hours / Jakarta today start
  const startOfJakartaDayUtc = new Date(`${todayKey}T00:00:00+07:00`);
  const endOfJakartaDayUtc = new Date(
    startOfJakartaDayUtc.getTime() + 24 * 60 * 60 * 1000
  );

  const [{ totalAccessClicksToday }] = await db
    .select({ totalAccessClicksToday: sql<number>`count(*)::int` })
    .from(accessLogs)
    .where(
      and(
        gte(accessLogs.accessedAt, startOfJakartaDayUtc),
        lte(accessLogs.accessedAt, endOfJakartaDayUtc),
        eq(accessLogs.result, "GRANTED")
      )
    );

  // Bounded recent audit logs (never load full table on dashboard)
  const recentAuditLogs = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      reason: auditLogs.reason,
      createdAt: auditLogs.createdAt,
      operatorName: users.fullName,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.userId, users.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(8);

  return {
    serverTime: nowUtc.toISOString(),
    totalActiveClasses,
    totalActiveSubjects,
    totalExamSchedules: allNonArchivedExams.length,
    examsTodayCount: todayCount,
    openExamsCount: openCount,
    scheduledExamsCount: scheduledCount,
    closedExamsCount: closedCount,
    totalAccessClicksToday,
    upcomingExams,
    recentAuditLogs: recentAuditLogs.map((l) => ({
      ...l,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}
