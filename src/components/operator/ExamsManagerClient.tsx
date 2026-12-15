"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  Play,
  Square,
  RotateCcw,
  Edit3,
  Archive,
  ExternalLink,
  Link2,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  Trash2,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  PublicationBadge,
  Select,
  SkeletonList,
  StatusBadge,
  Textarea,
} from "@/components/ui/Primitives";
import { useToast } from "@/components/ui/ToastProvider";
import {
  formatWibDateShort,
  formatWibTimeWindow,
  fromJakartaInputToUtcIso,
  toJakartaInputValue,
} from "@/lib/client-format";
import { compareGradeLevels } from "@/lib/scheduling";

interface ExamRow {
  id: number;
  publicId: string;
  name: string;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  semesterId: number;
  semesterName: string;
  description: string | null;
  targetUrl: string;
  startAt: string;
  endAt: string;
  timezone: string;
  publicationStatus: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  accessMode: "AUTO" | "FORCE_OPEN" | "FORCE_CLOSE";
  overrideExpiresAt: string | null;
  effectiveStatus: string;
  reasonCode?: string;
  accessible: boolean;
  classes: Array<{ id: number; name: string }>;
  clickCount: number;
}

interface RefData {
  classes: Array<{ id: number; name: string; gradeLevel: string; isActive: boolean }>;
  subjects: Array<{ id: number; name: string; code: string; isActive: boolean }>;
  semesters: Array<{ id: number; name: string; isActive: boolean }>;
}

export function ExamsManagerClient() {
  const { showToast } = useToast();

  const [exams, setExams] = useState<ExamRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [q, setQ] = useState("");
  const [pubFilter, setPubFilter] = useState("ALL");
  const [classFilter, setClassFilter] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);

  const [refs, setRefs] = useState<RefData>({
    classes: [],
    subjects: [],
    semesters: [],
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [bulkPending, setBulkPending] = useState<{
    action: "FORCE_OPEN" | "FORCE_CLOSE" | "AUTO" | "PUBLISH" | "ARCHIVE";
    label: string;
  } | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);

  const [manualPending, setManualPending] = useState<{
    exam: ExamRow;
    accessMode: "FORCE_OPEN" | "FORCE_CLOSE" | "AUTO";
  } | null>(null);
  const [manualLoading, setManualLoading] = useState(false);
  const [rescheduleExam, setRescheduleExam] = useState<ExamRow | null>(null);
  const [rescheduleStartLocal, setRescheduleStartLocal] = useState("");
  const [rescheduleEndLocal, setRescheduleEndLocal] = useState("");
  const [rescheduleSaving, setRescheduleSaving] = useState(false);
  const [deletePending, setDeletePending] = useState<ExamRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formName, setFormName] = useState("");
  const [formSubjectId, setFormSubjectId] = useState<number>(0);
  const [formClassIds, setFormClassIds] = useState<number[]>([]);
  const [formDescription, setFormDescription] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formStartLocal, setFormStartLocal] = useState("");
  const [formEndLocal, setFormEndLocal] = useState("");
  const [saving, setSaving] = useState(false);

  const [linkCheckResult, setLinkCheckResult] = useState<{
    reachable: boolean;
    message: string;
  } | null>(null);
  const [checkingLink, setCheckingLink] = useState(false);

  const loadRefs = useCallback(async () => {
    const [clsRes, subjRes, setRes] = await Promise.all([
      fetch("/api/operator/classes", { cache: "no-store" }),
      fetch("/api/operator/subjects", { cache: "no-store" }),
      fetch("/api/operator/settings", { cache: "no-store" }),
    ]);
    const clsJson = await clsRes.json();
    const subjJson = await subjRes.json();
    const setJson = await setRes.json();
    setRefs({
      classes: (clsJson.classes ?? []).filter(
        (c: { isActive: boolean }) => c.isActive
      ),
      subjects: (subjJson.subjects ?? []).filter(
        (s: { isActive: boolean }) => s.isActive
      ),
      semesters: setJson.semesters ?? [],
    });
  }, []);

  const loadExams = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      statusTag: pubFilter,
      includeArchived: String(includeArchived),
    });
    if (q.trim()) params.set("q", q.trim());
    if (classFilter) params.set("classId", classFilter);

    try {
      const res = await fetch(`/api/operator/exams?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Gagal mengambil daftar ujian");
      const json = await res.json();
      setExams(json.items ?? []);
      setTotal(json.total ?? 0);
    } catch {
      setError("Gagal memuat daftar jadwal ujian.");
    } finally {
      setLoading(false);
    }
  }, [page, pubFilter, q, classFilter, includeArchived]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  function openCreateModal() {
    setEditingId(null);
    setFormName("");
    setFormSubjectId(refs.subjects[0]?.id ?? 0);
    setFormClassIds([]);
    setFormDescription("");
    setFormUrl("https://docs.google.com/forms/d/e/");
    const now = Date.now();
    setFormStartLocal(toJakartaInputValue(new Date(now + 15 * 60_000).toISOString()));
    setFormEndLocal(toJakartaInputValue(new Date(now + 135 * 60_000).toISOString()));
    setLinkCheckResult(null);
    setModalOpen(true);
  }

  function openEditModal(exam: ExamRow) {
    setEditingId(exam.id);
    setFormName(exam.name);
    setFormSubjectId(exam.subjectId);
    setFormClassIds(exam.classes.map((c) => c.id));
    setFormDescription(exam.description || "");
    setFormUrl(exam.targetUrl);
    setFormStartLocal(toJakartaInputValue(exam.startAt));
    setFormEndLocal(toJakartaInputValue(exam.endAt));
    setLinkCheckResult(null);
    setModalOpen(true);
  }

  async function handleCheckLink() {
    setCheckingLink(true);
    setLinkCheckResult(null);
    try {
      const res = await fetch("/api/operator/exams/check-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: formUrl }),
      });
      const json = await res.json();
      setLinkCheckResult({
        reachable: Boolean(json.reachable),
        message: json.message || "Pemeriksaan selesai.",
      });
    } catch {
      setLinkCheckResult({
        reachable: false,
        message: "Gagal memeriksa link.",
      });
    } finally {
      setCheckingLink(false);
    }
  }

  async function handleSaveExam(e: React.FormEvent) {
    e.preventDefault();
    if (formClassIds.length === 0) {
      showToast("Pilih minimal satu kelas peserta.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: formName,
        subjectId: formSubjectId,
        classIds: formClassIds,
        description: formDescription || null,
        targetUrl: formUrl,
        startAt: fromJakartaInputToUtcIso(formStartLocal),
        endAt: fromJakartaInputToUtcIso(formEndLocal),
        timezone: "Asia/Jakarta",
      };
      if (!editingId) {
        payload.accessMode = "AUTO";
        // Status publikasi diatur otomatis: ujian baru langsung terbit terjadwal.
        payload.publicationStatus = "PUBLISHED";
        // Semester diatur otomatis mengikuti semester aktif.
        payload.semesterId =
          refs.semesters.find((sem) => sem.isActive)?.id ??
          refs.semesters[0]?.id;
      }

      const res = await fetch(
        editingId ? `/api/operator/exams/${editingId}` : "/api/operator/exams",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Gagal menyimpan jadwal ujian.", "error");
        return;
      }
      showToast(
        editingId ? "Jadwal ujian diperbarui." : "Jadwal ujian dibuat.",
        "success"
      );
      setModalOpen(false);
      await loadExams();
    } finally {
      setSaving(false);
    }
  }

  async function executeManualOverride() {
    if (!manualPending) return;
    const { exam, accessMode } = manualPending;
    setManualLoading(true);
    try {
      const res = await fetch(`/api/operator/exams/${exam.id}/override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessMode }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        showToast(j.error || "Gagal mengubah akses ujian.", "error");
        return;
      }
      showToast(
        accessMode === "FORCE_OPEN"
          ? `Akses ujian "${exam.subjectName}" berhasil dibuka manual.`
          : accessMode === "FORCE_CLOSE"
            ? `Akses ujian "${exam.subjectName}" berhasil ditutup manual.`
            : `Jadwal "${exam.subjectName}" dikembalikan ke mode otomatis.`,
        "success"
      );
      setManualPending(null);
      await loadExams();
    } catch {
      showToast("Terjadi gangguan koneksi saat mengubah status ujian.", "error");
    } finally {
      setManualLoading(false);
    }
  }

  async function handleArchive(examId: number) {
    const res = await fetch(`/api/operator/exams/${examId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicationStatus: "ARCHIVED" }),
    });
    if (!res.ok) {
      showToast("Gagal mengarsipkan jadwal.", "error");
      return;
    }
    showToast("Jadwal ujian diarsipkan.", "success");
    await loadExams();
  }

  function openReschedule(exam: ExamRow) {
    setRescheduleExam(exam);
    setRescheduleStartLocal(toJakartaInputValue(exam.startAt));
    setRescheduleEndLocal(toJakartaInputValue(exam.endAt));
  }

  async function executeReschedule() {
    if (!rescheduleExam) return;
    if (!rescheduleStartLocal || !rescheduleEndLocal) {
      showToast("Isi jam buka dan jam tutup baru.", "error");
      return;
    }
    if (rescheduleEndLocal <= rescheduleStartLocal) {
      showToast("Jam tutup harus setelah jam buka.", "error");
      return;
    }
    setRescheduleSaving(true);
    try {
      const res = await fetch(`/api/operator/exams/${rescheduleExam.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startAt: fromJakartaInputToUtcIso(rescheduleStartLocal),
          endAt: fromJakartaInputToUtcIso(rescheduleEndLocal),
          accessMode: "AUTO",
        }),
      });
      if (!res.ok) {
        showToast("Gagal menjadwal ulang ujian.", "error");
        return;
      }
      showToast("Jadwal ujian berhasil diubah (reschedule).", "success");
      setRescheduleExam(null);
      await loadExams();
    } catch {
      showToast("Terjadi gangguan koneksi saat reschedule.", "error");
    } finally {
      setRescheduleSaving(false);
    }
  }

  async function executeDelete() {
    if (!deletePending) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/operator/exams/${deletePending.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        showToast("Gagal menghapus jadwal ujian.", "error");
        return;
      }
      showToast("Jadwal ujian dihapus.", "success");
      setDeletePending(null);
      setSelectedIds((prev) => prev.filter((id) => id !== deletePending.id));
      await loadExams();
    } catch {
      showToast("Terjadi gangguan koneksi saat menghapus jadwal.", "error");
    } finally {
      setDeleteLoading(false);
    }
  }

  async function executeBulk() {
    if (!bulkPending || selectedIds.length === 0) return;
    setBulkLoading(true);
    try {
      const res = await fetch("/api/operator/exams/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examIds: selectedIds,
          action: bulkPending.action,
        }),
      });
      if (!res.ok) {
        showToast("Gagal menjalankan aksi massal.", "error");
        return;
      }
      showToast(
        `${selectedIds.length} jadwal ujian diperbarui (${bulkPending.label}).`,
        "success"
      );
      setSelectedIds([]);
      setBulkPending(null);
      await loadExams();
    } finally {
      setBulkLoading(false);
    }
  }

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllVisible = () => {
    if (selectedIds.length === exams.length && exams.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(exams.map((e) => e.id));
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">
            Manajemen Jadwal Ujian
          </h1>
          <p className="text-sm text-[#5B524B]">
            Atur jadwal otomatis, link ujian eksternal, dan kontrol akses manual.
          </p>
        </div>
        <Button type="button" variant="lime" onClick={openCreateModal}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Buat Jadwal Ujian
        </Button>
      </div>

      {/* Filters & Search */}
      <div className="grid gap-3 rounded-[24px] bg-[#FAF9F6] p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7068]"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder="Cari nama ujian..."
            aria-label="Cari nama ujian"
            className="bg-[#EFECE6] pl-10"
          />
        </div>
        <Select
          aria-label="Filter status ujian"
          value={pubFilter}
          onChange={(e) => {
            setPage(1);
            setPubFilter(e.target.value);
          }}
          className="bg-[#EFECE6]"
        >
          <option value="ALL">Semua Status</option>
          <option value="SELESAI">Selesai</option>
          <option value="BELUM_MULAI">Belum Mulai</option>
          <option value="DIBUKA">Dibuka</option>
          <option value="DRAF">Draf</option>
        </Select>
        <Select
          aria-label="Filter kelas"
          value={classFilter}
          onChange={(e) => {
            setPage(1);
            setClassFilter(e.target.value);
          }}
          className="bg-[#EFECE6]"
        >
          <option value="">Semua Kelas</option>
          {refs.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-xs font-bold text-[#5B524B] sm:col-span-4 cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="h-4 w-4 rounded accent-[#382429]"
          />
          Tampilkan jadwal yang sudah diarsipkan
        </label>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-[#382429] px-5 py-3.5 text-[#FAF9F6]">
          <p className="text-sm font-extrabold">
            {selectedIds.length} jadwal terpilih
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="lime"
              size="sm"
              onClick={() =>
                setBulkPending({ action: "FORCE_OPEN", label: "Buka Manual Massal" })
              }
            >
              Buka Manual
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={() =>
                setBulkPending({ action: "FORCE_CLOSE", label: "Tutup Manual Massal" })
              }
            >
              Tutup Manual
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setBulkPending({ action: "AUTO", label: "Kembalikan Otomatis" })
              }
            >
              Mode Otomatis
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setBulkPending({ action: "PUBLISH", label: "Publikasikan Massal" })
              }
            >
              Publikasikan
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setBulkPending({ action: "ARCHIVE", label: "Arsipkan Massal" })
              }
            >
              Arsipkan
            </Button>
          </div>
        </div>
      )}

      {error && (
        <ErrorBanner title="Kesalahan" message={error} onRetry={loadExams} />
      )}

      {loading ? (
        <SkeletonList rows={4} />
      ) : exams.length === 0 ? (
        <EmptyState
          title="Belum ada jadwal ujian yang cocok"
          description="Buat jadwal ujian baru atau sesuaikan kata kunci pencarian."
          action={
            <Button type="button" variant="lime" onClick={openCreateModal}>
              Buat Jadwal Pertama
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-[28px] bg-[#FAF9F6] p-2 lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[#EFECE6] text-xs font-extrabold text-[#5B524B]">
                <tr>
                  <th className="p-3">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua ujian"
                      checked={selectedIds.length === exams.length && exams.length > 0}
                      onChange={toggleAllVisible}
                      className="h-4 w-4 accent-[#382429]"
                    />
                  </th>
                  <th className="p-3">Nama Ujian</th>
                  <th className="p-3">Mapel</th>
                  <th className="p-3">Kelas</th>
                  <th className="p-3">Tanggal & Jam (WIB)</th>
                  <th className="p-3">Publikasi</th>
                  <th className="p-3">Status & Mode</th>
                  <th className="p-3">Klik</th>
                  <th className="p-3">Aksi Cepat & Kelola</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {exams.map((ex) => (
                  <tr key={ex.id} className="hover:bg-[#EFECE6]/50">
                    <td className="p-3 align-top">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${ex.name}`}
                        checked={selectedIds.includes(ex.id)}
                        onChange={() => toggleSelect(ex.id)}
                        className="mt-1 h-4 w-4 accent-[#382429]"
                      />
                    </td>
                    <td className="p-3 align-top">
                      <p className="font-extrabold text-[#24181C]">{ex.name}</p>
                      <p className="mt-0.5 text-xs text-[#5B524B]">
                        {ex.subjectName} • ID: {ex.publicId}
                      </p>
                    </td>
                    <td className="p-3 align-top text-xs font-bold text-[#24181C]">
                      {ex.subjectName}
                    </td>
                    <td className="p-3 align-top">
                      <div className="flex max-w-[160px] flex-wrap gap-1">
                        {ex.classes.map((c) => (
                          <span
                            key={c.id}
                            className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-xs font-bold text-[#24181C]"
                          >
                            {c.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3 align-top text-xs tabular-nums">
                      <p className="font-bold text-[#24181C]">
                        {formatWibDateShort(ex.startAt, ex.timezone)}
                      </p>
                      <p className="text-[#5B524B]">
                        {formatWibTimeWindow(ex.startAt, ex.endAt, ex.timezone)}
                      </p>
                    </td>
                    <td className="p-3 align-top">
                      <PublicationBadge status={ex.publicationStatus} />
                    </td>
                    <td className="p-3 align-top">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={ex.effectiveStatus} reasonCode={ex.reasonCode} />
                        <span className="text-[11px] font-bold text-[#5B524B]">
                          {ex.accessMode === "AUTO"
                            ? "Jadwal Otomatis"
                            : ex.accessMode === "FORCE_OPEN"
                              ? "Dibuka Manual"
                              : "Ditutup Manual"}
                        </span>
                      </div>
                    </td>
                    <td className="p-3 align-top tabular-nums font-extrabold text-[#24181C]">
                      {ex.clickCount}
                    </td>
                    <td className="p-3 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        {ex.effectiveStatus !== "OPEN" ? (
                          <Button
                            type="button"
                            variant="lime"
                            size="sm"
                            onClick={() =>
                              setManualPending({ exam: ex, accessMode: "FORCE_OPEN" })
                            }
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            Buka Manual
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setManualPending({ exam: ex, accessMode: "FORCE_CLOSE" })
                            }
                          >
                            <Square className="h-3.5 w-3.5" aria-hidden="true" />
                            Tutup Manual
                          </Button>
                        )}
                        {ex.accessMode !== "AUTO" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setManualPending({ exam: ex, accessMode: "AUTO" })
                            }
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Jadwal Otomatis
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => openEditModal(ex)}
                          aria-label={`Edit ${ex.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => openReschedule(ex)}
                        >
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          Reschedule
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() => setDeletePending(ex)}
                          aria-label={`Hapus ${ex.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </Button>
                        <a
                          href={ex.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Preview link tujuan (tab baru)"
                          className="inline-flex min-h-[38px] items-center justify-center rounded-full bg-[#EAE6DD] px-3 text-[#24181C] hover:bg-[#DDD6CB]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                        {ex.publicationStatus !== "ARCHIVED" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleArchive(ex.id)}
                            aria-label={`Arsipkan ${ex.name}`}
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Layout */}
          <div className="space-y-3 lg:hidden">
            {exams.map((ex) => (
              <article
                key={ex.id}
                className="rounded-[28px] bg-[#FAF9F6] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(ex.id)}
                      onChange={() => toggleSelect(ex.id)}
                      aria-label={`Pilih ${ex.name}`}
                      className="mt-1 h-4 w-4 accent-[#382429]"
                    />
                    <div>
                      <p className="text-xs font-bold text-[#5B524B]">
                        {ex.subjectName} • {ex.clickCount} klik
                      </p>
                      <h2 className="text-base font-extrabold text-[#24181C]">
                        {ex.name}
                      </h2>
                    </div>
                  </div>
                  <StatusBadge status={ex.effectiveStatus} reasonCode={ex.reasonCode} />
                </div>

                <div className="text-xs font-medium text-[#5B524B] tabular-nums">
                  {formatWibDateShort(ex.startAt, ex.timezone)} •{" "}
                  {formatWibTimeWindow(ex.startAt, ex.endAt, ex.timezone)} •{" "}
                  <strong className="text-[#24181C]">
                    {ex.accessMode === "AUTO"
                      ? "Jadwal Otomatis"
                      : ex.accessMode === "FORCE_OPEN"
                        ? "Dibuka Manual"
                        : "Ditutup Manual"}
                  </strong>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ex.classes.map((c) => (
                    <span
                      key={c.id}
                      className="rounded-full bg-[#EFECE6] px-2.5 py-0.5 text-xs font-bold text-[#24181C]"
                    >
                      {c.name}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[#EFECE6] pt-3">
                  {ex.effectiveStatus !== "OPEN" ? (
                    <Button
                      type="button"
                      variant="lime"
                      size="sm"
                      onClick={() =>
                        setManualPending({ exam: ex, accessMode: "FORCE_OPEN" })
                      }
                    >
                      <Play className="h-3.5 w-3.5" />
                      Buka Manual
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setManualPending({ exam: ex, accessMode: "FORCE_CLOSE" })
                      }
                    >
                      <Square className="h-3.5 w-3.5" />
                      Tutup Manual
                    </Button>
                  )}
                  {ex.accessMode !== "AUTO" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setManualPending({ exam: ex, accessMode: "AUTO" })
                      }
                    >
                      Jadwal Otomatis
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => openEditModal(ex)}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => openReschedule(ex)}
                  >
                    Reschedule
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => setDeletePending(ex)}
                  >
                    Hapus
                  </Button>
                </div>
              </article>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs font-bold text-[#5B524B]">
            <span>
              Halaman {page} dari {totalPages} ({total} total jadwal)
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Create / Edit Exam Modal */}
      <Modal
        open={modalOpen}
        title={editingId ? "Edit Jadwal Ujian" : "Buat Jadwal Ujian Baru"}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveExam} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="ex-name" className="mb-1 block text-xs font-bold">
                Nama Ujian
              </label>
              <Input
                id="ex-name"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Contoh: Asesmen Tengah Semester — Matematika"
              />
            </div>

            <div>
              <label htmlFor="ex-subj" className="mb-1 block text-xs font-bold">
                Mata Pelajaran
              </label>
              <Select
                id="ex-subj"
                value={formSubjectId}
                onChange={(e) => setFormSubjectId(Number(e.target.value))}
              >
                {refs.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </Select>
            </div>


            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-bold">
                Kelas Peserta
              </span>
              <div className="space-y-3 rounded-[16px] bg-[#EFECE6] p-3">
                {Array.from(
                  new Set(refs.classes.map((cls) => cls.gradeLevel))
                )
                  .sort(compareGradeLevels)
                  .map((grade) => {
                    const gradeClasses = refs.classes
                      .filter((cls) => cls.gradeLevel === grade)
                      .sort((a, b) => a.name.localeCompare(b.name, "id"));
                    const allChecked = gradeClasses.every((cls) =>
                      formClassIds.includes(cls.id)
                    );
                    return (
                      <div key={grade}>
                        <label className="mb-1.5 flex items-center gap-2 text-xs font-extrabold text-[#24181C] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allChecked}
                            onChange={() =>
                              setFormClassIds((prev) =>
                                allChecked
                                  ? prev.filter(
                                      (id) =>
                                        !gradeClasses.some(
                                          (cls) => cls.id === id
                                        )
                                    )
                                  : Array.from(
                                      new Set([
                                        ...prev,
                                        ...gradeClasses.map((cls) => cls.id),
                                      ])
                                    )
                              )
                            }
                            className="h-4 w-4 accent-[#382429]"
                          />
                          <span>Semua Tingkat {grade}</span>
                        </label>
                        <div className="grid grid-cols-3 gap-2 pl-6 sm:grid-cols-4">
                          {gradeClasses.map((cls) => {
                            const checked = formClassIds.includes(cls.id);
                            return (
                              <label
                                key={cls.id}
                                className="flex items-center gap-2 text-xs font-bold text-[#24181C] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setFormClassIds((prev) =>
                                      checked
                                        ? prev.filter((id) => id !== cls.id)
                                        : [...prev, cls.id]
                                    )
                                  }
                                  className="h-4 w-4 accent-[#382429]"
                                />
                                <span>{cls.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="ex-url" className="mb-1 block text-xs font-bold">
                Link Ujian (HTTPS & Domain Terdaftar)
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="ex-url"
                  type="url"
                  required
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://docs.google.com/forms/d/e/..."
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleCheckLink}
                  disabled={checkingLink}
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  {checkingLink ? "Memeriksa..." : "Cek Link"}
                </Button>
              </div>
              {linkCheckResult && (
                <p
                  className={`mt-1.5 flex items-center gap-1.5 text-xs font-bold ${
                    linkCheckResult.reachable ? "text-[#1E4343]" : "text-[#9A3412]"
                  }`}
                >
                  {linkCheckResult.reachable ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  {linkCheckResult.message}
                </p>
              )}
            </div>

            <div className="sm:col-span-2 grid grid-cols-2 gap-2.5 sm:gap-4">
              <div className="min-w-0">
                <label htmlFor="ex-start" className="mb-1 block text-xs font-bold">
                  Jam Buka (WIB)
                </label>
                <Input
                  id="ex-start"
                  type="datetime-local"
                  required
                  value={formStartLocal}
                  onChange={(e) => setFormStartLocal(e.target.value)}
                  className="min-w-0 px-2.5 text-xs sm:px-3.5 sm:text-sm"
                />
              </div>

              <div className="min-w-0">
                <label htmlFor="ex-end" className="mb-1 block text-xs font-bold">
                  Jam Tutup (WIB)
                </label>
                <Input
                  id="ex-end"
                  type="datetime-local"
                  required
                  value={formEndLocal}
                  onChange={(e) => setFormEndLocal(e.target.value)}
                  className="min-w-0 px-2.5 text-xs sm:px-3.5 sm:text-sm"
                />
              </div>
            </div>



            <p className="sm:col-span-2 rounded-[16px] bg-[#EFECE6] px-3.5 py-2.5 text-xs leading-relaxed text-[#5B524B]">
              Status ujian diatur otomatis oleh sistem: ujian baru langsung terbit dan berjalan sesuai tanggal, jam buka, dan jam tutup (WIB) — Belum Mulai, Dibuka, lalu Selesai. Operator dapat membuka/menutup manual atau mengarsipkan kapan saja di halaman ini.
            </p>

            <div className="sm:col-span-2">
              <label htmlFor="ex-desc" className="mb-1 block text-xs font-bold">
                Instruksi Tambahan (Opsional)
              </label>
              <Textarea
                id="ex-desc"
                rows={3}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Petunjuk pengerjaan untuk siswa..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#E0D9CE] pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="lime" disabled={saving}>
              {saving
                ? "Menyimpan..."
                : editingId
                  ? "Simpan Perubahan"
                  : "Simpan Jadwal"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(manualPending)}
        title={
          manualPending?.accessMode === "FORCE_OPEN"
            ? "Buka Akses Ujian?"
            : manualPending?.accessMode === "FORCE_CLOSE"
              ? "Tutup Akses Ujian?"
              : "Kembalikan ke Jadwal Otomatis?"
        }
        details={
          manualPending ? (
            <div className="rounded-[16px] bg-[#EFECE6] p-3.5 text-xs space-y-1.5">
              <p className="font-extrabold text-[#24181C]">
                Mata Pelajaran: {manualPending.exam.subjectName}
              </p>
              <p className="font-medium text-[#5B524B]">
                Jadwal: {manualPending.exam.name}
              </p>
              <p className="font-bold text-[#24181C]">
                Kelas:{" "}
                {manualPending.exam.classes.map((c) => c.name).join(", ") || "—"}
              </p>
            </div>
          ) : null
        }
        message={
          manualPending?.accessMode === "FORCE_OPEN"
            ? "Siswa dari kelas yang terdaftar akan dapat mengakses ujian ini meskipun belum memasuki jadwal yang ditentukan."
            : manualPending?.accessMode === "FORCE_CLOSE"
              ? "Siswa tidak dapat membuka link ujian melalui portal ini. Siswa yang sudah berada di halaman ujian eksternal tidak otomatis dihentikan."
              : "Akses ujian akan kembali mengikuti tanggal, jam buka, dan jam tutup yang telah dijadwalkan."
        }
        confirmLabel={
          manualPending?.accessMode === "FORCE_OPEN"
            ? "Buka Ujian"
            : manualPending?.accessMode === "FORCE_CLOSE"
              ? "Tutup Ujian"
              : "Jadwal Otomatis"
        }
        confirmVariant={
          manualPending?.accessMode === "FORCE_OPEN"
            ? "lime"
            : manualPending?.accessMode === "FORCE_CLOSE"
              ? "danger"
              : "primary"
        }
        loading={manualLoading}
        onConfirm={executeManualOverride}
        onCancel={() => setManualPending(null)}
      />

      <Modal
        open={Boolean(rescheduleExam)}
        onClose={() => setRescheduleExam(null)}
        title={`Reschedule — ${rescheduleExam?.name ?? ""}`}
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#5B524B]">
            Ubah tanggal serta jam buka dan jam tutup (WIB). Status ujian
            mengikuti jadwal baru secara otomatis.
          </p>
          <div>
            <label htmlFor="rs-start" className="mb-1 block text-xs font-bold">
              Jam Buka Baru (WIB)
            </label>
            <Input
              id="rs-start"
              type="datetime-local"
              value={rescheduleStartLocal}
              onChange={(e) => setRescheduleStartLocal(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="rs-end" className="mb-1 block text-xs font-bold">
              Jam Tutup Baru (WIB)
            </label>
            <Input
              id="rs-end"
              type="datetime-local"
              value={rescheduleEndLocal}
              onChange={(e) => setRescheduleEndLocal(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRescheduleExam(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={executeReschedule}
              disabled={rescheduleSaving}
            >
              {rescheduleSaving ? "Menyimpan..." : "Simpan Jadwal Baru"}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletePending)}
        title="Hapus Jadwal Ujian?"
        message={`Jadwal "${deletePending?.name ?? ""}" akan dihapus permanen dari portal siswa dan operator, beserta riwayat kliknya. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus Permanen"
        danger
        loading={deleteLoading}
        onConfirm={executeDelete}
        onCancel={() => setDeletePending(null)}
      />

      <ConfirmDialog
        open={Boolean(bulkPending)}
        title="Konfirmasi Aksi Massal"
        message={`Anda akan menjalankan "${bulkPending?.label}" pada ${selectedIds.length} jadwal ujian terpilih. Perubahan status akan langsung disiarkan ke perangkat siswa.`}
        confirmLabel="Ya, Terapkan"
        danger={bulkPending?.action === "FORCE_CLOSE" || bulkPending?.action === "ARCHIVE"}
        loading={bulkLoading}
        onConfirm={executeBulk}
        onCancel={() => setBulkPending(null)}
      />
    </div>
  );
}
