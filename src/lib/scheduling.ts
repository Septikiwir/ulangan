export type AccessMode = "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
export type EffectiveExamStatus =
  | "SCHEDULED"
  | "OPEN"
  | "CLOSED";

export type AccessReasonCode =
  | "FORCE_CLOSED"
  | "FORCE_OPEN"
  | "IN_SCHEDULE"
  | "NOT_STARTED"
  | "ENDED";

export interface EvaluableExam {
  startAt: Date;
  endAt: Date;
  accessMode: AccessMode | string;
  overrideExpiresAt: Date | null;
}

export interface AccessEvaluation {
  effectiveStatus: EffectiveExamStatus;
  accessible: boolean;
  reasonCode: AccessReasonCode;
}

/**
 * Evaluates effective exam status and access authorization strictly from server UTC time.
 * Priority:
 *  1. FORCE_CLOSE -> closed
 *  2. FORCE_OPEN (while overrideExpiresAt is null or > now) -> open
 *  3. AUTO -> based on [startAt, endAt)
 */
export function evaluateExamAccess(
  exam: EvaluableExam,
  nowUtc: Date = new Date()
): AccessEvaluation {
  if (exam.accessMode === "FORCE_CLOSE") {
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
  CLOSED: 2,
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

export type ExamDateFilter =
  | "ALL"
  | "TODAY"
  | "TOMORROW"
  | "THIS_WEEK"
  | "PAST"
  | "DATE";

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC instant of 00:00 WIB on a YYYY-MM-DD Jakarta date key. */
export function jakartaDateKeyStartUtc(dateKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const [, y, mo, d] = m;
  const utcMs = Date.UTC(Number(y), Number(mo) - 1, Number(d));
  // Tolak tanggal tidak valid yang digeser Date.UTC (mis. 2026-02-31).
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== Number(y) ||
    check.getUTCMonth() !== Number(mo) - 1 ||
    check.getUTCDate() !== Number(d)
  ) {
    return null;
  }
  return new Date(utcMs - JAKARTA_OFFSET_MS);
}

/**
 * Rentang [start, end) WIB untuk filter tanggal ujian operator.
 * TODAY/TOMORROW/THIS_WEEK/DATE adalah irisan interval ujian dengan
 * hari/minggu WIB tersebut (ujian multi-hari muncul di hari tengah).
 * PAST dan ALL tidak punya rentang (null): PAST ditangani pemanggil
 * sebagai endAt <= sekarang, ALL tanpa filter.
 */
export function getJakartaDateFilterRange(
  filter: string | undefined,
  nowUtc: Date,
  dateKey?: string
): { start: Date; end: Date } | null {
  const todayKey = getJakartaDateKey(nowUtc);
  const todayStart = jakartaDateKeyStartUtc(todayKey)!;
  switch (filter?.toUpperCase()) {
    case "TODAY":
      return { start: todayStart, end: new Date(todayStart.getTime() + DAY_MS) };
    case "TOMORROW": {
      const start = new Date(todayStart.getTime() + DAY_MS);
      return { start, end: new Date(start.getTime() + DAY_MS) };
    }
    case "THIS_WEEK": {
      // Hari dalam minggu untuk tanggal Jakarta hari ini (Senin = awal).
      const [y, mo, d] = todayKey.split("-").map(Number);
      const weekday = new Date(Date.UTC(y, mo - 1, d)).getUTCDay(); // 0=Minggu
      const daysSinceMonday = (weekday + 6) % 7;
      const start = new Date(todayStart.getTime() - daysSinceMonday * DAY_MS);
      return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
    }
    case "DATE": {
      if (!dateKey) return null;
      const start = jakartaDateKeyStartUtc(dateKey);
      if (!start) return null;
      return { start, end: new Date(start.getTime() + DAY_MS) };
    }
    default:
      return null;
  }
}

export function describeAccessDenial(reasonCode: AccessReasonCode): {
  title: string;
  message: string;
} {
  switch (reasonCode) {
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
