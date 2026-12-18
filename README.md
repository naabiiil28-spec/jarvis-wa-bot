# ✦ J . A . R . V . I . S ✦ — WhatsApp Bot & Control HUD

**J.A.R.V.I.S** (*Personal & Group Intelligence*) adalah asisten otomatis WhatsApp berbasis **Node.js** dan **Baileys** yang dilengkapi **64 fitur aktif** serta antarmuka **Tactical Control HUD** untuk Windows.

---

## Fitur Utama (64 Active Modules)

### 1. AI & Intelligence
* `ai <tanya>` — Tanya jawab AI berbasis Google Gemini (mendukung analisis gambar/foto).
* `rangkum` — Meringkas teks panjang atau pesan yang dibalas menjadi poin-poin inti.
* `ocr` — Menyalin dan membaca teks dari gambar (*Optical Character Recognition*).
* `tr <kode> <teks>` — Menerjemahkan bahasa secara otomatis.
* `tts <teks>` — Mengubah teks menjadi pesan suara (*Voice Note*).
* `cekumur <nama>` — Mengecek usia dan profil tokoh.

### 2. Media & Social Downloader
* `play <lagu>` — Mencari dan mengirim audio MP3 langsung dari judul lagu.
* `dl <url>` — Mengunduh video/gambar dari TikTok, Instagram, YouTube, Facebook, dan X.
* `mp3 <url>` — Mengekstrak dan mengunduh audio MP3 dari tautan video.
* `tomp3` / `tovn` — Mengonversi video menjadi audio MP3 atau *Voice Note*.
* `audiovid` — Menggabungkan foto dan audio menjadi video MP4.
* `hd` — Mempertajam resolusi gambar menjadi 2x lebih jernih.
* `nobg` — Menghapus latar belakang (*background*) foto secara otomatis.
* `kompres` — Memperkecil ukuran file gambar.
* `pdf` — Menggabungkan satu atau banyak gambar menjadi dokumen PDF.
* `rvo` — Membuka kembali foto/video sekali lihat (*View Once*).

### 3. Sticker & Studio Visual
* `s` — Mengubah foto atau video pendek menjadi stiker WhatsApp.
* `brat <teks>` — Membuat stiker teks gaya *Brat* (*justified & soft blur*).
* `qc <teks>` — Membuat stiker *Quoted Chat* lengkap dengan foto profil, nama kontak, dan stempel waktu.
* `meme <atas, bawah>` — Membuat stiker meme dengan font Impact tebal.
* `spin` — Membuat stiker berputar 360°.
* `mirror` — Membalik arah gambar secara horizontal.
* `hitam` — Mengubah gambar menjadi filter hitam putih.
* `sketsa` — Mengubah foto menjadi efek sketsa pensil.
* `toimg` — Mengubah stiker kembali menjadi gambar atau video.
* `slink <url>` — Mengubah tautan gambar langsung menjadi stiker.

### 4. Audio Effects
* `bass` • `chipmunk` • `slow` • `robot` — Mengubah efek suara pada *Voice Note* atau file audio.

### 5. Utility & Informasi Publik
* `cekwa <nomor>` — Mengecek status terdaftar, bio, dan foto profil nomor WhatsApp.
* `wa <nomor> <pesan>` — Membuat tautan langsung `wa.me`.
* `qr <teks/link>` — Membuat gambar QR Code.
* `ss <url>` — Mengambil tangkapan layar (*screenshot*) halaman website.
* `short <url>` — Memperpendek tautan panjang.
* `ceklink <url>` — Melacak URL tujuan asli dari tautan pendek.
* `lirik <judul>` — Mencari lirik lagu lengkap.
* `cuaca <kota>` — Informasi suhu, kelembaban, dan kondisi cuaca terkini.
* `sholat <kota>` — Jadwal waktu adzan 5 waktu.
* `gempa` — Informasi gempa bumi terkini.
* `hitung <rumus>` — Kalkulator matematika cepat.
* `kurs <jml> <dari> <ke>` — Konversi nilai tukar mata uang.
* `patungan <total> <org>` — Menghitung pembagian biaya patungan.
* `umur <dd-mm-yyyy>` — Menghitung usia detail dari tanggal lahir.
* `pass` — Generator kata sandi acak yang aman.
* `font <teks>` — Mengubah gaya penulisan teks.

### 6. Group Management & Mini Games
* `hidetag <teks>` — Menandai seluruh anggota grup secara tersembunyi.
* `vote <judul | a | b>` — Membuat polling di dalam grup.
* `ingatkan <10m> <pesan>` — Pengingat waktu (*alarm timer*) otomatis.
* `welcome on/off` • `antilink on/off` — Pengaturan sambutan anggota baru dan proteksi tautan grup.
* `tk` • `suit` • `kerang` • `pilih` • `roulette` — Permainan interaktif tebak kata, suit, kerang ajaib, pemilih acak, dan pembagi kelompok.

### 7. Owner & System Control
* `.on` / `.off` • `liston` / `offall` — Sistem *Whitelist Access Control* untuk mengaktifkan atau mengunci bot per ruang chat.
* `mt on/off` — Mode pemeliharaan (*Maintenance Mode*).
* `cekbot` • `ping` • `os` — Diagnostik spesifikasi perangkat keras, latensi jaringan, dan penggunaan memori.
* **Anti-Delete Otomatis** — Meneruskan pesan atau media yang dihapus pengirim secara otomatis ke pemilik bot.

---

## Prasyarat Sistem
* **Node.js** v18 atau lebih baru
* **FFmpeg** & **yt-dlp** (terpasang di *Environment Variables / PATH* Windows)

## Cara Instalasi & Menjalankan
1. Unduh atau *clone* repository ini:
   ```bash
   git clone https://github.com
   cd jarvis-wa-bot
