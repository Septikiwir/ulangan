"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, ArrowLeft, ShieldAlert } from "lucide-react";
import { Button, Input } from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";

export default function OperatorLoginPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);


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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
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
                  placeholder="pijah@smp4.mhs"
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

            <p className="mt-5 border-t border-[#E0D9CE] pt-4 text-xs text-[#5B524B]">
              Lupa password? Hubungi admin server untuk reset password operator.
            </p>
          </div>
        </main>
      </div>

    </div>
  );
}
