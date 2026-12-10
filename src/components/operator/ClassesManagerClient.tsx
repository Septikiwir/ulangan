"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Upload, Archive, Trash2, Edit3 } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  SkeletonList,
} from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";

interface ClassRow {
  id: number;
  academicYearId: number;
  academicYearName: string;
  name: string;
  gradeLevel: string;
  isActive: boolean;
  archivedAt: string | null;
}

export function ClassesManagerClient() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<ClassRow[]>([]);
  const [years, setYears] = useState<Array<{ id: number; name: string; isActive: boolean }>>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [name, setName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("VII");
  const [yearId, setYearId] = useState<number>(0);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("name,grade_level\nVII D,VII\nVIII D,VIII");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ClassRow | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [clsRes, setRes] = await Promise.all([
        fetch("/api/operator/classes", { cache: "no-store" }),
        fetch("/api/operator/settings", { cache: "no-store" }),
      ]);
      const clsJson = await clsRes.json();
      const setJson = await setRes.json();
      setRows(clsJson.classes ?? []);
      setYears(setJson.academicYears ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    setName("");
    setGradeLevel("VII");
    const active = years.find((y) => y.isActive) ?? years[0];
    setYearId(active?.id ?? 0);
    setIsActive(true);
    setModalOpen(true);
  }

  function openEdit(row: ClassRow) {
    setEditing(row);
    setName(row.name);
    setGradeLevel(row.gradeLevel);
    setYearId(row.academicYearId);
    setIsActive(row.isActive);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(
        editing ? `/api/operator/classes/${editing.id}` : "/api/operator/classes",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            gradeLevel,
            academicYearId: yearId || undefined,
            isActive,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal menyimpan kelas.", "error");
        return;
      }
      showToast(editing ? "Kelas diperbarui." : "Kelas ditambahkan.", "success");
      setModalOpen(false);
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(row: ClassRow) {
    const res = await fetch(`/api/operator/classes/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archive: !row.archivedAt }),
    });
    if (res.ok) {
      showToast(row.archivedAt ? "Kelas dipulihkan." : "Kelas diarsipkan.", "success");
      await loadData();
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/operator/classes/${deleteTarget.id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      showToast(json.message || "Gagal menghapus kelas.", "error");
    } else {
      showToast(json.message || "Kelas dihapus.", "success");
      await loadData();
    }
    setDeleteTarget(null);
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    setImporting(true);
    try {
      let res: Response;
      if (selectedFile) {
        const fd = new FormData();
        fd.append("file", selectedFile);
        res = await fetch("/api/operator/classes/import", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/operator/classes/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ csvText }),
        });
      }
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Import kelas gagal.", "error");
        return;
      }
      showToast(
        `Import selesai: ${json.created} kelas dibuat, ${json.skipped} dilewati.`,
        "success"
      );
      setImportOpen(false);
      setSelectedFile(null);
      await loadData();
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">Manajemen Kelas</h1>
          <p className="text-sm text-[#5B524B]">
            Kelola rombongan belajar dinamis, status aktif, dan import CSV/Excel.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Import CSV / Excel
          </Button>
          <Button type="button" variant="lime" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Kelas
          </Button>
        </div>
      </div>

      {loading ? (
        <SkeletonList rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Belum ada kelas"
          description="Tambahkan kelas secara manual atau impor daftar kelas."
        />
      ) : (
        <div className="overflow-x-auto rounded-[28px] bg-[#FAF9F6] p-2">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-[#EFECE6] text-xs font-extrabold text-[#5B524B]">
              <tr>
                <th className="p-3">Nama Kelas</th>
                <th className="p-3">Tingkatan</th>
                <th className="p-3">Tahun Ajaran</th>
                <th className="p-3">Status</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-extrabold text-[#24181C]">{r.name}</td>
                  <td className="p-3 font-semibold">{r.gradeLevel}</td>
                  <td className="p-3 text-xs text-[#5B524B]">{r.academicYearName}</td>
                  <td className="p-3">
                    {r.archivedAt ? (
                      <span className="rounded-full bg-[#EAE6DD] px-2.5 py-0.5 text-xs font-bold text-[#5B524B]">
                        Diarsipkan
                      </span>
                    ) : r.isActive ? (
                      <span className="rounded-full bg-[#E7F4BA] px-2.5 py-0.5 text-xs font-bold text-[#1E4343]">
                        Aktif
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#FEF0D6] px-2.5 py-0.5 text-xs font-bold text-[#8C4A08]">
                        Nonaktif
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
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
                        variant="secondary"
                        onClick={() => toggleArchive(r)}
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {r.archivedAt ? "Pulihkan" : "Arsipkan"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeleteTarget(r)}
                        aria-label={`Hapus kelas ${r.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#B91C1C]" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? "Edit Kelas" : "Tambah Kelas Baru"}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="cls-name" className="mb-1 block text-xs font-bold">
              Nama Kelas
            </label>
            <Input
              id="cls-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: VIII D atau X IPA 1"
            />
          </div>
          <div>
            <label htmlFor="cls-grade" className="mb-1 block text-xs font-bold">
              Tingkatan
            </label>
            <Input
              id="cls-grade"
              required
              value={gradeLevel}
              onChange={(e) => setGradeLevel(e.target.value)}
              placeholder="Contoh: VII, VIII, IX, X, XI, XII"
            />
          </div>
          {!editing && years.length > 0 && (
            <div>
              <label htmlFor="cls-year" className="mb-1 block text-xs font-bold">
                Tahun Ajaran
              </label>
              <Select
                id="cls-year"
                value={yearId}
                onChange={(e) => setYearId(Number(e.target.value))}
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isActive ? "(Aktif)" : ""}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <label className="flex items-center gap-2 text-xs font-bold">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[#382429]"
            />
            Kelas aktif (tampil di portal siswa)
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

      <Modal
        open={importOpen}
        title="Import Kelas dari CSV atau Excel (.xlsx)"
        onClose={() => setImportOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleImport} className="space-y-4">
          <div>
            <label htmlFor="cls-file" className="mb-1 block text-xs font-bold">
              Unggah File (.csv atau .xlsx, kolom 1: Nama Kelas, kolom 2: Tingkatan)
            </label>
            <input
              id="cls-file"
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-[#5B524B]"
            />
          </div>
          {!selectedFile && (
            <div>
              <label htmlFor="cls-csv" className="mb-1 block text-xs font-bold">
                Atau Tempel Data CSV Langsung
              </label>
              <textarea
                id="cls-csv"
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-[16px] border border-[#E0D9CE] bg-white p-3 font-mono text-xs"
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setImportOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="lime" disabled={importing}>
              {importing ? "Mengimpor..." : "Jalankan Import"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Kelas?"
        message={`Kelas "${deleteTarget?.name}" akan dihapus. Jika masih memiliki jadwal ujian aktif, penghapusan langsung akan ditolak demi keamanan integritas jadwal.`}
        confirmLabel="Hapus"
        danger
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
