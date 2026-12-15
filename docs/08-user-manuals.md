# Panduan Pengguna (User Manual)
## Portal Ujian Sekolah

Portal Ujian Sekolah SMPN 4 Matan Hilir Selatan, misalnya di https://smp4mhs.vercel.app. Semua jam ditampilkan dalam WIB dengan format `HH:MM WIB`.

---

## Bagian A — Panduan untuk Siswa

Siswa tidak perlu login.

1. **Membuka Portal Ujian**
   - Buka alamat Portal Ujian Sekolah melalui browser (Chrome, Safari, Edge, Firefox) atau aplikasi **Exam Browser / CBT Browser** sekolah. Header portal menampilkan nama sekolah dan jam WIB saat ini.
2. **Memilih Tingkat dan Kelas**
   - Pilih tingkat Anda (VII, VIII, atau IX), lalu ketuk kelas Anda (misalnya **VIII B**).
   - Pilihan kelas akan tersimpan otomatis di perangkat Anda sehingga pada kunjungan berikutnya daftar ujian kelas Anda langsung muncul.
   - Jika salah memilih kelas, tekan tombol **Ganti Kelas**.
3. **Memantau Jadwal**
   - Gunakan filter **Hari ini**, **Besok**, atau **Semua jadwal** untuk melihat mata pelajaran Anda.
   - Setiap kartu ujian menunjukkan salah satu dari empat status, lengkap dengan catatan otomatisnya:
     - **Belum Mulai** (efek es): ujian belum mencapai jam buka; perhatikan hitung mundur menuju jam buka.
     - **Dibuka** (ring lime): ujian sedang dapat dimasuki.
     - **Ditutup** (elemen tanah): ujian ditutup oleh operator; hubungi guru Anda.
     - **Selesai** (efek api): jam tutup sudah lewat; hubungi guru Anda bila ada kendala.
4. **Masuk ke Ujian**
   - Tombol **Masuk Ujian** hanya aktif ketika status **Dibuka**. Tekan tombol tersebut untuk diarahkan di tab yang sama menuju platform ujian (Google Forms / Microsoft Forms / Quizizz / CBT).
   - Jika koneksi internet Anda terputus, tombol **Masuk Ujian** otomatis dinonaktifkan sementara hingga koneksi kembali tersambung.

---

## Bagian B — Panduan untuk Operator Sekolah

Menu operator hanya enam: **Dashboard**, **Jadwal Ujian**, **Kalender**, **Kelas**, **Mata Pelajaran**, dan **Statistik**. Halaman operator auto-refresh sekitar 50 detik saat tab terlihat.

1. **Masuk ke Portal Operator**
   - Buka `/operator/login`, masukkan username/email serta password operator (operator awal `pijah@smp4.mhs`).
   - Lupa password tidak bisa direset lewat web/email; hubungi pengelola server untuk reset lewat CLI `npm run db:reset-password -- <username-or-email>`.
2. **Menyiapkan Kelas & Mata Pelajaran**
   - Kelola daftar kelas di menu **Kelas**: status kelas Aktif/Nonaktif, tanpa kolom Tahun Ajaran, dan tersedia **Import CSV / Excel** (kotak import mulai kosong, tempel/unggah data Anda sendiri).
   - Kelola mata pelajaran di menu **Mata Pelajaran**. Tombol cepatnya adalah **Hapus** dengan dialog konfirmasi; penghapusan ditolak bila mapel masih dipakai jadwal ujian. Untuk menonaktifkan mapel, gunakan form **Edit**.
3. **Membuat Jadwal Ujian**
   - Buka menu **Jadwal Ujian** -> **Buat Jadwal Ujian**.
   - Pilih mata pelajaran (field-nya full width) dan centang **Kelas Peserta**, yang dikelompokkan per tingkat dengan pilihan pilih-semua-per-tingkat. Tidak ada field Semester; semester aktif terpasang otomatis. (Untuk mata pelajaran sama yang memakai soal berbeda per kelas, buat jadwal terpisah per paket kelas.)
   - Masukkan **URL Tujuan** berupa link HTTPS publik apa pun (`https://...`). Sistem menolak URL non-HTTPS, URL berkredensial, serta host `localhost`/IP privat. Periksa kembali ejaan URL sebelum menyimpan.
   - Atur **Jam Buka** & **Jam Tutup** (WIB). Status berjalan otomatis: Belum Mulai sebelum jam buka, Dibuka pada rentang jam buka sampai sebelum jam tutup, Selesai setelah jam tutup.
   - Gunakan filter status Semua/Belum Mulai/Dibuka/Ditutup/Selesai untuk menyaring daftar. Tombol aksi di desktop tampil icon-only, di mobile berteks.
4. **Mengontrol Akses Secara Manual (Darurat / Cepat)**
   - Pada **Dashboard** maupun **Jadwal Ujian**, gunakan **Buka Manual**, **Tutup Manual**, atau **Jadwal Otomatis** langsung dari baris ujian.
   - **Buka Manual** kedaluwarsa otomatis dalam 180 menit dan berlabel "Dibuka manual s.d. HH:MM WIB", agar akses tidak dibiarkan terbuka tanpa sengaja.
   - **Reschedule** menggeser jam ujian dan disembunyikan saat ujian Dibuka atau Selesai.
   - Ujian **Selesai** memiliki tombol **Buka Kembali** untuk susulan; popup-nya secara default membuka sekarang sampai +2 jam dan dapat disesuaikan.
   - **Hapus** jadwal bersifat permanen dan meminta konfirmasi.
   - Dashboard menampilkan hitungan Ditutup manual dan Selesai secara terpisah.
5. **Menggunakan Kalender**
   - Menu **Kalender** menampilkan jadwal lintas hari dengan empat status yang sama dan memuat sampai 1.000 ujian.
   - Panah kiri/kanan menggeser tanggal terpilih satu hari; angka di antara panah adalah tanggal terpilih, dan mengkliknya mengembalikan tampilan ke hari ini.
6. **Melihat Statistik**
   - Menu **Statistik** hanya menampilkan **Akses Berhasil** (jumlah klik masuk yang berhasil, bukan jumlah siswa unik), dengan total dihitung server-side.
   - Aksi operator yang penting dicatat otomatis sebagai audit internal untuk keperluan forensik; catatan ini tidak ditampilkan melalui menu atau API baca.
