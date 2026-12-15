# Master Test Strategy (TDD, Functional, Security, Browser & Load)
## Portal Ujian Sekolah

---

## 1. Strict Test-Driven Development (TDD) Protocol
Seluruh modul logika inti dan API ditulis mengikuti siklus **Red -> Green -> Refactor**:
1. Tulis test minimal yang mengekspresikan perilaku yang diinginkan dan pastikan **gagal (RED)** terlebih dahulu.
2. Implementasikan kode paling minimal untuk meluluskan test (**GREEN**).
3. Refactor tanpa mengubah perilaku, lalu jalankan seluruh test suite proyek.

Pemeriksaan yang berjalan di CI adalah `npm run typecheck`, `npm test`, dan `npm run build`, dilengkapi GitGuardian dan Vercel Preview. ESLint masih rusak dan berada di luar CI, jadi lint tidak termasuk gerbang kualitas saat ini. Catatan: `.github/workflows/ci.yml` masih menyebut `APP_SECRET` dan perlu diedit manual.

## 2. Unit & Integration Test Matrix (Vitest + Real PostgreSQL via PGlite / Pg)

### A. Scheduling Engine (`src/lib/scheduling.test.ts`)
Empat status saja: Belum Mulai, Dibuka, Ditutup (manual), Selesai.
- Tutup Manual (`FORCE_CLOSE`) memblokir akses meskipun `start_at <= now < end_at`, dan menghasilkan status Ditutup.
- Buka Manual (`FORCE_OPEN`) mengizinkan akses sebelum `start_at` atau setelah `end_at`, selama belum melewati `override_expires_at` (kedaluwarsa otomatis 180 menit, label "Dibuka manual s.d. HH:MM WIB").
- Buka Manual yang `override_expires_at <= now` otomatis kembali mengikuti aturan Jadwal Otomatis (`AUTO`).
- Jadwal Otomatis tepat pada `now == start_at` (Dibuka), 1 ms sebelum `start_at` (Belum Mulai), tepat pada `now == end_at` (Selesai), serta jadwal lintas tengah malam (`22:00 - 02:00 WIB`); rentang akses adalah `[startAt, endAt)`.
- Catatan kartu siswa berubah otomatis per status, dan tombol masuk hanya aktif saat Dibuka.
- Reschedule tidak tersedia saat Dibuka/Selesai; Buka Kembali pada ujian Selesai memakai popup dengan default dibuka sekarang sampai +2 jam.

### B. Link Security & Anti-Injection (`src/lib/link-security.test.ts`)
- Menolak protokol non-HTTPS (`http://`, `javascript:`, `data:`, `file://`).
- Mengizinkan URL HTTPS publik apa pun di luar daftar penolakan (tidak ada daftar domain terdaftar yang harus cocok).
- Menolak URL berkredensial (`https://user:pass@host/...`).
- Mendeteksi dan menolak IP privat, loopback, link-local, dan hostname internal (`127.0.0.1`, `localhost`, `*.local`, `*.internal`, `10.x`, `172.16.x`, `192.168.x`, `169.254.169.254`, `::1`).

### C. Auth, Session & Rate Limit (`src/lib/auth.test.ts`)
- Hash & verifikasi password `bcryptjs` cost 12 (hash tidak pernah sama dengan plaintext).
- Token sesi 256-bit disimpan ter-hash (`SHA-256`) dan sesi expired ditolak; cookie `HttpOnly`/`SameSite=Lax`/`Secure` di produksi.
- Rate limit login memakai IP dari `x-real-ip` atau entri terakhir `X-Forwarded-For` (entri pertama yang dipalsukan klien tidak membuka kunci), ditambah lockout per identifier setelah kegagalan beruntun.
- Reset password hanya lewat CLI server `npm run db:reset-password -- <username-or-email>`; tidak ada jalur reset lewat web/email yang perlu diuji.

### D. Core API & Database Transactions (`src/tests/api-integration.test.ts`)
- CRUD Kelas (tanpa kolom Tahun Ajaran, status Aktif/Nonaktif, cegah hapus kelas yang masih memiliki jadwal, import CSV/Excel dengan kotak import yang mulai kosong) dan CRUD Mata Pelajaran (hapus ditolak `409` bila masih dipakai ujian, nonaktifkan lewat form Edit).
- Mapping many-to-many satu ujian ke banyak kelas maupun dua ujian mapel sama ke URL berbeda per kelas; form ujian tanpa field Semester, Kelas Peserta dikelompokkan per tingkat dengan pilih-semua-per-tingkat, field Mata Pelajaran full width.
- Override manual (Buka Manual / Tutup Manual / Jadwal Otomatis), Reschedule, Buka Kembali, Hapus jadwal permanen, dan pencatatan `audit_logs` (tanpa menu/API baca).
- Filter status Jadwal Ujian: Semua/Belum Mulai/Dibuka/Ditutup/Selesai; tombol aksi desktop icon-only dan mobile berteks.
- Kalender memuat sampai 1.000 ujian dengan empat status; panah menggeser tanggal dan label tengah adalah angka tanggal terpilih.
- Dashboard menghitung Ditutup manual dan Selesai secara terpisah; Statistik hanya Akses Berhasil dengan total dihitung server-side.
- Endpoint `/api/public/exams` tidak pernah membocorkan `target_url` pada JSON response.
- Endpoint `/exam/[publicId]/access` memvalidasi status real-time, menolak saat Belum Mulai/Ditutup/Selesai (`403` + `access_logs` `DENIED` yang tidak tampil di Statistik), dan mengembalikan `302` + `Cache-Control: no-store` + `access_logs` `GRANTED` saat Dibuka.
- Proteksi endpoint `/api/operator/*` tanpa cookie sesi (`401`) dan proteksi CSRF same-origin (`403`).
- Skema pasca-migrasi `0002`: tabel dan kolom yang sudah di-drop tidak ada lagi, dan default `school_name` adalah SMPN 4 Matan Hilir Selatan.

## 3. E2E & Exam Browser Verification (Python Playwright + `webapp-testing`)
- Mobile (`390x844`, `360x800`) dan Desktop (`1440x900`) tanpa horizontal scroll.
- Alur siswa pilih tingkat, lalu kelas, lalu jadwal; penyimpanan kelas di `localStorage` dan ganti kelas; header hanya nama sekolah tanpa tahun ajaran/semester.
- Semua jam tampil `HH:MM WIB` tanpa detik dan dipaksa WIB apa pun zona waktu perangkat; hitung mundur tetap berdetik. Simulasi jam perangkat siswa dimajukan 5 jam -> tombol Masuk Ujian tetap tertutup sesuai jam WIB yang otoritatif di server.
- Kartu per status tampil benar: Belum Mulai berefek es, Dibuka ber-ring lime, Ditutup berelemen tanah, Selesai berefek api, lengkap dengan catatan otomatisnya.
- Operator login (username/email + password) -> enam menu saja -> membuat/mengubah jadwal -> Buka Manual -> portal siswa otomatis berubah ke Dibuka dalam <= 5 detik tanpa refresh manual; label "Dibuka manual s.d. HH:MM WIB" tampil di sisi operator.
- Halaman operator auto-refresh sekitar 50 detik saat tab terlihat.
- Simulasi offline -> banner offline aktif, tombol `Masuk Ujian` dinonaktifkan -> kembali online -> auto-reconnect dan sinkron ulang.
- Redirect di tab yang sama (`_self`), verifikasi tidak ada `target_url` di DOM HTML publik sebelum akses.
- Favicon `src/app/icon.svg` termuat.
- Console error check (nol error JS / nol uncaught exception).

## 4. Load & Stress Testing (`scripts/load-test.mjs` + `k6/exam-portal-load.js`)
- Menyediakan skrip resmi `k6` (`k6/exam-portal-load.js`) untuk skenario wajib (600 siswa landing, pilih kelas, jadwal, override manual saat trafik tinggi, redirect serentak, 1.000 concurrent stress test, reconnect storm, tutup manual saat trafik tinggi, dan soak test 2 jam).
- Menjalankan load & concurrency benchmark aktual terhadap build produksi dengan target p95 < 500 ms dan error rate < 0,1%, serta mendokumentasikan hasil aktualnya. Untuk produksi Vercel + Supabase Postgres (Transaction pooler, `DB_POOL_MAX=1`), benchmark penentu dijalankan terhadap lingkungan staging yang menyerupai produksi, bukan hanya server lokal.
