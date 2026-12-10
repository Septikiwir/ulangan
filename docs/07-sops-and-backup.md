# Operational, Backup & Recovery SOP
## Portal Ujian Sekolah

---

## 1. Standard Operating Procedure (SOP) Operasional Ujian

### H-1 Sebelum Ujian
1. **Verifikasi Tahun Ajaran & Semester**: Pastikan semester aktif pada `/operator/settings` sudah benar.
2. **Verifikasi Kelas & Mata Pelajaran**: Periksa daftar kelas aktif di `/operator/classes` dan mapel di `/operator/subjects`.
3. **Input & Cek Link Ujian**:
   - Tambahkan atau edit jadwal di `/operator/exams`.
   - Gunakan tombol **Cek Link** untuk memastikan URL memakai HTTPS, masuk domain allowlist, dan dapat dijangkau.
   - Klik tombol **Preview Link** untuk memastikan form ujian eksternal terbuka dengan benar.
   - Pastikan waktu **Jam Buka** dan **Jam Tutup** sesuai WIB dan publikasi diset **Terbit (`PUBLISHED`)**.
4. **Siapkan Pengumuman**: Terbitkan pengumuman tata tertib di `/operator/announcements`.

### Hari-H Pelaksanaan Ujian
1. **30 Menit Sebelum Mulai**: Buka `/operator` (bisa diakses melalui laptop maupun smartphone). Periksa `/api/health` dan daftar ujian hari ini.
2. **Saat Ujian Dimulai**:
   - Mode `AUTO` akan membuka akses secara otomatis tepat pada jam buka server.
   - Jika terjadi keterlambatan pengawas atau kendala teknis, gunakan **Tutup Manual (`FORCE_CLOSE`)** atau **Buka Manual (`FORCE_OPEN`)** dalam 1–2 klik.
   - Siswa yang sudah membuka halaman portal akan menerima pembaruan status otomatis dalam **maksimal 5 detik** tanpa refresh manual.
3. **Jika Terjadi Gangguan Link / Ganti Paket Soal**:
   - Edit link tujuan pada `/operator/exams`, tekan **Cek Link**, simpan.
   - Tambahkan pengumuman prioritas **Darurat** agar siswa yang mengalami kendala langsung melihat instruksi terbaru.
4. **Setelah Sesi Selesai**:
   - Pastikan akses sudah berstatus `Ditutup` (atau kembalikan ke `AUTO` bila sebelumnya menggunakan `FORCE_OPEN`).
   - Periksa **Statistik** dan **Activity Log** untuk evaluasi operasional.

---

## 2. Backup & Recovery SOP

### Backup Harian Otomatis (PostgreSQL)
Jalankan cron di host server setiap malam pukul `01:00 WIB`:
```bash
#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="/opt/portal-ujian/backups"
mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
docker compose exec -T postgres pg_dump -U portal_user -Fc portal_ujian > "$BACKUP_DIR/portal_ujian_${STAMP}.dump"
# Retensi 14 hari
find "$BACKUP_DIR" -name "*.dump" -mtime +14 -delete
```

### Pengujian & Prosedur Restore
1. Uji restore minimal sebulan sekali pada database uji:
   ```bash
   createdb -U portal_user portal_ujian_restore_test
   pg_restore -U portal_user -d portal_ujian_restore_test --clean --if-exists backups/portal_ujian_YYYYMMDD_HHMMSS.dump
   ```
2. Jika terjadi kerusakan database produksi:
   - Hentikan container `app` sementara (`docker compose stop app`).
   - Restore backup terbaru ke database PostgreSQL (`pg_restore --clean --if-exists`).
   - Jalankan `npm run db:migrate` untuk memastikan versi skema mutakhir.
   - Jalankan kembali `docker compose start app` dan verifikasi `/api/health` serta data jadwal.

### Mode Lokal / PGlite (Development)
Untuk backup cepat `.data/pglite`, hentikan server lalu salin folder `.data/pglite` ke lokasi arsip aman.
