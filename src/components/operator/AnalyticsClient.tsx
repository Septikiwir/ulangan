"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, HelpCircle, Info, XCircle } from "lucide-react";
import { SkeletonList } from "@/components/ui/Primitives";

const LABEL_SUCCESS_TOOLTIP =
  "Jumlah klik yang berhasil diarahkan ke link ujian.";
const LABEL_DENIED_TOOLTIP =
  "Jumlah percobaan membuka link ujian yang tidak diizinkan, misalnya karena ujian belum dibuka atau sudah ditutup.";
const DEFAULT_DISCLAIMER =
  "Data ini menunjukkan jumlah klik untuk membuka link ujian, bukan jumlah siswa yang mengikuti atau menyelesaikan ujian.";

function MetricTooltipBadge({
  label,
  tooltip,
}: {
  label: string;
  tooltip: string;
}) {
  return (
    <span className="group relative inline-flex items-center gap-1">
      <span>{label}</span>
      <button
        type="button"
        title={tooltip}
        aria-label={`${label}: ${tooltip}`}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#7A7068] hover:text-[#24181C] focus:outline-none focus:ring-2 focus:ring-[#382429]"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-56 -translate-x-1/2 rounded-2xl bg-[#382429] p-2.5 text-[11px] font-medium leading-snug text-[#FAF9F6] shadow-lg group-hover:block group-focus-within:block"
      >
        {tooltip}
      </span>
    </span>
  );
}

interface AnalyticsData {
  disclaimer: string;
  byExam: Array<{
    examId: number;
    examName: string;
    subjectName: string;
    grantedClicks: number;
    deniedClicks: number;
    lastAccessedAt: string | null;
  }>;
  byClass: Array<{
    classId: number;
    className: string;
    grantedClicks: number;
  }>;
}

export function AnalyticsClient() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/operator/analytics", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">Statistik Akses Portal</h1>
        <SkeletonList rows={3} />
      </div>
    );
  }

  const totalGranted = data.byExam.reduce((acc, r) => acc + r.grantedClicks, 0);
  const totalDenied = data.byExam.reduce((acc, r) => acc + r.deniedClicks, 0);
  const maxClassClicks = Math.max(
    1,
    ...data.byClass.map((c) => c.grantedClicks)
  );
  const maxExamClicks = Math.max(
    1,
    ...data.byExam.map((e) => e.grantedClicks + e.deniedClicks)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24181C]">
          Statistik Akses Ujian
        </h1>
        <p className="text-sm text-[#5B524B]">
          Pemantauan jumlah klik membuka link ujian secara aman.
        </p>
      </div>

      {/* Summary Cards with Plain Language & Explanations */}
      <section aria-label="Ringkasan Akses Ujian" className="grid gap-3.5 sm:grid-cols-2">
        <div className="rounded-[24px] bg-[#FAF9F6] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#24181C]">
              <MetricTooltipBadge
                label="Akses Berhasil"
                tooltip={LABEL_SUCCESS_TOOLTIP}
              />
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#C2E14A] text-[#1F1618]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 tabular-nums text-3xl font-extrabold text-[#24181C]">
            {totalGranted}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#5B524B]">
            {LABEL_SUCCESS_TOOLTIP}
          </p>
        </div>

        <div className="rounded-[24px] bg-[#FAF9F6] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#24181C]">
              <MetricTooltipBadge
                label="Akses Ditolak"
                tooltip={LABEL_DENIED_TOOLTIP}
              />
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1E4343] text-[#FAF9F6]">
              <XCircle className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 tabular-nums text-3xl font-extrabold text-[#1E4343]">
            {totalDenied}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#5B524B]">
            {LABEL_DENIED_TOOLTIP}
          </p>
        </div>
      </section>

      {/* Reference Image 3 Dot-Matrix Summary Card */}
      <section className="rounded-[28px] bg-[#FAF9F6] p-5 sm:p-6">
        <div className="text-xs font-bold text-[#5B524B]">
          <MetricTooltipBadge
            label="Akses Berhasil per Kelas"
            tooltip={LABEL_SUCCESS_TOOLTIP}
          />
        </div>
        <p className="mt-1 tabular-nums text-4xl font-extrabold text-[#24181C]">
          {totalGranted}
        </p>

        {/* Dot-Matrix Bar Chart per Class (Reference Image 3!) */}
        <div
          aria-label="Grafik dot-matrix klik per kelas"
          className="mt-5 grid grid-cols-9 gap-2 sm:gap-3"
        >
          {data.byClass.slice(0, 9).map((c) => {
            const totalDots = 6;
            const filled =
              c.grantedClicks === 0
                ? 0
                : Math.max(
                    1,
                    Math.round((c.grantedClicks / maxClassClicks) * totalDots)
                  );
            return (
              <div key={c.classId} className="flex flex-col items-center gap-1.5">
                <div className="flex flex-col-reverse gap-1">
                  {Array.from({ length: totalDots }).map((_, dotIdx) => (
                    <span
                      key={dotIdx}
                      className={`h-4 w-4 rounded-full sm:h-6 sm:w-6 ${
                        dotIdx < filled ? "bg-[#F19B43]" : "bg-[#EFECE6]"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-extrabold text-[#5B524B]">
                  {c.className}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Stacked Pill Bars per Exam (Reference Image 3!) */}
      <section className="rounded-[28px] bg-[#FAF9F6] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#24181C]">
            Distribusi Akses per Jadwal
          </h2>
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-[#5B524B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C2E14A]" />
              <MetricTooltipBadge
                label="Akses Berhasil"
                tooltip={LABEL_SUCCESS_TOOLTIP}
              />
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#1E4343]" />
              <MetricTooltipBadge
                label="Akses Ditolak"
                tooltip={LABEL_DENIED_TOOLTIP}
              />
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {data.byExam.slice(0, 8).map((row) => {
            const total = row.grantedClicks + row.deniedClicks;
            const grantedPct = Math.round((row.grantedClicks / maxExamClicks) * 100);
            const deniedPct = Math.round((row.deniedClicks / maxExamClicks) * 100);
            return (
              <div key={row.examId} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-bold text-[#24181C]">
                    {row.examName}
                  </span>
                  <span className="shrink-0 tabular-nums font-extrabold text-[#5B524B]">
                    {total} klik
                  </span>
                </div>
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#EFECE6] p-0.5 gap-0.5">
                  {row.grantedClicks > 0 && (
                    <div
                      style={{ width: `${Math.max(4, grantedPct)}%` }}
                      className="h-full rounded-full bg-[#C2E14A]"
                    />
                  )}
                  {row.deniedClicks > 0 && (
                    <div
                      style={{ width: `${Math.max(4, deniedPct)}%` }}
                      className="h-full rounded-full bg-[#1E4343]"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex items-start gap-3 rounded-[24px] bg-[#FAF9F6] p-4 text-sm text-[#5B524B]">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#CEB6EC] text-[#24181C]">
          <Info className="h-4 w-4" aria-hidden="true" />
        </div>
        <p className="text-xs leading-relaxed">
          {data.disclaimer || DEFAULT_DISCLAIMER}
        </p>
      </div>

      {/* Detailed Table (Desktop) & Cards (Mobile) */}
      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-[#24181C]">
          Rincian Klik per Ujian
        </h2>

        <div className="space-y-3 sm:hidden">
          {data.byExam.map((row) => (
            <div
              key={row.examId}
              className="rounded-[24px] bg-[#FAF9F6] p-4 space-y-2"
            >
              <p className="text-xs font-bold text-[#5B524B]">
                {row.subjectName}
              </p>
              <h3 className="text-sm font-extrabold text-[#24181C]">
                {row.examName}
              </h3>
              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="font-extrabold text-[#1E4343]">
                  Akses Berhasil: {row.grantedClicks}
                </span>
                <span className="font-bold text-[#991B1B]">
                  Akses Ditolak: {row.deniedClicks}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto rounded-[28px] bg-[#FAF9F6] p-2 sm:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-[#EFECE6] text-xs font-extrabold text-[#5B524B]">
              <tr>
                <th className="p-3">Ujian</th>
                <th className="p-3">Mata Pelajaran</th>
                <th className="p-3">
                  <MetricTooltipBadge
                    label="Akses Berhasil"
                    tooltip={LABEL_SUCCESS_TOOLTIP}
                  />
                </th>
                <th className="p-3">
                  <MetricTooltipBadge
                    label="Akses Ditolak"
                    tooltip={LABEL_DENIED_TOOLTIP}
                  />
                </th>
                <th className="p-3">Akses Terakhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {data.byExam.map((row) => (
                <tr key={row.examId}>
                  <td className="p-3 font-bold text-[#24181C]">{row.examName}</td>
                  <td className="p-3 text-xs text-[#5B524B]">{row.subjectName}</td>
                  <td className="p-3 tabular-nums font-extrabold text-[#1E4343]">
                    {row.grantedClicks}
                  </td>
                  <td className="p-3 tabular-nums font-bold text-[#991B1B]">
                    {row.deniedClicks}
                  </td>
                  <td className="p-3 text-xs tabular-nums text-[#5B524B]">
                    {row.lastAccessedAt
                      ? new Date(row.lastAccessedAt).toLocaleString("id-ID", {
                          timeZone: "Asia/Jakarta",
                        }) + " WIB"
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
