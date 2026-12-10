"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button, Select, SkeletonList } from "@/components/ui/Primitives";

interface AuditRow {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  createdAt: string;
  operatorName: string | null;
  operatorUsername: string | null;
}

export function AuditLogsClient() {
  const [items, setItems] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [entityType, setEntityType] = useState("ALL");
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/operator/audit-logs?page=${page}&pageSize=${pageSize}&entityType=${entityType}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      setItems(json.items ?? []);
      setTotal(json.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [page, entityType]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24181C]">Activity Log</h1>
          <p className="text-sm text-[#5B524B]">
            Rekam jejak seluruh aksi login, perubahan jadwal, dan manual override.
          </p>
        </div>
        <div className="w-56">
          <Select
            aria-label="Filter jenis entitas"
            value={entityType}
            onChange={(e) => {
              setPage(1);
              setEntityType(e.target.value);
            }}
          >
            <option value="ALL">Semua Aktivitas</option>
            <option value="exam">Jadwal Ujian</option>
            <option value="class">Kelas</option>
            <option value="subject">Mata Pelajaran</option>
            <option value="announcement">Pengumuman</option>
            <option value="user">Autentikasi / MFA</option>
            <option value="settings">Pengaturan</option>
          </Select>
        </div>
      </div>

      {loading ? (
        <SkeletonList rows={4} />
      ) : (
        <>
          <div className="overflow-x-auto rounded-[28px] bg-[#FAF9F6] p-2">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[#EFECE6] text-xs font-extrabold text-[#5B524B]">
                <tr>
                  <th className="p-3">Waktu (WIB)</th>
                  <th className="p-3">Operator</th>
                  <th className="p-3">Aksi</th>
                  <th className="p-3">Entitas</th>
                  <th className="p-3">Alasan / Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {items.map((row) => (
                  <tr key={row.id}>
                    <td className="p-3 text-xs tabular-nums text-[#5B524B]">
                      {new Date(row.createdAt).toLocaleString("id-ID", {
                        timeZone: "Asia/Jakarta",
                      })}
                    </td>
                    <td className="p-3 font-extrabold text-[#24181C]">
                      {row.operatorName || row.operatorUsername || "Sistem"}
                    </td>
                    <td className="p-3">
                      <span className="rounded-full bg-[#EAE6DD] px-2.5 py-0.5 text-xs font-extrabold text-[#24181C]">
                        {row.action}
                      </span>
                    </td>
                    <td className="p-3 text-xs text-[#5B524B]">
                      {row.entityType} #{row.entityId}
                    </td>
                    <td className="p-3 text-xs text-[#7A7068]">
                      {row.reason || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs font-bold text-[#5B524B]">
            <span>
              Halaman {page} dari {totalPages} ({total} total catatan)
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
    </div>
  );
}
