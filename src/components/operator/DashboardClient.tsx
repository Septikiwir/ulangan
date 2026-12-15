"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Play,
  Square,
  RotateCcw,
  RefreshCw,
  ArrowRight,
  Users,
  BookOpen,
  ClipboardList,
  MousePointerClick,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingOverlay,
  LoadingSpinner,
  SkeletonList,
  StatusBadge,
} from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { formatWibDateShort, formatWibTimeWindow } from "@/lib/client-format";
import { useAutoRefresh } from "./useAutoRefresh";

interface UpcomingExamItem {
  id: number;
  publicId: string;
  name: string;
  subjectName: string;
  startAt: string;
  endAt: string;
  effectiveStatus: string;
  reasonCode?: string;
  accessMode: string;
  classes?: Array<{ id: number; name: string }>;
}

interface DashboardMetrics {
  serverTime: string;
  totalActiveClasses: number;
  totalActiveSubjects: number;
  totalExamSchedules: number;
  examsTodayCount: number;
  openExamsCount: number;
  scheduledExamsCount: number;
  closedExamsCount: number;
  finishedExamsCount?: number;
  totalAccessClicksToday: number;
  upcomingExams: UpcomingExamItem[];
}

export function DashboardClient({
  initialData = null,
}: {
  initialData?: DashboardMetrics | null;
}) {
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardMetrics | null>(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedRef = useRef(Boolean(initialData));
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmOverride, setConfirmOverride] = useState<{
    exam: UpcomingExamItem;
    accessMode: "FORCE_OPEN" | "FORCE_CLOSE" | "AUTO";
  } | null>(null);

  const loadMetrics = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent && hasLoadedRef.current) setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/operator/dashboard", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat metrik dashboard");
      const json: DashboardMetrics = await res.json();
      setData(json);
      hasLoadedRef.current = true;
    } catch {
      setError("Gagal memuat data ringkasan dashboard.");
    } finally {
      setLoading(false);
      if (!options?.silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // Data awal dari server/skeleton sudah jadi indikator; muat ulang awal diam.
    loadMetrics({ silent: true });
  }, [loadMetrics]);

  useAutoRefresh(loadMetrics);

  async function quickOverride(
    examId: number,
    accessMode: "FORCE_OPEN" | "FORCE_CLOSE" | "AUTO"
  ) {
    setBusyId(examId);
    try {
      const res = await fetch(`/api/operator/exams/${examId}/override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessMode }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast(j.error || "Gagal mengubah status ujian.", "error");
        return;
      }
      const label =
        accessMode === "FORCE_OPEN"
          ? "Ujian dibuka secara manual."
          : accessMode === "FORCE_CLOSE"
            ? "Ujian ditutup secara manual."
            : "Ujian dikembalikan ke mode otomatis.";
      showToast(label, "success");
      await loadMetrics();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold">Dashboard Operator</h1>
        <SkeletonList rows={4} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">Dashboard Operator</h1>
        <ErrorBanner
          title="Gagal Memuat Dashboard"
          message={error || "Terjadi kesalahan."}
          onRetry={() => loadMetrics()}
        />
      </div>
    );
  }

  return (
    <div className="relative space-y-6" aria-busy={refreshing}>
      {refreshing ? <LoadingOverlay label="Memuat dashboard…" /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">
            Dashboard Operator
          </h1>
          <p className="text-sm text-[#5B524B]">
            Ringkasan jadwal, status akses real-time, dan kontrol cepat.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => loadMetrics()}
            disabled={refreshing}
            aria-busy={refreshing}
          >
            {refreshing ? (
              <LoadingSpinner className="h-4 w-4" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            {refreshing ? "Memuat…" : "Muat Ulang"}
          </Button>
          <Link
            href="/operator/exams"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#382429] px-4 text-xs font-extrabold text-[#FAF9F6] hover:bg-[#2A1A1E]"
          >
            Kelola Jadwal
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Mobile-First Bento Grid (Reference Image 2 Composition) */}
      <section
        aria-label="Metrik Utama"
        className="grid grid-cols-2 gap-3.5 xl:grid-cols-4"
      >
        {/* Featured Dark Espresso Hero Card */}
        <div className="col-span-2 flex flex-col justify-between rounded-[28px] bg-[#382429] p-5 text-[#FAF9F6] sm:col-span-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#C7B9BD]">
                Sedang Dibuka
              </p>
              <p className="mt-1 tabular-nums text-4xl font-extrabold text-white">
                {data.openExamsCount}
              </p>
              <p className="mt-1 text-xs text-[#C7B9BD]">
                dari {data.examsTodayCount} ujian hari ini
              </p>
            </div>
            <span className="rounded-full bg-[#4A3238] px-3 py-1 text-xs font-bold text-[#C2E14A]">
              {data.scheduledExamsCount} belum mulai (total)
            </span>
          </div>
          <Link
            href="/operator/exams"
            className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#C2E14A] px-4 text-sm font-extrabold text-[#1F1618] hover:bg-[#B4D43A]"
          >
            Buka Kontrol Ujian
          </Link>
        </div>

        <div className="flex flex-col justify-between rounded-[24px] bg-[#FAF9F6] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#CEB6EC] text-[#24181C]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-xs font-bold text-[#5B524B]">Kelas Aktif</span>
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-3xl font-extrabold text-[#24181C]">
              {data.totalActiveClasses}
            </p>
            <p className="text-xs text-[#5B524B]">
              {data.totalActiveSubjects} mata pelajaran aktif
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-[24px] bg-[#FAF9F6] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E4343] text-[#FAF9F6]">
              <ClipboardList className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-xs font-bold text-[#5B524B]">Total Jadwal</span>
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-3xl font-extrabold text-[#1E4343]">
              {data.totalExamSchedules}
            </p>
            <p className="text-xs text-[#5B524B]">
              {data.closedExamsCount} ditutup manual • {data.finishedExamsCount ?? 0} selesai
            </p>
          </div>
        </div>

        <div className="col-span-2 flex flex-col justify-between rounded-[24px] bg-[#FAF9F6] p-4 sm:col-span-1 sm:p-5">
          <div className="flex items-center justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F19B43] text-[#24181C]">
              <MousePointerClick className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-xs font-bold text-[#5B524B]">
              Klik Hari Ini
            </span>
          </div>
          <div className="mt-4">
            <p className="tabular-nums text-3xl font-extrabold text-[#D97724]">
              {data.totalAccessClicksToday}
            </p>
            <p className="text-xs text-[#5B524B]">
              Jumlah klik untuk membuka link ujian
            </p>
          </div>
        </div>
      </section>

      {/* Quick Control Stream (Full Width after Aktivitas Terbaru removal) */}
      <section
        aria-label="Jadwal Ujian Aktif, Ditutup Manual, dan Berikutnya"
        className="min-w-0 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-[#24181C]">
            Kontrol Cepat Jadwal
          </h2>
          <Link
            href="/operator/exams"
            className="shrink-0 rounded-full bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-extrabold text-[#24181C]"
          >
            Semua jadwal
          </Link>
        </div>

        {data.upcomingExams.length === 0 ? (
          <EmptyState
            title="Belum ada jadwal aktif, ditutup manual, atau mendatang"
            description="Tambahkan jadwal ujian baru pada menu Jadwal Ujian."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.upcomingExams.map((ex) => (
              <div
                key={ex.id}
                className="flex flex-col justify-between gap-3 rounded-[28px] bg-[#FAF9F6] p-4 sm:p-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={ex.effectiveStatus} reasonCode={ex.reasonCode} />
                    {ex.accessMode !== "AUTO" && (
                      <span className="rounded-full bg-[#EAE6DD] px-2.5 py-0.5 text-[11px] font-bold text-[#5B524B]">
                        {ex.accessMode === "FORCE_OPEN"
                          ? "Dibuka Manual"
                          : "Ditutup Manual"}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 break-words text-base font-extrabold text-[#24181C]">
                    {ex.name}
                  </h3>
                  <p className="text-xs font-medium text-[#5B524B] tabular-nums">
                    {ex.subjectName} • {formatWibDateShort(ex.startAt)} •{" "}
                    {formatWibTimeWindow(ex.startAt, ex.endAt)}
                  </p>
                  {ex.classes && ex.classes.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {ex.classes.map((c) => (
                        <span
                          key={c.id}
                          className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-[11px] font-bold text-[#24181C]"
                        >
                          {c.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {ex.effectiveStatus !== "OPEN" && (
                    <Button
                      type="button"
                      variant="lime"
                      size="sm"
                      disabled={busyId === ex.id}
                      onClick={() =>
                        setConfirmOverride({ exam: ex, accessMode: "FORCE_OPEN" })
                      }
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Buka Manual
                    </Button>
                  )}
                  {ex.effectiveStatus === "OPEN" && (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={busyId === ex.id}
                      onClick={() =>
                        setConfirmOverride({ exam: ex, accessMode: "FORCE_CLOSE" })
                      }
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Tutup Manual
                    </Button>
                  )}
                  {ex.accessMode !== "AUTO" && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyId === ex.id}
                      onClick={() =>
                        setConfirmOverride({ exam: ex, accessMode: "AUTO" })
                      }
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Jadwal Otomatis
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmOverride)}
        title={
          confirmOverride?.accessMode === "FORCE_OPEN"
            ? "Buka Akses Ujian?"
            : confirmOverride?.accessMode === "FORCE_CLOSE"
              ? "Tutup Akses Ujian?"
              : "Kembalikan ke Jadwal Otomatis?"
        }
        details={
          confirmOverride ? (
            <div className="rounded-[16px] bg-[#EFECE6] p-3.5 text-xs space-y-1.5">
              <p className="font-extrabold text-[#24181C]">
                Mata Pelajaran: {confirmOverride.exam.subjectName}
              </p>
              <p className="font-medium text-[#5B524B]">
                Jadwal: {confirmOverride.exam.name}
              </p>
              {confirmOverride.exam.classes &&
                confirmOverride.exam.classes.length > 0 && (
                  <p className="font-bold text-[#24181C]">
                    Kelas:{" "}
                    {confirmOverride.exam.classes.map((c) => c.name).join(", ")}
                  </p>
                )}
            </div>
          ) : null
        }
        message={
          confirmOverride?.accessMode === "FORCE_OPEN"
            ? "Siswa dari kelas yang terdaftar akan dapat mengakses ujian ini meskipun belum memasuki jadwal yang ditentukan."
            : confirmOverride?.accessMode === "FORCE_CLOSE"
              ? "Siswa tidak dapat membuka link ujian melalui portal ini. Siswa yang sudah berada di halaman ujian eksternal tidak otomatis dihentikan."
              : "Akses ujian akan kembali mengikuti tanggal, jam buka, dan jam tutup yang telah dijadwalkan."
        }
        confirmLabel={
          confirmOverride?.accessMode === "FORCE_OPEN"
            ? "Buka Ujian"
            : confirmOverride?.accessMode === "FORCE_CLOSE"
              ? "Tutup Ujian"
              : "Jadwal Otomatis"
        }
        confirmVariant={
          confirmOverride?.accessMode === "FORCE_OPEN"
            ? "lime"
            : confirmOverride?.accessMode === "FORCE_CLOSE"
              ? "danger"
              : "primary"
        }
        loading={busyId !== null}
        onCancel={() => setConfirmOverride(null)}
        onConfirm={async () => {
          if (!confirmOverride) return;
          const target = confirmOverride;
          await quickOverride(target.exam.id, target.accessMode);
          setConfirmOverride(null);
        }}
      />
    </div>
  );
}
