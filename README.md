# Portal Ujian Sekolah

Portal manajemen dan distribusi tautan ujian **SMPN 4 Matan Hilir Selatan**. Siswa memilih tingkat, lalu kelas, lalu melihat jadwal ujian kelasnya dan masuk ke tautan ujian eksternal (Google Forms, Microsoft Forms, Quizizz, Moodle, CBT, dan sejenisnya) saat statusnya **Dibuka**. Siswa tidak perlu login. Operator mengelola kelas, mata pelajaran, dan jadwal ujian, dapat membuka/menutup akses secara manual, dan melihat statistik klik akses.

Status ujian hanya ada empat: **Belum Mulai** (efek es), **Dibuka** (ring lime), **Ditutup** secara manual (elemen tanah), dan **Selesai** (efek api). Status ditentukan otomatis dari jadwal ditambah override manual operator; tombol masuk hanya aktif saat Dibuka. Semua waktu ditampilkan dalam WIB (Asia/Jakarta) dengan format jam `HH:MM WIB` tanpa detik, sedangkan hitung mundur tetap berdetik.

Menu operator yang ditampilkan hanya enam: Dashboard, Jadwal Ujian, Kalender, Kelas, Mata Pelajaran, dan Statistik.

Produksi berjalan di **Vercel** dengan database **Supabase Postgres** (Transaction pooler, port 6543), misalnya di https://smp4mhs.vercel.app. Favicon aplikasi adalah `src/app/icon.svg` (perisai, topi wisuda, dan buku).

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 4
- Drizzle ORM + PostgreSQL (Supabase Postgres di produksi; PGlite untuk pengembangan lokal)
- Vitest untuk pengujian

## Menjalankan Secara Lokal

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

Sesuaikan isi `.env` dengan lingkungan Anda sebelum menjalankan migrasi dan seed. Migrasi Drizzle juga berjalan otomatis saat request pertama (`getDb`); pembuatan file migrasi baru dilakukan lewat workflow manual **Generate Drizzle migration**.

Operator awal adalah `pijah@smp4.mhs`; passwordnya hanya diisi lewat environment variable `SEED_ADMIN_PASSWORD` saat seed awal, tidak pernah ditulis di repo. Setelah seed awal di produksi, set `AUTO_SEED=false`, hapus `SEED_ADMIN_PASSWORD`, lalu redeploy. Reset password operator dilakukan lewat CLI server:

```bash
npm run db:reset-password -- <username-or-email>
```

## Pemeriksaan

```bash
npm run typecheck
npm test
npm run build
```

CI GitHub Actions menjalankan ketiga perintah tersebut pada push ke `main` dan pada setiap pull request, dilengkapi GitGuardian dan Vercel Preview. ESLint sudah terpasang dengan flat config Next.js (`eslint.config.mjs`), jadi `npm run lint` bisa dijalankan lokal; langkah lint di CI menyusul setelah `.github/workflows/ci.yml` diedit manual (tambahkan `npm run lint`, hapus sisa `APP_SECRET`), karena file workflow tidak bisa di-push lewat koneksi GitHub yang dipakai.

## Dokumentasi

Dokumentasi produk, arsitektur, API, keamanan, SOP, dan panduan pengguna ada di folder [`docs/`](docs/).
