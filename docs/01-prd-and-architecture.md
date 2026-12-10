# Product Requirement Document (PRD) & System Architecture
## Portal Ujian Sekolah — School Exam Link Management System

---

## 1. Executive Summary & Role

**Portal Ujian Sekolah** adalah sistem manajemen dan distribusi tautan ujian sekolah terpusat yang dirancang untuk melayani minimal **600 siswa secara bersamaan** (dengan target stress test **1.000 concurrent users**) secara ringan, aman, real-time, dan kompatibel dengan Exam Browser / Android WebView / Safe Exam Browser.

### Scope Boundaries
**Dalam Cakupan Sistem:**
- Manajemen tahun ajaran, semester, kelas/rombel, dan mata pelajaran dinamis.
- Manajemen jadwal dan tautan ujian eksternal (Google Forms, Microsoft Forms, Quizizz, Moodle, CBT, dll.).
- Mesin penjadwalan berbasis waktu server UTC + tampilan Asia/Jakarta (WIB) serta manual override (`AUTO`, `FORCE_OPEN` dengan auto-expiry, `FORCE_CLOSE`).
- Portal siswa tanpa wajib login (arsitektur disiapkan agar autentikasi siswa dapat diaktifkan di masa depan).
- Endpoint redirect server-side terproteksi (`/exam/[publicId]/access`) yang memvalidasi status secara real-time sebelum mengarahkan di tab yang sama tanpa membocorkan `target_url` pada daftar publik.
- Sinkronisasi status real-time via Server-Sent Events (SSE) + fallback polling ber-jitter/exponential backoff + offline resilience.
- Manajemen pengumuman bertarget (semua siswa, tingkatan, atau kelas tertentu) dengan prioritas Informasi, Peringatan, dan Darurat.
- Statistik klik akses, audit log operator, domain allowlist, dan SSRF-safe link checker.

**Di Luar Cakupan Sistem:**
- Pembuatan soal, pengerjaan soal, penyimpanan jawaban, timer ujian eksternal, penilaian, koreksi, dan pengawasan aktivitas siswa setelah meninggalkan portal menuju platform eksternal.

---

## 2. User Roles & Permissions

| Role | Autentikasi | Hak Akses Utama |
|------|-------------|-----------------|
| **Operator Sekolah** (`ADMIN` / `OPERATOR`) | Email/Username + Password (Argon2id/bcrypt), session cookie `HttpOnly` + `SameSite=Lax` (+ `Secure` pada HTTPS), rate limiting login, opsional TOTP MFA, reset password token aman | Kelola tahun ajaran & semester, kelas (CRUD, arsip, import CSV), mata pelajaran, ujian (CRUD, duplikat, arsip, bulk actions, manual override, preview link, cek link), domain allowlist, pengumuman, lihat statistik & activity log |
| **Siswa** (Publik / Guest MVP) | Tidak wajib login pada MVP (`student_auth_enabled` feature flag disiapkan di arsitektur) | Pilih/ganti kelas (disimpan di `localStorage` perangkat), lihat pengumuman & jadwal kelas, pantau status real-time, klik Masuk Ujian menuju `/exam/[publicId]/access` |

---

## 3. Sitemap & User Flows

### Sitemap
- **Student Portal (Publik)**
  - `/` — Landing Page, pemilihan kelas cepat (atau langsung menampilkan jadwal kelas tersimpan + tombol ganti kelas), pengumuman prioritas tinggi, jam server real-time, daftar jadwal ujian (`Hari ini`, `Besok`, `Semua jadwal`).
  - `/exam/[publicId]` — Detail & status ujian (opsional deep-link untuk informasi tambahan dan tombol Masuk Ujian).
  - `/exam/[publicId]/access` — Server-side Redirect Endpoint (validasi status, catat `access_logs`, 302 redirect ke `target_url` atau tampilkan halaman penolakan akses yang jelas).
  - `/status` — Health / status gangguan koneksi & panduan pemulihan.
- **Operator Portal (Terproteksi Session)**
  - `/operator/login` — Autentikasi operator (+ tantangan MFA jika aktif) & alur lupa password.
  - `/operator` — Dashboard ringkasan metrik hari ini, ujian aktif/berikutnya, dan aktivitas terbaru (paginated/terbatas).
  - `/operator/exams` — Manajemen jadwal ujian (tabel, pencarian, filter, pagination, bulk actions, quick override <= 2 klik, buat/edit/duplikat/preview).
  - `/operator/calendar` — Kalender jadwal ujian lintas hari & kelas.
  - `/operator/classes` — Manajemen kelas & rombongan belajar + import CSV/Excel.
  - `/operator/subjects` — Manajemen mata pelajaran dinamis & ikon.
  - `/operator/announcements` — Manajemen pengumuman bertarget & prioritas.
  - `/operator/analytics` — Statistik akses klik (dengan disclaimer tegas bahwa klik != siswa unik).
  - `/operator/logs` — Activity & Audit Log operator dengan filter entitas dan pencarian.
  - `/operator/settings` — Pengaturan sekolah, tahun ajaran & semester aktif, domain allowlist, default expiry `FORCE_OPEN`, TOTP MFA operator, dan export/backup data.

### User Flow: Siswa Mengakses Ujian
```mermaid
flowchart TD
    A["Siswa buka Portal (/)"] --> B{"Kelas tersimpan di localStorage?"}
    B -- "Tidak" --> C["Pilih Tingkatan & Kelas Aktif"]
    B -- "Ya" --> D["Sinkron Waktu Server + Muat Jadwal & Pengumuman"]
    C --> D
    D --> E["Langganan SSE /api/public/events (Fallback Polling + Jitter)"]
    E --> F{"Status Ujian = DIBUKA & Online?"}
    F -- "Offline / Error" --> G["Tampilkan Banner Offline + Nonaktifkan Tombol Akses"]
    F -- "Terjadwal / Ditutup / Ditunda / Dibatalkan" --> H["Tampilkan Status Badge + Countdown / Info"]
    F -- "DIBUKA" --> I["Siswa Klik 'Masuk Ujian' (Same Tab)"]
    I --> J["GET /exam/{publicId}/access"]
    J --> K{"Validasi Server Real-Time"}
    K -- "Diizinkan" --> L["Catat access_logs -> HTTP 302 ke target_url"]
    K -- "Ditolak" --> M["Tampilkan Halaman/Pesan Alasan Penolakan + Kembali"]
```

### User Flow: Operator Mengelola & Override Ujian
```mermaid
flowchart TD
    O1["Operator Login (/operator/login)"] --> O2["Rate Limit & Verifikasi Hash (+ MFA jika aktif)"]
    O2 --> O3["Operator Dashboard (/operator)"]
    O3 --> O4["Jadwal Ujian (/operator/exams)"]
    O4 --> O5["Buat / Edit / Duplikat Jadwal + Validasi URL Allowlist"]
    O4 --> O6["Quick Override (<= 2 klik): FORCE_OPEN / FORCE_CLOSE / AUTO"]
    O6 --> O7["Simpan DB Transaction + Catat audit_logs + Broadcast SSE"]
    O7 --> O8["Portal Siswa Sinkron <= 5 Detik"]
```

---

## 4. Core Scheduling & Priority Engine

Semua perhitungan menggunakan **Server UTC Timestamp** (`nowUtc`). Antarmuka menampilkan waktu dalam **Asia/Jakarta (WIB, UTC+7)** secara default.

### Priority Rules (Evaluasi Deterministik)
1. Jika `publication_status` adalah `DRAFT`, `CANCELLED`, atau `ARCHIVED` (atau `archived_at IS NOT NULL`):
   - **Effective Status**: sesuai status (`DRAFT` tidak tampil ke siswa; `CANCELLED` tampil sebagai `DIBATALKAN`; `ARCHIVED` tidak dapat diakses).
   - **Accessible**: `false`.
2. Jika `access_mode == 'FORCE_CLOSE'`:
   - **Effective Status**: `DITUTUP` (atau `DITUNDA` jika ditandai penundaan pada alasan/pengumuman).
   - **Accessible**: `false`.
3. Jika `access_mode == 'FORCE_OPEN'`:
   - Periksa `override_expires_at`: jika `override_expires_at != null && nowUtc >= override_expires_at`, mode secara efektif kembali ke evaluasi `AUTO` (dan dapat di-normalize oleh server saat dibaca/diakses).
   - Jika belum kedaluwarsa: **Effective Status**: `DIBUKA`, **Accessible**: `true`.
4. Jika `access_mode == 'AUTO'`:
   - `nowUtc < start_at` -> `TERJADWAL` (`Accessible: false`).
   - `start_at <= nowUtc && nowUtc < end_at` -> `DIBUKA` (`Accessible: true`).
   - `nowUtc >= end_at` -> `DITUTUP` (`Accessible: false`).

> **Catatan Midnight Crossing**: Karena `start_at` dan `end_at` disimpan sebagai UTC timestamp penuh (`TIMESTAMPTZ`), jadwal yang melewati tengah malam (misal 22:00 WIB s.d. 02:00 WIB hari berikutnya) didukung secara native dengan syarat `end_at > start_at`.

---

## 5. Database ERD (Relational Schema)

```mermaid
erDiagram
    users ||--o{ exams : "creates/updates"
    users ||--o{ announcements : "creates"
    users ||--o{ audit_logs : "performs"
    users ||--o{ sessions : "owns"
    academic_years ||--o{ semesters : "has"
    academic_years ||--o{ classes : "contains"
    semesters ||--o{ exams : "scopes"
    subjects ||--o{ exams : "categorizes"
    exams ||--o{ exam_classes : "assigned_to"
    classes ||--o{ exam_classes : "participates"
    exams ||--o{ access_logs : "records"
    classes ||--o{ access_logs : "selected_class"
    announcements ||--o{ announcement_targets : "targets"
    classes ||--o{ announcement_targets : "receives"
```

### Entitas Tambahan Penting
- `allowed_domains`: daftar domain yang diizinkan untuk `target_url` (dikelola operator, default dapat diisi seperti `docs.google.com`, `forms.gle`, `forms.office.com`, `quizizz.com`, dll.).
- `system_settings`: konfigurasi nama sekolah, logo URL/path, zona waktu default (`Asia/Jakarta`), durasi default `FORCE_OPEN` expiry (menit), flag `student_auth_enabled`.
- `sessions` & `login_rate_limits` & `password_reset_tokens`: keamanan autentikasi operator yang persisten di database.
- `announcement_targets`: relasi target pengumuman (`grade_level` dan/atau `class_id`).

---

## 6. System Architecture (Modular Monolith)

```
+-------------------------------------------------------------------+
|                   Reverse Proxy (Nginx / Caddy)                   |
|   TLS Termination, Compression (Brotli/Gzip), Static Asset Cache  |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|               Next.js App Router (Modular Monolith)               |
|  +---------------------------+  +------------------------------+  |
|  | Student Portal (SSR/RSC)  |  | Operator Dashboard (Protected|  |
|  +---------------------------+  +------------------------------+  |
|  | Public API & SSE Stream   |  | Operator CRUD & Bulk APIs    |  |
|  | Redirect Guard (/access)  |  | Link Protection & SSRF Check |  |
|  +-------------+-------------+  +--------------+---------------+  |
|                +---------------+---------------+                  |
|                                v                                  |
|  +-------------------------------------------------------------+  |
|  | Domain Services: Scheduling, Auth, Audit, Announcement, SSE |  |
|  +-----------------------------+-------------------------------+  |
+--------------------------------+----------------------------------+
                                 | Drizzle ORM + Connection Pool
                                 v
+-------------------------------------------------------------------+
|                      PostgreSQL 16 Database                       |
|      Indexed Tables, Transactions, UTC Timestamps, Backups        |
+-------------------------------------------------------------------+
```

### Real-Time & Scaling Strategy (>= 600 Concurrent Students)
- **Publik Daftar Jadwal**: Tidak pernah menyertakan `target_url`. Respons ringan dengan header `Cache-Control: no-store` untuk status akses terkini, sementara aset statis di-cache agresif.
- **SSE Event Bus (`/api/public/events`)**: In-process pub-sub pada Node.js yang mengirimkan event ringan (`exam_changed`, `announcement_changed`, `heartbeat`) + `serverTime` ke client.
- **Reconnect & Thundering Herd Mitigation**: Klien menggunakan jitter acak (`0 - 3000 ms`) + exponential backoff (`1s -> 2s -> 4s -> 8s -> max 30s`) serta fallback polling hanya ketika SSE tidak tersedia atau tab aktif setelah offline.
- **Batch / Buffered Access Logging**: Endpoint `/exam/[publicId]/access` memvalidasi status dengan query ringan terindeks, mencatat `access_logs` secara efisien tanpa menghalangi kecepatan redirect.

---

## 7. API Specification Summary

### Public Endpoints (Tanpa Auth, Tanpa `target_url`)
- `GET /api/public/bootstrap` — Info sekolah, tahun ajaran & semester aktif, daftar kelas aktif dikelompokkan per tingkatan, waktu server UTC (`serverTime`).
- `GET /api/public/exams?classId=...&filter=today|tomorrow|all` — Daftar ujian dipublikasikan untuk kelas tertentu, status efektif dihitung di server, **tanpa `target_url`**, ditambah pengumuman aktif relevan.
- `GET /api/public/events?classId=...` — SSE stream untuk update real-time perubahan status ujian/pengumuman & sinkronisasi waktu server.
- `GET /api/public/time` — Endpoint ringan sinkronisasi waktu server (`serverTime`).
- `GET /exam/[publicId]/access?classId=...` — Endpoint redirect server-side (`Cache-Control: no-store`). Memvalidasi status akses aktual, mencatat `access_logs`, dan mengembalikan `302` ke `target_url` atau merender halaman penolakan akses (`403` / `404` / UI penjelasan).

### Operator Endpoints (Wajib Session Auth + Role Check + CSRF Protection)
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `POST /api/auth/password-reset/request`, `POST /api/auth/password-reset/confirm`
- `POST /api/auth/mfa/setup`, `POST /api/auth/mfa/verify`
- `GET/POST /api/operator/classes`, `PATCH/DELETE /api/operator/classes/[id]`, `POST /api/operator/classes/import`
- `GET/POST /api/operator/subjects`, `PATCH/DELETE /api/operator/subjects/[id]`
- `GET/POST /api/operator/exams`, `PATCH/DELETE /api/operator/exams/[id]`
- `POST /api/operator/exams/[id]/override` (`FORCE_OPEN`, `FORCE_CLOSE`, `AUTO`, `reason`, `expiresInMinutes`)
- `POST /api/operator/exams/[id]/duplicate`
- `POST /api/operator/exams/bulk` (buka, tutup, auto, arsipkan massal)
- `POST /api/operator/exams/check-link` (validasi format + allowlist + SSRF-safe HEAD/GET probe)
- `GET/POST /api/operator/announcements`, `PATCH/DELETE /api/operator/announcements/[id]`
- `GET /api/operator/dashboard` (metrik ringkasan & aktivitas terbaru terbatas)
- `GET /api/operator/analytics` (statistik klik akses per ujian/kelas/hari)
- `GET /api/operator/audit-logs` (paginated & filterable)
- `GET/PATCH /api/operator/settings`, `GET/POST/DELETE /api/operator/allowed-domains`, `GET/POST /api/operator/academic-years`, `GET/POST /api/operator/semesters`

---

## 8. Risk Assessment & Mitigasi

| Risiko | Dampak | Mitigasi |
|--------|--------|----------|
| Jam perangkat siswa dimajukan/dimundurkan | Siswa mencoba akses lebih awal | Otoritas waktu sepenuhnya di server (`nowUtc`). Countdown hanya informatif. |
| Lonjakan trafik serentak saat jam buka (600+ siswa) | Connection pool habis / timeout | Query terindeks, tidak ada query N+1, jitter pada reconnect/polling, pagination dashboard, HTTP pooling. |
| Kebocoran URL ujian sebelum waktunya | Siswa mengakses form lebih awal | `target_url` tidak pernah masuk payload publik; hanya dikirim sebagai header `Location` saat `302` jika validasi lulus. |
| Open Redirect / SSRF pada input URL operator | Serangan redirect atau akses jaringan internal | Validasi skema `https:` saja, cek domain allowlist, blokir IP privat/loopback/link-local sebelum server probe. |
| Operator lupa menutup `FORCE_OPEN` | Ujian terbuka terus menerus | Default `override_expires_at` otomatis (dapat diatur di settings, mis. 180 menit). |
| Koneksi siswa putus saat menunggu ujian | Data usang / tombol macet | Offline indicator jelas, nonaktifkan tombol akses saat offline, auto-reconnect & re-sync saat online kembali. |

---

## 9. Important System Limitations (Keterbukaan Sistem)

1. Portal hanya mengatur gerbang akses menuju tautan ujian eksternal, bukan pelaksanaan atau pengawasan ujian di platform tujuan.
2. Setelah diarahkan ke platform eksternal, siswa dapat melihat URL tujuan di browser dan berpotensi membagikannya; pembatasan peserta dan batas waktu pengumpulan jawaban harus dikonfigurasi pula di platform tujuan (mis. Google Forms / Moodle / CBT).
3. Menutup akses di portal mencegah masuknya akses baru melalui portal, namun tidak otomatis menghentikan sesi pengerjaan yang sudah terbuka di platform eksternal.
4. Tanpa login siswa, pilihan kelas bersifat self-selected dan jumlah klik pada statistik mencerminkan jumlah upaya akses, bukan jumlah siswa unik yang menyelesaikan ujian.
