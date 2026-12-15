import crypto from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import type { AppDatabase } from "@/db";
import {
  academicYears,
  accessLogs,
  classes,
  examClasses,
  exams,
  semesters,
  subjects,
  systemSettings,
} from "@/db/schema";
import { evaluateExamAccess, getJakartaDateKey } from "@/lib/scheduling";
import { validateTargetUrl } from "@/lib/link-security";
import { broadcastPortalEvent } from "@/lib/events";
import { writeAuditLog } from "./audit";

export function generateExamPublicId(): string {
  return crypto.randomBytes(9).toString("base64url");
}

export async function getDefaultOverrideExpiryMinutes(
  db: AppDatabase
): Promise<number> {
  const [settings] = await db.select().from(systemSettings).limit(1);
  return settings?.defaultOverrideExpiryMinutes ?? 180;
}

async function validateExamReferences(
  db: AppDatabase,
  input: { subjectId: number; semesterId: number; classIds: number[] },
  existing?: { subjectId: number; semesterId: number; classIds: number[] }
) {
  const [subject] = await db
    .select({ id: subjects.id, name: subjects.name, isActive: subjects.isActive })
    .from(subjects)
    .where(eq(subjects.id, input.subjectId))
    .limit(1);
  if (!subject) {
    throw new Error("Mata pelajaran yang dipilih tidak ditemukan. Muat ulang halaman lalu coba lagi.");
  }
  if (!subject.isActive && existing?.subjectId !== subject.id) {
    throw new Error(`Mata pelajaran "${subject.name}" sudah nonaktif. Pilih mata pelajaran yang aktif.`);
  }

  const [semester] = await db
    .select({ id: semesters.id, name: semesters.name, isActive: semesters.isActive })
    .from(semesters)
    .where(eq(semesters.id, input.semesterId))
    .limit(1);
  if (!semester) {
    throw new Error("Semester yang dipilih tidak ditemukan. Muat ulang halaman lalu coba lagi.");
  }
  if (!semester.isActive && existing?.semesterId !== semester.id) {
    throw new Error(`Semester "${semester.name}" sudah tidak aktif. Ujian baru harus memakai semester aktif.`);
  }

  const uniqueClassIds = [...new Set(input.classIds)];
  const classRows = await db
    .select({
      id: classes.id,
      name: classes.name,
      isActive: classes.isActive,
      archivedAt: classes.archivedAt,
    })
    .from(classes)
    .where(inArray(classes.id, uniqueClassIds));
  const byId = new Map(classRows.map((c) => [c.id, c]));
  for (const classId of uniqueClassIds) {
    const cls = byId.get(classId);
    if (!cls) {
      throw new Error("Ada kelas peserta yang tidak ditemukan. Muat ulang halaman lalu coba lagi.");
    }
    const inactive = !cls.isActive || cls.archivedAt !== null;
    if (inactive && !(existing?.classIds ?? []).includes(classId)) {
      throw new Error(`Kelas "${cls.name}" sudah nonaktif. Pilih kelas peserta yang aktif.`);
    }
  }
}

export async function createExamRecord(
  db: AppDatabase,
  operatorId: number,
  input: {
    name: string;
    subjectId: number;
    semesterId: number;
    description?: string | null;
    targetUrl: string;
    startAt: Date;
    endAt: Date;
    timezone?: string;
    publicationStatus?: "PUBLISHED";
    accessMode?: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
    overrideExpiresAt?: Date | null;
    classIds: number[];
  }
) {
  if (input.endAt.getTime() <= input.startAt.getTime()) {
    throw new Error("Jam tutup ujian harus lebih akhir daripada jam buka.");
  }
  if (input.classIds.length === 0) {
    throw new Error("Pilih minimal satu kelas peserta.");
  }

  const urlCheck = validateTargetUrl(input.targetUrl);
  if (!urlCheck.valid) {
    throw new Error(urlCheck.error);
  }

  const uniqueClassIds = [...new Set(input.classIds)];
  await validateExamReferences(db, {
    subjectId: input.subjectId,
    semesterId: input.semesterId,
    classIds: uniqueClassIds,
  });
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
        targetUrl: urlCheck.normalizedUrl,
        startAt: input.startAt,
        endAt: input.endAt,
        timezone: "Asia/Jakarta",
        publicationStatus: "PUBLISHED",
        accessMode: input.accessMode ?? "AUTO",
        overrideExpiresAt,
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
    targetUrl?: string;
    startAt?: Date;
    endAt?: Date;
    timezone?: string;
    publicationStatus?: "PUBLISHED";
    accessMode?: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
    overrideExpiresAt?: Date | null;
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
    const urlCheck = validateTargetUrl(input.targetUrl);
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

  await validateExamReferences(
    db,
    {
      subjectId: input.subjectId ?? existing.subjectId,
      semesterId: input.semesterId ?? existing.semesterId,
      classIds: input.classIds ?? existingClasses.map((c) => c.classId),
    },
    {
      subjectId: existing.subjectId,
      semesterId: existing.semesterId,
      classIds: existingClasses.map((c) => c.classId),
    }
  );

  const updated = await db.transaction(async (tx) => {
    const nextPub = input.publicationStatus ?? existing.publicationStatus;
    const archivedAt = null;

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
        targetUrl: normalizedUrl,
        startAt: nextStart,
        endAt: nextEnd,
        timezone: "Asia/Jakarta",
        publicationStatus: nextPub,
        accessMode: input.accessMode ?? existing.accessMode,
        overrideExpiresAt:
          input.overrideExpiresAt !== undefined
            ? input.overrideExpiresAt
            : existing.overrideExpiresAt,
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

export async function deleteExamRecord(
  db: AppDatabase,
  operatorId: number,
  examId: number
) {
  const [existing] = await db
    .select()
    .from(exams)
    .where(eq(exams.id, examId))
    .limit(1);
  if (!existing) {
    throw new Error("Jadwal ujian tidak ditemukan.");
  }
  const assignedClasses = await db
    .select({ classId: examClasses.classId })
    .from(examClasses)
    .where(eq(examClasses.examId, examId));

  await db.transaction(async (tx) => {
    await writeAuditLog(tx, {
      userId: operatorId,
      action: "EXAM_DELETE",
      entityType: "exam",
      entityId: examId,
      previousValue: { name: existing.name, publicId: existing.publicId },
    });
    // exam_classes dan access_logs terhapus otomatis (ON DELETE CASCADE).
    await tx.delete(exams).where(eq(exams.id, examId));
  });

  broadcastPortalEvent({
    type: "exam_updated",
    classIds: assignedClasses.map((c) => c.classId),
    examPublicId: existing.publicId,
  });

  return { id: examId, name: existing.name };
}

export async function applyExamOverride(
  db: AppDatabase,
  operatorId: number,
  opts: {
    examId: number;
    accessMode: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
    reason?: string | null;
    expiresInMinutes?: number | null;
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


export async function listOperatorExams(
  db: AppDatabase,
  opts: {
    page?: number;
    pageSize?: number;
    q?: string;
    publicationStatus?: string;
    statusTag?: string;
    maxPageSize?: number;
    classId?: number;
    subjectId?: number;
    nowUtc?: Date;
  } = {}
) {
  const nowUtc = opts.nowUtc ?? new Date();
  const page = Math.max(1, opts.page ?? 1);
  const pageSizeCap = Math.max(1, opts.maxPageSize ?? 50);
  const pageSize = Math.min(pageSizeCap, Math.max(1, opts.pageSize ?? 15));

  const conditions = [];
  if (opts.publicationStatus && opts.publicationStatus !== "ALL") {
    conditions.push(eq(exams.publicationStatus, opts.publicationStatus));
  }
  if (opts.subjectId) {
    conditions.push(eq(exams.subjectId, opts.subjectId));
  }
  if (opts.q?.trim()) {
    const escaped = opts.q
      .trim()
      .toLowerCase()
      .replace(/\\/g, "\\\\")
      .replace(/%/g, "\\%")
      .replace(/_/g, "\\_");
    const pattern = `%${escaped}%`;
    conditions.push(sql`lower(${exams.name}) like ${pattern} escape '\\'`);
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

  const statusTag = opts.statusTag?.toUpperCase();
  const tagMatches = (effectiveStatus: string, reasonCode: string) => {
    switch (statusTag) {
      case "SELESAI":
        return effectiveStatus === "CLOSED" && reasonCode === "ENDED";
      case "BELUM_MULAI":
        return effectiveStatus === "SCHEDULED";
      case "DIBUKA":
        return effectiveStatus === "OPEN";
      case "DITUTUP":
        return effectiveStatus === "CLOSED" && reasonCode !== "ENDED";
      default:
        return true;
    }
  };

  const [{ total: totalBeforeTag }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(exams)
    .where(whereClause);

  const rowsQuery = db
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
    .orderBy(desc(exams.startAt), desc(exams.id));
  const allRows = statusTag
    ? await rowsQuery
    : await rowsQuery.limit(pageSize).offset((page - 1) * pageSize);
  const filteredRows = statusTag
    ? allRows.filter(({ exam }) => {
        const evalRes = evaluateExamAccess(exam, nowUtc);
        return tagMatches(evalRes.effectiveStatus, evalRes.reasonCode);
      })
    : allRows;
  const total = statusTag ? filteredRows.length : totalBeforeTag;
  const rows = statusTag
    ? filteredRows.slice((page - 1) * pageSize, page * pageSize)
    : filteredRows;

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
      targetUrl: exam.targetUrl,
      startAt: exam.startAt.toISOString(),
      endAt: exam.endAt.toISOString(),
      timezone: exam.timezone,
      publicationStatus: exam.publicationStatus,
      accessMode: exam.accessMode,
      overrideExpiresAt: exam.overrideExpiresAt?.toISOString() ?? null,
      effectiveStatus: evalRes.effectiveStatus,
      reasonCode: evalRes.reasonCode,
      accessible: evalRes.accessible,
      classes: classesByExam.get(exam.id) ?? [],
      clickCount: clicksByExam.get(exam.id) ?? 0,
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

  const hasActiveExam = linkedExams.length > 0;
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

export async function deleteSubjectGuarded(
  db: AppDatabase,
  operatorId: number,
  subjectId: number
): Promise<{ ok: boolean; status: number; message: string }> {
  const [subject] = await db
    .select()
    .from(subjects)
    .where(eq(subjects.id, subjectId))
    .limit(1);

  if (!subject) {
    return { ok: false, status: 404, message: "Mata pelajaran tidak ditemukan." };
  }

  const linkedExams = await db
    .select({ id: exams.id })
    .from(exams)
    .where(eq(exams.subjectId, subjectId))
    .limit(1);

  if (linkedExams.length > 0) {
    return {
      ok: false,
      status: 409,
      message:
        "Mata pelajaran masih dipakai jadwal ujian. Hapus jadwalnya dulu, atau nonaktifkan mata pelajaran ini lewat Edit.",
    };
  }

  await db.delete(subjects).where(eq(subjects.id, subjectId));
  await writeAuditLog(db, {
    userId: operatorId,
    action: "SUBJECT_DELETE",
    entityType: "subject",
    entityId: subjectId,
    previousValue: { name: subject.name, code: subject.code },
  });
  broadcastPortalEvent({ type: "settings_updated" });
  return { ok: true, status: 200, message: "Mata pelajaran berhasil dihapus." };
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

  const allExams = await db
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
      subjectName: subjects.name,
    })
    .from(exams)
    .innerJoin(subjects, eq(exams.subjectId, subjects.id))
    .orderBy(asc(exams.startAt));

  const todayKey = getJakartaDateKey(nowUtc);
  let todayCount = 0;
  let openCount = 0;
  let scheduledCount = 0;
  let closedCount = 0;
  let finishedCount = 0;

  const upcomingExams: Array<{
    id: number;
    publicId: string;
    name: string;
    subjectName: string;
    startAt: string;
    endAt: string;
    effectiveStatus: string;
    reasonCode: string;
    accessMode: string;
    classes: Array<{ id: number; name: string }>;
  }> = [];
  const upcomingCandidates: typeof upcomingExams = [];

  for (const exam of allExams) {
    const evalRes = evaluateExamAccess(exam, nowUtc);
    const startKey = getJakartaDateKey(exam.startAt, exam.timezone || "Asia/Jakarta");
    if (startKey === todayKey) {
      todayCount++;
    }
    if (evalRes.effectiveStatus === "OPEN") openCount++;
    else if (evalRes.effectiveStatus === "SCHEDULED") scheduledCount++;
    else if (evalRes.effectiveStatus === "CLOSED") {
      if (evalRes.reasonCode === "ENDED") finishedCount++;
      else closedCount++;
    }

    if (
      evalRes.effectiveStatus === "OPEN" ||
      evalRes.effectiveStatus === "SCHEDULED"
    ) {
      upcomingCandidates.push({
        id: exam.id,
        publicId: exam.publicId,
        name: exam.name,
        subjectName: exam.subjectName,
        startAt: exam.startAt.toISOString(),
        endAt: exam.endAt.toISOString(),
        effectiveStatus: evalRes.effectiveStatus,
        reasonCode: evalRes.reasonCode,
        accessMode: exam.accessMode,
        classes: [],
      });
    }
  }

  // Kontrol cepat: ujian hari ini dulu, lalu yang paling dekat dengan
  // sekarang, agar ujian lama yang dibuka manual tidak mendominasi.
  upcomingCandidates.sort((a, b) => {
    const aToday =
      getJakartaDateKey(new Date(a.startAt)) === todayKey ? 0 : 1;
    const bToday =
      getJakartaDateKey(new Date(b.startAt)) === todayKey ? 0 : 1;
    if (aToday !== bToday) return aToday - bToday;
    const aOpen = a.effectiveStatus === "OPEN" ? 0 : 1;
    const bOpen = b.effectiveStatus === "OPEN" ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return (
      Math.abs(new Date(a.startAt).getTime() - nowUtc.getTime()) -
      Math.abs(new Date(b.startAt).getTime() - nowUtc.getTime())
    );
  });
  upcomingExams.push(...upcomingCandidates.slice(0, 6));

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

  return {
    serverTime: nowUtc.toISOString(),
    totalActiveClasses,
    totalActiveSubjects,
    totalExamSchedules: allExams.length,
    examsTodayCount: todayCount,
    openExamsCount: openCount,
    scheduledExamsCount: scheduledCount,
    closedExamsCount: closedCount,
    finishedExamsCount: finishedCount,
    totalAccessClicksToday,
    upcomingExams,
  };
}
