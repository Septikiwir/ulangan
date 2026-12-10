"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowLeft, KeyRound, ShieldAlert } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";

export default function OperatorLoginPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetStep, setResetStep] = useState<"request" | "confirm">("request");
  const [resetLoading, setResetLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          ...(mfaRequired ? { mfaCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.mfaRequired) setMfaRequired(true);
        setError(data.error || "Gagal masuk. Periksa kredensial Anda.");
        return;
      }
      showToast("Berhasil masuk ke Portal Operator.", "success");
      router.push("/operator/dashboard");
      router.refresh();
    } catch {
      setError("Gagal menghubungi server autentikasi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetRequest(e: React.FormEvent) {
    e.preventDefault();
    setResetLoading(true);
    try {
      const res = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Gagal meminta reset password.", "error");
        return;
      }
      if (data.devResetToken) {
        setResetToken(data.devResetToken);
      }
      setResetStep("confirm");
      showToast(data.message || "Token reset password siap digunakan.", "info");
    } finally {
      setResetLoading(false);
    }
  }

  async function handleResetConfirm(e: React.FormEvent) {
    e.preventDefault();
    setResetLoading(true);
    try {
      const res = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Token reset tidak valid.", "error");
        return;
      }
      showToast("Password berhasil diperbarui. Silakan login.", "success");
      setResetOpen(false);
      setResetStep("request");
      setResetToken("");
      setNewPassword("");
    } finally {
      setResetLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#EFECE6] px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="mb-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#FAF9F6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Portal Siswa
        </Link>

        <main className="overflow-hidden rounded-[28px] bg-[#FAF9F6]">
          <div className="bg-[#382429] p-6 text-[#FAF9F6]">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#C2E14A] text-[#1F1618]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-white">
                  Login Operator Sekolah
                </h1>
                <p className="text-xs text-[#C7B9BD]">
                  Masuk untuk mengelola jadwal dan akses ujian.
                </p>
              </div>
            </div>
          </div>

          <div className="p-6">
            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-[16px] border border-[#FCA5A5] bg-[#FEE2E2] p-3.5 text-sm font-medium text-[#991B1B]"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="identifier"
                  className="mb-1.5 block text-xs font-bold text-[#24181C]"
                >
                  Username atau Email
                </label>
                <Input
                  id="identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="operator@sekolah.sch.id"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-bold text-[#24181C]"
                >
                  Password
                </label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password operator"
                />
              </div>

              {mfaRequired && (
                <div>
                  <label
                    htmlFor="mfaCode"
                    className="mb-1.5 block text-xs font-bold text-[#24181C]"
                  >
                    Kode Verifikasi MFA (6 Digit)
                  </label>
                  <Input
                    id="mfaCode"
                    name="mfaCode"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="lime"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? "Memverifikasi..." : "Masuk Dashboard"}
              </Button>
            </form>

            <div className="mt-5 flex items-center justify-between border-t border-[#E0D9CE] pt-4 text-xs">
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="inline-flex items-center gap-1.5 font-extrabold text-[#382429] hover:underline cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Lupa password?
              </button>
              <span className="text-[#5B524B]">Cookie HttpOnly Aktif</span>
            </div>
          </div>
        </main>
      </div>

      <Modal
        open={resetOpen}
        title="Reset Password Operator"
        onClose={() => setResetOpen(false)}
        maxWidth="max-w-md"
      >
        {resetStep === "request" ? (
          <form onSubmit={handleResetRequest} className="space-y-4">
            <p className="text-sm text-[#5B524B]">
              Masukkan email operator yang terdaftar untuk membuat token reset
              password sekali pakai.
            </p>
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1.5 block text-xs font-bold"
              >
                Email Operator
              </label>
              <Input
                id="reset-email"
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="operator@sekolah.sch.id"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setResetOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={resetLoading}>
                {resetLoading ? "Memproses..." : "Kirim Token Reset"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetConfirm} className="space-y-4">
            <div>
              <label
                htmlFor="reset-token"
                className="mb-1.5 block text-xs font-bold"
              >
                Token Reset
              </label>
              <Input
                id="reset-token"
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="reset-new-pw"
                className="mb-1.5 block text-xs font-bold"
              >
                Password Baru (minimal 8 karakter)
              </label>
              <Input
                id="reset-new-pw"
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setResetStep("request")}
              >
                Kembali
              </Button>
              <Button type="submit" variant="lime" disabled={resetLoading}>
                {resetLoading ? "Menyimpan..." : "Simpan Password Baru"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
