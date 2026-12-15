import Link from "next/link";
import { ArrowLeft, ArrowRight, Calendar, Clock } from "lucide-react";
import { getRuntimeDb } from "@/lib/runtime";
import { getPublicExamDetail } from "@/services/public-portal";
import { formatJakartaDate, formatJakartaTimeRange } from "@/lib/scheduling";
import { StatusBadge } from "@/components/ui/Primitives";
import { SubjectIcon } from "@/components/student/SubjectIcon";

export const dynamic = "force-dynamic";

export default async function PublicExamDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ publicId: string }>;
  searchParams: Promise<{ classId?: string }>;
}) {
  const { publicId } = await params;
  const sp = await searchParams;
  const classId = sp.classId ? Number(sp.classId) : null;
  const db = await getRuntimeDb();
  const { exam, serverTime } = await getPublicExamDetail(db, {
    publicId,
    classId: classId && Number.isInteger(classId) ? classId : null,
  });

  if (!exam) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center bg-[#EFECE6] px-4 py-10">
        <div className="rounded-[28px] bg-[#FAF9F6] p-6">
          <h1 className="text-lg font-extrabold text-[#24181C]">
            Detail Ujian Tidak Ditemukan
          </h1>
          <p className="mt-2 text-sm text-[#5B524B]">
            Jadwal ujian tidak ditemukan atau tidak berlaku untuk kelas yang
            dipilih.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#382429] px-5 text-sm font-extrabold text-[#FAF9F6]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Kembali ke Portal Ujian
          </Link>
        </div>
      </main>
    );
  }

  const startDate = new Date(exam.startAt);
  const endDate = new Date(exam.endAt);
  const accessUrl = `/exam/${encodeURIComponent(exam.publicId)}/access${
    classId ? `?classId=${classId}` : ""
  }`;
  const isEnded =
    exam.effectiveStatus === "CLOSED" && exam.reasonCode === "ENDED";
  const isClosedManual = exam.effectiveStatus === "CLOSED" && !isEnded;
  const statusNote = isEnded
    ? "Ujian telah selesai. Jika kamu belum sempat mengerjakan, hubungi gurumu untuk meminta kesempatan susulan."
    : isClosedManual
      ? "Ujian sedang ditutup oleh guru. Hubungi gurumu jika kamu merasa seharusnya sudah bisa mengerjakan."
      : null;
  const disabledLabel =
    exam.effectiveStatus === "SCHEDULED"
      ? "Belum Mulai"
      : isEnded
        ? "Sudah Selesai"
        : "Ditutup";

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6 sm:max-w-lg sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#FAF9F6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Kembali ke Daftar Ujian
      </Link>

      <article className="mt-4 rounded-[28px] bg-[#382429] p-6 text-[#FAF9F6]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#CEB6EC] text-[#24181C]">
            <SubjectIcon icon={exam.subjectIcon} />
          </div>
          <StatusBadge status={exam.effectiveStatus} reasonCode={exam.reasonCode} darkSurface />
        </div>

        <p className="mt-4 text-xs font-semibold text-[#C7B9BD]">
          {exam.subjectName} ({exam.subjectCode})
        </p>
        <h1 className="mt-1 text-2xl font-extrabold leading-snug text-white">
          {exam.name}
        </h1>

        <dl className="mt-5 grid gap-3 rounded-[20px] bg-[#4A3238] p-4 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-4 w-4 text-[#C2E14A]" aria-hidden="true" />
            <div>
              <dt className="text-xs text-[#C7B9BD]">Tanggal</dt>
              <dd className="font-bold text-white">
                {formatJakartaDate(startDate, exam.timezone)}
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 text-[#F19B43]" aria-hidden="true" />
            <div>
              <dt className="text-xs text-[#C7B9BD]">Jam Akses</dt>
              <dd className="font-bold text-white tabular-nums">
                {formatJakartaTimeRange(startDate, endDate, exam.timezone)}
              </dd>
            </div>
          </div>
        </dl>

        {(statusNote || exam.description) && (
          <div className="mt-4 rounded-[20px] bg-[#4A3238] p-4">
            <h2 className="text-xs font-bold text-[#C7B9BD]">
              Instruksi Tambahan
            </h2>
            <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-[#FAF9F6]">
              {statusNote ?? exam.description}
            </p>
          </div>
        )}

        <div className="mt-4">
          <h2 className="text-xs font-bold text-[#C7B9BD]">Kelas Peserta</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {exam.classes.map((c) => (
              <span
                key={c.id}
                className="rounded-full bg-[#4A3238] px-3 py-1 text-xs font-bold text-white"
              >
                {c.name}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-6">
          {exam.accessible ? (
            <a
              href={accessUrl}
              target="_self"
              className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#C2E14A] px-5 py-3 text-base font-extrabold text-[#1F1618] hover:bg-[#B4D43A]"
            >
              <span>Masuk Ujian</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[50px] w-full cursor-not-allowed items-center justify-center rounded-full bg-[#5B454B] px-5 text-sm font-bold text-[#D9CED1]"
            >
              {disabledLabel}
            </button>
          )}
          <p className="mt-3 text-center text-xs text-[#C7B9BD] tabular-nums">
            Waktu:{" "}
            {new Date(serverTime).toLocaleTimeString("id-ID", {
              timeZone: "Asia/Jakarta",
            })}{" "}
            WIB
          </p>
        </div>
      </article>
    </main>
  );
}
