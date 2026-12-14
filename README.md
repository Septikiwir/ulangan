# Portal Ujian Sekolah

Portal manajemen dan distribusi tautan ujian sekolah. Siswa memilih tingkat dan kelas, lalu melihat jadwal ujian kelasnya dan masuk ke tautan ujian eksternal (Google Forms, Microsoft Forms, Quizizz, Moodle, CBT, dan sejenisnya) saat statusnya dibuka. Operator mengelola kelas, mata pelajaran, dan jadwal ujian, dapat membuka/menutup akses secara manual, dan melihat statistik klik akses.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 4
- Drizzle ORM + PostgreSQL (PGlite untuk pengembangan lokal)
- Vitest untuk pengujian

## Menjalankan Secara Lokal

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

Sesuaikan isi `.env` dengan lingkungan Anda sebelum menjalankan migrasi dan seed.

## Pemeriksaan

```bash
npm run typecheck
npm test
npm run build
```

CI GitHub Actions menjalankan ketiga perintah tersebut pada push ke `main` dan pada setiap pull request.

## Dokumentasi

Dokumentasi produk, arsitektur, API, keamanan, SOP, dan panduan pengguna ada di folder [`docs/`](docs/).
