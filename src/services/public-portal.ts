import { and, asc, desc, eq, inArray, isNull, lte, or, gt, sql } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import {
  academicYears,
  accessLogs,
  allowedDomains,
  announcements,
  announcementTargets,
  classes,
  examClasses,
  exams,
  semesters,
  subjects,
  systemSettings,
} from "@/db/schema";
import {
  compareGradeLevels,
  describeAccessDenial,
  evaluateExamAccess,
  getJakartaDateKey,
  sortExamsForStudent,
  type AccessReasonCode,
  type EffectiveExamStatus,
} from "@/lib/scheduling";
import { validateTargetUrl } from "@/lib/link-security";
import { createCoalescedCache, type CoalescedCache } from "@/lib/cache";
import { getPortalCacheEpoch } from "@/lib/events";

export interface PublicExamItem {
  publicId: string;
  name: string;
  subjectName: string;
  subjectCode: string;
  subjectIcon: string | null;
  description: string | null;
  platformName: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  accessMode: string;
  overrideExpiresAt: string | null;
  effectiveStatus: EffectiveExamStatus;
  accessible: boolean;
  reasonCode: AccessReasonCode;
}

export interface PublicAnnouncementItem {
  id: number;
  title: string;
  content: string;
  priority: "INFO" | "WARNING" | "EMERGENCY";
  audienceType: string;
  publishAt: string;
  expireAt: string | null;
}

const PRIORITY_RANK: Record<string, number> = {
  EMERGENCY: 0,
  WARNING: 1,
  INFO: 2,
};

interface CachedScheduleData {
  classRow: { id: number; name: string; gradeLevel: string } | null;
  rawExams: Array<{
    id: number;
    publicId: string;
    name: string;
    description: string | null;
    platformName: string | null;
    startAt: Date;
    endAt: Date;
    timezone: string;
    publicationStatus: string;
    accessMode: string;
    overrideExpiresAt: Date | null;
    isPostponed: boolean;
    archivedAt: Date | null;
    subjectName: string;
    subjectCode: string;
    subjectIcon: string | null;
  }>;
  matchedAnns: PublicAnnouncementItem[];
}

interface LiveExamLookup {
  exam: typeof exams.$inferSelect;
  classIds: number[];
}

interface PortalCacheBundle {
  epoch: number;
  bootstrap: CoalescedCache<
    string,
    Omit<Awaited<ReturnType<typeof loadBootstrapFromDb>>, "serverTime">
  >;
  classSchedule: CoalescedCache<number, CachedScheduleData>;
  allowlist: CoalescedCache<string, string[]>;
  examRedirectMeta: CoalescedCache<string, LiveExamLookup | null>;
  preparedExamByPublicId: ReturnType<typeof buildPreparedExamQuery>;
  preparedClassesByExamId: ReturnType<typeof buildPreparedExamClassesQuery>;
  pendingAccessLogs: Array<typeof accessLogs.$inferInsert>;
  flushTimer: ReturnType<typeof setTimeout> | null;
}

function buildPreparedExamQuery(db: AppDatabase) {
  return db
    .select()
    .from(exams)
    .where(eq(exams.publicId, sql.placeholder("publicId")))
    .limit(1)
    .prepare("portal_exam_by_public_id");
}

function buildPreparedExamClassesQuery(db: AppDatabase) {
  return db
    .select({ classId: examClasses.classId })
    .from(examClasses)
    .where(eq(examClasses.examId, sql.placeholder("examId")))
    .prepare("portal_exam_classes_by_id");
}

const dbCaches = new WeakMap<object, PortalCacheBundle>();

function getCacheBundle(db: AppDatabase): PortalCacheBundle {
  let bundle = dbCaches.get(db);
  const currentEpoch = getPortalCacheEpoch();

  if (!bundle) {
    bundle = {
      epoch: currentEpoch,
      bootstrap: createCoalescedCache(15_000),
      classSchedule: createCoalescedCache(5_000),
      allowlist: createCoalescedCache(30_000),
      examRedirectMeta: createCoalescedCache(1_500),
      preparedExamByPublicId: buildPreparedExamQuery(db),
      preparedClassesByExamId: buildPreparedExamClassesQuery(db),
      pendingAccessLogs: [],
      flushTimer: null,
    };
    dbCaches.set(db, bundle);
  } else if (bundle.epoch !== currentEpoch) {
    bundle.epoch = currentEpoch;
    bundle.bootstrap.invalidateAll();
    bundle.classSchedule.invalidateAll();
    bundle.allowlist.invalidateAll();
    bundle.examRedirectMeta.invalidateAll();
  }

  return bundle;
}

async function flushAccessLogBatch(db: AppDatabase, bundle: PortalCacheBundle) {
  if (bundle.flushTimer) {
    clearTimeout(bundle.flushTimer);
    bundle.flushTimer = null;
  }
  if (bundle.pendingAccessLogs.length === 0) return;
  const batch = bundle.pendingAccessLogs.splice(0, bundle.pendingAccessLogs.length);
  try {
    await db.insert(accessLogs).values(batch);
  } catch {
    // Non-fatal logging failure must never disrupt exam redirects
  }
}

async function recordAccessLog(
  db: AppDatabase,
  entry: typeof accessLogs.$inferInsert
) {
  if (process.env.NODE_ENV === "test") {
    await db.insert(accessLogs).values(entry);
    return;
  }

  const bundle = getCacheBundle(db);
  bundle.pendingAccessLogs.push(entry);

  if (bundle.pendingAccessLogs.length >= 100) {
    void flushAccessLogBatch(db, bundle);
    return;
  }

  if (!bundle.flushTimer) {
    bundle.flushTimer = setTimeout(() => {
      void flushAccessLogBatch(db, bundle);
    }, 200);
  }
}

async function loadBootstrapFromDb(db: AppDatabase, nowUtc: Date) {
  const [settingsRow] = await db.select().from(systemSettings).limit(1);
  const [activeYear] = await db
    .select()
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);
  const [activeSemester] = await db
    .select()
    .from(semesters)
    .where(eq(semesters.isActive, true))
    .limit(1);

  const classRows = await db
    .select({
      id: classes.id,
      name: classes.name,
      gradeLevel: classes.gradeLevel,
    })
    .from(classes)
    .where(and(eq(classes.isActive, true), isNull(classes.archivedAt)))
    .orderBy(asc(classes.gradeLevel), asc(classes.name));

  classRows.sort((a, b) => {
    const g = compareGradeLevels(a.gradeLevel, b.gradeLevel);
    return g !== 0 ? g : a.name.localeCompare(b.name, "id");
  });

  const globalAnnouncements = await db
    .select({
      id: announcements.id,
      title: announcements.title,
      content: announcements.content,
      priority: announcements.priority,
      audienceType: announcements.audienceType,
      publishAt: announcements.publishAt,
      expireAt: announcements.expireAt,
    })
    .from(announcements)
    .where(
      and(
        eq(announcements.isActive, true),
        eq(announcements.audienceType, "ALL"),
        lte(announcements.publishAt, nowUtc),
        or(isNull(announcements.expireAt), gt(announcements.expireAt, nowUtc))
      )
    )
    .orderBy(desc(announcements.publishAt));

  globalAnnouncements.sort(
    (a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)
  );

  return {
    serverTime: nowUtc.toISOString(),
    school: {
      name: settingsRow?.schoolName ?? "Portal Ujian Sekolah",
      logoUrl: settingsRow?.schoolLogoUrl ?? "/school-crest.svg",
      defaultTimezone: settingsRow?.defaultTimezone ?? "Asia/Jakarta",
      studentAuthEnabled: settingsRow?.studentAuthEnabled ?? false,
    },
    activeAcademicYear: activeYear
      ? { id: activeYear.id, name: activeYear.name }
      : null,
    activeSemester: activeSemester
      ? { id: activeSemester.id, name: activeSemester.name }
      : null,
    classes: classRows,
    globalAnnouncements: globalAnnouncements.map((a) => ({
      id: a.id,
      title: a.title,
      content: a.content,
      priority: a.priority as "INFO" | "WARNING" | "EMERGENCY",
      audienceType: a.audienceType,
      publishAt: a.publishAt.toISOString(),
      expireAt: a.expireAt ? a.expireAt.toISOString() : null,
    })),
  };
}

export async function getBootstrapData(
  db: AppDatabase,
  nowUtc: Date = new Date()
) {
  const bundle = getCacheBundle(db);
  const cached = await bundle.bootstrap.getOrLoad("bootstrap", async () => {
    const full = await loadBootstrapFromDb(db, nowUtc);
    const { serverTime: _omit, ...rest } = full;
    void _omit;
    return rest;
  });

  return {
    ...cached,
    serverTime: nowUtc.toISOString(),
  };
}

async function loadClassScheduleRaw(
  db: AppDatabase,
  classId: number,
  nowUtc: Date
): Promise<CachedScheduleData> {
  const [classRow] = await db
    .select({
      id: classes.id,
      name: classes.name,
      gradeLevel: classes.gradeLevel,
    })
    .from(classes)
    .where(
      and(
        eq(classes.id, classId),
        eq(classes.isActive, true),
        isNull(classes.archivedAt)
      )
    )
    .limit(1);

  if (!classRow) {
    return { classRow: null, rawExams: [], matchedAnns: [] };
  }

  // Strictly omit targetUrl from public listing query
  const rawExams = await db
    .select({
      id: exams.id,
      publicId: exams.publicId,
      name: exams.name,
      description: exams.description,
      platformName: exams.platformName,
      startAt: exams.startAt,
      endAt: exams.endAt,
      timezone: exams.timezone,
      publicationStatus: exams.publicationStatus,
      accessMode: exams.accessMode,
      overrideExpiresAt: exams.overrideExpiresAt,
      isPostponed: exams.isPostponed,
      archivedAt: exams.archivedAt,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      subjectIcon: subjects.icon,
    })
    .from(examClasses)
    .innerJoin(exams, eq(examClasses.examId, exams.id))
    .innerJoin(subjects, eq(exams.subjectId, subjects.id))
    .where(
      and(
        eq(examClasses.classId, classId),
        inArray(exams.publicationStatus, ["PUBLISHED", "CANCELLED"]),
        isNull(exams.archivedAt)
      )
    );

  const activeAnns = await db
    .select()
    .from(announcements)
    .where(
      and(
        eq(announcements.isActive, true),
        lte(announcements.publishAt, nowUtc),
        or(isNull(announcements.expireAt), gt(announcements.expireAt, nowUtc))
      )
    )
    .orderBy(desc(announcements.publishAt));

  const annIds = activeAnns.map((a) => a.id);
  const targetRows =
    annIds.length > 0
      ? await db
          .select()
          .from(announcementTargets)
          .where(inArray(announcementTargets.announcementId, annIds))
      : [];

  const targetsByAnn = new Map<
    number,
    Array<{ gradeLevel: string | null; classId: number | null }>
  >();
  for (const t of targetRows) {
    const arr = targetsByAnn.get(t.announcementId) ?? [];
    arr.push({ gradeLevel: t.gradeLevel, classId: t.classId });
    targetsByAnn.set(t.announcementId, arr);
  }

  const matchedAnns = activeAnns
    .filter((a) => {
      if (a.audienceType === "ALL") return true;
      const targets = targetsByAnn.get(a.id) ?? [];
      if (a.audienceType === "GRADE") {
        return targets.some((t) => t.gradeLevel === classRow.gradeLevel);
      }
      if (a.audienceType === "CLASS") {
        return targets.some((t) => t.classId === classRow.id);
      }
      return false;
    })
    .sort((a, b) => {
      const pDiff =
        (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
      if (pDiff !== 0) return pDiff;
      return b.publishAt.getTime() - a.publishAt.getTime();
    })
    .map((a) => ({
      id: a.id,
      title: a.title,
      content: a.content,
      priority: a.priority as "INFO" | "WARNING" | "EMERGENCY",
      audienceType: a.audienceType,
      publishAt: a.publishAt.toISOString(),
      expireAt: a.expireAt ? a.expireAt.toISOString() : null,
    }));

  return { classRow, rawExams, matchedAnns };
}

export async function getPublicExamsAndAnnouncements(
  db: AppDatabase,
  opts: {
    classId: number;
    filter?: "today" | "tomorrow" | "all";
    nowUtc?: Date;
  }
): Promise<{
  serverTime: string;
  selectedClass: { id: number; name: string; gradeLevel: string } | null;
  exams: PublicExamItem[];
  announcements: PublicAnnouncementItem[];
}> {
  const nowUtc = opts.nowUtc ?? new Date();
  const filter = opts.filter ?? "today";

  const bundle = getCacheBundle(db);
  const { classRow, rawExams, matchedAnns } =
    await bundle.classSchedule.getOrLoad(opts.classId, () =>
      loadClassScheduleRaw(db, opts.classId, nowUtc)
    );

  if (!classRow) {
    return {
      serverTime: nowUtc.toISOString(),
      selectedClass: null,
      exams: [],
      announcements: [],
    };
  }

  const todayKey = getJakartaDateKey(nowUtc);
  const tomorrowKey = getJakartaDateKey(
    new Date(nowUtc.getTime() + 24 * 60 * 60 * 1000)
  );

  // Always compute effective status live against current server UTC time
  const evaluated = rawExams
    .map((row) => {
      const evalRes = evaluateExamAccess(row, nowUtc);
      return {
        raw: row,
        evalRes,
        startDateKey: getJakartaDateKey(row.startAt, row.timezone || "Asia/Jakarta"),
        endDateKey: getJakartaDateKey(row.endAt, row.timezone || "Asia/Jakarta"),
      };
    })
    .filter((item) => {
      if (filter === "all") return true;
      if (filter === "today") {
        return (
          item.evalRes.effectiveStatus === "OPEN" ||
          item.startDateKey === todayKey ||
          item.endDateKey === todayKey
        );
      }
      if (filter === "tomorrow") {
        return item.startDateKey === tomorrowKey;
      }
      return true;
    });

  const sorted = sortExamsForStudent(
    evaluated.map((e) => ({
      ...e,
      effectiveStatus: e.evalRes.effectiveStatus,
      startAt: e.raw.startAt,
    }))
  );

  const publicExams: PublicExamItem[] = sorted.map(({ raw, evalRes }) => ({
    publicId: raw.publicId,
    name: raw.name,
    subjectName: raw.subjectName,
    subjectCode: raw.subjectCode,
    subjectIcon: raw.subjectIcon,
    description: raw.description,
    platformName: raw.platformName,
    startAt: raw.startAt.toISOString(),
    endAt: raw.endAt.toISOString(),
    timezone: raw.timezone,
    accessMode: raw.accessMode,
    overrideExpiresAt: raw.overrideExpiresAt
      ? raw.overrideExpiresAt.toISOString()
      : null,
    effectiveStatus: evalRes.effectiveStatus,
    accessible: evalRes.accessible,
    reasonCode: evalRes.reasonCode,
  }));

  return {
    serverTime: nowUtc.toISOString(),
    selectedClass: classRow,
    exams: publicExams,
    announcements: matchedAnns,
  };
}

export async function getPublicExamDetail(
  db: AppDatabase,
  opts: { publicId: string; classId?: number | null; nowUtc?: Date }
): Promise<{
  exam: (PublicExamItem & { classes: Array<{ id: number; name: string }> }) | null;
  serverTime: string;
}> {
  const nowUtc = opts.nowUtc ?? new Date();
  const rows = await db
    .select({
      id: exams.id,
      publicId: exams.publicId,
      name: exams.name,
      description: exams.description,
      platformName: exams.platformName,
      startAt: exams.startAt,
      endAt: exams.endAt,
      timezone: exams.timezone,
      publicationStatus: exams.publicationStatus,
      accessMode: exams.accessMode,
      overrideExpiresAt: exams.overrideExpiresAt,
      isPostponed: exams.isPostponed,
      archivedAt: exams.archivedAt,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      subjectIcon: subjects.icon,
    })
    .from(exams)
    .innerJoin(subjects, eq(exams.subjectId, subjects.id))
    .where(eq(exams.publicId, opts.publicId))
    .limit(1);

  const row = rows[0];
  if (!row || row.publicationStatus === "DRAFT" || row.archivedAt !== null) {
    return { exam: null, serverTime: nowUtc.toISOString() };
  }

  const assignedClasses = await db
    .select({ id: classes.id, name: classes.name })
    .from(examClasses)
    .innerJoin(classes, eq(examClasses.classId, classes.id))
    .where(eq(examClasses.examId, row.id));

  if (
    opts.classId &&
    !assignedClasses.some((c) => c.id === opts.classId)
  ) {
    return { exam: null, serverTime: nowUtc.toISOString() };
  }

  const evalRes = evaluateExamAccess(row, nowUtc);
  return {
    serverTime: nowUtc.toISOString(),
    exam: {
      publicId: row.publicId,
      name: row.name,
      subjectName: row.subjectName,
      subjectCode: row.subjectCode,
      subjectIcon: row.subjectIcon,
      description: row.description,
      platformName: row.platformName,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      timezone: row.timezone,
      accessMode: row.accessMode,
      overrideExpiresAt: row.overrideExpiresAt
        ? row.overrideExpiresAt.toISOString()
        : null,
      effectiveStatus: evalRes.effectiveStatus,
      accessible: evalRes.accessible,
      reasonCode: evalRes.reasonCode,
      classes: assignedClasses,
    },
  };
}

export type RedirectAuthorizationResult =
  | {
      allowed: true;
      targetUrl: string;
      examName: string;
    }
  | {
      allowed: false;
      statusCode: 403 | 404;
      reasonCode: string;
      title: string;
      message: string;
      examName?: string;
      startAt?: Date;
      endAt?: Date;
      timezone?: string;
    };

export async function authorizeAndLogExamAccess(
  db: AppDatabase,
  opts: {
    publicId: string;
    classId?: number | null;
    anonymousSessionId?: string | null;
    nowUtc?: Date;
  }
): Promise<RedirectAuthorizationResult> {
  const nowUtc = opts.nowUtc ?? new Date();
  const validClassId =
    opts.classId && Number.isInteger(opts.classId) && opts.classId > 0
      ? opts.classId
      : null;

  const bundle = getCacheBundle(db);

  const fetchExamMeta = async (): Promise<LiveExamLookup | null> => {
    const examRows = await bundle.preparedExamByPublicId.execute({
      publicId: opts.publicId,
    });
    const examRow = examRows[0];
    if (!examRow) return null;
    const clsRows = await bundle.preparedClassesByExamId.execute({
      examId: examRow.id,
    });
    return {
      exam: examRow,
      classIds: clsRows.map((c) => c.classId),
    };
  };

  // In test mode hit DB directly every call; in runtime coalesce/refresh exam config (invalidated immediately on any mutation via epoch)
  // while ALWAYS evaluating evaluateExamAccess(exam, nowUtc) and validateTargetUrl live on every request.
  const found =
    process.env.NODE_ENV === "test"
      ? await fetchExamMeta()
      : await bundle.examRedirectMeta.getOrLoad(opts.publicId, fetchExamMeta);
  if (!found) {
    return {
      allowed: false,
      statusCode: 404,
      reasonCode: "NOT_FOUND",
      title: "Jadwal Ujian Tidak Ditemukan",
      message: "Tautan ujian tidak valid atau sudah tidak tersedia.",
    };
  }

  const { exam, classIds } = found;
  const matchedClassId =
    validClassId && classIds.includes(validClassId) ? validClassId : null;

  if (validClassId && matchedClassId !== validClassId) {
    await recordAccessLog(db, {
      examId: exam.id,
      selectedClassId: null,
      eventType: "REDIRECT_ATTEMPT",
      result: "DENIED",
      reason: "CLASS_MISMATCH",
      anonymousSessionId: opts.anonymousSessionId ?? null,
      accessedAt: nowUtc,
    });
    return {
      allowed: false,
      statusCode: 403,
      reasonCode: "CLASS_MISMATCH",
      title: "Kelas Tidak Terdaftar pada Ujian Ini",
      message: "Silakan kembali ke portal dan pastikan kelas yang dipilih sesuai.",
      examName: exam.name,
      startAt: exam.startAt,
      endAt: exam.endAt,
      timezone: exam.timezone,
    };
  }

  const resolvedClassId = validClassId ? matchedClassId : null;
  const evalRes = evaluateExamAccess(exam, nowUtc);
  if (!evalRes.accessible) {
    const info = describeAccessDenial(evalRes.reasonCode);
    await recordAccessLog(db, {
      examId: exam.id,
      selectedClassId: resolvedClassId,
      eventType: "REDIRECT_ATTEMPT",
      result: "DENIED",
      reason: evalRes.reasonCode,
      anonymousSessionId: opts.anonymousSessionId ?? null,
      accessedAt: nowUtc,
    });
    return {
      allowed: false,
      statusCode: 403,
      reasonCode: evalRes.reasonCode,
      title: info.title,
      message: info.message,
      examName: exam.name,
      startAt: exam.startAt,
      endAt: exam.endAt,
      timezone: exam.timezone,
    };
  }

  const allowlist = await bundle.allowlist.getOrLoad("domains", async () => {
    const domains = await db
      .select({ domain: allowedDomains.domain })
      .from(allowedDomains)
      .where(eq(allowedDomains.isActive, true));
    return domains.map((d) => d.domain);
  });

  const urlCheck = validateTargetUrl(exam.targetUrl, allowlist);
  if (!urlCheck.valid) {
    await recordAccessLog(db, {
      examId: exam.id,
      selectedClassId: resolvedClassId,
      eventType: "REDIRECT_ATTEMPT",
      result: "DENIED",
      reason: "INVALID_TARGET_URL",
      anonymousSessionId: opts.anonymousSessionId ?? null,
      accessedAt: nowUtc,
    });
    return {
      allowed: false,
      statusCode: 403,
      reasonCode: "INVALID_TARGET_URL",
      title: "Tautan Ujian Belum Memenuhi Kebijakan Keamanan",
      message: urlCheck.error,
      examName: exam.name,
      startAt: exam.startAt,
      endAt: exam.endAt,
      timezone: exam.timezone,
    };
  }

  await recordAccessLog(db, {
    examId: exam.id,
    selectedClassId: resolvedClassId,
    eventType: "REDIRECT_ATTEMPT",
    result: "GRANTED",
    reason: evalRes.reasonCode,
    anonymousSessionId: opts.anonymousSessionId ?? null,
    accessedAt: nowUtc,
  });

  return {
    allowed: true,
    targetUrl: urlCheck.normalizedUrl,
    examName: exam.name,
  };
}
