# Design System & UI/UX Specification
## Portal Ujian Sekolah — Mobile-First Edition

---

## 1. Visual Philosophy & Design Evolution (`ui-taste` + Reference Parity)

Antarmuka **Portal Ujian Sekolah** SMPN 4 Matan Hilir Selatan dirancang dengan pendekatan **Mobile-First**, mengacu langsung pada bahasa desain dan palet warna dari referensi visual yang diberikan pengguna: permukaan batu alabaster hangat (*Warm Alabaster Stone*), kartu bersudut lembut (*squircle* `28px` / `24px`), kartu fokus utama berwarna *Deep Espresso Plum*, aksen CTA pil *Electric Lime* berteks gelap (*Dark Espresso Ink*), serta navigasi dok pil melayang di area jangkauan ibu jari (*thumb zone*). Favicon aplikasi adalah `src/app/icon.svg` (perisai, topi wisuda, dan buku).

### Prinsip Desain Utama (`ui-taste` Craft Checklist)
1. **Satu Aksen Dominan & Satu Keluarga Netral Hangat**:
   - Latar kanvas `#EFECE6`, permukaan kartu `#FAF9F6`, tinta utama `#24181C`, tanpa pencampuran abu-abu kebiruan dingin.
   - Aksi primer menggunakan tombol pil `#C2E14A` dengan tinta gelap `#1F1618` (rasio kontras `> 10:1` untuk keterbacaan optimal di Exam Browser).
2. **Shape Lock Konsisten**:
   - `28px` (`rounded-[28px]`) untuk kartu hero espresso & kartu fitur utama.
   - `24px` (`rounded-[24px]`) untuk kartu daftar ujian dan bento grid.
   - `16px` (`rounded-[16px]`) untuk kotak instruksi internal / sub-blok.
   - `rounded-full` untuk seluruh tombol CTA, status badge, segmented filter, dan dok navigasi.
3. **Hierarki Informasi Mobile-First**:
   - Pada layar ponsel (`390px`), siswa langsung melihat header nama sekolah + status koneksi dan jam WIB, **Hero Card Espresso** ujian aktif (`Masuk Ujian ->` & `Detail`), filter waktu pil (`Hari ini` / `Besok` / `Semua jadwal`), daftar jadwal bersirkel ikon (`Pastel Lilac` / `Electric Lime` / `Deep Pine Teal` / `Tangerine`), serta dok navigasi pil melayang.
   - Pada viewport desktop (`>= 768px` Portal Siswa & `>= 1024px` Portal Operator), navigasi berpindah ke pill switcher atas atau sidebar kiri agar area konten utama tetap bersih tanpa dok mengambang menutupi kartu ujian.

---

## 2. Color Tokens (Warm Tactile Editorial Palette)

| Token | Hex | Peran |
|-------|-----|-------|
| `--bg-canvas` | `#EFECE6` | Latar kanvas utama portal (*Warm Alabaster Stone*) |
| `--bg-surface` | `#FAF9F6` | Permukaan kartu utama, bento tiles, modal, dan tabel (*Warm Soft White*) |
| `--bg-subtle` | `#EAE6DD` | Kontrol sekunder, jalur bar nonaktif, chip netral |
| `--bg-hero` | `#382429` | Kartu hero utama ujian aktif, hero dashboard operator, tab aktif (*Deep Espresso Plum*) |
| `--ink-primary` | `#24181C` | Teks utama, judul halaman, jam WIB (*Espresso Ink*, kontras > 14:1) |
| `--ink-secondary` | `#5B524B` | Metadata tanggal, keterangan kelas, deskripsi jadwal |
| `--accent-lime` | `#C2E14A` | Tombol aksi primer (`Masuk Ujian`, CTA konfirmasi) dan ring status Dibuka |
| `--accent-lime-ink` | `#1F1618` | Teks kontras tinggi di atas tombol `#C2E14A` |
| `--accent-lilac` | `#CEB6EC` | Sirkel ikon kelas & segmen grafik (*Pastel Lilac*) |
| `--accent-teal` | `#1E4343` | Angka metrik jadwal, badge aktif, tombol Buka Kembali (*Deep Pine Teal*) |
| `--accent-tangerine` | `#F19B43` | Indikator jam WIB, dot-matrix statistik, badge peringatan (*Tangerine*) |

### Semantic Status Badges & Efek Kartu (Wajib Ikon + Teks + Warna)

Status ujian hanya empat. Setiap status memiliki efek kartu siswa dan catatan yang berubah otomatis; tombol masuk hanya aktif saat Dibuka.

| Status | Efek Kartu Siswa | Ikon & Label | Keterangan |
|--------|------------------|--------------|------------|
| **Belum Mulai** | Efek es (animasi SVG) | Clock — `Belum Mulai` | Jadwal belum mencapai jam buka; hitung mundur menuju jam buka |
| **Dibuka** | Ring lime | CheckCircle2 — `Dibuka` | Dalam rentang jadwal atau Buka Manual belum kedaluwarsa; tombol `Masuk Ujian` aktif |
| **Ditutup** | Elemen tanah | Lock — `Ditutup` | Ditutup manual oleh operator; catatan meminta siswa menghubungi guru |
| **Selesai** | Efek api (animasi SVG) | Flame — `Selesai` | Jam tutup sudah lewat; catatan meminta siswa menghubungi guru |

Badge Dibuka memakai latar `#C2E14A` dengan teks `#1F1618`; badge lain mengikuti keluarga netral hangat di atas agar efek kartu tetap menjadi pembeda utama.

---

## 3. Typography & Alignment

- **Display & Headings (`Plus Jakarta Sans`)**: Judul portal, angka KPI, tajuk bento profil, dan judul ujian dengan ketebalan `font-extrabold` / `font-bold` serta `tracking-tight`.
- **Body & Controls (`Inter`)**: Formulir, deskripsi, label badge, dan baris log.
- **Tabular Numerals (`tabular-nums`)**: Diterapkan konsisten pada jam WIB, jendela waktu, dan hitung mundur agar tidak bergeser saat berdetik tiap detik.
- **Format Waktu WIB**: Semua waktu dipaksa ke Asia/Jakarta (WIB) apa pun zona waktu perangkat. Jam ditampilkan `HH:MM WIB` tanpa detik (mis. `22:26 WIB`, jendela `21:27 – 23:27 WIB`); hanya hitung mundur yang tetap berdetik (mis. `Tutup dalam 01:01:06`).

---

## 4. Layout & Navigation Architecture

### Student Portal (`/` — Mobile 390px & Desktop >= 768px)
- **Header**: Nama sekolah (SMPN 4 Matan Hilir Selatan) saja, tanpa tahun ajaran/semester; pill jam WIB `HH:MM WIB` (`tabular-nums`) dan pill status koneksi (`Real-time` / `Terhubung` / `Terputus`).
- **Alur Utama**:
  1. Pemilih tingkat, lalu kelas (kelompok tingkat `VII`, `VIII`, `IX` + kolom cari kelas).
  2. *Hero Espresso Card* (`#382429`) menampilkan ujian berstatus Dibuka beserta tombol `Detail` (`#FAF9F6`) dan `Masuk Ujian ->` (`#C2E14A`).
  3. Segmented pill filter waktu (`Hari ini`, `Besok`, `Semua jadwal`).
  4. Kartu daftar jadwal ujian (ikon sirkel pastel/lime/teal, efek per status, status badge, catatan otomatis per status, hitung mundur, dan tombol aksi yang hanya aktif saat Dibuka).
- **Navigasi**: Alur siswa adalah pilih tingkat, lalu kelas, lalu jadwal ujian; tidak ada tab profil/beranda terpisah. URL lama `/profil`, `/profile`, dan `/mulai` dipertahankan sebagai redirect ke alur tersebut.

### Operator Portal (`/operator/*`)
- **Enam Menu**: Dashboard, Jadwal Ujian, Kalender, Kelas, Mata Pelajaran, dan Statistik. Tidak ada menu lain yang ditampilkan.
- **Desktop Workspace (`>= 1024px`)**: Sidebar kiri hangat `#FAF9F6` berpil aktif `#382429`, topbar jam WIB `HH:MM WIB`.
- **Mobile Operator (`< 1024px`)**: Header ringkas anti-overflow + laci navigasi samping berisi enam menu yang sama.
- **Dashboard (`/operator`)**: Ringkasan hari ini dengan hitungan Ditutup manual dan Selesai yang terpisah; halaman operator auto-refresh sekitar 50 detik saat tab terlihat.
- **Jadwal Ujian (`/operator/exams`)**: Filter status Semua/Belum Mulai/Dibuka/Ditutup/Selesai. Tombol aksi di desktop icon-only, di mobile berteks: Buka Manual (dengan label "Dibuka manual s.d. HH:MM WIB" dan kedaluwarsa otomatis 180 menit), Tutup Manual, Jadwal Otomatis, Reschedule (disembunyikan saat Dibuka/Selesai), Buka Kembali berwarna teal untuk ujian Selesai (popup, default sekarang sampai +2 jam), dan Hapus permanen dengan dialog konfirmasi. Form ujian tanpa field Semester, field Mata Pelajaran full width, dan Kelas Peserta dikelompokkan per tingkat dengan pilih-semua-per-tingkat.
- **Kalender (`/operator/calendar`)**: Empat status yang sama pada legenda, filter, chip, dan badge detail. Panah kiri/kanan menggeser tanggal terpilih satu hari (bulan mengikuti), label di antara panah adalah angka tanggal terpilih dan mengembalikan ke hari ini saat diklik; kalender memuat sampai 1.000 ujian.
- **Kelas (`/operator/classes`)**: Tanpa kolom Tahun Ajaran, status Aktif/Nonaktif, dan import CSV/Excel dengan kotak import yang mulai kosong.
- **Mata Pelajaran (`/operator/subjects`)**: Quick action Hapus dengan dialog konfirmasi (ditolak bila masih dipakai ujian); menonaktifkan lewat form Edit.
- **Statistik (`/operator/analytics`)**: Hanya Akses Berhasil, dengan total dihitung server-side. Grafik **Dot-Matrix** per kelas (terurut semantik `VII A..IX C`) dengan dot oranye `#F19B43` & track abu hangat `#EFECE6`, plus rincian kartu mobile (`sm:hidden`).

---

## 5. UX, Accessibility (WCAG 2.2 AA) & Exam Browser Rules

1. **Max 2 Interaksi Override Operator**: Tombol Buka Manual / Tutup Manual / Jadwal Otomatis tersedia langsung di kartu dashboard & tabel manajemen ujian (`1` klik ubah instan + toast umpan balik).
2. **Touch Target Minimum**: Seluruh tombol sentuh minimum `44px–48px` (`min-h-[44px]` / `min-h-[48px]`), termasuk tombol icon-only di desktop Jadwal Ujian yang tetap berlabel aksesibel.
3. **Focus & Contrast**: Focus ring visible (`#382429` / `#24181C`), kontras minimum WCAG AA di atas `#EFECE6`, `#FAF9F6`, `#382429`, dan `#C2E14A`. Status tidak pernah dibedakan warna/efek saja, selalu disertai ikon dan teks.
4. **Offline & Error Guard**: Saat `offline` atau server tidak terjangkau, banner peringatan muncul dan tombol `Masuk Ujian` dinonaktifkan otomatis hingga koneksi pulih.
5. **Same-Tab Exam Browser Compliance**: Seluruh redirect memakai `<a target="_self">` dan server endpoint `GET /exam/[publicId]/access` dengan `302 Found` + `Cache-Control: no-store`, tanpa bocor `targetUrl` ke HTML atau JSON publik.
