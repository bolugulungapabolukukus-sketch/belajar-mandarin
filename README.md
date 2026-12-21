# Belajar Mandarin 学中文

Aplikasi belajar Mandarin pribadi: PWA, tanpa backend, tanpa login. Data disimpan di IndexedDB perangkat.
**Status: Milestone 4 (lengkap)** (pinyin, nada, **HSK 3.0 level 1 = 300 kata**, level 2 = 197 kata tambahan, SRS FSRS, sesi harian, mastery gate, streak/freeze, dasbor progres, backup, **susun kalimat, latihan bicara (rekam & bandingkan), latihan menulis karakter, tes mingguan**). Fase 1 memakai standar **HSK 3.0 (2021)**.

## Menjalankan
```bash
npm install
npm run dev      # buka dari HP lewat alamat jaringan yang tampil (satu Wi-Fi)
npm test         # unit test SRS, mastery gate, auto-reschedule, streak, konten
npm run build    # hasil di dist/
```

## Mencoba di HP (Android Chrome)
1. Jalankan `npm run dev` di komputer lain, atau deploy `dist/` (Milestone 4).
2. Buka alamatnya di Chrome HP. Ketuk "Mulai sesi" lalu baca materi dan kerjakan latihan.
3. Suara: butuh data suara Mandarin Google TTS (Setelan → Sistem → Bahasa → Output text-to-speech → Google → Instal data suara → Mandarin). Aplikasi menampilkan peringatan jika suara belum ada.

## Cara pasang ke layar utama (Android Chrome)
1. Buka alamat aplikasi (HTTPS) di Chrome. Tunggu notifikasi "Siap dipakai offline ✓" (muncul sekali setelah semua berkas tersimpan).
2. Menu ⋮ → **Instal aplikasi** (atau "Tambahkan ke layar utama"). Ikon 学 muncul di layar utama.
3. Setelah itu aplikasi jalan penuh tanpa internet (termasuk data goresan). Suara TTS memakai suara perangkat; rekam suara butuh izin mikrofon.

## Deploy gratis (GitHub Pages)
1. Buat repo GitHub, push folder ini ke branch `main` (workflow sudah ada di `.github/workflows/deploy.yml`: tes → build → publish).
2. Di repo: Settings → Pages → Source: **GitHub Actions**.
3. Alamat jadi `https://<user>.github.io/<repo>/` (base `./`, jadi sub-folder aman). Hosting lain (Netlify, Cloudflare Pages) cukup mem-publish isi `dist/` setelah `npm run build`.

## Update aplikasi / kosakata
- Ubah konten JSON di `src/data/`, `npm run build`, deploy. Service worker memberi nama cache berdasarkan isi build, jadi versi baru otomatis terdeteksi; muncul notifikasi "Versi baru terpasang", tutup dan buka ulang aplikasi.
- Progres (IndexedDB) tidak tersentuh oleh update. Tetap **ekspor backup berkala** (Pengaturan).
- Mengganti kata dengan id sama mempertahankan progres SRS; menghapus kata membuat kartunya diabaikan.

## Backup
Pengaturan → "Ekspor backup (JSON)" mengunduh satu file. Pulihkan lewat "Impor backup" (data di perangkat diganti). Ekspor berkala; data browser bisa terhapus.

## Struktur
- `src/core/` logika murni (teruji): `fsrs.js` (FSRS-4.5, retensi 90%), `scheduler.js` (rencana, auto-reschedule, pemilih review), `mastery.js` (gerbang 85%), `streak.js` (freeze maks 2/minggu), `errors.js` (daftar kelemahan), `pinyin.js`, `cards.js`.
- `src/data/` konten JSON: `pinyin.json`, `curriculum.json` (blok dan tanggal sebagai offset dari tanggal mulai).
- `src/ui/` tampilan sentuh (vanilla JS).

## Kosakata HSK
- `src/data/vocab/hsk30-l1.json`, `hsk30-l2.json`: daftar kata `{hanzi, pinyin, arti, level, kategori, alt?}`.
- `src/data/hsk30-l1-units.json` (30 unit) dan `hsk30-l2-units.json` (20 unit): pengelompokan, catatan tata bahasa, dan contoh kalimat (orisinal).
- `reference/hsk30-level1-3.json`: daftar resmi HSK 3.0 level 1–3 (hanzi, pinyin, kelas kata) sebagai acuan; dipakai tes untuk memastikan daftar kata di app sama persis dengan daftar resmi (tidak ikut di-bundle ke app).
- Sumber daftar kata: tabel standar HSK 3.0 (level 1 = 300, level 2 = +200; 3 entri level 2 dengan hanzi yang sama digabung jadi satu → 197 unik). Arti Indonesia, kategori, catatan, dan contoh ditulis sendiri. Kata ber-nada netral/sandhi menerima beberapa ejaan (`alt`).
- Jadwal Fase 1: pinyin 28 Des–4 Jan, level 1 5–24 Jan, level 2 25 Jan–7 Feb. Tempo ±1,5 unit baru per hari (maks 2); atur ulang otomatis jika tertinggal.
- Mengganti level/standar: siapkan file kata dan file unit baru dengan format sama, lalu arahkan `SOURCES` di `src/core/curriculum.js` dan blok di `curriculum.json`. Progres SRS tersimpan per id kartu (`unit:kata:arah`).


## Fitur Milestone 3
- **Susun kalimat** (tab Latihan, juga muncul setelah materi baru dan di tes mingguan): ketuk kata sesuai urutan.
- **Latihan bicara** (`#/speak`): dengar contoh, rekam, putar suaramu, atau bandingkan berurutan. Rekaman tidak disimpan/diunggah. Mikrofon hanya jalan di **HTTPS atau localhost** (jadi di HP lewat alamat `http://192.168…` mikrofon diblokir Chrome; setelah deploy ke HTTPS berfungsi).
- **Latihan menulis** (`#/write`): urutan goresan dengan [Hanzi Writer](https://hanziwriter.org) (MIT). Data goresan `public/strokes/*.json` (371 karakter dari daftar kata) berasal dari paket `hanzi-writer-data` dengan lisensi Arphic Public License (`public/strokes/ARPHICPL.TXT`). Data disajikan lokal, jadi siap offline setelah Milestone 4.
- **Tes mingguan**: 25 soal campuran (kelemahan + semua unit + susun kalimat); skor tersimpan dan tampil di Progres. Banner muncul di Beranda Jum'at–Minggu.
- Data tes/menulis ikut ter-backup (Export/Import JSON).
