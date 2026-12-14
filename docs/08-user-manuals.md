# Panduan Pengguna (User Manual)
## Portal Ujian Sekolah

---

## Bagian A — Panduan untuk Siswa

1. **Membuka Portal Ujian**
   - Buka alamat Portal Ujian Sekolah melalui browser (Chrome, Safari, Edge, Firefox) atau aplikasi **Exam Browser / CBT Browser** sekolah.
2. **Memilih Kelas**
   - Pada halaman utama, cari atau ketuk tombol kelas Anda (misalnya **VIII B**).
   - Pilihan kelas akan tersimpan otomatis di perangkat Anda sehingga pada kunjungan berikutnya daftar ujian kelas Anda langsung muncul.
   - Jika salah memilih kelas, tekan tombol **Ganti Kelas**.
3. **Memantau Jadwal**
   - Gunakan filter **Hari ini**, **Besok**, atau **Semua jadwal** untuk melihat mata pelajaran Anda.
   - Jam resmi yang ditampilkan di pojok atas adalah **waktu server (WIB)**, bukan jam perangkat pribadi.
4. **Masuk ke Ujian**
   - Ketika status berubah menjadi hijau **Dibuka**, tekan tombol **Masuk Ujian**.
   - Anda akan langsung diarahkan di tab yang sama menuju platform ujian (Google Forms / Microsoft Forms / Quizizz / CBT).
   - Jika koneksi internet Anda terputus, tombol **Masuk Ujian** otomatis dinonaktifkan sementara hingga koneksi kembali tersambung.

---

## Bagian B — Panduan untuk Operator Sekolah

1. **Masuk ke Portal Operator**
   - Buka `/operator/login`, masukkan username/email serta password operator.
2. **Menyiapkan Tahun Ajaran, Kelas & Mata Pelajaran**
   - Pastikan tahun ajaran, semester aktif, dan **Domain Allowlist** tujuan ujian sudah terdaftar (data referensi ini dikelola melalui API internal operator; menu operator yang ditampilkan hanya Dashboard, Jadwal Ujian, Kalender, Kelas, Mata Pelajaran, dan Statistik).
   - Kelola daftar kelas di menu **Kelas** (tersedia tombol **Import CSV / Excel** untuk impor massal).
   - Kelola mata pelajaran dinamis di menu **Mata Pelajaran**.
3. **Membuat & Mempublikasikan Jadwal Ujian**
   - Buka menu **Jadwal Ujian** -> **Buat Jadwal Ujian**.
   - Pilih mata pelajaran, semester, dan centang satu atau beberapa **Kelas Peserta**. (Untuk mata pelajaran sama yang memakai soal berbeda per kelas, buat jadwal terpisah per paket kelas).
   - Masukkan **URL Tujuan** (`https://...`), klik **Cek Link** untuk memverifikasi keabsahan dan jangkauan URL.
   - Atur **Jam Buka** & **Jam Tutup** (WIB) serta pilih status **Publikasikan** (atau simpan sebagai **Draf** terlebih dahulu).
4. **Mengontrol Akses Secara Manual (Darurat / Cepat)**
   - Pada halaman **Dashboard** maupun **Jadwal Ujian**, gunakan tombol **Buka** (`FORCE_OPEN`), **Tutup** (`FORCE_CLOSE`), atau **Auto** langsung dari baris ujian.
   - Untuk aksi pada banyak jadwal sekaligus, centang kotak pilihan lalu pilih aksi massal dan konfirmasi pada dialog yang muncul.
   - Mode `FORCE_OPEN` memiliki batas waktu kedaluwarsa otomatis (default 180 menit dari konfigurasi sistem) agar akses tidak dibiarkan terbuka tanpa sengaja.
5. **Mengelola Statistik**
   - Menu **Statistik** menampilkan jumlah klik redirect (bukan jumlah siswa unik).
   - Aksi operator yang penting dicatat otomatis sebagai audit internal untuk keperluan forensik; catatan ini tidak ditampilkan melalui menu atau API baca.
