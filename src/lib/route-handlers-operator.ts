import { asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDatabase } from "@/db";
import {
  academicYears,
  accessLogs,
  allowedDomains,
  announcements,
  announcementTargets,
  auditLogs,
  classes,
  exams,
  semesters,
  subjects,
  systemSettings,
  users,
} from "@/db/schema";
import { broadcastPortalEvent, bumpPortalCacheEpoch } from "@/lib/events";
import { compareGradeLevels } from "@/lib/scheduling";
import { writeAuditLog } from "@/services/audit";
import {
  bulkUpdateExams,
  createAnnouncementRecord,
  createExamRecord,
  deleteClassGuarded,
  duplicateExamRecord,
  getOperatorDashboardMetrics,
  importClassesFromCsvText,
  importClassesFromExcelBuffer,
  listOperatorExams,
  updateExamRecord,
} from "@/services/operator";
import { jsonNoStore, requireOperatorAuth } from "./route-handlers";

export async function handleOperatorDashboard(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;
  const metrics = await getOperatorDashboardMetrics(db);
  return jsonNoStore(metrics, 200);
}

// ---------- Classes ----------

export async function handleOperatorClassesList(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const rows = await db
    .select({
      id: classes.id,
      academicYearId: classes.academicYearId,
      academicYearName: academicYears.name,
      name: classes.name,
      gradeLevel: classes.gradeLevel,
      isActive: classes.isActive,
      archivedAt: classes.archivedAt,
    })
    .from(classes)
    .innerJoin(academicYears, eq(classes.academicYearId, academicYears.id))
    .orderBy(asc(classes.gradeLevel), asc(classes.name));

  return jsonNoStore({ classes: rows }, 200);
}

const classCreateSchema = z.object({
  academicYearId: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(60),
  gradeLevel: z.string().trim().min(1).max(30),
  isActive: z.boolean().optional(),
});

export async function handleOperatorClassCreate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = classCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Data kelas tidak valid." }, 400);
  }

  let yearId = parsed.data.academicYearId;
  if (!yearId) {
    const [active] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true))
      .limit(1);
    if (!active) {
      return jsonNoStore({ error: "Belum ada tahun ajaran aktif." }, 400);
    }
    yearId = active.id;
  }

  try {
    const [created] = await db
      .insert(classes)
      .values({
        academicYearId: yearId,
        name: parsed.data.name,
        gradeLevel: parsed.data.gradeLevel,
        isActive: parsed.data.isActive ?? true,
      })
      .returning();

    await writeAuditLog(db, {
      userId: auth.session.user.id,
      action: "CLASS_CREATE",
      entityType: "class",
      entityId: created.id,
      newValue: created,
    });
    broadcastPortalEvent({ type: "settings_updated" });
    return jsonNoStore({ class: created }, 201);
  } catch {
    return jsonNoStore(
      { error: "Nama kelas sudah terdaftar pada tahun ajaran tersebut." },
      409
    );
  }
}

export async function handleOperatorClassUpdate(
  request: Request,
  classId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    name: z.string().trim().min(1).max(60).optional(),
    gradeLevel: z.string().trim().min(1).max(30).optional(),
    isActive: z.boolean().optional(),
    archive: z.boolean().optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Data pembaruan kelas tidak valid." }, 400);
  }

  const [existing] = await db
    .select()
    .from(classes)
    .where(eq(classes.id, classId))
    .limit(1);
  if (!existing) {
    return jsonNoStore({ error: "Kelas tidak ditemukan." }, 404);
  }

  const nextArchivedAt =
    parsed.data.archive === true
      ? new Date()
      : parsed.data.archive === false
        ? null
        : existing.archivedAt;

  const [updated] = await db
    .update(classes)
    .set({
      name: parsed.data.name ?? existing.name,
      gradeLevel: parsed.data.gradeLevel ?? existing.gradeLevel,
      isActive:
        parsed.data.archive === true
          ? false
          : parsed.data.isActive ?? existing.isActive,
      archivedAt: nextArchivedAt,
      updatedAt: new Date(),
    })
    .where(eq(classes.id, classId))
    .returning();

  await writeAuditLog(db, {
    userId: auth.session.user.id,
    action: "CLASS_UPDATE",
    entityType: "class",
    entityId: classId,
    previousValue: existing,
    newValue: updated,
  });
  broadcastPortalEvent({ type: "settings_updated" });
  return jsonNoStore({ class: updated }, 200);
}

export async function handleOperatorClassDelete(
  request: Request,
  classId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;
  const result = await deleteClassGuarded(db, auth.session.user.id, classId);
  return jsonNoStore({ ok: result.ok, message: result.message }, result.status);
}

export async function handleOperatorClassesImport(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonNoStore({ error: "File CSV atau Excel (.xlsx) wajib dipilih." }, 400);
    }
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".xlsx")) {
      const buf = await file.arrayBuffer();
      const res = await importClassesFromExcelBuffer(
        db,
        auth.session.user.id,
        buf
      );
      return jsonNoStore(res, 200);
    }
    const text = await file.text();
    const res = await importClassesFromCsvText(db, auth.session.user.id, text);
    return jsonNoStore(res, 200);
  }

  const body = await request.json().catch(() => null);
  const csvText = typeof body?.csvText === "string" ? body.csvText : "";
  if (!csvText.trim()) {
    return jsonNoStore({ error: "Konten CSV kosong." }, 400);
  }
  const res = await importClassesFromCsvText(
    db,
    auth.session.user.id,
    csvText,
    typeof body?.academicYearId === "number" ? body.academicYearId : undefined
  );
  return jsonNoStore(res, 200);
}

// ---------- Subjects ----------

export async function handleOperatorSubjectsList(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;
  const rows = await db.select().from(subjects).orderBy(asc(subjects.name));
  return jsonNoStore({ subjects: rows }, 200);
}

export async function handleOperatorSubjectCreate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    name: z.string().trim().min(1).max(100),
    code: z.string().trim().min(1).max(30),
    icon: z.string().trim().max(50).optional().nullable(),
    gradeLevel: z.string().trim().max(30).optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Data mata pelajaran tidak valid." }, 400);
  }

  try {
    const [created] = await db
      .insert(subjects)
      .values({
        name: parsed.data.name,
        code: parsed.data.code.toUpperCase(),
        icon: parsed.data.icon || null,
        gradeLevel: parsed.data.gradeLevel || null,
        isActive: parsed.data.isActive ?? true,
      })
      .returning();

    await writeAuditLog(db, {
      userId: auth.session.user.id,
      action: "SUBJECT_CREATE",
      entityType: "subject",
      entityId: created.id,
      newValue: created,
    });
    return jsonNoStore({ subject: created }, 201);
  } catch {
    return jsonNoStore({ error: "Kode mata pelajaran sudah digunakan." }, 409);
  }
}

export async function handleOperatorSubjectUpdate(
  request: Request,
  subjectId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    name: z.string().trim().min(1).max(100).optional(),
    code: z.string().trim().min(1).max(30).optional(),
    icon: z.string().trim().max(50).optional().nullable(),
    gradeLevel: z.string().trim().max(30).optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Data pembaruan mata pelajaran tidak valid." }, 400);
  }

  const [existing] = await db
    .select()
    .from(subjects)
    .where(eq(subjects.id, subjectId))
    .limit(1);
  if (!existing) {
    return jsonNoStore({ error: "Mata pelajaran tidak ditemukan." }, 404);
  }

  const [updated] = await db
    .update(subjects)
    .set({
      name: parsed.data.name ?? existing.name,
      code: parsed.data.code ? parsed.data.code.toUpperCase() : existing.code,
      icon: parsed.data.icon !== undefined ? parsed.data.icon : existing.icon,
      gradeLevel:
        parsed.data.gradeLevel !== undefined
          ? parsed.data.gradeLevel
          : existing.gradeLevel,
      isActive: parsed.data.isActive ?? existing.isActive,
      updatedAt: new Date(),
    })
    .where(eq(subjects.id, subjectId))
    .returning();

  await writeAuditLog(db, {
    userId: auth.session.user.id,
    action: "SUBJECT_UPDATE",
    entityType: "subject",
    entityId: subjectId,
    previousValue: existing,
    newValue: updated,
  });
  broadcastPortalEvent({ type: "exam_updated" });
  return jsonNoStore({ subject: updated }, 200);
}

// ---------- Exams ----------

export async function handleOperatorExamsList(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") || "1");
  const pageSize = Number(url.searchParams.get("pageSize") || "15");
  const q = url.searchParams.get("q") || undefined;
  const publicationStatus =
    url.searchParams.get("publicationStatus") || undefined;
  const classIdParam = url.searchParams.get("classId");
  const subjectIdParam = url.searchParams.get("subjectId");
  const includeArchived = url.searchParams.get("includeArchived") === "true";

  const res = await listOperatorExams(db, {
    page: Number.isFinite(page) ? page : 1,
    pageSize: Number.isFinite(pageSize) ? pageSize : 15,
    q,
    publicationStatus,
    classId: classIdParam ? Number(classIdParam) : undefined,
    subjectId: subjectIdParam ? Number(subjectIdParam) : undefined,
    includeArchived,
  });

  return jsonNoStore(res, 200);
}

const examCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  subjectId: z.number().int().positive(),
  semesterId: z.number().int().positive(),
  description: z.string().max(1000).optional().nullable(),
  platformName: z.string().max(80).optional().nullable(),
  targetUrl: z.string().trim().min(1),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  timezone: z.string().default("Asia/Jakarta"),
  publicationStatus: z
    .enum(["DRAFT", "PUBLISHED", "CANCELLED", "ARCHIVED"])
    .optional(),
  accessMode: z.enum(["AUTO", "FORCE_OPEN", "FORCE_CLOSE"]).optional(),
  overrideExpiresAt: z.string().datetime().optional().nullable(),
  isPostponed: z.boolean().optional(),
  classIds: z.array(z.number().int().positive()).min(1),
});

export async function handleOperatorExamCreate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = examCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: "Data ujian tidak lengkap atau format waktu tidak valid." },
      400
    );
  }

  try {
    const created = await createExamRecord(db, auth.session.user.id, {
      ...parsed.data,
      startAt: new Date(parsed.data.startAt),
      endAt: new Date(parsed.data.endAt),
      overrideExpiresAt: parsed.data.overrideExpiresAt
        ? new Date(parsed.data.overrideExpiresAt)
        : null,
    });
    return jsonNoStore({ exam: created }, 201);
  } catch (err) {
    return jsonNoStore(
      { error: err instanceof Error ? err.message : "Gagal membuat ujian." },
      400
    );
  }
}

export async function handleOperatorExamUpdate(
  request: Request,
  examId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = examCreateSchema.partial().extend({
    reason: z.string().max(300).optional().nullable(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Payload pembaruan ujian tidak valid." }, 400);
  }

  try {
    const updated = await updateExamRecord(db, auth.session.user.id, examId, {
      ...parsed.data,
      startAt: parsed.data.startAt ? new Date(parsed.data.startAt) : undefined,
      endAt: parsed.data.endAt ? new Date(parsed.data.endAt) : undefined,
      overrideExpiresAt:
        parsed.data.overrideExpiresAt !== undefined
          ? parsed.data.overrideExpiresAt
            ? new Date(parsed.data.overrideExpiresAt)
            : null
          : undefined,
    });
    return jsonNoStore({ exam: updated }, 200);
  } catch (err) {
    return jsonNoStore(
      { error: err instanceof Error ? err.message : "Gagal memperbarui ujian." },
      400
    );
  }
}

export async function handleOperatorExamDuplicate(
  request: Request,
  examId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;
  try {
    const copy = await duplicateExamRecord(db, auth.session.user.id, examId);
    return jsonNoStore({ exam: copy }, 201);
  } catch (err) {
    return jsonNoStore(
      { error: err instanceof Error ? err.message : "Gagal menduplikasi ujian." },
      400
    );
  }
}

export async function handleOperatorExamsBulk(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    examIds: z.array(z.number().int().positive()).min(1),
    action: z.enum(["FORCE_OPEN", "FORCE_CLOSE", "AUTO", "PUBLISH", "ARCHIVE"]),
    reason: z.string().max(300).optional().nullable(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Payload aksi massal tidak valid." }, 400);
  }
  const result = await bulkUpdateExams(db, auth.session.user.id, parsed.data);
  return jsonNoStore(result, 200);
}

// ---------- Announcements ----------

export async function handleOperatorAnnouncementsList(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const rows = await db
    .select()
    .from(announcements)
    .orderBy(desc(announcements.createdAt));

  const targets = await db.select().from(announcementTargets);
  const byAnn = new Map<
    number,
    { gradeLevels: string[]; classIds: number[] }
  >();
  for (const t of targets) {
    const cur = byAnn.get(t.announcementId) ?? { gradeLevels: [], classIds: [] };
    if (t.gradeLevel) cur.gradeLevels.push(t.gradeLevel);
    if (t.classId) cur.classIds.push(t.classId);
    byAnn.set(t.announcementId, cur);
  }

  return jsonNoStore({
    announcements: rows.map((r) => ({
      ...r,
      publishAt: r.publishAt.toISOString(),
      expireAt: r.expireAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      targetGradeLevels: byAnn.get(r.id)?.gradeLevels ?? [],
      targetClassIds: byAnn.get(r.id)?.classIds ?? [],
    })),
  });
}

export async function handleOperatorAnnouncementCreate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    title: z.string().trim().min(1).max(160),
    content: z.string().trim().min(1).max(1500),
    priority: z.enum(["INFO", "WARNING", "EMERGENCY"]),
    audienceType: z.enum(["ALL", "GRADE", "CLASS"]),
    publishAt: z.string().datetime().optional(),
    expireAt: z.string().datetime().optional().nullable(),
    isActive: z.boolean().optional(),
    targetGradeLevels: z.array(z.string()).optional(),
    targetClassIds: z.array(z.number().int().positive()).optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Data pengumuman tidak valid." }, 400);
  }

  const created = await createAnnouncementRecord(db, auth.session.user.id, {
    ...parsed.data,
    publishAt: parsed.data.publishAt ? new Date(parsed.data.publishAt) : undefined,
    expireAt: parsed.data.expireAt ? new Date(parsed.data.expireAt) : null,
  });
  return jsonNoStore({ announcement: created }, 201);
}

export async function handleOperatorAnnouncementUpdate(
  request: Request,
  announcementId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const [existing] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, announcementId))
    .limit(1);
  if (!existing) {
    return jsonNoStore({ error: "Pengumuman tidak ditemukan." }, 404);
  }

  const [updated] = await db
    .update(announcements)
    .set({
      title: typeof body?.title === "string" ? body.title.trim() : existing.title,
      content:
        typeof body?.content === "string" ? body.content.trim() : existing.content,
      priority:
        body?.priority === "INFO" ||
        body?.priority === "WARNING" ||
        body?.priority === "EMERGENCY"
          ? body.priority
          : existing.priority,
      isActive:
        typeof body?.isActive === "boolean" ? body.isActive : existing.isActive,
      updatedAt: new Date(),
    })
    .where(eq(announcements.id, announcementId))
    .returning();

  await writeAuditLog(db, {
    userId: auth.session.user.id,
    action: "ANNOUNCEMENT_UPDATE",
    entityType: "announcement",
    entityId: announcementId,
    previousValue: { isActive: existing.isActive, priority: existing.priority },
    newValue: { isActive: updated.isActive, priority: updated.priority },
  });
  broadcastPortalEvent({ type: "announcement_updated" });
  return jsonNoStore({ announcement: updated }, 200);
}

export async function handleOperatorAnnouncementDelete(
  request: Request,
  announcementId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  await db.delete(announcements).where(eq(announcements.id, announcementId));
  await writeAuditLog(db, {
    userId: auth.session.user.id,
    action: "ANNOUNCEMENT_DELETE",
    entityType: "announcement",
    entityId: announcementId,
  });
  broadcastPortalEvent({ type: "announcement_updated" });
  return jsonNoStore({ ok: true }, 200);
}

// ---------- Analytics & Audit Logs ----------

export async function handleOperatorAnalytics(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const byExam = await db
    .select({
      examId: exams.id,
      examName: exams.name,
      subjectName: subjects.name,
      grantedClicks: sql<number>`count(*) filter (where ${accessLogs.result} = 'GRANTED')::int`,
      deniedClicks: sql<number>`count(*) filter (where ${accessLogs.result} = 'DENIED')::int`,
      lastAccessedAt: sql<string | null>`max(${accessLogs.accessedAt})`,
    })
    .from(exams)
    .innerJoin(subjects, eq(exams.subjectId, subjects.id))
    .leftJoin(accessLogs, eq(exams.id, accessLogs.examId))
    .groupBy(exams.id, exams.name, subjects.name)
    .orderBy(desc(sql`count(*)`))
    .limit(30);

  const byClass = await db
    .select({
      classId: classes.id,
      className: classes.name,
      gradeLevel: classes.gradeLevel,
      grantedClicks: sql<number>`count(*) filter (where ${accessLogs.result} = 'GRANTED')::int`,
    })
    .from(classes)
    .leftJoin(accessLogs, eq(classes.id, accessLogs.selectedClassId))
    .groupBy(classes.id, classes.name, classes.gradeLevel)
    .orderBy(asc(classes.name));

  byClass.sort((a, b) => {
    const g = compareGradeLevels(a.gradeLevel, b.gradeLevel);
    return g !== 0 ? g : a.className.localeCompare(b.className, "id");
  });

  return jsonNoStore({
    disclaimer:
      "Data ini menunjukkan jumlah klik untuk membuka link ujian, bukan jumlah siswa yang mengikuti atau menyelesaikan ujian.",
    byExam,
    byClass,
  });
}

export async function handleOperatorAuditLogs(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || "1"));
  const pageSize = Math.min(
    50,
    Math.max(1, Number(url.searchParams.get("pageSize") || "20"))
  );
  const entityType = url.searchParams.get("entityType");

  const whereClause =
    entityType && entityType !== "ALL"
      ? eq(auditLogs.entityType, entityType)
      : undefined;

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(whereClause);

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      previousValue: auditLogs.previousValue,
      newValue: auditLogs.newValue,
      reason: auditLogs.reason,
      createdAt: auditLogs.createdAt,
      operatorName: users.fullName,
      operatorUsername: users.username,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.userId, users.id))
    .where(whereClause)
    .orderBy(desc(auditLogs.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return jsonNoStore({
    items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    total,
    page,
    pageSize,
  });
}

// ---------- Settings, Academic Years, Semesters, Allowed Domains ----------

export async function handleOperatorSettingsGet(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const [settings] = await db.select().from(systemSettings).limit(1);
  const years = await db
    .select()
    .from(academicYears)
    .orderBy(desc(academicYears.name));
  const semRows = await db.select().from(semesters).orderBy(asc(semesters.id));
  const domains = await db
    .select()
    .from(allowedDomains)
    .orderBy(asc(allowedDomains.domain));

  return jsonNoStore({
    settings,
    academicYears: years,
    semesters: semRows,
    allowedDomains: domains,
  });
}

export async function handleOperatorSettingsUpdate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    schoolName: z.string().trim().min(1).max(120).optional(),
    schoolLogoUrl: z.string().trim().min(1).max(255).optional(),
    defaultTimezone: z.string().trim().min(1).max(60).optional(),
    defaultOverrideExpiryMinutes: z.number().int().min(5).max(1440).optional(),
    studentAuthEnabled: z.boolean().optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Data pengaturan tidak valid." }, 400);
  }

  const [existing] = await db.select().from(systemSettings).limit(1);
  if (!existing) {
    return jsonNoStore({ error: "Pengaturan sistem belum diinisialisasi." }, 404);
  }

  const [updated] = await db
    .update(systemSettings)
    .set({
      ...parsed.data,
      updatedAt: new Date(),
    })
    .where(eq(systemSettings.id, existing.id))
    .returning();

  await writeAuditLog(db, {
    userId: auth.session.user.id,
    action: "SETTINGS_UPDATE",
    entityType: "settings",
    entityId: existing.id,
    previousValue: existing,
    newValue: updated,
  });
  broadcastPortalEvent({ type: "settings_updated" });
  return jsonNoStore({ settings: updated }, 200);
}

export async function handleOperatorAcademicYearCreate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    name: z.string().trim().min(4).max(30),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    activate: z.boolean().optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ error: "Format tahun ajaran tidak valid." }, 400);
  }

  const created = await db.transaction(async (tx) => {
    if (parsed.data.activate) {
      await tx.update(academicYears).set({ isActive: false });
      await tx.update(semesters).set({ isActive: false });
    }
    const [year] = await tx
      .insert(academicYears)
      .values({
        name: parsed.data.name,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        isActive: Boolean(parsed.data.activate),
      })
      .returning();

    await tx.insert(semesters).values([
      {
        academicYearId: year.id,
        name: "Ganjil",
        isActive: Boolean(parsed.data.activate),
      },
      { academicYearId: year.id, name: "Genap", isActive: false },
    ]);

    await writeAuditLog(tx, {
      userId: auth.session.user.id,
      action: "ACADEMIC_YEAR_CREATE",
      entityType: "academic_year",
      entityId: year.id,
      newValue: year,
    });
    return year;
  });

  broadcastPortalEvent({ type: "settings_updated" });
  return jsonNoStore({ academicYear: created }, 201);
}

export async function handleOperatorSemesterActivate(
  request: Request,
  semesterId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const [target] = await db
    .select()
    .from(semesters)
    .where(eq(semesters.id, semesterId))
    .limit(1);
  if (!target) {
    return jsonNoStore({ error: "Semester tidak ditemukan." }, 404);
  }

  await db.transaction(async (tx) => {
    await tx.update(semesters).set({ isActive: false });
    await tx.update(academicYears).set({ isActive: false });
    await tx
      .update(semesters)
      .set({ isActive: true })
      .where(eq(semesters.id, semesterId));
    await tx
      .update(academicYears)
      .set({ isActive: true })
      .where(eq(academicYears.id, target.academicYearId));
    await writeAuditLog(tx, {
      userId: auth.session.user.id,
      action: "SEMESTER_ACTIVATE",
      entityType: "semester",
      entityId: semesterId,
      newValue: { semesterId, academicYearId: target.academicYearId },
    });
  });

  broadcastPortalEvent({ type: "settings_updated" });
  return jsonNoStore({ ok: true }, 200);
}

export async function handleOperatorDomainCreate(
  request: Request,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  const schema = z.object({
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
    label: z.string().trim().max(80).optional(),
  });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: "Format domain allowlist tidak valid (contoh: docs.google.com)." },
      400
    );
  }

  try {
    const [created] = await db
      .insert(allowedDomains)
      .values({
        domain: parsed.data.domain,
        label: parsed.data.label || null,
        isActive: true,
      })
      .returning();

    await writeAuditLog(db, {
      userId: auth.session.user.id,
      action: "DOMAIN_ALLOWLIST_ADD",
      entityType: "allowed_domain",
      entityId: created.id,
      newValue: created,
    });
    bumpPortalCacheEpoch();
    return jsonNoStore({ domain: created }, 201);
  } catch {
    return jsonNoStore({ error: "Domain sudah ada di allowlist." }, 409);
  }
}

export async function handleOperatorDomainDelete(
  request: Request,
  domainId: number,
  db: AppDatabase
) {
  const auth = await requireOperatorAuth(request, db);
  if (!auth.ok) return auth.response;

  await db.delete(allowedDomains).where(eq(allowedDomains.id, domainId));
  await writeAuditLog(db, {
    userId: auth.session.user.id,
    action: "DOMAIN_ALLOWLIST_DELETE",
    entityType: "allowed_domain",
    entityId: domainId,
  });
  bumpPortalCacheEpoch();
  return jsonNoStore({ ok: true }, 200);
}
