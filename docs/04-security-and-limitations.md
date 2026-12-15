# Security Architecture, Threat Model & System Limitations
## Portal Ujian Sekolah

---

## 1. Security Controls

### 1.1 Operator Authentication & Session Management
- **Login**: Operator masuk dengan username/email + password. Operator awal adalah `pijah@smp4.mhs`; passwordnya hanya disuplai lewat environment variable `SEED_ADMIN_PASSWORD` saat seed awal dan tidak pernah ditulis di repo atau dokumen.
- **Password Hashing**: `bcryptjs` dengan cost factor 12; password mentah tidak pernah disimpan maupun dicatat pada log.
- **Session Storage**: Token acak kriptografis 256-bit (`crypto.randomBytes(32)`) disimpan sebagai SHA-256 hash pada tabel `sessions` di PostgreSQL, sehingga pencurian isi cookie atau kebocoran tabel parsial dapat segera di-revoke.
- **Cookie Security**: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` aktif otomatis saat protokol HTTPS / production (`NODE_ENV=production` dan `ALLOW_INSECURE_COOKIE` tidak di-set). Produksi di Vercel selalu HTTPS.
- **Brute-Force Rate Limiting**: Tabel `login_rate_limits` melacak percobaan login gagal. Alamat IP klien diambil dari `x-real-ip` atau entri terakhir `X-Forwarded-For` (bukan entri pertama yang bisa dipalsukan klien), ditambah lapisan lockout per identifier (username/email); setelah kegagalan beruntun melewati ambang, login dikunci sementara (HTTP `429 Too Many Requests`) dengan header `Retry-After`.
- **Password Reset**: Tidak ada reset password lewat web maupun email. Satu-satunya jalur adalah CLI server `npm run db:reset-password -- <username-or-email>`, yang hanya bisa dijalankan pihak yang punya akses server/database.
- **Seed Awal**: `AUTO_SEED` dan `SEED_ADMIN_PASSWORD` hanya dipakai saat seed awal. Setelahnya set `AUTO_SEED=false`, hapus `SEED_ADMIN_PASSWORD` dari environment produksi, lalu redeploy.

### 1.2 Authorization & CSRF Protection
- Seluruh route `/operator/*` (kecuali `/operator/login`) dan `/api/operator/*` memvalidasi sesi di server; handler operator berada di balik `requireOperatorAuth` (CSRF same-origin + sesi + role).
- Siswa tidak pernah memiliki token operator dan tidak pernah dapat memodifikasi kelas, mata pelajaran, atau ujian. Siswa mengakses portal tanpa login.
- Proteksi CSRF ganda:
  1. Cookie session `SameSite=Lax`.
  2. Verifikasi same-origin (`Origin` / `Referer` terhadap `Host`/`APP_ORIGIN`) pada seluruh endpoint mutasi (`POST`, `PATCH`, `PUT`, `DELETE`). `APP_ORIGIN` di produksi harus sama persis dengan domain yang dipakai (mis. `https://smp4mhs.vercel.app`), tanpa trailing slash.
- SQL Injection dicegah melalui parameterized queries Drizzle ORM dan validasi skema Zod di seluruh boundary API.
- XSS dicegah oleh React auto-escaping (tanpa `dangerouslySetInnerHTML`), sanitasi input URL, serta security headers di `next.config.ts`, termasuk **Content-Security-Policy (CSP)**, `X-Content-Type-Options: nosniff`, dan `X-Frame-Options: DENY`.
- Aksi operator yang penting dicatat ke `audit_logs` sebagai catatan internal; tidak ada menu atau API untuk membaca audit log.

### 1.3 Link Protection & Anti-Injection
- `target_url` hanya disimpan di backend dan **tidak pernah** dikembalikan pada `/api/public/bootstrap`, `/api/public/exams`, `/api/public/events`, maupun HTML render awal daftar ujian. URL hanya muncul sebagai header `Location` pada redirect `302` setelah status Dibuka terverifikasi server-side (`evaluateExamAccess`).
- Link ujian boleh HTTPS publik apa pun; operator mengisi form apa adanya. Tidak ada allowlist domain terdaftar dan tidak ada tombol Cek Link.
- Validasi URL anti-injeksi tetap ketat:
  - Hanya mengizinkan skema `https:` (menolak `http:`, `javascript:`, `data:`, `file:`, `vbscript:`).
  - Menolak URL yang memuat kredensial (`https://user:pass@host/...`).
  - Menolak host `localhost`, `*.local`, `*.internal`, dan alamat IP literal privat/loopback/link-local (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`).
- Redirect Endpoint (`/exam/[publicId]/access`):
  - Mengirim `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` dan `Pragma: no-cache` agar proxy/browser tidak pernah meng-cache respons 302 sebelum waktunya.
  - Tidak menerima parameter `url` atau `next` dari query string publik (anti Open Redirect).
  - Upaya akses saat status bukan Dibuka dicatat sebagai `DENIED` di `access_logs` sebagai pengaman server-side; Statistik hanya menampilkan Akses Berhasil.

### 1.4 Database & Production Environment
- Produksi berjalan di Vercel (serverless) dengan Supabase Postgres lewat Transaction pooler (port 6543) dan `DB_POOL_MAX=1` per instance.
- Data API Supabase dan grant otomatis dimatikan, dan Row Level Security (RLS) otomatis diaktifkan; aplikasi terhubung langsung ke Postgres lewat Drizzle, sehingga tidak ada jalur akses data publik selain aplikasi itu sendiri.
- Connection string database (`DATABASE_URL`) hanya ada di environment Vercel, tidak pernah di repo, dokumen, atau chat.
- Migrasi Drizzle berjalan otomatis saat request pertama (`getDb`); file migrasi baru dibuat lewat workflow manual **Generate Drizzle migration** dan isinya diverifikasi sebelum merge.

---

## 2. Important System Limitations

1. **Batas Kendali Portal**: Portal hanya mengatur akses masuk menuju tautan ujian eksternal, bukan pelaksanaan atau pengerjaan ujian di platform tujuan.
2. **Eksposur URL Setelah Redirect**: Setelah siswa diarahkan ke platform ujian eksternal (misal Google Forms atau Moodle), siswa dapat melihat URL tujuan di address bar browser dan secara teknis berpotensi membagikannya.
3. **Penutupan Akses Portal Tidak Menghentikan Sesi Eksternal**: Tutup Manual atau berakhirnya `end_at` (status Selesai) mencegah permintaan akses baru melalui portal, tetapi tidak otomatis menutup formulir/halaman yang sudah terlanjur terbuka di perangkat siswa.
4. **Pembatasan Pengumpulan Jawaban**: Pengaturan batas waktu submit, pembatasan satu respons, atau penutupan form harus diaktifkan langsung pada platform ujian eksternal yang digunakan sekolah.
5. **Integrasi Penutupan Otomatis Eksternal**: Penutupan ujian pada platform pihak ketiga hanya dapat dilakukan secara terprogram apabila platform tersebut menyediakan API resmi dan sekolah mengonfigurasinya.
6. **Validasi Identitas Siswa**: Karena siswa tidak login, pemilihan tingkat/kelas bersifat *self-selected* dan tidak dapat memverifikasi secara kriptografis bahwa pengakses benar-benar siswa kelas tersebut.
7. **Interpretasi Statistik Akses**: Statistik hanya menampilkan Akses Berhasil menuju endpoint `/exam/[publicId]/access`, bukan jumlah siswa unik maupun bukti penyelesaian ujian. Totalnya dihitung server-side.
8. **Pemantauan Aktivitas di Luar Portal**: Portal tidak dapat memantau tab lain, aplikasi lain, atau aktivitas siswa setelah berpindah ke website eksternal.
9. **Kapasitas Platform Eksternal**: Kelulusan uji beban portal (600–1.000 concurrent users) menjamin kesiapan portal distribusi tautan sekolah, bukan kapasitas server platform ujian eksternal.
