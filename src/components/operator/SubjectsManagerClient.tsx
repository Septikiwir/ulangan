"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Edit3, Trash2 } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadingOverlay,
  Modal,
  Select,
  SkeletonList,
} from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { SubjectIcon } from "@/components/student/SubjectIcon";

interface SubjectRow {
  id: number;
  name: string;
  code: string;
  icon: string | null;
  gradeLevel: string | null;
  isActive: boolean;
}

const ICONS = [
  { value: "", label: "Default (Dokumen)" },
  { value: "calculator", label: "Matematika / Kalkulator" },
  { value: "book-open", label: "Bahasa / Sastra" },
  { value: "languages", label: "Bahasa Asing" },
  { value: "flask-conical", label: "IPA / Sains" },
  { value: "globe", label: "IPS / Geografi" },
  { value: "shield-check", label: "PPKn / Etika" },
];

const CIRCLE_COLORS = [
  "bg-[#CEB6EC] text-[#24181C]",
  "bg-[#C2E14A] text-[#1F1618]",
  "bg-[#1E4343] text-[#FAF9F6]",
  "bg-[#F19B43] text-[#24181C]",
];

export function SubjectsManagerClient() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const hasLoadedRef = useRef(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectRow | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [icon, setIcon] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SubjectRow | null>(null);

  const loadData = useCallback(async () => {
    if (hasLoadedRef.current) setRefreshing(true);
    try {
      const res = await fetch("/api/operator/subjects", { cache: "no-store" });
      const json = await res.json();
      setRows(json.subjects ?? []);
      hasLoadedRef.current = true;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setName("");
    setCode("");
    setIcon("");
    setGradeLevel("");
    setIsActive(true);
    setModalOpen(true);
  }

  function openEdit(row: SubjectRow) {
    setEditing(row);
    setName(row.name);
    setCode(row.code);
    setIcon(row.icon || "");
    setGradeLevel(row.gradeLevel || "");
    setIsActive(row.isActive);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(
        editing ? `/api/operator/subjects/${editing.id}` : "/api/operator/subjects",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            code,
            icon: icon || null,
            gradeLevel: gradeLevel || null,
            isActive,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal menyimpan mata pelajaran.", "error");
        return;
      }
      showToast(
        editing ? "Mata pelajaran diperbarui." : "Mata pelajaran ditambahkan.",
        "success"
      );
      setModalOpen(false);
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/operator/subjects/${deleteTarget.id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.message || "Gagal menghapus mata pelajaran.", "error");
    } else {
      showToast(json.message || "Mata pelajaran dihapus.", "success");
      await loadData();
    }
    setDeleteTarget(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">
            Manajemen Mata Pelajaran
          </h1>
          <p className="text-sm text-[#5B524B]">
            Tambah dan kelola daftar mata pelajaran dinamis beserta kode dan ikon.
          </p>
        </div>
        <Button type="button" variant="lime" onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Mata Pelajaran
        </Button>
      </div>

      <div className="relative" aria-busy={loading || refreshing}>
        {refreshing && !loading ? (
          <LoadingOverlay label="Memuat mata pelajaran…" />
        ) : null}
        <div className={refreshing ? "opacity-60 transition-opacity" : "transition-opacity"}>
      {loading ? (
        <SkeletonList rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Belum ada mata pelajaran"
          description="Tambahkan mata pelajaran sebelum membuat jadwal ujian."
        />
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r, idx) => (
            <article
              key={r.id}
              className="flex flex-col justify-between rounded-[28px] bg-[#FAF9F6] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-full ${
                      CIRCLE_COLORS[idx % CIRCLE_COLORS.length]
                    }`}
                  >
                    <SubjectIcon icon={r.icon} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#5B524B]">
                      {r.code}
                      {r.gradeLevel ? ` • Tingkat ${r.gradeLevel}` : ""}
                    </p>
                    <h2 className="text-base font-extrabold text-[#24181C]">
                      {r.name}
                    </h2>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    r.isActive
                      ? "bg-[#E7F4BA] text-[#1E4343]"
                      : "bg-[#EAE6DD] text-[#5B524B]"
                  }`}
                >
                  {r.isActive ? "Aktif" : "Nonaktif"}
                </span>
              </div>
              <div className="mt-4 flex gap-2 border-t border-[#EFECE6] pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => openEdit(r)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setDeleteTarget(r)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                  Hapus
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? "Edit Mata Pelajaran" : "Tambah Mata Pelajaran"}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="subj-name" className="mb-1 block text-xs font-bold">
              Nama Mata Pelajaran
            </label>
            <Input
              id="subj-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Informatika"
            />
          </div>
          <div>
            <label htmlFor="subj-code" className="mb-1 block text-xs font-bold">
              Kode Mapel (Unik)
            </label>
            <Input
              id="subj-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Contoh: INF"
            />
          </div>
          <div>
            <label htmlFor="subj-icon" className="mb-1 block text-xs font-bold">
              Ikon (Opsional)
            </label>
            <Select
              id="subj-icon"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
            >
              {ICONS.map((ic) => (
                <option key={ic.value} value={ic.value}>
                  {ic.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="subj-grade" className="mb-1 block text-xs font-bold">
              Tingkatan Khusus (Opsional)
            </label>
            <Input
              id="subj-grade"
              value={gradeLevel}
              onChange={(e) => setGradeLevel(e.target.value)}
              placeholder="Kosongkan jika berlaku untuk semua tingkatan"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[#382429]"
            />
            Mata pelajaran aktif
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="lime" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan"}
            </Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Mata Pelajaran"
        message={`Hapus mata pelajaran "${deleteTarget?.name ?? ""}" secara permanen? Jika masih dipakai jadwal ujian, penghapusan akan ditolak — nonaktifkan saja lewat Edit.`}
        confirmLabel="Hapus Permanen"
        danger
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />

    </div>
  );
}
