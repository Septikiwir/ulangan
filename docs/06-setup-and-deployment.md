# Setup & Production Deployment Guide
## Portal Ujian Sekolah

---

## 1. Prasyarat Lingkungan
- **Node.js 24 LTS** (atau Docker Engine 24+ & Docker Compose v2)
- **PostgreSQL 16** (produksi menggunakan container `postgres:16-alpine` atau managed PostgreSQL region Jakarta / terdekat)
- **Reverse Proxy HTTPS** (`Nginx` atau `Caddy`, konfigurasi tersedia di `docker/nginx.conf` dan `docker/Caddyfile`)

---

## 2. Setup Development Lokal

1. Salin template environment variable:
   ```bash
   cp .env.example .env
   ```
2. Sesuaikan nilai pada `.env`:
   - Untuk development cepat tanpa server PostgreSQL terpisah, gunakan `DATABASE_URL=pglite://.data/pglite`.
   - Untuk koneksi ke PostgreSQL lokal/Docker, gunakan `DATABASE_URL=postgresql://user:password@localhost:5432/portal_ujian`.
   - Isi `APP_SECRET` dengan nilai acak 64-karakter hex (`openssl rand -hex 32`).
   - Isi `SEED_ADMIN_PASSWORD` dengan password operator awal yang kuat.
3. Instal dependensi:
   ```bash
   npm install
   ```
4. Jalankan migrasi & seed database:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Jalankan test suite & development server:
   ```bash
   npm test
   npm run dev
   ```

---

## 3. Production Deployment (Docker Compose + PostgreSQL 16 + Nginx/Caddy)

1. Siapkan server target (baseline awal: **4 vCPU, 8 GB RAM, 50 GB SSD/NVMe**, region terdekat sekolah seperti Jakarta `ap-southeast-3` / `asia-southeast2`).
2. Buat file `.env` di server produksi dengan kredensial kuat (jangan pernah commit `.env` ke Git):
   ```env
   POSTGRES_DB=portal_ujian
   POSTGRES_USER=portal_user
   POSTGRES_PASSWORD=<STRONG_RANDOM_PASSWORD>
   APP_SECRET=<64_HEX_RANDOM_SECRET>
   APP_ORIGIN=https://ujian.sekolah.sch.id
   SESSION_TTL_HOURS=12
   DB_POOL_MAX=30
   ALLOW_INSECURE_COOKIE=false
   SEED_ADMIN_USERNAME=operator
   SEED_ADMIN_EMAIL=operator@sekolah.sch.id
   SEED_ADMIN_PASSWORD=<STRONG_INITIAL_ADMIN_PASSWORD>
   ```
3. Pasang sertifikat SSL/TLS (misalnya Let's Encrypt via Certbot atau Cloudflare Origin Certificate) di `docker/certs/` untuk Nginx, atau gunakan `docker/Caddyfile` untuk HTTPS otomatis.
4. Bangun dan jalankan stack:
   ```bash
   docker compose up -d --build
   ```
5. Jalankan migrasi dan seed operator awal (satu kali saat instalasi awal):
   ```bash
   docker compose exec app node -e "console.log('Ensure DB ready')"
   docker compose exec postgres psql -U portal_user -d portal_ujian -c "\dt"
   ```
   *(Catatan: `getDb()` pada startup otomatis menerapkan SQL migration dari `./drizzle`. Untuk seeding awal operator di produksi, jalankan container sekali dengan `npm run db:seed` atau script bootstrap dengan `SEED_ADMIN_PASSWORD` terpasang.)*
6. Segera login ke `https://ujian.sekolah.sch.id/operator/login`, ubah password atau aktifkan **MFA TOTP**, serta verifikasi `/api/health` mengembalikan status `200 OK`.

---

## 4. Jalur Upgrade Infrastruktur

Apabila jumlah siswa serentak melebihi kapasitas single-node baseline:
1. Pisahkan PostgreSQL ke server/managed DB tersendiri (`DATABASE_URL` menunjuk host DB khusus + standby read/failover).
2. Jalankan beberapa replika container `app` di belakang Load Balancer (Nginx/Cloud LB).
3. Apabila menjalankan lebih dari satu instance aplikasi Next.js, tambahkan **Redis Pub/Sub** pada `src/lib/events.ts` agar broadcast SSE `exam_updated` tersebar merata antar instance app.
