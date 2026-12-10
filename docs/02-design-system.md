# Design System & UI/UX Specification
## Portal Ujian Sekolah — Mobile-First Edition

---

## 1. Visual Philosophy & Design Evolution (`ui-taste` + Reference Parity)

Antarmuka **Portal Ujian Sekolah** dirancang dengan pendekatan **Mobile-First**, mengacu langsung pada bahasa desain dan palet warna dari referensi visual yang diberikan pengguna: permukaan batu alabaster hangat (*Warm Alabaster Stone*), kartu bersudut lembut (*squircle* `28px` / `24px`), kartu fokus utama berwarna *Deep Espresso Plum*, aksen CTA pil *Electric Lime* berteks gelap (*Dark Espresso Ink*), serta navigasi dok pil melayang di area jangkauan ibu jari (*thumb zone*).

### Prinsip Desain Utama (`ui-taste` Craft Checklist)
1. **Satu Aksen Dominan & Satu Keluarga Netral Hangat**:
   - Latar kanvas `#EFECE6`, permukaan kartu `#FAF9F6`, tinta utama `#24181C`, tanpa pencampuran abu-abu kebiruan dingin.
   - Aksi primer menggunakan tombol pil `#C2E14A` dengan tinta gelap `#1F1618` (rasio kontras `> 10:1` untuk keterbacaan optimal di Exam Browser).
2. **Shape Lock Konsisten**:
   - `28px` (`rounded-[28px]`) untuk kartu hero espresso & kartu fitur utama.
   - `24px` (`rounded-[24px]`) untuk kartu daftar ujian, bento grid, dan panel pengumuman.
   - `16px` (`rounded-[16px]`) untuk kotak instruksi internal / sub-blok.
   - `rounded-full` untuk seluruh tombol CTA, status badge, segmented filter, dan dok navigasi.
3. **Hierarki Informasi Mobile-First**:
   - Pada layar ponsel (`390px`), siswa langsung melihat header sekolah + status koneksi/server WIB, pengumuman prioritas, **Hero Card Espresso** ujian aktif (`Masuk Ujian ->` & `Detail`), filter waktu pil (`Hari ini` / `Besok` / `Semua jadwal`), daftar jadwal bersirkel ikon (`Pastel Lilac` / `Electric Lime` / `Deep Pine Teal` / `Tangerine`), serta dok navigasi pil melayang (`Beranda`, `Pengumuman`, `Profil Kelas`).
   - Pada viewport desktop (`>= 768px` Portal Siswa & `>= 1024px` Portal Operator), navigasi berpindah ke pill switcher atas atau sidebar kiri agar area konten utama tetap bersih tanpa dok mengambang menutupi kartu ujian.

---

## 2. Color Tokens (Warm Tactile Editorial Palette)

| Token | Hex | Peran |
|-------|-----|-------|
| `--bg-canvas` | `#EFECE6` | Latar kanvas utama portal (*Warm Alabaster Stone*) |
| `--bg-surface` | `#FAF9F6` | Permukaan kartu utama, bento tiles, modal, dan tabel (*Warm Soft White*) |
| `--bg-subtle` | `#EAE6DD` | Kontrol sekunder, jalur bar nonaktif, chip netral |
| `--bg-hero` | `#382429` | Kartu hero utama ujian aktif, hero dashboard operator, tab aktif (*Deep Espresso Plum*) |
| `--ink-primary` | `#24181C` | Teks utama, judul halaman, jam server WIB (*Espresso Ink*, kontras > 14:1) |
| `--ink-secondary` | `#5B524B` | Metadata tanggal, keterangan kelas, deskripsi jadwal |
| `--accent-lime` | `#C2E14A` | Tombol aksi primer (`Masuk Ujian`, `Buka Kontrol Ujian`, CTA konfirmasi) |
| `--accent-lime-ink` | `#1F1618` | Teks kontras tinggi di atas tombol `#C2E14A` |
| `--accent-lilac` | `#CEB6EC` | Sirkel ikon pengumuman/kelas & segmen grafik (*Pastel Lilac*) |
| `--accent-teal` | `#1E4343` | Angka metrik jadwal, segmen grafik `403`, badge aktif (*Deep Pine Teal*) |
| `--accent-tangerine` | `#F19B43` | Indikator jam server, dot-matrix statistik, badge peringatan (*Tangerine*) |

### Semantic Status Badges (Wajib Ikon + Teks + Warna)
| Status | Text Hex | Bg Hex | Border Hex | Ikon & Label |
|--------|----------|--------|------------|--------------|
| **DIBUKA** | `#1F1618` | `#C2E14A` | `#B4D43A` | CheckCircle2 — `Dibuka` |
| **TERJADWAL** | `#6B3806` | `#FEF0D6` | `#F6CE8B` | Clock — `Terjadwal` |
| **DITUTUP** | `#5B524B` | `#EAE6DD` | `#D7CFC2` | Lock — `Ditutup` |
| **DITUNDA** | `#8C4A08` | `#FFE9CC` | `#F4BA75` | PauseCircle — `Ditunda` |
| **DIBATALKAN** | `#7F1D1D` | `#FEE2E2` | `#FCA5A5` | XCircle — `Dibatalkan` |

---

## 3. Typography & Alignment

- **Display & Headings (`Plus Jakarta Sans`)**: Judul portal, angka KPI, tajuk bento profil, dan judul ujian dengan ketebalan `font-extrabold` / `font-bold` serta `tracking-tight`.
- **Body & Controls (`Inter`)**: Formulir, deskripsi, label badge, dan baris log.
- **Tabular Numerals (`tabular-nums`)**: Diterapkan konsisten pada jam server WIB (`22:26:07 WIB`), jendela waktu (`21:27 – 23:27 WIB`), dan hitung mundur (`Tutup dalam 01:01:06`) agar tidak bergeser saat berdetik tiap detik.

---

## 4. Layout & Navigation Architecture

### Student Portal (`/` — Mobile 390px & Desktop >= 768px)
- **Header**: Logo crest sekolah (`#382429` + `#C2E14A` + `#F19B43`), nama sekolah, pill jam server WIB (`tabular-nums`), dan pill status koneksi (`Real-time` / `Terhubung` / `Terputus`).
- **Tab 1 — Beranda (`home`)**:
  1. Pemilih kelas cepat (kelompok tingkat `VII`, `VIII`, `IX` + kolom cari kelas).
  2. *Hero Espresso Card* (`#382429`) menampilkan ujian berstatus `OPEN` beserta tombol `Detail` (`#FAF9F6`) dan `Masuk Ujian ->` (`#C2E14A`).
  3. Segmented pill filter waktu (`Hari ini`, `Besok`, `Semua jadwal`).
  4. Kartu daftar jadwal ujian (`#FAF9F6`, ikon sirkel pastel/lime/teal, status badge, hitung mundur, dan tombol aksi).
- **Tab 2 — Pengumuman (`announcements`)**: Aliran informasi sekolah, peringatan, dan kondisi sistem real-time.
- **Tab 3 — Profil Kelas (`profile`)**: Tampilan *Bento Grid* 2x2 terinspirasi Reference Image 2 (badge kelas *squircle* `CEB6EC`, kartu status jaringan `Sinkron`, kartu gelap `Ujian Aktif` dengan CTA lime `Buka Jadwal`, metrik `Terjadwal` biru-teal `1E4343`, serta tautan `Portal Operator` oranye `F19B43`).
- **Navigasi**: Dok pil mengambang (`fixed bottom-4`) berisi 3 ikon di mobile (`md:hidden`), dan tab switcher pil terpusat di atas konten untuk desktop (`hidden md:flex`).

### Operator Portal (`/operator/*`)
- **Desktop Workspace (`>= 1024px`)**: Sidebar kiri hangat `#FAF9F6` berpil aktif `#382429`, topbar jam WIB & CTA `Kontrol Ujian` `#C2E14A`.
- **Mobile Operator (`< 1024px`)**: Header ringkas anti-overflow + laci navigasi samping + dok pil cepat mengambang (`Dashboard`, `Jadwal`, `Statistik`, `Info`).
- **Analytics (`/operator/analytics`)**: Grafik **Dot-Matrix** per kelas (terurut semantik `VII A..IX C`) dengan dot oranye `#F19B43` & track abu hangat `#EFECE6`, serta grafik **Stacked Horizontal Pill Bars** (`Diizinkan 302` `#C2E14A` vs `Ditolak 403` `#1E4343`) plus rincian kartu mobile (`sm:hidden`).

---

## 5. UX, Accessibility (WCAG 2.2 AA) & Exam Browser Rules

1. **Max 2 Interaksi Override Operator**: Tombol `Buka` / `Tutup` / `Auto` tersedia langsung di kartu dashboard & tabel manajemen ujian (`1` klik ubah instan + toast umpan balik).
2. **Touch Target Minimum**: Seluruh tombol sentuh minimum `44px–48px` (`min-h-[44px]` / `min-h-[48px]`).
3. **Focus & Contrast**: Focus ring visible (`#382429` / `#24181C`), kontras minimum WCAG AA di atas `#EFECE6`, `#FAF9F6`, `#382429`, dan `#C2E14A`.
4. **Offline & Error Guard**: Saat `offline` atau server tidak terjangkau, banner peringatan muncul dan tombol `Masuk Ujian` dinonaktifkan otomatis hingga koneksi pulih.
5. **Same-Tab Exam Browser Compliance**: Seluruh redirect memakai `<a target="_self">` dan server endpoint `GET /api/public/exams/[publicId]/access` dengan `302 Found` + `Cache-Control: no-store`, tanpa bocor `targetUrl` ke HTML atau JSON publik.
