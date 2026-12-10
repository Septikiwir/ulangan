"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  SkeletonList,
  Textarea,
} from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";

interface AnnouncementRow {
  id: number;
  title: string;
  content: string;
  priority: "INFO" | "WARNING" | "EMERGENCY";
  audienceType: "ALL" | "GRADE" | "CLASS";
  isActive: boolean;
  targetGradeLevels: string[];
  targetClassIds: number[];
  publishAt: string;
}

export function AnnouncementsManagerClient() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<AnnouncementRow[]>([]);
  const [classes, setClasses] = useState<Array<{ id: number; name: string; gradeLevel: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<"INFO" | "WARNING" | "EMERGENCY">("INFO");
  const [audienceType, setAudienceType] = useState<"ALL" | "GRADE" | "CLASS">("ALL");
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [annRes, clsRes] = await Promise.all([
        fetch("/api/operator/announcements", { cache: "no-store" }),
        fetch("/api/operator/classes", { cache: "no-store" }),
      ]);
      const annJson = await annRes.json();
      const clsJson = await clsRes.json();
      setRows(annJson.announcements ?? []);
      setClasses(clsJson.classes ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const distinctGrades = Array.from(new Set(classes.map((c) => c.gradeLevel)));

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/operator/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          priority,
          audienceType,
          targetGradeLevels: audienceType === "GRADE" ? selectedGrades : [],
          targetClassIds: audienceType === "CLASS" ? selectedClassIds : [],
          isActive: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal membuat pengumuman.", "error");
        return;
      }
      showToast("Pengumuman diterbitkan dan disiarkan ke portal siswa.", "success");
      setModalOpen(false);
      setTitle("");
      setContent("");
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(row: AnnouncementRow) {
    const res = await fetch(`/api/operator/announcements/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !row.isActive }),
    });
    if (res.ok) {
      showToast(row.isActive ? "Pengumuman dinonaktifkan." : "Pengumuman diaktifkan.", "success");
      await loadData();
    }
  }

  async function handleDelete(id: number) {
    const res = await fetch(`/api/operator/announcements/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showToast("Pengumuman dihapus.", "success");
      await loadData();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">
            Pengumuman Sekolah
          </h1>
          <p className="text-sm text-[#5B524B]">
            Kirim pengumuman perubahan jadwal, gangguan, atau instruksi khusus.
          </p>
        </div>
        <Button type="button" variant="lime" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Buat Pengumuman
        </Button>
      </div>

      {loading ? (
        <SkeletonList rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="Belum ada pengumuman"
          description="Buat pengumuman penting untuk ditampilkan di portal siswa."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <article
              key={r.id}
              className="rounded-[28px] bg-[#FAF9F6] p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                        r.priority === "EMERGENCY"
                          ? "bg-[#FEE2E2] text-[#991B1B]"
                          : r.priority === "WARNING"
                            ? "bg-[#FEF0D6] text-[#8C4A08]"
                            : "bg-[#CEB6EC] text-[#24181C]"
                      }`}
                    >
                      {r.priority}
                    </span>
                    <span className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-xs font-bold text-[#5B524B]">
                      Target: {r.audienceType}
                    </span>
                    <span
                      className={`text-xs font-extrabold ${
                        r.isActive ? "text-[#1E4343]" : "text-[#7A7068]"
                      }`}
                    >
                      {r.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <h2 className="mt-2 text-base font-extrabold text-[#24181C]">
                    {r.title}
                  </h2>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => toggleActive(r)}
                  >
                    {r.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDelete(r.id)}
                    aria-label={`Hapus pengumuman ${r.title}`}
                  >
                    <Trash2 className="h-4 w-4 text-[#B91C1C]" />
                  </Button>
                </div>
              </div>
              <p className="whitespace-pre-line text-sm text-[#5B524B]">
                {r.content}
              </p>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title="Buat Pengumuman Baru"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="ann-title" className="mb-1 block text-xs font-bold">
              Judul Pengumuman
            </label>
            <Input
              id="ann-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Perubahan Jam Ujian Bahasa Inggris"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ann-prio" className="mb-1 block text-xs font-bold">
                Prioritas
              </label>
              <Select
                id="ann-prio"
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as "INFO" | "WARNING" | "EMERGENCY")
                }
              >
                <option value="INFO">Informasi</option>
                <option value="WARNING">Peringatan</option>
                <option value="EMERGENCY">Darurat</option>
              </Select>
            </div>
            <div>
              <label htmlFor="ann-aud" className="mb-1 block text-xs font-bold">
                Target Penerima
              </label>
              <Select
                id="ann-aud"
                value={audienceType}
                onChange={(e) =>
                  setAudienceType(e.target.value as "ALL" | "GRADE" | "CLASS")
                }
              >
                <option value="ALL">Semua Siswa</option>
                <option value="GRADE">Tingkatan Tertentu</option>
                <option value="CLASS">Kelas Tertentu</option>
              </Select>
            </div>
          </div>

          {audienceType === "GRADE" && (
            <div>
              <span className="mb-1.5 block text-xs font-bold">
                Pilih Tingkatan
              </span>
              <div className="flex flex-wrap gap-3">
                {distinctGrades.map((g) => (
                  <label key={g} className="flex items-center gap-1.5 text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={selectedGrades.includes(g)}
                      onChange={() =>
                        setSelectedGrades((prev) =>
                          prev.includes(g)
                            ? prev.filter((x) => x !== g)
                            : [...prev, g]
                        )
                      }
                      className="h-4 w-4 accent-[#382429]"
                    />
                    Tingkat {g}
                  </label>
                ))}
              </div>
            </div>
          )}

          {audienceType === "CLASS" && (
            <div>
              <span className="mb-1.5 block text-xs font-bold">Pilih Kelas</span>
              <div className="grid grid-cols-3 gap-2">
                {classes.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5 text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={selectedClassIds.includes(c.id)}
                      onChange={() =>
                        setSelectedClassIds((prev) =>
                          prev.includes(c.id)
                            ? prev.filter((x) => x !== c.id)
                            : [...prev, c.id]
                        )
                      }
                      className="h-4 w-4 accent-[#382429]"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="ann-content" className="mb-1 block text-xs font-bold">
              Isi Pengumuman
            </label>
            <Textarea
              id="ann-content"
              required
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="lime" disabled={saving}>
              {saving ? "Menerbitkan..." : "Terbitkan Pengumuman"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
