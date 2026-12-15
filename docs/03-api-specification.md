# API & Database Schema Specification
## Portal Ujian Sekolah

---

## 1. Timezone & Data Conventions

- Seluruh kolom timestamp pada database disimpan sebagai **UTC** (`TIMESTAMPTZ` / `timestamp with time zone`).
- Server adalah satu-satunya sumber otoritas waktu (`new Date()` UTC).
- Seluruh tampilan dan input waktu dipaksa ke **Asia/Jakarta (WIB, UTC+7)** apa pun zona waktu perangkat pengguna. Jam ditampilkan `HH:MM WIB` tanpa detik; hanya hitung mundur yang berdetik.
- Semua input/output waktu di API menggunakan format **ISO-8601 UTC** (`2026-12-09T00:30:00.000Z`).
- Semua payload JSON pada endpoint publik (`/api/public/*`) **dilarang keras** menyertakan kolom `target_url`.
- Status efektif ujian hanya salah satu dari empat: **Belum Mulai**, **Dibuka**, **Ditutup** (manual), atau **Selesai**, dihitung dari jadwal `[startAt, endAt)` ditambah override manual operator.

---

## 2. Database Schema Overview (PostgreSQL + Drizzle ORM)

Skema pasca-migrasi `0002`. Produksi memakai Supabase Postgres lewat Transaction pooler (port 6543); aplikasi terhubung langsung via Drizzle dengan Data API dan grant otomatis Supabase dimatikan serta RLS otomatis diaktifkan. Migrasi Drizzle berjalan otomatis saat request pertama (`getDb`); file migrasi baru dibuat lewat workflow manual **Generate Drizzle migration**.

1. `users` (`id`, `username`, `email`, `full_name`, `password_hash`, `role`, `is_active`, `created_at`, `updated_at`)
2. `sessions` (`id`, `user_id`, `token_hash`, `expires_at`, `ip_address`, `user_agent`, `created_at`)
3. `login_rate_limits` (`key`, `attempts`, `first_attempt_at`, `locked_until`)
4. `academic_years` (`id`, `name`, `start_date`, `end_date`, `is_active`, `created_at`)
5. `semesters` (`id`, `academic_year_id`, `name`, `is_active`, `created_at`)
6. `classes` (`id`, `academic_year_id`, `name`, `grade_level`, `is_active`, `created_at`, `updated_at`)
7. `subjects` (`id`, `name`, `code`, `icon`, `grade_level`, `is_active`, `created_at`, `updated_at`)
8. `exams` (`id`, `public_id`, `name`, `subject_id`, `semester_id`, `description`, `target_url`, `start_at`, `end_at`, `timezone`, `access_mode`, `override_expires_at`, `override_reason`, `created_by`, `updated_by`, `created_at`, `updated_at`)
9. `exam_classes` (`exam_id`, `class_id`) — Unique composite PK `(exam_id, class_id)`
10. `access_logs` (`id`, `exam_id`, `selected_class_id`, `event_type`, `result`, `reason`, `anonymous_session_id`, `accessed_at`)
11. `audit_logs` (`id`, `user_id`, `action`, `entity_type`, `entity_id`, `previous_value`, `new_value`, `reason`, `created_at`)
12. `system_settings` (`id`, `school_name`, `school_logo_url`, `default_timezone`, `default_override_expiry_minutes`, `updated_at`) — `school_name` ber-default `SMPN 4 Matan Hilir Selatan`

Migrasi `0002` sudah men-drop tabel `password_reset_tokens` dan `allowed_domains` serta kolom `exams.is_postponed`, `exams.archived_at`, `exams.publication_status`, dan `classes.archived_at`. `access_mode` (`AUTO` / `FORCE_OPEN` / `FORCE_CLOSE`) tetap dipertahankan sebagai mekanisme override manual di balik label Jadwal Otomatis / Buka Manual / Tutup Manual.

---

## 3. Public Student Endpoints

### `GET /api/public/bootstrap`
Mengembalikan konfigurasi portal dan daftar kelas aktif.
- **Response `200` (`Cache-Control: public, max-age=15, stale-while-revalidate=30`)**:
  ```json
  {
    "serverTime": "2026-12-09T01:00:00.000Z",
    "school": {
      "name": "SMPN 4 Matan Hilir Selatan",
      "defaultTimezone": "Asia/Jakarta"
    },
    "classes": [
      { "id": 1, "name": "VII A", "gradeLevel": "VII" }
    ]
  }
  ```
- Header portal siswa hanya menampilkan nama sekolah, tanpa tahun ajaran/semester, apa pun data referensi internal yang ada di server.

### `GET /api/public/exams?classId=<id>&filter=<today|tomorrow|all>`
Mengembalikan jadwal ujian untuk kelas tersebut.
- **Headers**: `Cache-Control: no-store, no-cache, must-revalidate`
- **Response `200`**:
  - `serverTime`: UTC ISO string
  - `exams`: array of `{ publicId, name, subject: { name, code, icon }, description, startAt, endAt, effectiveStatus, accessible, accessMode, overrideExpiresAt }` (**TIDAK ADA `targetUrl`**)
  - `effectiveStatus` salah satu dari Belum Mulai/Dibuka/Ditutup/Selesai; `accessible` hanya `true` saat Dibuka. Catatan kartu siswa diturunkan otomatis dari status ini.

### `GET /api/public/events?classId=<id>`
Server-Sent Events (SSE) stream untuk real-time status synchronization.
- Mengirim event awal `connected` berisi `{ serverTime }`.
- Mengirim event `exam_updated` secara instan saat operator menyimpan/mengubah/melakukan override.
- Mengirim `heartbeat` berkala tiap 25 detik beserta `serverTime` untuk menjaga koreksi jam client dan mendeteksi koneksi terputus.

### `GET /api/public/time`
Endpoint sangat ringan (`Cache-Control: no-store`) untuk sinkronisasi jam saat reconnect.

### `GET /exam/[publicId]/access?classId=<id>`
Endpoint server-side redirect (`Cache-Control: no-store`).
- Evaluasi ulang status di DB terhadap waktu UTC server secara langsung (`evaluateExamAccess`):
  - Jika status efektif Belum Mulai, Ditutup, atau Selesai: render `403` halaman status penolakan dengan alasan spesifik & waktu buka/tutup dalam WIB, catat `access_logs` (`DENIED`). Catatan `DENIED` ini hanya pengaman server-side dan tidak ditampilkan di Statistik.
  - Jika status efektif Dibuka dan URL lolos validasi anti-injeksi (HTTPS saja; menolak `javascript:`/`data:`/`file:`, URL berkredensial, serta host `localhost`/`.local`/`.internal`/IP privat): catat `access_logs` (`GRANTED`) dan kembalikan `HTTP 302 Found` ke `target_url` pada tab yang sama. Link HTTPS publik apa pun di luar penolakan itu diterima.

---

## 4. Operator Endpoints (Authenticated)

Seluruh endpoint di bawah `/api/operator/*` berada di balik `requireOperatorAuth`:
- Wajib cookie session HTTP-only valid (`exam_operator_session`) dengan role operator.
- Mutasi (`POST`, `PATCH`, `PUT`, `DELETE`) memverifikasi CSRF same-origin (header `Origin` / `Host`) sebagai defense-in-depth bersama `SameSite=Lax`.
- Seluruh operasi penting dicatat pada `audit_logs`. Audit ini bersifat internal untuk keperluan forensik; tidak ada menu atau API baca audit log.
- Login operator memakai username/email + password. Reset password tidak tersedia lewat web/email; hanya lewat CLI server `npm run db:reset-password -- <username-or-email>`.

Endpoint utama:

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET/POST /api/operator/classes`, `PATCH/DELETE /api/operator/classes/[id]`, `POST /api/operator/classes/import` — CRUD kelas dan import CSV/Excel. UI kelas tanpa kolom Tahun Ajaran, dengan status Aktif/Nonaktif. Penghapusan langsung kelas yang masih memiliki jadwal ujian ditolak dengan `409 Conflict`.
- `GET/POST /api/operator/subjects`, `PATCH/DELETE /api/operator/subjects/[id]` — CRUD mata pelajaran. Penghapusan ditolak `409` bila mapel masih dipakai ujian; menonaktifkan dilakukan lewat form Edit.
- `GET/POST /api/operator/exams`, `PATCH/DELETE /api/operator/exams/[id]` — CRUD jadwal ujian dengan filter status Semua/Belum Mulai/Dibuka/Ditutup/Selesai dan pill filter tanggal `dateFilter=ALL|TODAY|TOMORROW|THIS_WEEK|PAST|DATE` (plus `date=YYYY-MM-DD` untuk `DATE`); semua batas hari WIB, TODAY/TOMORROW/THIS_WEEK/DATE memakai irisan interval ujian dengan hari/minggu tersebut dan PAST berarti jam tutup sudah lewat. Form tanpa field Semester (semester aktif otomatis), field Mata Pelajaran full width, Kelas Peserta dikelompokkan per tingkat dengan pilih-semua-per-tingkat. Hapus bersifat permanen dan dikonfirmasi di UI. Reschedule (disembunyikan saat Dibuka/Selesai) dan Buka Kembali untuk ujian Selesai (popup, default sekarang sampai +2 jam) adalah pengubahan jadwal yang sama.
- `POST /api/operator/exams/[id]/override` — Buka Manual (`FORCE_OPEN`, kedaluwarsa otomatis 180 menit, label "Dibuka manual s.d. HH:MM WIB"), Tutup Manual (`FORCE_CLOSE`), atau Jadwal Otomatis (`AUTO`).
- `GET /api/operator/dashboard` — Metrik ringkasan; hitungan Ditutup manual dan Selesai terpisah.
- `GET /api/operator/analytics` — Statistik hanya Akses Berhasil, total dihitung server-side.
- Kalender operator memuat sampai 1.000 ujian dengan empat status yang sama.
- `GET/PATCH /api/operator/settings` — API internal operator tanpa menu UI tersendiri; `GET` memasok referensi pengaturan serta tahun ajaran/semester aktif untuk form kelas/ujian. Tidak ada endpoint buat tahun ajaran atau aktivasi semester. Enam menu yang ditampilkan hanya Dashboard, Jadwal Ujian, Kalender, Kelas, Mata Pelajaran, dan Statistik.
