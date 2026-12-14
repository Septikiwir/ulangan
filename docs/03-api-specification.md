# API & Database Schema Specification
## Portal Ujian Sekolah

---

## 1. Timezone & Data Conventions

- Seluruh kolom timestamp pada database disimpan sebagai **UTC** (`TIMESTAMPTZ` / `timestamp with time zone`).
- Server adalah satu-satunya sumber otoritas waktu (`new Date()` UTC).
- Zona waktu tampilan default di antarmuka adalah `Asia/Jakarta` (WIB, `UTC+7`), dan dapat dikonfigurasi di pengaturan sistem.
- Semua input/output waktu di API menggunakan format **ISO-8601 UTC** (`2026-12-09T00:30:00.000Z`).
- Semua payload JSON pada endpoint publik (`/api/public/*`) **dilarang keras** menyertakan kolom `target_url`.

---

## 2. Database Schema Overview (PostgreSQL + Drizzle ORM)

1. `users` (`id`, `username`, `email`, `full_name`, `password_hash`, `role`, `mfa_enabled`, `mfa_secret`, `is_active`, `created_at`, `updated_at`)
2. `sessions` (`id`, `user_id`, `token_hash`, `expires_at`, `ip_address`, `user_agent`, `created_at`)
3. `password_reset_tokens` (`id`, `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`)
4. `login_rate_limits` (`key`, `attempts`, `first_attempt_at`, `locked_until`)
5. `academic_years` (`id`, `name`, `start_date`, `end_date`, `is_active`, `created_at`)
6. `semesters` (`id`, `academic_year_id`, `name`, `is_active`, `created_at`)
7. `classes` (`id`, `academic_year_id`, `name`, `grade_level`, `is_active`, `archived_at`, `created_at`, `updated_at`)
8. `subjects` (`id`, `name`, `code`, `icon`, `grade_level`, `is_active`, `created_at`, `updated_at`)
9. `exams` (`id`, `public_id`, `name`, `subject_id`, `semester_id`, `description`, `platform_name`, `target_url`, `start_at`, `end_at`, `timezone`, `publication_status`, `access_mode`, `override_expires_at`, `override_reason`, `created_by`, `updated_by`, `created_at`, `updated_at`, `archived_at`)
10. `exam_classes` (`exam_id`, `class_id`) — Unique composite PK `(exam_id, class_id)`
11. `announcements` (`id`, `title`, `content`, `priority`, `audience_type`, `publish_at`, `expire_at`, `is_active`, `created_by`, `created_at`, `updated_at`)
12. `announcement_targets` (`id`, `announcement_id`, `grade_level`, `class_id`)
13. `access_logs` (`id`, `exam_id`, `selected_class_id`, `event_type`, `result`, `reason`, `anonymous_session_id`, `accessed_at`)
14. `audit_logs` (`id`, `user_id`, `action`, `entity_type`, `entity_id`, `previous_value`, `new_value`, `reason`, `created_at`)
15. `allowed_domains` (`id`, `domain`, `label`, `is_active`, `created_at`)
16. `system_settings` (`id`, `school_name`, `school_logo_url`, `default_timezone`, `default_override_expiry_minutes`, `student_auth_enabled`, `updated_at`)

> **Catatan legacy database:** tabel `announcements`/`announcement_targets` serta kolom `users.mfa_enabled`, `users.mfa_secret`, `exams.platform_name`, dan `system_settings.student_auth_enabled` masih ada di database, tetapi fiturnya sudah dihapus dari kode dan tidak dipakai API/UI. Semuanya menunggu di-drop pada fase migrasi database setelah backup produksi terverifikasi.

---

## 3. Public Student Endpoints

### `GET /api/public/bootstrap`
Mengembalikan konfigurasi portal dan daftar kelas aktif.
- **Response `200` (`Cache-Control: public, max-age=15, stale-while-revalidate=30`)**:
  ```json
  {
    "serverTime": "2026-12-09T01:00:00.000Z",
    "school": {
      "name": "SMP Negeri 1 Nusantara",
      "logoUrl": "/school-crest.svg",
      "defaultTimezone": "Asia/Jakarta"
    },
    "activeAcademicYear": { "id": 1, "name": "2026/2027" },
    "activeSemester": { "id": 1, "name": "Ganjil" },
    "classes": [
      { "id": 1, "name": "VII A", "gradeLevel": "VII" }
    ]
  }
  ```

### `GET /api/public/exams?classId=<id>&filter=<today|tomorrow|all>`
Mengembalikan jadwal ujian yang sudah `PUBLISHED` untuk kelas tersebut .
- **Headers**: `Cache-Control: no-store, no-cache, must-revalidate`
- **Response `200`**:
  - `serverTime`: UTC ISO string
  - `exams`: array of `{ publicId, name, subject: { name, code, icon }, description, startAt, endAt, effectiveStatus, accessible, accessMode, overrideExpiresAt }` (**TIDAK ADA `targetUrl`**)

### `GET /api/public/events?classId=<id>`
Server-Sent Events (SSE) stream untuk real-time status synchronization.
- Mengirim event awal `connected` berisi `{ serverTime }`.
- Mengirim event `exam_updated` secara instan saat operator menyimpan/mengubah/melakukan override.
- Mengirim `heartbeat` berkala tiap 25 detik beserta `serverTime` untuk menjaga koreksi jam client dan mendeteksi koneksi terputus.

### `GET /api/public/time`
Endpoint sangat ringan (`Cache-Control: no-store`) untuk sinkronisasi jam server saat reconnect.

### `GET /exam/[publicId]/access?classId=<id>`
Endpoint server-side redirect (`Cache-Control: no-store`).
- Evaluasi ulang status di DB & waktu server UTC secara langsung:
  - Jika `publicationStatus !== 'PUBLISHED'` atau `archivedAt !== null`: render `403` halaman status penolakan (`DRAFT` / `CANCELLED` / `ARCHIVED`), catat `access_logs` (`DENIED`).
  - Jika status efektif `TERJADWAL` atau `DITUTUP`: render `403` halaman status penolakan dengan alasan spesifik & waktu buka/tutup dalam WIB, catat `access_logs` (`DENIED`).
  - Jika status efektif `DIBUKA` dan URL lolos validasi protokol HTTPS + domain allowlist: catat `access_logs` (`GRANTED`) dan kembalikan `HTTP 302 Found` ke `target_url` pada tab yang sama.

---

## 4. Operator Endpoints (Authenticated)

Seluruh endpoint di bawah `/api/operator/*`:
- Wajib cookie session HTTP-only valid (`exam_operator_session`).
- Mutasi (`POST`, `PATCH`, `PUT`, `DELETE`) memverifikasi header `Origin` / `Host` (CSRF defense-in-depth + `SameSite=Lax`).
- Seluruh operasi penting dicatat pada `audit_logs` dalam transaksi database yang sama. Audit ini bersifat internal untuk keperluan forensik; tidak ada menu atau API baca audit log.
- Penghapusan langsung kelas yang masih memiliki jadwal ujian aktif/terpublikasi ditolak dengan `409 Conflict`.
