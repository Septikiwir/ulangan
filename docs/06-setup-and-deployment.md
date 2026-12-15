# Setup & Production Deployment Guide
## Portal Ujian Sekolah

Produksi Portal Ujian Sekolah SMPN 4 Matan Hilir Selatan berjalan di **Vercel** dengan database **Supabase Postgres** (Transaction pooler, port 6543), misalnya di https://smp4mhs.vercel.app.

---

## 1. Prasyarat Lingkungan
- **Node.js 24 LTS** untuk pengembangan lokal
- **Akun Vercel** untuk hosting produksi (HTTPS ditangani Vercel)
- **Proyek Supabase** dengan Postgres; aplikasi terhubung langsung via Drizzle ke Transaction pooler (port 6543)

---

## 2. Setup Development Lokal

1. Salin template environment variable:
   ```bash
   cp .env.example .env
   ```
2. Sesuaikan nilai pada `.env`:
   - Untuk development cepat tanpa server PostgreSQL terpisah, gunakan `DATABASE_URL=pglite://.data/pglite`.
   - Untuk koneksi ke PostgreSQL lokal, gunakan `DATABASE_URL=postgresql://user:password@localhost:5432/portal_ujian`.
   - `APP_ORIGIN=http://localhost:3000` untuk lokal.
   - Isi `SEED_ADMIN_PASSWORD` dengan password operator awal yang kuat hanya bila menjalankan seed; operator awal adalah `pijah@smp4.mhs`. Jangan pernah commit password asli.
3. Instal dependensi:
   ```bash
   npm install
   ```
4. Jalankan migrasi & seed database:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   Migrasi Drizzle juga berjalan otomatis saat request pertama (`getDb`), jadi skema akan terpasang pada akses pertama bila belum termigrasi.
5. Jalankan test suite & development server:
   ```bash
   npm test
   npm run dev
   ```

Pemeriksaan sebelum push: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. CI GitHub Actions menjalankan typecheck/test/build ditambah GitGuardian dan Vercel Preview; langkah lint di CI menyusul setelah `.github/workflows/ci.yml` diedit manual (tambahkan `npm run lint`, hapus sisa `APP_SECRET` yang tidak lagi dipakai aplikasi), karena file workflow tidak bisa di-push lewat koneksi GitHub yang dipakai.

---

## 3. Production Deployment (Vercel + Supabase Postgres)

### 3.1 Siapkan Supabase
1. Buat proyek Supabase dan ambil connection string **Transaction pooler** (port **6543**) untuk `DATABASE_URL`. Connection string ini hanya dipasang di environment Vercel, tidak pernah ditulis di repo, dokumen, atau chat.
2. Matikan **Data API** dan **grant otomatis** pada pengaturan Supabase, dan pastikan **Row Level Security (RLS) otomatis diaktifkan**. Aplikasi terhubung langsung ke Postgres via Drizzle, jadi tidak ada jalur akses data publik selain aplikasi.
3. Skema pasca-migrasi `0002` tidak lagi memiliki tabel `password_reset_tokens` dan `allowed_domains` serta kolom `exams.is_postponed`, `exams.archived_at`, `exams.publication_status`, dan `classes.archived_at`; default nama sekolah adalah SMPN 4 Matan Hilir Selatan.

### 3.2 Environment Variable di Vercel
Pasang environment variable berikut di Vercel (Production):

```env
DATABASE_URL=postgresql://<user>:<password>@<host>:6543/<database>
APP_ORIGIN=https://smp4mhs.vercel.app
DB_POOL_MAX=1
SESSION_TTL_HOURS=12
ALLOW_INSECURE_COOKIE=false
```

- `APP_ORIGIN` harus sama persis dengan domain produksi yang dipakai, tanpa trailing slash. Bila domain berubah, perbarui nilai ini agar pemeriksaan CSRF same-origin tetap benar.
- `DB_POOL_MAX=1` wajib di serverless agar tiap instance function hanya memegang satu koneksi di belakang Transaction pooler.

### 3.3 Seed Operator Awal (Satu Kali)
1. Untuk deploy pertama yang sekaligus melakukan seed, tambahkan sementara:
   ```env
   AUTO_SEED=true
   SEED_ADMIN_USERNAME=pijah@smp4.mhs
   SEED_ADMIN_EMAIL=pijah@smp4.mhs
   SEED_ADMIN_PASSWORD=<STRONG_INITIAL_ADMIN_PASSWORD>
   ```
   Password operator hanya disuplai lewat environment variable ini, tidak pernah ditulis di kode atau dokumen.
2. Deploy, lalu verifikasi portal siswa terbuka dan login operator `pijah@smp4.mhs` berhasil di `/operator/login`.
3. Segera setelah seed awal berhasil: set `AUTO_SEED=false`, **hapus `SEED_ADMIN_PASSWORD`** dari environment Vercel, lalu **redeploy**. Langkah ini mencegah seed berjalan lagi dan menghilangkan password awal dari konfigurasi produksi.

### 3.4 Migrasi Database
- Migrasi Drizzle yang sudah ada di repo berjalan **otomatis saat request pertama** (`getDb`), termasuk di produksi setelah deploy.
- Untuk membuat file migrasi baru setelah mengubah skema, jalankan workflow manual **Generate Drizzle migration** dari tab Actions GitHub pada branch terkait, lalu verifikasi isi SQL yang dihasilkan (hanya perubahan yang dimaksud) sebelum merge.

### 3.5 Reset Password Operator
Tidak ada reset password lewat web/email. Jalankan CLI dari server/lingkungan tepercaya yang memiliki akses database:

```bash
npm run db:reset-password -- <username-or-email>
```

---

## 4. Jalur Upgrade Infrastruktur

Apabila jumlah siswa serentak melebihi kapasitas saat ini:
1. Naikkan kapasitas Supabase Postgres dan pantau pemakaian Transaction pooler; pertahankan `DB_POOL_MAX=1` per instance serverless selama memakai pooler.
2. Manfaatkan scaling otomatis Vercel untuk function; pastikan query tetap terindeks dan tidak ada query N+1 pada jalur publik.
3. Apabila broadcast SSE `exam_updated` perlu menyebar merata antar instance, tambahkan pub/sub eksternal (mis. Redis) pada `src/lib/events.ts`; halaman operator sendiri sudah auto-refresh sekitar 50 detik saat tab terlihat sebagai jaring pengaman.
