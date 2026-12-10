"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  Users,
  BookOpen,
  BarChart3,
  LogOut,
  Menu,
  X,
  ExternalLink,
  Clock,
} from "lucide-react";
import { clsx } from "clsx";
import { formatWibClock } from "@/lib/client-format";
import { useToast } from "@/components/ui/ToastProvider";

const NAV_ITEMS = [
  { href: "/operator/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/operator/exams", label: "Jadwal Ujian", Icon: ClipboardList },
  { href: "/operator/calendar", label: "Kalender", Icon: CalendarDays },
  { href: "/operator/classes", label: "Kelas", Icon: Users },
  { href: "/operator/subjects", label: "Mata Pelajaran", Icon: BookOpen },
  { href: "/operator/analytics", label: "Statistik", Icon: BarChart3 },
];

export function OperatorShell({
  operatorName,
  operatorRole,
  initialServerTime,
  children,
}: {
  operatorName: string;
  operatorRole: string;
  initialServerTime: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [offsetMs] = useState(
    () => new Date(initialServerTime).getTime() - Date.now()
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    showToast("Sesi operator telah keluar.", "info");
    router.push("/operator/login");
    router.refresh();
  }

  const navContent = (
    <nav aria-label="Menu Operator" className="flex-1 space-y-1 p-3">
      {NAV_ITEMS.map(({ href, label, Icon }) => {
        const active =
          href === "/operator/dashboard"
            ? pathname === "/operator/dashboard" || pathname === "/operator"
            : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setMobileOpen(false)}
            className={clsx(
              "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-bold transition-colors",
              active
                ? "bg-[#382429] text-[#FAF9F6]"
                : "text-[#5B524B] hover:bg-[#EFECE6] hover:text-[#24181C]"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#EFECE6] text-[#24181C]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-[#FAF9F6] lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/school-crest.svg"
            alt="Logo"
            width={36}
            height={36}
            className="h-9 w-9 rounded-xl"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[#24181C]">
              Portal Operator
            </p>
            <p className="truncate text-xs font-medium text-[#5B524B]">
              {operatorName} ({operatorRole})
            </p>
          </div>
        </div>

        {navContent}

        <div className="border-t border-[#E0D9CE] p-3.5 space-y-2">
          <Link
            href="/"
            className="flex min-h-[42px] items-center justify-between rounded-full bg-[#EFECE6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#E4DFD5]"
          >
            <span>Lihat Portal Siswa</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[42px] w-full items-center gap-2 rounded-full px-4 text-left text-xs font-extrabold text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#24181C]/45"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col rounded-r-[28px] bg-[#FAF9F6]">
            <div className="flex items-center justify-between border-b border-[#E0D9CE] px-5 py-4">
              <span className="text-sm font-extrabold text-[#24181C]">
                Menu Operator
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Tutup menu"
                className="rounded-full bg-[#EAE6DD] p-2 text-[#24181C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {navContent}
            <div className="border-t border-[#E0D9CE] p-4 space-y-2">
              <Link
                href="/"
                className="flex min-h-[42px] items-center justify-between rounded-full bg-[#EFECE6] px-4 text-xs font-extrabold text-[#24181C]"
              >
                <span>Portal Siswa</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[42px] w-full items-center gap-2 rounded-full px-4 text-xs font-extrabold text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-28 lg:pb-8">
        <header className="flex items-center justify-between gap-2 px-4 pt-4 pb-2 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-full bg-[#FAF9F6] text-[#24181C] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 lg:hidden">
              <p className="truncate text-sm font-extrabold text-[#24181C]">
                Portal Operator
              </p>
              <p className="truncate text-[11px] font-medium text-[#5B524B]">
                {operatorName}
              </p>
            </div>
            <div className="hidden lg:inline-flex items-center gap-2 rounded-full bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-extrabold text-[#24181C]">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F19B43] text-[#24181C]">
                <Clock className="h-3 w-3" aria-hidden="true" />
              </span>
              <span className="tabular-nums whitespace-nowrap">
                {formatWibClock(nowMs + offsetMs)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FAF9F6] px-3 py-1.5 tabular-nums text-xs font-extrabold text-[#24181C] lg:hidden">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F19B43]" />
              {formatWibClock(nowMs + offsetMs)}
            </span>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-3 sm:px-6">{children}</main>

        {/* Mobile Floating Pill Bottom Nav for Quick Smartphone Operation */}
        <nav
          aria-label="Navigasi Cepat Operator"
          className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#24181C]/10 bg-[#FAF9F6]/95 px-3 py-2 shadow-[0_12px_32px_rgba(36,24,28,0.14)] backdrop-blur-md lg:hidden"
        >
          {[
            { href: "/operator/dashboard", label: "Dashboard", Icon: LayoutDashboard },
            { href: "/operator/exams", label: "Jadwal", Icon: ClipboardList },
            { href: "/operator/calendar", label: "Kalender", Icon: CalendarDays },
            { href: "/operator/analytics", label: "Statistik", Icon: BarChart3 },
          ].map(({ href, label, Icon }) => {
            const active =
              href === "/operator/dashboard"
                ? pathname === "/operator/dashboard" || pathname === "/operator"
                : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-label={label}
                className={clsx(
                  "flex min-h-[42px] min-w-[52px] items-center justify-center rounded-full",
                  active
                    ? "bg-[#382429] text-[#FAF9F6]"
                    : "text-[#8A8077] hover:text-[#24181C]"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
