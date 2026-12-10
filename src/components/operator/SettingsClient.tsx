"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, ShieldCheck } from "lucide-react";
import { Button, Input, SkeletonList } from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";

interface SettingsPayload {
  settings: {
    id: number;
    schoolName: string;
    schoolLogoUrl: string;
    defaultTimezone: string;
    defaultOverrideExpiryMinutes: number;
    studentAuthEnabled: boolean;
  };
  academicYears: Array<{
    id: number;
    name: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
  }>;
  semesters: Array<{
    id: number;
    academicYearId: number;
    name: string;
    isActive: boolean;
  }>;
  allowedDomains: Array<{
    id: number;
    domain: string;
    label: string | null;
    isActive: boolean;
  }>;
}

export function SettingsClient() {
  const { showToast } = useToast();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [schoolName, setSchoolName] = useState("");
  const [expiryMins, setExpiryMins] = useState(180);
  const [savingSettings, setSavingSettings] = useState(false);

  const [newDomain, setNewDomain] = useState("");
  const [newDomainLabel, setNewDomainLabel] = useState("");

  const [yearName, setYearName] = useState("");
  const [yearStart, setYearStart] = useState("2027-07-12");
  const [yearEnd, setYearEnd] = useState("2028-06-20");

  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaSetupSecret, setMfaSetupSecret] = useState<string | null>(null);
  const [mfaOtpUri, setMfaOtpUri] = useState<string | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [setRes, meRes] = await Promise.all([
        fetch("/api/operator/settings", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      const setJson: SettingsPayload = await setRes.json();
      const meJson = await meRes.json();
      setData(setJson);
      if (setJson.settings) {
        setSchoolName(setJson.settings.schoolName);
        setExpiryMins(setJson.settings.defaultOverrideExpiryMinutes);
      }
      if (meJson.user) {
        setMfaEnabled(Boolean(meJson.user.mfaEnabled));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveGeneralSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/operator/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName,
          defaultOverrideExpiryMinutes: expiryMins,
        }),
      });
      if (res.ok) {
        showToast("Pengaturan portal diperbarui.", "success");
        await loadAll();
      } else {
        showToast("Gagal memperbarui pengaturan.", "error");
      }
    } finally {
      setSavingSettings(false);
    }
  }

  async function addDomain(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/operator/allowed-domains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain: newDomain, label: newDomainLabel }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Gagal menambah domain.", "error");
      return;
    }
    showToast("Domain ditambahkan ke allowlist.", "success");
    setNewDomain("");
    setNewDomainLabel("");
    await loadAll();
  }

  async function removeDomain(id: number) {
    const res = await fetch(`/api/operator/allowed-domains/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showToast("Domain dihapus dari allowlist.", "success");
      await loadAll();
    }
  }

  async function createAcademicYear(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/operator/academic-years", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: yearName,
        startDate: yearStart,
        endDate: yearEnd,
        activate: true,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Gagal membuat tahun ajaran.", "error");
      return;
    }
    showToast("Tahun ajaran baru ditambahkan dan diaktifkan.", "success");
    setYearName("");
    await loadAll();
  }

  async function activateSemester(semesterId: number) {
    const res = await fetch(`/api/operator/semesters/${semesterId}/activate`, {
      method: "POST",
    });
    if (res.ok) {
      showToast("Semester aktif diperbarui.", "success");
      await loadAll();
    }
  }

  async function initMfaSetup() {
    const res = await fetch("/api/auth/mfa/setup", { method: "POST" });
    const json = await res.json();
    if (res.ok) {
      setMfaSetupSecret(json.secret);
      setMfaOtpUri(json.otpauthUri);
    }
  }

  async function enableMfa(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/mfa/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true, code: mfaVerifyCode }),
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.error || "Kode OTP salah.", "error");
      return;
    }
    showToast("MFA TOTP aktif untuk akun Anda.", "success");
    setMfaEnabled(true);
    setMfaSetupSecret(null);
    setMfaOtpUri(null);
    setMfaVerifyCode("");
  }

  async function disableMfa() {
    const res = await fetch("/api/auth/mfa/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    if (res.ok) {
      showToast("MFA dinonaktifkan.", "info");
      setMfaEnabled(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">Pengaturan Sistem</h1>
        <SkeletonList rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24181C]">Pengaturan Sistem</h1>
        <p className="text-sm text-[#5B524B]">
          Identitas sekolah, tahun ajaran/semester, domain allowlist, dan keamanan MFA.
        </p>
      </div>

      {/* School Profile & Override Policy */}
      <form
        onSubmit={saveGeneralSettings}
        className="rounded-[28px] bg-[#FAF9F6] p-5 sm:p-6 space-y-4"
      >
        <h2 className="text-base font-extrabold text-[#24181C]">
          Identitas Sekolah & Kebijakan Override
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-school" className="mb-1 block text-xs font-bold">
              Nama Sekolah
            </label>
            <Input
              id="set-school"
              required
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="set-expiry" className="mb-1 block text-xs font-bold">
              Batas Kedaluwarsa Default FORCE_OPEN (menit)
            </label>
            <Input
              id="set-expiry"
              type="number"
              min={5}
              max={1440}
              required
              value={expiryMins}
              onChange={(e) => setExpiryMins(Number(e.target.value))}
            />
          </div>
        </div>
        <Button type="submit" variant="lime" disabled={savingSettings}>
          {savingSettings ? "Menyimpan..." : "Simpan Pengaturan"}
        </Button>
      </form>

      {/* Academic Years & Semesters */}
      <section className="rounded-[28px] bg-[#FAF9F6] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-extrabold text-[#24181C]">
          Tahun Ajaran & Semester Aktif
        </h2>
        <div className="space-y-3">
          {data.academicYears.map((y) => {
            const yearSems = data.semesters.filter((s) => s.academicYearId === y.id);
            return (
              <div
                key={y.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-[#EFECE6] p-4"
              >
                <div>
                  <p className="text-sm font-extrabold text-[#24181C]">
                    {y.name}{" "}
                    {y.isActive && (
                      <span className="ml-1 rounded-full bg-[#C2E14A] px-2.5 py-0.5 text-xs text-[#1F1618]">
                        Aktif
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-[#5B524B]">
                    {y.startDate} s.d. {y.endDate}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {yearSems.map((s) => (
                    <Button
                      key={s.id}
                      type="button"
                      size="sm"
                      variant={s.isActive ? "primary" : "secondary"}
                      onClick={() => activateSemester(s.id)}
                    >
                      Semester {s.name} {s.isActive ? "(Aktif)" : ""}
                    </Button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={createAcademicYear}
          className="grid gap-3 border-t border-[#EFECE6] pt-4 sm:grid-cols-4"
        >
          <Input
            placeholder="Tahun (mis. 2027/2028)"
            required
            value={yearName}
            onChange={(e) => setYearName(e.target.value)}
          />
          <Input
            type="date"
            required
            value={yearStart}
            onChange={(e) => setYearStart(e.target.value)}
          />
          <Input
            type="date"
            required
            value={yearEnd}
            onChange={(e) => setYearEnd(e.target.value)}
          />
          <Button type="submit" variant="lime">
            <Plus className="h-4 w-4" />
            Tambah & Aktifkan
          </Button>
        </form>
      </section>

      {/* Allowed Domains */}
      <section className="rounded-[28px] bg-[#FAF9F6] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-extrabold text-[#24181C]">
          Domain Allowlist Tautan Ujian (Anti-Open Redirect)
        </h2>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {data.allowedDomains.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between rounded-[16px] bg-[#EFECE6] px-4 py-2.5 text-sm"
            >
              <div>
                <p className="font-extrabold text-[#24181C]">{d.domain}</p>
                {d.label && <p className="text-xs text-[#5B524B]">{d.label}</p>}
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => removeDomain(d.id)}
                aria-label={`Hapus domain ${d.domain}`}
              >
                <Trash2 className="h-4 w-4 text-[#B91C1C]" />
              </Button>
            </div>
          ))}
        </div>

        <form onSubmit={addDomain} className="grid gap-3 sm:grid-cols-3">
          <Input
            placeholder="Domain (mis. cbt.sekolah.sch.id)"
            required
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
          />
          <Input
            placeholder="Label platform (opsional)"
            value={newDomainLabel}
            onChange={(e) => setNewDomainLabel(e.target.value)}
          />
          <Button type="submit" variant="lime">Tambah Domain</Button>
        </form>
      </section>

      {/* Operator TOTP MFA */}
      <section className="rounded-[28px] bg-[#FAF9F6] p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#CEB6EC] text-[#24181C]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-extrabold text-[#24181C]">
            Autentikasi Dua Faktor (MFA TOTP)
          </h2>
        </div>
        <p className="text-sm text-[#5B524B]">
          Status saat ini:{" "}
          <strong className="text-[#24181C]">
            {mfaEnabled ? "Aktif" : "Belum Diaktifkan"}
          </strong>
        </p>

        {mfaEnabled ? (
          <Button type="button" variant="danger" size="sm" onClick={disableMfa}>
            Nonaktifkan MFA
          </Button>
        ) : mfaSetupSecret ? (
          <form onSubmit={enableMfa} className="space-y-3 rounded-[20px] bg-[#EFECE6] p-4">
            <p className="text-xs text-[#5B524B]">
              Tambahkan secret Base32 ini ke Google Authenticator / Authy:
            </p>
            <p className="font-mono text-sm font-extrabold text-[#24181C]">
              {mfaSetupSecret}
            </p>
            {mfaOtpUri && (
              <p className="break-all font-mono text-[11px] text-[#7A7068]">
                {mfaOtpUri}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Kode 6 digit dari aplikasi"
                maxLength={6}
                required
                value={mfaVerifyCode}
                onChange={(e) => setMfaVerifyCode(e.target.value)}
                className="max-w-xs"
              />
              <Button type="submit" variant="lime">Verifikasi & Aktifkan</Button>
            </div>
          </form>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={initMfaSetup}>
            Siapkan MFA TOTP
          </Button>
        )}
      </section>
    </div>
  );
}
