"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  RefreshCw,
} from "lucide-react";
import { clsx } from "clsx";
import {
  Button,
  LoadingOverlay,
  LoadingSpinner,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui/Primitives";
import { formatWibDateShort, formatWibTimeWindow } from "@/lib/client-format";
import { useAutoRefresh } from "./useAutoRefresh";

export interface CalendarExamItem {
  id: number;
  publicId: string;
  name: string;
  subjectId: number;
  subjectName: string;
  startAt: string;
  endAt: string;
  timezone: string;
  wibDateKey: string;
  effectiveStatus: string;
  reasonCode?: string;
  accessMode: string;
  description: string | null;
  targetUrl: string;
  classes: Array<{ id: number; name: string }>;
}

const WEEKDAYS_MON_FIRST = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

type CalendarStatusKey = "BELUM_MULAI" | "DIBUKA" | "DITUTUP" | "SELESAI";

function getCalendarStatusKey(exam: {
  effectiveStatus: string;
  reasonCode?: string;
}): CalendarStatusKey {
  if (exam.effectiveStatus === "OPEN") return "DIBUKA";
  if (exam.effectiveStatus === "SCHEDULED") return "BELUM_MULAI";
  if (exam.effectiveStatus === "CLOSED" && exam.reasonCode === "ENDED") {
    return "SELESAI";
  }
  return "DITUTUP";
}

function getStatusPillColors(status: CalendarStatusKey): {
  chip: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case "DIBUKA":
      return {
        chip: "bg-[#C2E14A] text-[#1F1618]",
        dot: "bg-[#65A30D]",
        label: "Dibuka",
      };
    case "BELUM_MULAI":
      return {
        chip: "bg-[#FEF0D6] text-[#6B3806]",
        dot: "bg-[#F19B43]",
        label: "Belum Mulai",
      };
    case "SELESAI":
      return {
        chip: "bg-[#FCE7E0] text-[#7C2D12]",
        dot: "bg-[#C2410C]",
        label: "Selesai",
      };
    case "DITUTUP":
    default:
      return {
        chip: "bg-[#EAE6DD] text-[#5B524B]",
        dot: "bg-[#5B524B]",
        label: "Ditutup",
      };
  }
}

function formatWibTimeCompact(startIso: string, endIso: string, tz: string): string {
  const fmt = (iso: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).formatToParts(new Date(iso));
    const h = parts.find((p) => p.type === "hour")?.value ?? "00";
    const m = parts.find((p) => p.type === "minute")?.value ?? "00";
    return `${h}:${m}`;
  };
  return `${fmt(startIso)}–${fmt(endIso)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatReadableDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return key;
  const dt = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(dt);
}

export function CalendarClient({
  exams,
  classes,
  subjects,
  todayWibKey,
}: {
  exams: CalendarExamItem[];
  classes: Array<{ id: number; name: string }>;
  subjects: Array<{ id: number; name: string }>;
  todayWibKey: string;
}) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  // Auto-refresh berkala diam; tombol Muat Ulang menampilkan indikator.
  useAutoRefresh(() => router.refresh());

  const [todayYear, todayMonth] = useMemo(() => {
    const [y, m] = todayWibKey.split("-").map(Number);
    return [y || 2026, (m || 1) - 1];
  }, [todayWibKey]);

  const [viewYear, setViewYear] = useState<number>(todayYear);
  const [viewMonth, setViewMonth] = useState<number>(todayMonth);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayWibKey);

  const [classFilter, setClassFilter] = useState<string>("");
  const [subjectFilter, setSubjectFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");

  const [detailExam, setDetailExam] = useState<CalendarExamItem | null>(null);
  const [dayListModalKey, setDayListModalKey] = useState<string | null>(null);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([todayYear - 1, todayYear, todayYear + 1]);
    for (const ex of exams) {
      const y = Number(ex.wibDateKey.slice(0, 4));
      if (y) years.add(y);
    }
    return Array.from(years).sort((a, b) => a - b);
  }, [exams, todayYear]);

  const filteredExams = useMemo(() => {
    return exams.filter((ex) => {
      if (classFilter && !ex.classes.some((c) => String(c.id) === classFilter)) {
        return false;
      }
      if (subjectFilter && String(ex.subjectId) !== subjectFilter) {
        return false;
      }
      if (statusFilter && getCalendarStatusKey(ex) !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [exams, classFilter, subjectFilter, statusFilter]);

  const examsByDay = useMemo(() => {
    const map = new Map<string, CalendarExamItem[]>();
    for (const ex of filteredExams) {
      const list = map.get(ex.wibDateKey) ?? [];
      list.push(ex);
      map.set(ex.wibDateKey, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
      );
    }
    return map;
  }, [filteredExams]);

  const calendarCells = useMemo(() => {
    const daysInMonth = new Date(
      Date.UTC(viewYear, viewMonth + 1, 0)
    ).getUTCDate();
    const firstDowSun0 = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    // Monday = 0, Tuesday = 1, ..., Sunday = 6
    const leadingBlanks = (firstDowSun0 + 6) % 7;
    const prevMonthLastDate = new Date(
      Date.UTC(viewYear, viewMonth, 0)
    ).getUTCDate();

    const totalCells = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;
    const cells: Array<{
      dateKey: string;
      dayNum: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = 0; i < totalCells; i++) {
      if (i < leadingBlanks) {
        const dayNum = prevMonthLastDate - leadingBlanks + i + 1;
        const pmYear = viewMonth === 0 ? viewYear - 1 : viewYear;
        const pmMonth = viewMonth === 0 ? 12 : viewMonth;
        cells.push({
          dateKey: `${pmYear}-${pad2(pmMonth)}-${pad2(dayNum)}`,
          dayNum,
          inCurrentMonth: false,
        });
      } else if (i < leadingBlanks + daysInMonth) {
        const dayNum = i - leadingBlanks + 1;
        cells.push({
          dateKey: `${viewYear}-${pad2(viewMonth + 1)}-${pad2(dayNum)}`,
          dayNum,
          inCurrentMonth: true,
        });
      } else {
        const dayNum = i - (leadingBlanks + daysInMonth) + 1;
        const nmYear = viewMonth === 11 ? viewYear + 1 : viewYear;
        const nmMonth = viewMonth === 11 ? 1 : viewMonth + 2;
        cells.push({
          dateKey: `${nmYear}-${pad2(nmMonth)}-${pad2(dayNum)}`,
          dayNum,
          inCurrentMonth: false,
        });
      }
    }
    return cells;
  }, [viewYear, viewMonth]);

  function shiftSelectedDay(deltaDays: number) {
    const [y, m, d] = selectedDayKey.split("-").map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
    const key = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(
      dt.getUTCDate()
    )}`;
    setSelectedDayKey(key);
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth());
  }

  function goPrevDay() {
    shiftSelectedDay(-1);
  }

  function goNextDay() {
    shiftSelectedDay(1);
  }

  function goToday() {
    setViewYear(todayYear);
    setViewMonth(todayMonth);
    setSelectedDayKey(todayWibKey);
  }

  const selectedDayExams = examsByDay.get(selectedDayKey) ?? [];
  const modalDayExams = dayListModalKey
    ? examsByDay.get(dayListModalKey) ?? []
    : [];

  return (
    <div className="relative space-y-5" aria-busy={isRefreshing}>
      {isRefreshing ? <LoadingOverlay label="Memuat kalender…" /> : null}
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">
            Kalender Ujian
          </h1>
          <p className="text-sm text-[#5B524B]">
            Tampilan kalender bulanan jadwal ujian aktual (Zona WIB).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => startRefresh(() => router.refresh())}
            disabled={isRefreshing}
            aria-busy={isRefreshing}
          >
            {isRefreshing ? (
              <LoadingSpinner className="h-4 w-4" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            {isRefreshing ? "Memuat…" : "Muat Ulang"}
          </Button>
          <Link
            href="/operator/exams"
            className="inline-flex min-h-[42px] items-center rounded-full bg-[#C2E14A] px-5 text-sm font-extrabold text-[#1F1618] hover:bg-[#B4D43A]"
          >
            Kelola Jadwal
          </Link>
        </div>
      </div>

      {/* Month Controls + Filters */}
      <section className="rounded-[28px] bg-[#FAF9F6] p-4 space-y-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Navigation Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full bg-[#EFECE6] p-1">
              <button
                type="button"
                onClick={goPrevDay}
                aria-label="Tanggal sebelumnya"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full bg-[#FAF9F6] text-[#24181C] hover:bg-[#EAE6DD] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goToday}
                title="Kembali ke hari ini"
                aria-label={`Tanggal terpilih ${Number(
                  selectedDayKey.slice(8, 10)
                )}. Klik untuk kembali ke hari ini`}
                className="min-h-[38px] min-w-[64px] rounded-full px-4 text-sm font-extrabold tabular-nums text-[#24181C] hover:bg-[#FAF9F6] cursor-pointer"
              >
                {Number(selectedDayKey.slice(8, 10))}
              </button>
              <button
                type="button"
                onClick={goNextDay}
                aria-label="Tanggal berikutnya"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full bg-[#FAF9F6] text-[#24181C] hover:bg-[#EAE6DD] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Select
                aria-label="Pilih bulan"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="w-auto min-w-[130px] bg-[#EFECE6] font-extrabold"
              >
                {MONTH_NAMES_ID.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Pilih tahun"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="w-auto min-w-[96px] bg-[#EFECE6] font-extrabold"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Filter Dropdowns */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:w-auto">
            <Select
              aria-label="Filter berdasarkan kelas"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="bg-[#EFECE6] text-xs"
            >
              <option value="">Semua Kelas</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Kelas {c.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter berdasarkan mata pelajaran"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="bg-[#EFECE6] text-xs"
            >
              <option value="">Semua Mapel</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter berdasarkan status ujian"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#EFECE6] text-xs"
            >
              <option value="">Semua Status</option>
              <option value="BELUM_MULAI">Belum Mulai</option>
              <option value="DIBUKA">Dibuka</option>
              <option value="DITUTUP">Ditutup</option>
              <option value="SELESAI">Selesai</option>
            </Select>
          </div>
        </div>

        {/* Status Legend */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#EFECE6] pt-3 text-[11px] font-bold text-[#5B524B]">
          <span className="inline-flex items-center gap-1 text-[#24181C]">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            Status:
          </span>
          {[
            { label: "Belum Mulai", dot: "bg-[#F19B43]" },
            { label: "Dibuka", dot: "bg-[#65A30D]" },
            { label: "Ditutup", dot: "bg-[#5B524B]" },
            { label: "Selesai", dot: "bg-[#C2410C]" },
          ].map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
              {item.label}
            </span>
          ))}
        </div>
      </section>

      {/* Monthly 7-Column Calendar Grid (Monday to Sunday) */}
      <section
        aria-label={`Kalender ${MONTH_NAMES_ID[viewMonth]} ${viewYear}`}
        className="overflow-hidden rounded-[28px] bg-[#FAF9F6] p-3 sm:p-4"
      >
        <div className="grid grid-cols-7 gap-1 pb-2 text-center text-xs font-extrabold text-[#5B524B]">
          {WEEKDAYS_MON_FIRST.map((day) => (
            <div key={day} className="py-1.5">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {calendarCells.map((cell) => {
            const dayExams = examsByDay.get(cell.dateKey) ?? [];
            const isToday = cell.dateKey === todayWibKey;
            const isSelected = cell.dateKey === selectedDayKey;
            const visibleDesktop = dayExams.slice(0, 2);
            const overflowCount = dayExams.length - visibleDesktop.length;

            return (
              <div
                key={cell.dateKey}
                onClick={() => setSelectedDayKey(cell.dateKey)}
                className={clsx(
                  "min-h-[64px] md:min-h-[128px] rounded-[16px] p-1.5 sm:p-2 transition-colors cursor-pointer flex flex-col",
                  cell.inCurrentMonth
                    ? "bg-[#EFECE6]/55 hover:bg-[#EFECE6]"
                    : "bg-[#EFECE6]/25 opacity-55",
                  isSelected && "ring-2 ring-[#382429] bg-[#EFECE6]"
                )}
              >
                <div className="flex items-center justify-between gap-0.5">
                  <span
                    className={clsx(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums sm:text-xs",
                      isToday
                        ? "bg-[#382429] text-[#C2E14A]"
                        : cell.inCurrentMonth
                          ? "text-[#24181C]"
                          : "text-[#8A8077]"
                    )}
                  >
                    {cell.dayNum}
                  </span>
                  {dayExams.length > 0 && (
                    <span className="shrink-0 rounded-full bg-[#FAF9F6] px-1 text-[9px] font-extrabold text-[#24181C] md:hidden">
                      {dayExams.length}
                    </span>
                  )}
                </div>

                {/* Mobile compact status dots */}
                {dayExams.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1 md:hidden">
                    {dayExams.slice(0, 4).map((ex) => {
                      const style = getStatusPillColors(getCalendarStatusKey(ex));
                      return (
                        <span
                          key={ex.id}
                          className={`h-2 w-2 rounded-full ${style.dot}`}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Tablet & Desktop rich schedule chips */}
                <div className="mt-1.5 hidden flex-1 flex-col gap-1 md:flex">
                  {visibleDesktop.map((ex) => {
                    const style = getStatusPillColors(getCalendarStatusKey(ex));
                    const classSummary =
                      ex.classes.length <= 2
                        ? ex.classes.map((c) => c.name).join(", ")
                        : `${ex.classes
                            .slice(0, 2)
                            .map((c) => c.name)
                            .join(", ")} +${ex.classes.length - 2}`;

                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDayKey(cell.dateKey);
                          setDetailExam(ex);
                        }}
                        className={clsx(
                          "w-full rounded-[10px] px-2 py-1 text-left transition-opacity hover:opacity-90 cursor-pointer",
                          style.chip
                        )}
                      >
                        <div className="flex items-center gap-1 text-[10px] font-extrabold leading-tight">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`}
                          />
                          <span className="truncate">{ex.subjectName}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] font-semibold opacity-90 tabular-nums">
                          {formatWibTimeCompact(ex.startAt, ex.endAt, ex.timezone)}{" "}
                          • {classSummary}
                        </p>
                      </button>
                    );
                  })}

                  {overflowCount > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDayKey(cell.dateKey);
                        setDayListModalKey(cell.dateKey);
                      }}
                      className="mt-auto rounded-[8px] bg-[#FAF9F6] px-2 py-0.5 text-left text-[10px] font-extrabold text-[#382429] hover:bg-[#EAE6DD] cursor-pointer"
                    >
                      +{overflowCount} ujian lainnya
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Selected Day Agenda Panel (Ensures seamless mobile interaction & full overview) */}
      <section aria-label="Detail Jadwal Tanggal Terpilih" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#382429] text-[#C2E14A]">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-[#24181C]">
                {formatReadableDayKey(selectedDayKey)}
              </h2>
              <p className="text-xs text-[#5B524B]">
                {selectedDayExams.length} jadwal ujian pada tanggal ini
              </p>
            </div>
          </div>
          {selectedDayKey === todayWibKey && (
            <span className="rounded-full bg-[#C2E14A] px-3 py-1 text-xs font-extrabold text-[#1F1618]">
              Hari Ini
            </span>
          )}
        </div>

        {selectedDayExams.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-[#D3CBBF] bg-[#FAF9F6] p-6 text-sm text-[#5B524B]">
            Tidak ada jadwal ujian yang sesuai filter pada tanggal{" "}
            <strong className="text-[#24181C]">
              {formatReadableDayKey(selectedDayKey)}
            </strong>
            .
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {selectedDayExams.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => setDetailExam(ex)}
                className="w-full rounded-[24px] bg-[#FAF9F6] p-4 text-left transition-colors hover:bg-[#F3EFE8] cursor-pointer space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#5B524B]">
                      {ex.subjectName}
                    </p>
                    <h3 className="text-base font-extrabold text-[#24181C]">
                      {ex.name}
                    </h3>
                  </div>
                  <StatusBadge status={ex.effectiveStatus} reasonCode={ex.reasonCode} />
                </div>

                <p className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#24181C] tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[#F19B43]" aria-hidden="true" />
                  {formatWibTimeWindow(ex.startAt, ex.endAt, ex.timezone)}
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {ex.classes.map((c) => (
                    <span
                      key={c.id}
                      className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-xs font-bold text-[#24181C]"
                    >
                      {c.name}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Overflow Day List Modal */}
      <Modal
        open={Boolean(dayListModalKey)}
        title={
          dayListModalKey
            ? `Jadwal Ujian — ${formatReadableDayKey(dayListModalKey)}`
            : "Jadwal Ujian"
        }
        onClose={() => setDayListModalKey(null)}
      >
        <div className="space-y-3">
          {modalDayExams.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => {
                setDayListModalKey(null);
                setDetailExam(ex);
              }}
              className="w-full rounded-[20px] bg-[#EFECE6] p-4 text-left hover:bg-[#E4DFD5] cursor-pointer space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#5B524B]">
                    {ex.subjectName}
                  </p>
                  <p className="text-sm font-extrabold text-[#24181C]">
                    {ex.name}
                  </p>
                </div>
                <StatusBadge status={ex.effectiveStatus} reasonCode={ex.reasonCode} />
              </div>
              <p className="text-xs font-bold text-[#24181C] tabular-nums">
                {formatWibTimeWindow(ex.startAt, ex.endAt, ex.timezone)}
              </p>
              <div className="flex flex-wrap gap-1">
                {ex.classes.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-full bg-[#FAF9F6] px-2 py-0.5 text-[11px] font-bold text-[#24181C]"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </Modal>

      {/* Exam Detail Modal */}
      <Modal
        open={Boolean(detailExam)}
        title={detailExam ? detailExam.subjectName : "Detail Jadwal Ujian"}
        onClose={() => setDetailExam(null)}
        maxWidth="max-w-lg"
      >
        {detailExam && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge status={detailExam.effectiveStatus} reasonCode={detailExam.reasonCode} />
              <span className="rounded-full bg-[#EFECE6] px-3 py-1 text-xs font-bold text-[#5B524B]">
                {detailExam.accessMode === "AUTO"
                  ? "Jadwal Otomatis"
                  : detailExam.accessMode === "FORCE_OPEN"
                    ? "Dibuka Manual"
                    : "Ditutup Manual"}
              </span>
            </div>

            <div>
              <h3 className="text-xl font-extrabold text-[#24181C]">
                {detailExam.name}
              </h3>
              <p className="mt-1 text-sm font-bold text-[#5B524B] tabular-nums">
                {formatWibDateShort(detailExam.startAt, detailExam.timezone)} •{" "}
                {formatWibTimeWindow(
                  detailExam.startAt,
                  detailExam.endAt,
                  detailExam.timezone
                )}
              </p>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-bold text-[#5B524B]">
                Kelas Peserta
              </p>
              <div className="flex flex-wrap gap-1.5">
                {detailExam.classes.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-full bg-[#EFECE6] px-3 py-1 text-xs font-bold text-[#24181C]"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            </div>

            {detailExam.description && (
              <div className="rounded-[16px] bg-[#EFECE6] p-3.5 text-xs leading-relaxed text-[#24181C]">
                {detailExam.description}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E0D9CE] pt-4">
              <a
                href={detailExam.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#EAE6DD] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#DDD6CB]"
              >
                <span>Buka Link Tujuan</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <Link
                href="/operator/exams"
                className="inline-flex min-h-[42px] items-center rounded-full bg-[#C2E14A] px-5 text-xs font-extrabold text-[#1F1618] hover:bg-[#B4D43A]"
              >
                Kelola di Jadwal Ujian
              </Link>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setDetailExam(null)}
              >
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
