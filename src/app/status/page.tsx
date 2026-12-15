import Link from "next/link";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { checkDatabaseHealth } from "@/db";

export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const health = await checkDatabaseHealth();
  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-6 sm:max-w-lg sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#FAF9F6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Kembali ke Portal Ujian
      </Link>

      <section className="mt-4 rounded-[28px] bg-[#FAF9F6] p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#C2E14A] text-[#1F1618]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-extrabold text-[#24181C]">
            Status Layanan & Exam Browser
          </h1>
        </div>

        <div className="mt-5 space-y-2.5 rounded-[20px] bg-[#EFECE6] p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#5B524B]">Status Database</span>
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#1E4343]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {health.ok ? `Terhubung (${health.driver})` : "Gangguan"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#5B524B]">Waktu</span>
            <span className="font-extrabold text-[#24181C] tabular-nums">
              {new Date().toLocaleString("id-ID", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
                timeZone: "Asia/Jakarta",
              })}{" "}
              WIB
            </span>
          </div>
        </div>

        <h2 className="mt-5 text-sm font-extrabold text-[#24181C]">
          Panduan Koneksi & WebView
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-[#5B524B]">
          <li>Pastikan perangkat terhubung ke jaringan Wi-Fi atau seluler sekolah.</li>
          <li>
            Portal mengarahkan langsung pada tab yang sama tanpa popup agar
            kompatibel penuh dengan Android WebView dan Safe Exam Browser.
          </li>
          <li>
            Jika status baru dibuka operator, halaman siswa otomatis diperbarui
            dalam hitungan detik.
          </li>
        </ul>
      </section>
    </main>
  );
}
