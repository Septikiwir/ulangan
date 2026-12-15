# Product Requirement Document (PRD) & System Architecture
## Portal Ujian Sekolah — School Exam Link Management System

---

## 1. Executive Summary & Role

**Portal Ujian Sekolah** adalah sistem manajemen dan distribusi tautan ujian **SMPN 4 Matan Hilir Selatan** yang dirancang untuk melayani minimal **600 siswa secara bersamaan** (dengan target stress test **1.000 concurrent users**) secara ringan, aman, real-time, dan kompatibel dengan Exam Browser / Android WebView / Safe Exam Browser. Produksi berjalan di Vercel dengan database Supabase Postgres (Transaction pooler, port 6543), misalnya di https://smp4mhs.vercel.app.

### Scope Boundaries
**Dalam Cakupan Sistem:**
- Manajemen kelas/rombel dan mata pelajaran dinamis; tahun ajaran dan semester aktif dikelola sebagai data referensi internal (semester aktif terpasang otomatis pada ujian, tanpa field Semester di form).
- Manajemen jadwal dan tautan ujian eksternal (Google Forms, Microsoft Forms, Quizizz, Moodle, CBT, dll.). Link ujian boleh HTTPS publik apa pun, dengan validasi anti-injeksi (HTTPS saja; kredensial pada URL, `localhost`, dan host/IP privat ditolak). Tidak ada allowlist domain terdaftar dan tidak ada tombol Cek Link; operator mengisi form apa adanya.
- Mesin penjadwalan otomatis dari rentang `[startAt, endAt)` ditambah override manual operator (`accessMode`: `AUTO` / Jadwal Otomatis, `FORCE_OPEN` / Buka Manual dengan kedaluwarsa otomatis 180 menit, `FORCE_CLOSE` / Tutup Manual). Semua waktu dipaksa ke WIB (Asia/Jakarta).
- Empat status ujian saja: **Belum Mulai** (efek es), **Dibuka** (ring lime), **Ditutup** manual (elemen tanah), dan **Selesai** (efek api). Catatan pada kartu siswa berubah otomatis mengikuti status, dan tombol masuk hanya aktif saat Dibuka.
- Portal siswa tanpa login: siswa memilih tingkat, lalu kelas, lalu melihat jadwal ujian kelas tersebut. Header portal hanya menampilkan nama sekolah, tanpa tahun ajaran/semester.
- Endpoint redirect server-side terproteksi (`/exam/[publicId]/access`) yang memvalidasi status secara real-time sebelum mengarahkan di tab yang sama tanpa membocorkan `target_url` pada daftar publik.
- Sinkronisasi status real-time via Server-Sent Events (SSE) + fallback polling ber-jitter/exponential backoff + offline resilience. Halaman operator auto-refresh sekitar 50 detik saat tab terlihat.
- Statistik klik akses (hanya Akses Berhasil), pencatatan audit internal operator (penulisan saja, tanpa menu/API baca), serta Reschedule dan Buka Kembali untuk jadwal susulan.

**Di Luar Cakupan Sistem:**
- Pembuatan soal, pengerjaan soal, penyimpanan jawaban, timer ujian eksternal, penilaian, koreksi, dan pengawasan aktivitas siswa setelah meninggalkan portal menuju platform eksternal.

---

## 2. User Roles & Permissions

| Role | Autentikasi | Hak Akses Utama |
|------|-------------|-----------------|
| **Operator Sekolah** (`ADMIN` / `OPERATOR`) | Username/email + password (bcrypt cost 12), session cookie `HttpOnly` + `SameSite=Lax` (+ `Secure` pada HTTPS), rate limiting login; reset password hanya lewat CLI server `npm run db:reset-password -- <username-or-email>` | Enam menu: Dashboard, Jadwal Ujian, Kalender, Kelas, Mata Pelajaran, Statistik. CRUD kelas (termasuk import CSV/Excel), mata pelajaran, dan ujian; Buka Manual, Tutup Manual, Jadwal Otomatis, Reschedule, Buka Kembali, Hapus permanen dengan konfirmasi; lihat statistik klik |
| **Siswa** (Publik) | Tanpa login | Pilih tingkat lalu kelas (disimpan di `localStorage` perangkat), lihat jadwal kelas, pantau status real-time, klik Masuk Ujian menuju `/exam/[publicId]/access` saat status Dibuka |

Operator awal adalah `pijah@smp4.mhs`; passwordnya hanya disuplai lewat environment variable saat seed awal (lihat dokumen setup).

---

## 3. Sitemap & User Flows

### Sitemap
- **Student Portal (Publik)**
  - `/` — Landing Page, pemilihan tingkat lalu kelas (atau langsung menampilkan jadwal kelas tersimpan + tombol ganti kelas), jam WIB (`HH:MM WIB`, tanpa detik), daftar jadwal ujian (`Hari ini`, `Besok`, `Semua jadwal`) dengan kartu per status (es untuk Belum Mulai, ring lime untuk Dibuka, elemen tanah untuk Ditutup manual, api untuk Selesai), catatan otomatis per status, dan hitung mundur yang tetap berdetik.
  - `/exam/[publicId]` — Detail & status ujian (opsional deep-link untuk informasi tambahan dan tombol Masuk Ujian).
  - `/exam/[publicId]/access` — Server-side Redirect Endpoint (validasi status, catat `access_logs`, 302 redirect ke `target_url` atau tampilkan halaman penolakan akses yang jelas).
  - `/status` — Health / status gangguan koneksi & panduan pemulihan.
- **Operator Portal (Terproteksi Session)** — hanya enam menu:
  - `/operator/login` — Autentikasi operator (username/email + password; reset password lewat CLI server `db:reset-password`, bukan lewat web/email).
  - `/operator` — Dashboard ringkasan metrik hari ini serta ujian aktif/berikutnya; hitungan Ditutup manual dan Selesai ditampilkan terpisah.
  - `/operator/exams` — Manajemen jadwal ujian (tabel, pencarian, filter status Semua/Belum Mulai/Dibuka/Ditutup/Selesai, pagination, buat/edit, Buka Manual/Tutup Manual/Jadwal Otomatis, Reschedule, Buka Kembali, Hapus permanen). Tombol aksi di desktop icon-only, di mobile berteks. Reschedule disembunyikan saat ujian Dibuka atau Selesai; ujian Selesai mendapat tombol Buka Kembali (popup, default dibuka sekarang sampai +2 jam) untuk susulan.
  - `/operator/calendar` — Kalender jadwal ujian lintas hari & kelas dengan empat status yang sama; panah kiri/kanan menggeser tanggal terpilih, label di tengah adalah angka tanggal terpilih (klik untuk kembali ke hari ini), dan kalender memuat sampai 1.000 ujian.
  - `/operator/classes` — Manajemen kelas & rombongan belajar + import CSV/Excel (kotak import mulai kosong). Tanpa kolom Tahun Ajaran; status kelas Aktif/Nonaktif.
  - `/operator/subjects` — Manajemen mata pelajaran dinamis & ikon. Quick action-nya Hapus dengan dialog konfirmasi (ditolak `409` bila mapel masih dipakai ujian); menonaktifkan mapel dilakukan lewat form Edit.
  - `/operator/analytics` — Statistik akses klik, hanya Akses Berhasil dengan total dihitung server-side (dengan disclaimer tegas bahwa klik != siswa unik). Pencatatan penolakan (`DENIED`) tetap ada di server sebagai pengaman, tetapi tidak ditampilkan di Statistik.
  - Pengaturan sekolah dikelola melalui API internal operator (lihat bagian API), bukan menu tersendiri. Tahun ajaran/semester aktif adalah konteks data tetap (tidak ada UI/endpoint untuk menggantinya); semester aktif terpasang otomatis pada ujian baru.
  - URL lama `/profil`, `/profile`, dan `/mulai` dipertahankan sebagai redirect ke alur pilih tingkat/kelas agar tautan lama tidak rusak.
  - Favicon aplikasi: `src/app/icon.svg` (perisai, topi wisuda, dan buku).

### User Flow: Siswa Mengakses Ujian
```mermaid
flowchart TD
    A["Siswa buka Portal (/)"] --> B{"Kelas tersimpan di localStorage?"}
    B -- "Tidak" --> C["Pilih Tingkat & Kelas Aktif"]
    B -- "Ya" --> D["Sinkron Jam WIB + Muat Jadwal"]
    C --> D
    D --> E["Langganan SSE /api/public/events (Fallback Polling + Jitter)"]
    E --> F{"Status Ujian = Dibuka & Online?"}
    F -- "Offline / Error" --> G["Tampilkan Banner Offline + Nonaktifkan Tombol Akses"]
    F -- "Belum Mulai / Ditutup / Selesai" --> H["Tampilkan Kartu Status + Catatan Otomatis + Countdown / Info"]
    F -- "Dibuka" --> I["Siswa Klik 'Masuk Ujian' (Same Tab)"]
    I --> J["GET /exam/{publicId}/access"]
    J --> K{"Validasi Server Real-Time"}
    K -- "Diizinkan" --> L["Catat access_logs -> HTTP 302 ke target_url"]
    K -- "Ditolak" --> M["Tampilkan Halaman/Pesan Alasan Penolakan + Kembali"]
```

### User Flow: Operator Mengelola & Override Ujian
```mermaid
flowchart TD
    O1["Operator Login (/operator/login)"] --> O2["Rate Limit & Verifikasi Hash"]
    O2 --> O3["Operator Dashboard (/operator)"]
    O3 --> O4["Jadwal Ujian (/operator/exams)"]
    O4 --> O5["Buat / Edit Jadwal + Validasi URL HTTPS Anti-Injeksi"]
    O4 --> O6["Buka Manual / Tutup Manual / Jadwal Otomatis / Reschedule / Buka Kembali"]
    O6 --> O7["Simpan DB Transaction + Catat audit_logs + Broadcast SSE"]
    O7 --> O8["Portal Siswa Sinkron <= 5 Detik"]
```

Form ujian tidak memiliki field Semester (semester aktif otomatis), field Mata Pelajaran tampil full width, dan pilihan Kelas Peserta dikelompokkan per tingkat (VII/VIII/IX) dengan pilih-semua-per-tingkat.

---

## 4. Core Scheduling & Priority Engine

Semua perhitungan status memakai timestamp UTC di server (`nowUtc`), dan seluruh tampilan serta input waktu dipaksa ke **Asia/Jakarta (WIB, UTC+7)** apa pun zona waktu perangkat. Jam ditampilkan `HH:MM WIB` tanpa detik; hitung mundur tetap berdetik.

### Priority Rules (Evaluasi Deterministik)
1. Jika `access_mode == 'FORCE_CLOSE'` (Tutup Manual):
   - **Effective Status**: `Ditutup` (elemen tanah), **Accessible**: `false`.
2. Jika `access_mode == 'FORCE_OPEN'` (Buka Manual):
   - Kedaluwarsa otomatis 180 menit sejak dibuka. Jika `override_expires_at != null && nowUtc >= override_expires_at`, mode secara efektif kembali ke evaluasi `AUTO` (dan dapat di-normalize oleh server saat dibaca/diakses).
   - Jika belum kedaluwarsa: **Effective Status**: `Dibuka`, **Accessible**: `true`, dengan label "Dibuka manual s.d. HH:MM WIB".
3. Jika `access_mode == 'AUTO'` (Jadwal Otomatis), status murni dari jadwal `[startAt, endAt)`:
   - `nowUtc < start_at` -> `Belum Mulai` (efek es, `Accessible: false`).
   - `start_at <= nowUtc && nowUtc < end_at` -> `Dibuka` (ring lime, `Accessible: true`).
   - `nowUtc >= end_at` -> `Selesai` (efek api, `Accessible: false`).

Reschedule mengubah `start_at`/`end_at` jadwal (disembunyikan saat Dibuka/Selesai), sedangkan Buka Kembali pada ujian Selesai membuka popup untuk mengatur jendela baru (default sekarang sampai +2 jam) bagi susulan. Keduanya bukan status tambahan. Catatan pada kartu siswa berubah otomatis mengikuti status akhir di atas, misalnya Selesai/Ditutup menampilkan pesan untuk menghubungi guru.

> **Catatan Midnight Crossing**: Karena `start_at` dan `end_at` disimpan sebagai UTC timestamp penuh (`TIMESTAMPTZ`), jadwal yang melewati tengah malam (misal 22:00 WIB s.d. 02:00 WIB hari berikutnya) didukung secara native dengan syarat `end_at > start_at`.

---

## 5. Database ERD (Relational Schema)

```mermaid
erDiagram
    users ||--o{ exams : "creates/updates"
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
```

### Entitas Tambahan Penting
- `system_settings`: konfigurasi nama sekolah (default `SMPN 4 Matan Hilir Selatan`), logo URL/path, dan zona waktu tampilan yang dipaksa `Asia/Jakarta`.
- `sessions` & `login_rate_limits`: keamanan autentikasi operator yang persisten di database.
- `audit_logs`: catatan internal aksi operator; hanya ditulis, tidak ada menu atau API untuk membacanya.

Skema pasca-migrasi `0002`: tabel `password_reset_tokens` dan `allowed_domains` serta kolom `exams.is_postponed`, `exams.archived_at`, `exams.publication_status`, dan `classes.archived_at` sudah di-drop. Migrasi Drizzle berjalan otomatis saat request pertama (`getDb`); file migrasi baru dibuat lewat workflow manual **Generate Drizzle migration**.

---

## 6. System Architecture (Modular Monolith)

```
+-------------------------------------------------------------------+
|                 Vercel (HTTPS, Serverless Functions)              |
|   TLS Termination, Compression, Static Asset Cache                |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|               Next.js App Router (Modular Monolith)               |
|  +---------------------------+  +------------------------------+  |
|  | Student Portal (SSR/RSC)  |  | Operator Dashboard (Protected|  |
|  +---------------------------+  +------------------------------+  |
|  | Public API & SSE Stream   |  | Operator CRUD APIs           |  |
|  | Redirect Guard (/access)  |  | URL Anti-Injection Validation|  |
|  +-------------+-------------+  +--------------+---------------+  |
|                +---------------+---------------+                  |
|                                v                                  |
|  +-------------------------------------------------------------+  |
|  | Domain Services: Scheduling, Auth, Audit, SSE               |  |
|  +-----------------------------+-------------------------------+  |
+--------------------------------+----------------------------------+
                                 | Drizzle ORM (DB_POOL_MAX=1)
                                 v
+-------------------------------------------------------------------+
|        Supabase Postgres (Transaction Pooler, Port 6543)          |
|   Data API & Grant Otomatis Mati, RLS Otomatis Aktif, UTC Time    |
+-------------------------------------------------------------------+
```

Aplikasi terhubung langsung ke Supabase Postgres lewat Drizzle; Data API dan grant otomatis Supabase dimatikan, dan Row Level Security (RLS) otomatis diaktifkan, sehingga akses data hanya lewat koneksi database aplikasi.

### Real-Time & Scaling Strategy (>= 600 Concurrent Students)
- **Publik Daftar Jadwal**: Tidak pernah menyertakan `target_url`. Respons ringan dengan header `Cache-Control: no-store` untuk status akses terkini, sementara aset statis di-cache agresif.
- **SSE Event Bus (`/api/public/events`)**: In-process pub-sub pada Node.js yang mengirimkan event ringan (`exam_changed`, `heartbeat`) + `serverTime` ke client.
- **Reconnect & Thundering Herd Mitigation**: Klien menggunakan jitter acak (`0 - 3000 ms`) + exponential backoff (`1s -> 2s -> 4s -> 8s -> max 30s`) serta fallback polling hanya ketika SSE tidak tersedia atau tab aktif setelah offline.
- **Operator Auto-Refresh**: Halaman operator memuat ulang datanya sekitar tiap 50 detik saat tab terlihat, agar perubahan status (mis. Dibuka menjadi Selesai atau Buka Manual kedaluwarsa) terlihat tanpa refresh manual.
- **Batch / Buffered Access Logging**: Endpoint `/exam/[publicId]/access` memvalidasi status dengan query ringan terindeks, mencatat `access_logs` secara efisien tanpa menghalangi kecepatan redirect.

---

## 7. API Specification Summary

### Public Endpoints (Tanpa Auth, Tanpa `target_url`)
- `GET /api/public/bootstrap` — Info sekolah, daftar kelas aktif dikelompokkan per tingkatan, dan `serverTime` UTC untuk sinkronisasi jam WIB. Header portal siswa hanya menampilkan nama sekolah.
- `GET /api/public/exams?classId=...&filter=today|tomorrow|all` — Daftar ujian untuk kelas tertentu, status efektif (salah satu dari empat status) dihitung di server, **tanpa `target_url`**.
- `GET /api/public/events?classId=...` — SSE stream untuk update real-time perubahan status ujian & sinkronisasi jam.
- `GET /api/public/time` — Endpoint ringan sinkronisasi jam (`serverTime`).
- `GET /exam/[publicId]/access?classId=...` — Endpoint redirect server-side (`Cache-Control: no-store`). Memvalidasi status akses aktual, mencatat `access_logs`, dan mengembalikan `302` ke `target_url` hanya saat Dibuka, atau merender halaman penolakan akses (`403` / `404` / UI penjelasan).

### Operator Endpoints (Wajib Session Auth + Role Check + CSRF Protection)
Seluruh handler operator berada di balik `requireOperatorAuth` (CSRF same-origin + sesi + role).

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET/POST /api/operator/classes`, `PATCH/DELETE /api/operator/classes/[id]`, `POST /api/operator/classes/import` (CSV/Excel)
- `GET/POST /api/operator/subjects`, `PATCH/DELETE /api/operator/subjects/[id]` (hapus ditolak `409` bila masih dipakai ujian)
- `GET/POST /api/operator/exams`, `PATCH/DELETE /api/operator/exams/[id]` (filter status Semua/Belum Mulai/Dibuka/Ditutup/Selesai; hapus bersifat permanen)
- `POST /api/operator/exams/[id]/override` (`FORCE_OPEN` / Buka Manual dengan kedaluwarsa 180 menit, `FORCE_CLOSE` / Tutup Manual, `AUTO` / Jadwal Otomatis, `reason`, `expiresInMinutes`)
- Reschedule dan Buka Kembali dilakukan sebagai pengubahan jadwal ujian yang sama (bukan endpoint status tersendiri).
- `GET /api/operator/dashboard` (metrik ringkasan; Ditutup manual dan Selesai terpisah)
- `GET /api/operator/analytics` (statistik Akses Berhasil per ujian/kelas/hari, total dihitung server-side)
- `GET/PATCH /api/operator/settings` — API internal operator (tanpa menu UI tersendiri); `GET` memasok referensi pengaturan serta tahun ajaran/semester aktif untuk form kelas/ujian. Tidak ada endpoint buat tahun ajaran atau aktivasi semester: tahun ajaran/semester aktif adalah konteks data tetap.

---

## 8. Risk Assessment & Mitigasi

| Risiko | Dampak | Mitigasi |
|--------|--------|----------|
| Jam perangkat siswa dimajukan/dimundurkan | Siswa mencoba akses lebih awal | Otoritas waktu sepenuhnya di server (`nowUtc`) dan tampilan dipaksa WIB. Countdown hanya informatif. |
| Lonjakan trafik serentak saat jam buka (600+ siswa) | Connection pool habis / timeout | Query terindeks, tidak ada query N+1, jitter pada reconnect/polling, pagination dashboard, `DB_POOL_MAX=1` per instance serverless di belakang Transaction pooler Supabase. |
| Kebocoran URL ujian sebelum waktunya | Siswa mengakses form lebih awal | `target_url` tidak pernah masuk payload publik; hanya dikirim sebagai header `Location` saat `302` jika validasi lulus. |
| Open Redirect / injeksi pada input URL operator | Serangan redirect atau akses jaringan internal | Validasi anti-injeksi: skema `https:` saja (menolak `javascript:`/`data:`/`file:`), menolak URL berkredensial serta host `localhost`/`.local`/`.internal`/IP privat. Link HTTPS publik apa pun selain itu diterima. |
| Operator lupa menutup Buka Manual | Ujian terbuka terus menerus | `override_expires_at` otomatis 180 menit, dengan label "Dibuka manual s.d. HH:MM WIB" di UI operator. |
| Koneksi siswa putus saat menunggu ujian | Data usang / tombol macet | Offline indicator jelas, nonaktifkan tombol akses saat offline, auto-reconnect & re-sync saat online kembali. |

---

## 9. Important System Limitations (Keterbukaan Sistem)

1. Portal hanya mengatur gerbang akses menuju tautan ujian eksternal, bukan pelaksanaan atau pengawasan ujian di platform tujuan.
2. Setelah diarahkan ke platform eksternal, siswa dapat melihat URL tujuan di browser dan berpotensi membagikannya; pembatasan peserta dan batas waktu pengumpulan jawaban harus dikonfigurasi pula di platform tujuan (mis. Google Forms / Moodle / CBT).
3. Menutup akses di portal mencegah masuknya akses baru melalui portal, namun tidak otomatis menghentikan sesi pengerjaan yang sudah terbuka di platform eksternal.
4. Tanpa login siswa, pilihan kelas bersifat self-selected dan jumlah klik pada statistik mencerminkan jumlah upaya akses berhasil, bukan jumlah siswa unik yang menyelesaikan ujian.

---

## 10. Continuous Integration

GitHub Actions menjalankan CI pada push ke `main` dan pada setiap pull request: `npm run typecheck`, `npm test`, dan `npm run build`, dilengkapi GitGuardian dan Vercel Preview. ESLint terpasang dengan flat config Next.js (`npm run lint`); langkah lint di CI menyusul setelah `.github/workflows/ci.yml` diedit manual (tambahkan `npm run lint`, hapus sisa `APP_SECRET` yang tidak lagi dipakai aplikasi), karena file workflow tidak bisa di-push lewat koneksi GitHub yang dipakai.
