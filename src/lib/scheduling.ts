export type PublicationStatus = "DRAFT" | "PUBLISHED" | "CANCELLED" | "ARCHIVED";
export type AccessMode = "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
export type EffectiveExamStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "OPEN"
  | "CLOSED"
  | "POSTPONED"
  | "CANCELLED"
  | "ARCHIVED";

export type AccessReasonCode =
  | "NOT_PUBLISHED"
  | "CANCELLED"
  | "ARCHIVED"
  | "FORCE_CLOSED"
  | "POSTPONED"
  | "FORCE_OPEN"
  | "IN_SCHEDULE"
  | "NOT_STARTED"
  | "ENDED";

export interface EvaluableExam {
  startAt: Date;
  endAt: Date;
  publicationStatus: PublicationStatus | string;
  accessMode: AccessMode | string;
  overrideExpiresAt: Date | null;
  isPostponed: boolean;
  archivedAt: Date | null;
}

export interface AccessEvaluation {
  effectiveStatus: EffectiveExamStatus;
  accessible: boolean;
  reasonCode: AccessReasonCode;
}

/**
 * Evaluates effective exam status and access authorization strictly from server UTC time.
 * Priority:
 *  1. DRAFT / CANCELLED / ARCHIVED (or archivedAt set) -> never accessible
 *  2. FORCE_CLOSE -> closed (or postponed)
 *  3. FORCE_OPEN (while overrideExpiresAt is null or > now) -> open
 *  4. AUTO -> based on [startAt, endAt)
 */
export function evaluateExamAccess(
  exam: EvaluableExam,
  nowUtc: Date = new Date()
): AccessEvaluation {
  if (exam.archivedAt !== null || exam.publicationStatus === "ARCHIVED") {
    return { effectiveStatus: "ARCHIVED", accessible: false, reasonCode: "ARCHIVED" };
  }
  if (exam.publicationStatus === "CANCELLED") {
    return { effectiveStatus: "CANCELLED", accessible: false, reasonCode: "CANCELLED" };
  }
  if (exam.publicationStatus !== "PUBLISHED") {
    return { effectiveStatus: "DRAFT", accessible: false, reasonCode: "NOT_PUBLISHED" };
  }

  if (exam.accessMode === "FORCE_CLOSE") {
    if (exam.isPostponed) {
      return { effectiveStatus: "POSTPONED", accessible: false, reasonCode: "POSTPONED" };
    }
    return { effectiveStatus: "CLOSED", accessible: false, reasonCode: "FORCE_CLOSED" };
  }

  const nowMs = nowUtc.getTime();

  if (exam.accessMode === "FORCE_OPEN") {
    const notExpired =
      exam.overrideExpiresAt === null || exam.overrideExpiresAt.getTime() > nowMs;
    if (notExpired) {
      return { effectiveStatus: "OPEN", accessible: true, reasonCode: "FORCE_OPEN" };
    }
  }

  const startMs = exam.startAt.getTime();
  const endMs = exam.endAt.getTime();

  if (nowMs < startMs) {
    if (exam.isPostponed) {
      return { effectiveStatus: "POSTPONED", accessible: false, reasonCode: "POSTPONED" };
    }
    return { effectiveStatus: "SCHEDULED", accessible: false, reasonCode: "NOT_STARTED" };
  }
  if (nowMs >= startMs && nowMs < endMs) {
    return { effectiveStatus: "OPEN", accessible: true, reasonCode: "IN_SCHEDULE" };
  }
  return { effectiveStatus: "CLOSED", accessible: false, reasonCode: "ENDED" };
}

const STUDENT_STATUS_RANK: Record<EffectiveExamStatus, number> = {
  OPEN: 0,
  SCHEDULED: 1,
  POSTPONED: 2,
  CLOSED: 3,
  CANCELLED: 4,
  ARCHIVED: 5,
  DRAFT: 6,
};

export function sortExamsForStudent<
  T extends { effectiveStatus: EffectiveExamStatus; startAt: Date }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const rankDiff =
      STUDENT_STATUS_RANK[a.effectiveStatus] - STUDENT_STATUS_RANK[b.effectiveStatus];
    if (rankDiff !== 0) return rankDiff;
    return a.startAt.getTime() - b.startAt.getTime();
  });
}

const ROMAN_GRADES: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
  XI: 11,
  XII: 12,
};

function parseGradeRank(raw: string): number {
  const clean = raw.trim().toUpperCase();
  if (clean in ROMAN_GRADES) return ROMAN_GRADES[clean];
  const numeric = Number(clean.replace(/[^\d]/g, ""));
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  return 999;
}

export function compareGradeLevels(a: string, b: string): number {
  const rankDiff = parseGradeRank(a) - parseGradeRank(b);
  if (rankDiff !== 0) return rankDiff;
  return a.localeCompare(b, "id");
}

const timeFormatterCache = new Map<string, Intl.DateTimeFormat>();
const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();
const dateKeyFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getCachedFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  locale: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}`;
  let fmt = cache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { ...options, timeZone });
    cache.set(key, fmt);
  }
  return fmt;
}

function formatTimeParts(date: Date, timeZone: string): string {
  const parts = getCachedFormatter(timeFormatterCache, "en-GB", timeZone, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

export function formatJakartaTimeRange(
  startAt: Date,
  endAt: Date,
  // Selalu WIB (Asia/Jakarta), parameter dipertahankan untuk kompatibilitas pemanggil.
  _timeZone = "Asia/Jakarta"
): string {
  return `${formatTimeParts(startAt, "Asia/Jakarta")} – ${formatTimeParts(endAt, "Asia/Jakarta")} WIB`;
}

export function formatJakartaDate(date: Date, _timeZone = "Asia/Jakarta"): string {
  return getCachedFormatter(dateFormatterCache, "id-ID", "Asia/Jakarta", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function getJakartaDateKey(date: Date, _timeZone = "Asia/Jakarta"): string {
  const parts = getCachedFormatter(dateKeyFormatterCache, "en-CA", "Asia/Jakarta", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function describeAccessDenial(reasonCode: AccessReasonCode): {
  title: string;
  message: string;
} {
  switch (reasonCode) {
    case "NOT_PUBLISHED":
      return {
        title: "Ujian Belum Dipublikasikan",
        message: "Jadwal ujian ini masih berupa draf dan belum tersedia untuk siswa.",
      };
    case "CANCELLED":
      return {
        title: "Ujian Dibatalkan",
        message: "Pelaksanaan ujian ini telah dibatalkan oleh operator sekolah.",
      };
    case "ARCHIVED":
      return {
        title: "Ujian Telah Diarsipkan",
        message: "Jadwal ujian ini sudah diarsipkan dan tidak dapat diakses lagi.",
      };
    case "POSTPONED":
      return {
        title: "Ujian Ditunda",
        message: "Jadwal ujian ini sedang ditunda. Silakan pantau informasi dari sekolah.",
      };
    case "FORCE_CLOSED":
      return {
        title: "Akses Ditutup Sementara",
        message: "Operator sekolah menutup akses ujian ini secara manual.",
      };
    case "NOT_STARTED":
      return {
        title: "Ujian Belum Dibuka",
        message: "Waktu masuk ujian belum dimulai berdasarkan jam resmi server.",
      };
    case "ENDED":
      return {
        title: "Waktu Akses Ujian Berakhir",
        message: "Batas waktu membuka link ujian melalui portal telah ditutup.",
      };
    default:
      return {
        title: "Akses Tidak Tersedia",
        message: "Ujian saat ini tidak dapat diakses.",
      };
  }
}

/** Convert a class name like "VII A" to a clean URL slug like "vii-a". */
export function toClassSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Resolve a route param like "vii" or "VII" against available class grade levels. */
export function findGradeByParam(
  classes: ReadonlyArray<{ gradeLevel: string }>,
  rawParam: string
): string | null {
  let decoded = rawParam;
  try {
    decoded = decodeURIComponent(rawParam);
  } catch {
    // Keep raw param if malformed URI sequence
  }
  const normalized = decoded.trim().toLowerCase();
  if (!normalized) return null;
  const match = classes.find((c) => c.gradeLevel.trim().toLowerCase() === normalized);
  return match ? match.gradeLevel : null;
}

/** Resolve a class route param by slug ("vii-a"), exact name ("VII A"), or numeric ID. */
export function findClassByParam<T extends { id: number; name: string }>(
  classes: ReadonlyArray<T>,
  rawParam: string
): T | null {
  let decoded = rawParam;
  try {
    decoded = decodeURIComponent(rawParam);
  } catch {
    // Keep raw param if malformed URI sequence
  }
  const normalized = decoded.trim().toLowerCase();
  if (!normalized) return null;
  return (
    classes.find(
      (c) =>
        toClassSlug(c.name) === normalized ||
        c.name.trim().toLowerCase() === normalized ||
        String(c.id) === normalized
    ) ?? null
  );
}
