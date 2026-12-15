# Operational, Backup & Recovery SOP
## Portal Ujian Sekolah

Produksi berjalan di Vercel dengan Supabase Postgres (Transaction pooler, port 6543), misalnya di https://smp4mhs.vercel.app. Semua jam operasional di bawah ini adalah WIB (Asia/Jakarta); tampilan jam di aplikasi berformat `HH:MM WIB` tanpa detik.

---

## 1. Standard Operating Procedure (SOP) Operasional Ujian

### H-1 Sebelum Ujian
1. **Verifikasi Kelas & Mata Pelajaran**: Periksa daftar kelas di menu **Kelas** (status Aktif/Nonaktif; import CSV/Excel bila perlu, kotak import mulai kosong) dan mapel di menu **Mata Pelajaran**. Menghapus mapel yang masih dipakai ujian akan ditolak; gunakan form Edit untuk menonaktifkan.
2. **Input Jadwal Ujian**:
   - Tambahkan atau edit jadwal di menu **Jadwal Ujian**. Form tidak memiliki field Semester (semester aktif otomatis), field Mata Pelajaran tampil full width, dan Kelas Peserta dikelompokkan per tingkat dengan pilih-semua-per-tingkat.
   - Isi **URL Tujuan** dengan link HTTPS publik apa pun (Google Forms, Microsoft Forms, Quizizz, Moodle, CBT, dll.). Sistem menolak URL non-HTTPS, URL berkredensial, serta host `localhost`/IP privat. Periksa kembali ejaan URL secara manual sebelum menyimpan, karena tidak ada tombol pemeriksa tautan.
   - Pastikan **Jam Buka** dan **Jam Tutup** (WIB) benar. Status ujian ditentukan otomatis dari jadwal: Belum Mulai sebelum jam buka, Dibuka pada rentang `[jam buka, jam tutup)`, Selesai setelah jam tutup, dan Ditutup hanya bila ditutup manual.
3. **Cek Kalender**: Buka menu **Kalender** untuk memastikan tidak ada jadwal yang bertabrakan; panah kiri/kanan menggeser tanggal, label angka di tengah adalah tanggal terpilih (klik untuk kembali ke hari ini).

### Hari-H Pelaksanaan Ujian
1. **30 Menit Sebelum Mulai**: Buka **Dashboard** operator (bisa diakses melalui laptop maupun smartphone). Periksa hitungan ujian hari ini; hitungan Ditutup manual dan Selesai tampil terpisah. Halaman operator auto-refresh sekitar 50 detik saat tab terlihat.
2. **Saat Ujian Dimulai**:
   - Jadwal Otomatis membuka akses tepat pada jam buka; siswa melihat kartu Dibuka (ring lime) dan tombol Masuk Ujian aktif hanya pada status ini.
   - Jika terjadi keterlambatan pengawas atau kendala teknis, gunakan **Tutup Manual** atau **Buka Manual** dalam 1–2 klik (tombol desktop icon-only, mobile berteks). Buka Manual kedaluwarsa otomatis dalam 180 menit dan berlabel "Dibuka manual s.d. HH:MM WIB"; gunakan **Jadwal Otomatis** untuk mengembalikan kendali ke jadwal.
   - Siswa yang sudah membuka halaman portal menerima pembaruan status otomatis dalam **maksimal 5 detik** tanpa refresh manual.
3. **Jika Jadwal Berubah**:
   - Gunakan **Reschedule** untuk menggeser jam ujian yang belum Dibuka/Selesai (tombol ini disembunyikan saat Dibuka atau Selesai).
   - Untuk ujian susulan setelah status Selesai, gunakan **Buka Kembali** (popup, default dibuka sekarang sampai +2 jam).
   - **Hapus** jadwal bersifat permanen dan meminta konfirmasi; gunakan hanya bila jadwal memang tidak diperlukan lagi.
4. **Jika Terjadi Gangguan Link / Ganti Paket Soal**:
   - Edit link tujuan pada menu **Jadwal Ujian**, periksa URL HTTPS-nya, simpan.
   - Sampaikan instruksi terbaru kepada siswa yang mengalami kendala melalui kanal komunikasi sekolah.
5. **Setelah Sesi Selesai**:
   - Pastikan status sudah Selesai, atau Ditutup manual bila memang ditutup operator (kembalikan ke Jadwal Otomatis bila sebelumnya memakai Buka Manual dan jendelanya belum kedaluwarsa).
   - Periksa menu **Statistik** untuk evaluasi operasional; yang ditampilkan hanya Akses Berhasil dengan total dihitung server-side.

### Akun Operator
- Login operator memakai username/email + password di `/operator/login` (operator awal `pijah@smp4.mhs`).
- Lupa password tidak bisa direset lewat web/email; hubungi pengelola server untuk menjalankan CLI `npm run db:reset-password -- <username-or-email>`.
- Pastikan `AUTO_SEED=false` dan `SEED_ADMIN_PASSWORD` sudah dihapus dari environment Vercel setelah seed awal.

---

## 2. Backup & Recovery SOP

### Backup Database Produksi (Supabase Postgres)
- Gunakan mekanisme backup yang tersedia pada proyek Supabase, dan/atau ekspor berkala dengan `pg_dump` dari lingkungan tepercaya memakai kredensial database yang sesuai. Simpan hasil backup di penyimpanan aman di luar Vercel/Supabase, dengan retensi minimal 14 hari.
- Connection string database hanya ada di environment Vercel; jangan menyalinnya ke dokumen, repo, atau chat saat menjalankan backup.
- Contoh pola ekspor manual (sesuaikan host/kredensial dari pengaturan Supabase, jangan memakai nilai contoh ini apa adanya):
  ```bash
  pg_dump -Fc "$DATABASE_URL" > "portal_ujian_$(date +%Y%m%d_%H%M%S).dump"
  ```

### Pengujian & Prosedur Restore
1. Uji restore minimal sebulan sekali pada database uji terpisah:
   ```bash
   pg_restore -d <database-uji> --clean --if-exists portal_ujian_YYYYMMDD_HHMMSS.dump
   ```
2. Jika terjadi kerusakan database produksi:
   - Umumkan gangguan ke sekolah dan hentikan perubahan jadwal sementara.
   - Restore backup terbaru ke database Supabase tujuan.
   - Akses aplikasi sekali agar migrasi Drizzle otomatis (`getDb`) memastikan versi skema mutakhir; bila perlu buat migrasi baru lewat workflow manual **Generate Drizzle migration**.
   - Verifikasi portal siswa, login operator, dan data jadwal hari itu sebelum ujian dilanjutkan.

### Mode Lokal / PGlite (Development)
Untuk backup cepat `.data/pglite`, hentikan server lalu salin folder `.data/pglite` ke penyimpanan aman.
