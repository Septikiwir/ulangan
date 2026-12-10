# Master Test Strategy (TDD, Functional, Security, Browser & Load)
## Portal Ujian Sekolah

---

## 1. Strict Test-Driven Development (TDD) Protocol
Seluruh modul logika inti dan API ditulis mengikuti siklus **Red -> Green -> Refactor**:
1. Tulis test minimal yang mengekspresikan perilaku yang diinginkan dan pastikan **gagal (RED)** terlebih dahulu.
2. Implementasikan kode paling minimal untuk meluluskan test (**GREEN**).
3. Refactor tanpa mengubah perilaku, lalu jalankan seluruh test suite proyek.

## 2. Unit & Integration Test Matrix (Vitest + Real PostgreSQL via PGlite / Pg)

### A. Scheduling Engine (`src/lib/scheduling.test.ts`)
- `DRAFT`, `CANCELLED`, `ARCHIVED` selalu menolak akses (`accessible: false`) meski dalam rentang waktu atau di-override.
- `FORCE_CLOSE` memblokir akses meskipun `start_at <= now < end_at`.
- `FORCE_OPEN` mengizinkan akses sebelum `start_at` atau setelah `end_at`, selama belum melewati `override_expires_at`.
- `FORCE_OPEN` yang `override_expires_at <= now` otomatis kembali mengikuti aturan `AUTO`.
- `AUTO` tepat pada `now == start_at` (`DIBUKA`), 1 ms sebelum `start_at` (`TERJADWAL`), tepat pada `now == end_at` (`DITUTUP`), serta jadwal lintas tengah malam (`22:00 - 02:00 WIB`).

### B. Link Security & Anti-SSRF (`src/lib/link-security.test.ts`)
- Menolak protokol non-HTTPS (`http://`, `javascript:`, `data:`, `file://`).
- Mengizinkan URL valid sesuai `allowed_domains` (termasuk subdomain yang cocok, menolak suffix domain palsu seperti `evil-docs.google.com`).
- Mendeteksi dan menolak IP privat, loopback, link-local, dan hostname internal (`127.0.0.1`, `localhost`, `10.x`, `172.16.x`, `192.168.x`, `169.254.169.254`, `::1`) untuk mencegah SSRF.

### C. Auth, Session, Rate Limit & MFA (`src/lib/auth.test.ts`)
- Hash & verifikasi password `bcryptjs` (hash tidak pernah sama dengan plaintext).
- Token sesi disimpan ter-hash (`SHA-256`) dan sesi expired ditolak.
- Rate limit mengunci login setelah 5 kegagalan beruntun dalam window 15 menit.
- TOTP MFA memverifikasi kode valid dan menolak kode salah/kedaluwarsa.
- Password reset token satu kali pakai ditolak pada penggunaan kedua.

### D. Core API & Database Transactions (`src/tests/api-integration.test.ts`)
- CRUD Tahun Ajaran, Semester, Kelas (termasuk cegah hapus kelas dengan jadwal aktif, import CSV/Excel).
- CRUD Mata Pelajaran dinamis dan mapping many-to-many satu ujian ke banyak kelas maupun dua ujian mapel sama ke URL berbeda per kelas.
- Publikasi, duplikasi, arsip, override manual (`FORCE_OPEN` / `FORCE_CLOSE` / `AUTO`), dan pencatatan `audit_logs`.
- Endpoint `/api/public/exams` tidak pernah membocorkan `target_url` pada JSON response.
- Endpoint `/exam/[publicId]/access` memvalidasi status real-time, menolak saat ditutup/draft/arsip (`403` + `access_logs` `DENIED`), dan mengembalikan `302` + `Cache-Control: no-store` + `access_logs` `GRANTED` saat dibuka.
- Pengumuman bertarget (`ALL`, `GRADE`, `CLASS`) & prioritas (`INFO`, `WARNING`, `EMERGENCY`).
- Proteksi endpoint `/api/operator/*` tanpa cookie sesi (`401`) dan proteksi CSRF Origin mismatch (`403`).

## 3. E2E & Exam Browser Verification (Python Playwright + `webapp-testing`)
- Mobile (`390x844`, `360x800`) dan Desktop (`1440x900`) tanpa horizontal scroll.
- Pemilihan kelas -> penyimpanan di `localStorage` -> ganti kelas.
- Simulasi jam perangkat siswa dimajukan 5 jam -> tombol Masuk Ujian tetap tertutup sesuai jam server!
- Operator login -> membuat/mengubah jadwal -> melakukan `FORCE_OPEN` -> portal siswa otomatis berubah ke `Dibuka` dalam <= 5 detik tanpa refresh manual!
- Simulasi offline -> banner offline aktif, tombol `Masuk Ujian` dinonaktifkan -> kembali online -> auto-reconnect dan sinkron ulang.
- Redirect di tab yang sama (`_self`), verifikasi tidak ada `target_url` di DOM HTML publik sebelum akses.
- Console error check (nol error JS / nol uncaught exception).

## 4. Load & Stress Testing (`scripts/load-test.mjs` + `k6/exam-portal-load.js`)
- Menyediakan skrip resmi `k6` (`k6/exam-portal-load.js`) untuk seluruh 10 skenario wajib (600 siswa landing, pilih kelas, jadwal, override buka massal, redirect serentak, 1.000 concurrent stress test, reconnect storm, tutup saat trafik tinggi, dan soak test 2 jam).
- Menjalankan load & concurrency benchmark aktual terhadap server produksi Next.js lokal menggunakan Node HTTP/SSE concurrent runner (600 & 1.000 concurrent virtual users) dengan target p95 < 500 ms dan error rate < 0,1%, serta mendokumentasikan hasil aktualnya.
