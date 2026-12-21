# Belajar Bareng Mami 💖 (BBM)

Aplikasi edukatif dan gamifikasi belajar interaktif ramah anak kelas 4 SD (Grace), dikombinasikan dengan tema grup idola K-pop **Hearts2Hearts (H2H)**.

Aplikasi ini telah direwrite sepenuhnya menjadi aplikasi modern berbasis **React 18 + TypeScript + Vite**.

---

## 🚀 Fitur Utama & Logika Bisnis

1. **Struktur Pembelajaran 10 Mata Pelajaran (Mapel)**
   - Matematika, IPAS, Bahasa Indonesia, Bahasa Inggris, Pendidikan Pancasila, Agama Kristen, PJOK, Seni Musik, Seni Rupa, Bahasa Sunda.
   - Dilengkapi sistem kuota mingguan (3 sesi per mapel) dan reset otomatis setiap Senin pukul 00:00.
   - Sesi latihan mingguan (Hari Minggu) dengan mapel Matematika gratis / uncounted.

2. **Mode Belajar**
   - **Mode 1 (Tambah Waktu)**: Belajar 20 menit untuk menabung 15 menit waktu bermain.
   - **Mode 2 (Buka Kunci)**: Menukarkan 20 menit tabungan waktu untuk bermain game/hiburan.

3. **Gamifikasi & Progres Grace**
   - **Tabungan Waktu**: Dilacak dalam menit (maksimal 300 menit).
   - **Petualangan Grace**: Leveling (100 XP per level) dan pelacak Streak harian (api membara).
   - **7 Lencana Prestasi (Badges)**: Pembelajar Rajin, Bintang Matematika, Sang Juara, Ahli Trivia, Pemancing Handal, Kolektor Foto, Detektif Cilik.

4. **12 Game Edukasi & Rekreasi**
   - 🎣 **Mancing Ikan**: Game memancing interaktif dengan getaran pancing, animasi ikan berenang, tegangnya tali pancing, dan beragam jenis ikan/zonk/harta karun.
   - 🎯 **Lempar Sasaran**: Uji ketepatan & kekuatan lemparan dengan indikator dinamis.
   - 🎁 **Kotak Misteri**: 9 kotak kejutan berhadiah XP, waktu, atau zonk.
   - 🎡 **Roda Hadiah**: Roda putar beranimasi dengan jarum penunjuk keberuntungan.
   - 🦆 **Tangkap Bebek**: Kolam bebek 30 detik dengan bebek reguler, bebek emas berbonus tinggi, dan bebek zonk.
   - 🔮 **Bola Ramalan**: Bola kristal 3D dengan Web Speech Synthesis (suara ramalan ramah anak).
   - ⚡ **Hitung Cepat**: Kuis matematika penjumlahan, pengurangan, dan perkalian.
   - 🧩 **Tebak Pola**: Deret angka berpola logis.
   - 🔢 **Tebak Angka**: Game tebak angka 1-50 dengan petunjuk "Lebih besar" / "Lebih kecil".
   - 🧠 **Ingat Urutan**: Simon-says pengingat urutan emoji.
   - 🔤 **Susun Kata**: Anagram kosakata bahasa Indonesia dan Inggris.
   - 🤔 **Teka-Teki**: Tebak-tebakan lucu dan mendidik khas anak-anak.

5. **Katalog & Profil Hearts2Hearts (H2H)**
   - 8 Member: Jiwoo, Carmen, Yuha, Stella, Juun, Ana, Ian, Yeon + Tema Grup H2H.
   - Personalisasi avatar & custom foto profil yang tersimpan lokal di IndexedDB.
   - Wallpaper dinamis & palet warna bertema per member.
   - Katalog video YouTube & Shorts, serta Reels player interaktif vertikal.

6. **Integrasi WhatsApp & Keamanan Anak**
   - Pengiriman format pesan WA terstruktur ke Mami untuk verifikasi belajar, klaim bonus, dan pelaporan harian.
   - **AI Aman**: Pembuat prompt belajar AI ramah anak dengan filter kata terlarang untuk memastikan anak belajar dengan aman.

---

## ⏱️ Kebijakan Batas Harian Grace — FINAL

Keputusan Mami berdasarkan rapor SAS Ganjil: **base harian tetap 7 jam (420 menit)**. Angka ini adalah batas dasar tetap, bukan angka yang dapat dinaikkan aplikasi.

- **Base harian:** 7 jam / 420 menit setiap hari.
- **Bonus libur:** khusus 21 Desember 2026 sampai 5 Januari 2027, tambahan 1 jam. Total tampilan/entitlement periode itu adalah 8 jam (7 jam base + 1 jam bonus), bukan base baru.
- **Setelah libur:** bonus berakhir otomatis berdasarkan tanggal WIB; base tetap 7 jam.
- **Reward sesi/rapor:** terpisah dari base dan hanya boleh diberikan setelah Mami menyetujui secara manual di Family Link.
- **Peran aplikasi:** Mode 1 hanya memberi rekomendasi bonus time; Mode 2 hanya mencatat hadiah sesi sesuai alur yang sudah ada; aplikasi membuat log untuk Mami. Aplikasi tidak mengubah setelan batas harian Family Link.
- **Persetujuan:** setiap perubahan batas/waktu di Family Link selalu dilakukan manual oleh Mami. Tidak ada kenaikan base otomatis dari aplikasi, reward, hasil rapor, atau bonus libur.

**Perlindungan perubahan di masa depan:** jangan mengubah `base_quota` dari 420 menit atau menambahkan jalur otomatis untuk mengubah batas Family Link tanpa persetujuan eksplisit Mami. Perubahan kebijakan hanya boleh dilakukan melalui keputusan Mami yang terdokumentasi. Konfigurasi kebijakan berada di `src/utils/holidayBonus.js`; regression test kebijakan berada di `tests/session-gate-cache-regression.mjs`.

---

## 🛠️ Arsitektur Teknologi

- **Frontend**: React 18, TypeScript, Vite
- **Styling**: Tailwind CSS & CSS kustom dengan variabel tema CSS (`--bg1`, `--bg2`, `--acc1`, `--acc2`)
- **Audio**: Web Audio API Synthesizer & Web Speech Synthesis
- **Penyimpanan Lokal**:
  - `localStorage`: Tabungan waktu, XP, level, streak, badges, kuota mingguan, riwayat belajar.
  - `IndexedDB`: Foto member kustom offline.

---

## 📦 Menjalankan Aplikasi

```bash
npm run dev
npm run build
```
