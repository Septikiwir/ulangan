# Functional, Security & Load Testing Reports
## Portal Ujian Sekolah

> Seluruh hasil pengujian pada dokumen ini diambil langsung dari eksekusi aktual pada suite Vitest, Playwright Chromium headless, dan benchmark beban HTTP terhadap build produksi terkompilasi (`next build --webpack` / `next start`) pada saat laporan ini dibuat.
>
> **Catatan keberlakuan:** Set fitur aplikasi sudah berubah sejak eksekusi tersebut (status ujian kini hanya Belum Mulai/Dibuka/Ditutup/Selesai, produksi kini di Vercel + Supabase Postgres, dan beberapa skenario lama sudah tidak berlaku). Angka dan hasil di bawah adalah catatan historis eksekusi itu, bukan jaminan jumlah test atau perilaku saat ini. Untuk keadaan terkini, jalankan ulang `npm run lint`, `npm run typecheck`, `npm test`, dan `npm run build` (CI juga menjalankan GitGuardian dan Vercel Preview; langkah lint di CI menyusul edit manual `ci.yml`).

---

## 1. Functional Testing Report (`Vitest` + `Playwright`)

### Ringkasan Eksekusi Vitest (`npm test`)
- **Total Suite**: 8 file test, **41 test case — 41 PASSED (0 gagal)** pada eksekusi historis tersebut
- **Lingkup Teruji**:
  1. `src/lib/scheduling.test.ts` (12 tests): Evaluasi prioritas override manual terhadap Jadwal Otomatis, batas milidetik sebelum/tepat jam buka & tutup pada rentang `[startAt, endAt)`, jadwal lintas tengah malam, pengurutan status siswa, format WIB, pengurutan tingkatan romawi (`VII < VIII < IX < X < XII`).
  2. `src/lib/cache.test.ts` (2 tests): Penggabungan request in-flight, TTL cache, dan invalidasi instan.
  3. `src/db/schema.test.ts` (3 tests): Migrasi SQL Drizzle pada PostgreSQL (PGlite), unique constraint `(exam_id, class_id)`, FK `RESTRICT` pada penghapusan kelas yang terikat jadwal, dan atomicity rollback transaksi.
  4. `src/services/seed.test.ts` (1 test): Idempotency seeding tahun ajaran, semester, kelas, mapel, operator, dan jadwal ujian.
  5. `src/services/portal-and-operator.test.ts` (6 tests): Mapping 1 ujian ke banyak kelas, URL berbeda per kelas untuk mapel sama, validasi redirect `GRANTED`/`DENIED` + `access_logs`, override manual, cegah hapus kelas yang terikat jadwal (`409`), dan import CSV kelas.
  6. `src/lib/auth.test.ts` (5 tests): Hashing `bcryptjs`, sesi ter-hash `SHA-256` + revokasi, brute-force rate limit login, dan proteksi CSRF same-origin.
  7. `src/lib/link-security.test.ts` (5 tests): Penolakan skema berbahaya (`http:`, `javascript:`, `data:`, `file:`), blokir URL berkredensial, blokir IP privat/loopback/link-local/CGNAT (IPv4 & IPv6) serta hostname internal, dan normalisasi URL HTTPS publik yang valid.
  8. `src/tests/http-security-and-routes.test.ts` (6 tests): Enforcement `401`, `403` CSRF, `429` rate limit, bebas kebocoran `targetUrl`, dan `Cache-Control: no-store` pada `/access`.

### Ringkasan Eksekusi Playwright E2E (`scripts/playwright_e2e.py`)
- **Status**: **ALL PASS** (Chromium headless terhadap `next start` produksi lokal)
- **Alur Terverifikasi**:
  - Akses `/operator` tanpa login otomatis di-redirect ke `/operator/login`.
  - Tampilan mobile (`390x844`) dan desktop (`1440x900`) bebas horizontal overflow (`scrollWidth <= innerWidth`), nol error console/page uncaught.
  - Pemilihan kelas tersimpan di `localStorage` setelah reload halaman.
  - Endpoint `/exam/[publicId]/access` memakai `target="_self"` (same-tab), mengembalikan `302` + header `Location` + `Cache-Control: no-store` saat Dibuka, dan `403` saat status lain.
  - Sinkronisasi **real-time SSE**: Tutup Manual oleh operator muncul di halaman siswa tanpa refresh dalam **0,88 detik**; pemulihan ke Jadwal Otomatis muncul dalam **0,22 detik** (target SLA `<= 5 detik`).
  - Simulasi offline (`set_offline(True)`): banner peringatan tampil dan tombol `Masuk Ujian` otomatis dinonaktifkan; saat kembali online, sinkronisasi pulih otomatis dan akses aktif kembali.

---

## 2. Security Testing Report

| Vektor Uji | Mekanisme Pertahanan | Hasil Verifikasi |
|------------|----------------------|------------------|
| Akses dashboard/API operator tanpa sesi | `requireOperatorPageSession()` & `requireOperatorAuth()` | **PASS** (`307` ke `/operator/login` & `401 Unauthorized`) |
| Kebocoran `target_url` di API/DOM publik | DTO publik `getPublicExams` tidak pernah men-select `target_url` | **PASS** (diverifikasi via Vitest & response/DOM interceptor Playwright) |
| Cache membuka ujian sebelum waktunya | `Cache-Control: no-store` pada `/api/public/exams` & `/exam/[publicId]/access`; evaluasi `evaluateExamAccess` live terhadap waktu UTC server | **PASS** |
| Brute-force login | Tabel `login_rate_limits` mengunci setelah kegagalan beruntun; IP dari `x-real-ip`/entri terakhir `X-Forwarded-For` plus lockout per identifier | **PASS** (`429 Too Many Requests` + `Retry-After`) |
| CSRF pada endpoint mutasi | Cookie `SameSite=Lax` + pengecekan same-origin `Origin`/`Referer` terhadap `Host`/`APP_ORIGIN` | **PASS** (`403 Forbidden` pada cross-origin request) |
| Open Redirect & XSS Link | Hanya skema `https:`, blokir kredensial URL, blokir `localhost`/`.local`/`.internal`/IP privat; link HTTPS publik lain diterima | **PASS** |
| Manipulasi waktu perangkat siswa | Kalkulasi akses dan timestamp memakai UTC server, tampilan dipaksa WIB `HH:MM WIB`; countdown client hanya informatif | **PASS** |

---

## 3. Load Testing Report (`scripts/load-test.mjs` & `k6/exam-portal-load.js`)

### Pengukuran Aktual Lokal (`next start` Single-Node + PGlite)
- **Cold Homepage HTML Transfer**: `21.339 bytes` (`~20,8 KB`, jauh di bawah target `500 KB`).
- **Hasil Benchmark 600 & 1.000 Concurrent Virtual Users** (target acceptance: `p95 < 500 ms` dan `error rate < 0,1%`):

| Skenario | VUs | Total Request | RPS | p50 (ms) | p95 (ms) | Error Rate | Status |
|----------|-----|---------------|-----|----------|----------|------------|--------|
| 1. Bootstrap Portal | 600 | 2.150 | 317,6 | 6,2 | **18,2** | **0,000%** | **PASS** |
| 2. Daftar Jadwal Kelas | 600 | 2.169 | 318,9 | 5,7 | **22,6** | **0,000%** | **PASS** |
| 3. Redirect Masuk Ujian (`/access`) | 600 | 2.148 | 318,3 | 6,4 | **33,5** | **0,000%** | **PASS** |
| 4. Stress Test Campuran | 1.000 | 4.107 | 524,9 | 67,0 | **225,0** | **0,000%** (0/4.107) | **PASS** |
| 5. Reconnect Time Sync | 600 | 1.913 | 306,7 | 3,9 | **10,1** | **0,000%** | **PASS** |

### Catatan Ruang Lingkup & Validasi Produksi
- Uji beban lokal di atas dijalankan terhadap satu proses server Next.js dengan database lokal `PGlite` dan simulasi burst berdurasi beberapa detik per skenario.
- Produksi saat ini berjalan di Vercel dengan Supabase Postgres (Transaction pooler port 6543, `DB_POOL_MAX=1`). Untuk validasi yang menyerupai produksi, jalankan `k6/exam-portal-load.js` terhadap lingkungan staging Vercel + Supabase, termasuk **soak test 2 jam** (`MODE=soak`) dan multi-user **k6** penuh terhadap tujuan eksternal mock, sebelum hari pelaksanaan ujian.
