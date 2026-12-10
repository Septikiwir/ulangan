# Security Architecture, Threat Model & System Limitations
## Portal Ujian Sekolah

---

## 1. Security Controls

### 1.1 Operator Authentication & Session Management
- **Password Hashing**: `bcryptjs` (cost factor 12) atau Argon2id; password mentah tidak pernah disimpan maupun dicatat pada log.
- **Session Storage**: Token acak kriptografis 256-bit (`crypto.randomBytes(32)`) disimpan sebagai SHA-256 hash pada tabel `sessions` di PostgreSQL, sehingga pencurian isi cookie atau kebocoran tabel parsial dapat segera di-revoke.
- **Cookie Security**: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` aktif otomatis saat protokol HTTPS / production (`NODE_ENV=production` dan `ALLOW_INSECURE_COOKIE` tidak di-set).
- **Brute-Force Rate Limiting**: Tabel `login_rate_limits` melacak percobaan login gagal per `ip + username/email`; setelah 5 kegagalan dalam 15 menit, login dikunci sementara (HTTP `429 Too Many Requests`) dengan header `Retry-After`.
- **Password Reset**: Token reset 256-bit satu kali pakai berbatas waktu (30 menit), disimpan ter-hash (`SHA-256`), dengan `used_at` untuk mencegah replay.
- **Multi-Factor Authentication (MFA)**: Dukungan opsional TOTP (RFC 6238, SHA-1, 6 digit, window ±1 langkah) per akun operator yang dapat diaktifkan/dinonaktifkan di Pengaturan.

### 1.2 Authorization & CSRF Protection
- Seluruh route `/operator/*` (kecuali `/operator/login` dan `/operator/reset-password`) dan `/api/operator/*` memvalidasi sesi di server (`getOperatorSession()`).
- Siswa tidak pernah memiliki token operator dan tidak pernah dapat memodifikasi kelas, mata pelajaran, ujian, atau pengumuman.
- Proteksi CSRF ganda:
  1. Cookie session `SameSite=Lax`.
  2. Verifikasi `Origin` / `Referer` / `X-Requested-With` pada seluruh endpoint mutasi (`POST`, `PATCH`, `PUT`, `DELETE`).
- SQL Injection dicegah melalui parameterized queries Drizzle ORM dan validasi skema Zod di seluruh boundary API.
- XSS dicegah oleh React auto-escaping, sanitasi input URL, serta header **Content-Security-Policy (CSP)**, `X-Content-Type-Options: nosniff`, dan `X-Frame-Options: DENY` (atau `SAMEORIGIN` untuk preview internal).

### 1.3 Link Protection & Anti-SSRF
- `target_url` hanya disimpan di backend dan **tidak pernah** dikembalikan pada `/api/public/bootstrap`, `/api/public/exams`, `/api/public/events`, maupun HTML render awal daftar ujian.
- Validasi URL ketat:
  - Hanya mengizinkan skema `https:` (menolak `http:`, `javascript:`, `data:`, `file:`, `vbscript:`).
  - Memeriksa host terhadap tabel `allowed_domains` yang dikelola operator (mendukung exact domain atau subdomain yang sah).
  - Menolak alamat IP literal privat/loopback/link-local (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `localhost`, `*.local`, `*.internal`).
- Endpoint Server-side Link Checker (`/api/operator/exams/check-link`):
  - Melakukan DNS resolution terlebih dahulu sebelum melakukan HTTP `HEAD`/`GET` ber-timeout pendek (`4000ms`), menolak setiap IP resolved yang termasuk range privat/reserved, dan menonaktifkan auto-follow redirect ke IP internal.
- Redirect Endpoint (`/exam/[publicId]/access`):
  - Mengirim `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` dan `Pragma: no-cache` agar proxy/browser tidak pernah meng-cache respons 302 sebelum waktunya.
  - Tidak menerima parameter `url` atau `next` dari query string publik (anti Open Redirect).

---

## 2. Important System Limitations (Sesuai Bagian 22)

1. **Batas Kendali Portal**: Portal hanya mengatur akses masuk menuju tautan ujian eksternal, bukan pelaksanaan atau pengerjaan ujian di platform tujuan.
2. **Eksposur URL Setelah Redirect**: Setelah siswa diarahkan ke platform ujian eksternal (misal Google Forms atau Moodle), siswa dapat melihat URL tujuan di address bar browser dan secara teknis berpotensi membagikannya.
3. **Penutupan Akses Portal Tidak Menghentikan Sesi Eksternal**: Mengubah status menjadi `FORCE_CLOSE` atau berakhirnya `end_at` mencegah permintaan akses baru melalui portal, tetapi tidak otomatis menutup formulir/halaman yang sudah terlanjur terbuka di perangkat siswa.
4. **Pembatasan Pengumpulan Jawaban**: Pengaturan batas waktu submit, pembatasan satu respons, atau penutupan form harus diaktifkan langsung pada platform ujian eksternal yang digunakan sekolah.
5. **Integrasi Penutupan Otomatis Eksternal**: Penutupan ujian pada platform pihak ketiga hanya dapat dilakukan secara terprogram apabila platform tersebut menyediakan API resmi dan sekolah mengonfigurasinya.
6. **Validasi Identitas Siswa pada MVP**: Karena MVP tidak mewajibkan login siswa, pemilihan kelas bersifat *self-selected* dan tidak dapat memverifikasi secara kriptografis bahwa pengakses benar-benar siswa kelas tersebut (arsitektur siap diaktifkan ke mode autentikasi siswa di fase lanjutan).
7. **Interpretasi Statistik Akses**: Metrik klik akses mencatat upaya akses menuju endpoint `/exam/[publicId]/access`, bukan jumlah siswa unik maupun bukti penyelesaian ujian.
8. **Pemantauan Aktivitas di Luar Portal**: Portal tidak dapat memantau tab lain, aplikasi lain, atau aktivitas siswa setelah berpindah ke website eksternal.
9. **Kapasitas Platform Eksternal**: Kelulusan uji beban portal (600–1.000 concurrent users) menjamin kesiapan portal distribusi tautan sekolah, bukan kapasitas server platform ujian eksternal.
