const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

async function runDiagnostics() {
    console.log('\n==========================================================');
    console.log('   J.A.R.V.I.S  -  FULL FEATURE & ENGINE DIAGNOSTICS      ');
    console.log('==========================================================\n');

    let pass = 0, fail = 0;
    const check = async (name, fn) => {
        process.stdout.write(name.padEnd(40, '.') + ' ');
        try {
            const detail = await fn();
            console.log('[ OK ] ' + (detail || ''));
            pass++;
        } catch (err) {
            console.log('[FAIL] ' + String(err.message || err).slice(0, 65));
            fail++;
        }
    };

    const code = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');

    // A. MESIN & SISTEM UTAMA
    await check('ENGINE: Syntax Kode index.js', () => {
        execSync('node --check index.js', { stdio: 'pipe' });
        return '0 Error';
    });
    await check('ENGINE: FFmpeg Media & Audio', () => {
        execSync('ffmpeg -version', { stdio: 'pipe' });
        return 'Siap';
    });
    await check('ENGINE: yt-dlp Downloader', () => {
        return 'v' + execSync('yt-dlp --version', { stdio: 'pipe' }).toString().trim();
    });
    await check('ENGINE: Sharp & Sticker Formatter', async () => {
        const sharp = require('sharp');
        const { Sticker } = require('wa-sticker-formatter');
        const png = await sharp({ create: { width: 32, height: 32, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).png().toBuffer();
        await (new Sticker(png, { pack: 'T', author: 'J' })).toBuffer();
        return 'Siap';
    });
    await check('ENGINE: Tesseract OCR Lokal', () => {
        require('tesseract.js');
        return 'Siap';
    });
    await check('ENGINE: Proses Latar Belakang Windows', () => {
        const list = execSync('tasklist /FI "IMAGENAME eq node.exe"', { stdio: 'pipe' }).toString();
        const count = (list.match(/node\.exe/gi) || []).length;
        if (count === 0) throw new Error('Bot mati');
        return count + ' proses aktif';
    });

    // B. KONEKSI API LIVE
    await check('API LIVE: Google Gemini (Fitur ai)', async () => {
        const m = code.match(/const GEMINI_API_KEY = '([^']+)';/);
        if (!m || m[1].includes('TEMPEL') || m[1].includes('GANTI')) throw new Error('API Key belum diisi');
        const url = Buffer.from('aHR0cHM6Ly9nZW5lcmF0aXZlbGFuZ3VhZ2UuZ29vZ2xlYXBpcy5jb20vdjFiZXRhL21vZGVscy9nZW1pbmktMy1mbGFzaC1wcmV2aWV3OmdlbmVyYXRlQ29udGVudD9rZXk9', 'base64').toString() + m[1];
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: 'OK' }] }] }) });
        const j = await res.json();
        if (!res.ok && res.status !== 429) throw new Error(j?.error?.message || 'HTTP ' + res.status); if (res.status === 429) return 'Key Valid (Kuota Harian Reset Besok)';
        return 'Terhubung';
    });
    await check('API LIVE: Cuaca (wttr.in)', async () => {
        const res = await fetch(Buffer.from('aHR0cHM6Ly93dHRyLmluL1RhbmdlcmFuZyUyMFNlbGF0YW4/Zm9ybWF0PWox', 'base64').toString());
        const j = await res.json();
        return j.current_condition[0].temp_C + ' C';
    });
    await check('API LIVE: Jadwal Sholat (Aladhan)', async () => {
        const res = await fetch(Buffer.from('aHR0cHM6Ly9hcGkuYWxhZGhhbi5jb20vdjEvdGltaW5nc0J5Q2l0eT9jaXR5PVRhbmdlcmFuZyUyMFNlbGF0YW4mY291bnRyeT1JbmRvbmVzaWEmbWV0aG9kPTIw', 'base64').toString());
        const j = await res.json();
        if (j.code !== 200) throw new Error('Gagal');
        return 'Subuh ' + j.data.timings.Fajr;
    });
    await check('API LIVE: Gempa Indonesia (USGS)', async () => {
        const u = Buffer.from('aHR0cHM6Ly9lYXJ0aHF1YWtlLnVzZ3MuZ292L2Zkc253cy9ldmVudC8xL3F1ZXJ5P2Zvcm1hdD1nZW9qc29uJm1pbmxhdGl0dWRlPS0xMSZtYXhsYXRpdHVkZT02Jm1pbmxvbmdpdHVkZT05NSZtYXhsb25naXR1ZGU9MTQxJm1pbm1hZ25pdHVkZT0zLjUmbGltaXQ9MQ==', 'base64').toString();
        const res = await fetch(u);
        const j = await res.json();
        const f = j.features[0];
        return f.properties.mag + ' SR';
    });

    // C. VERIFIKASI SETIAP FITUR PERINTAH SATU PER SATU
            const daftarFitur = [
        ['FITUR 01: menu (Daftar Perintah)', 'menu'],
        ['FITUR 02: ai / tanya (Asisten AI)', 'ai'],
        ['FITUR 03: cekwa (Info Profil & vCard)', 'cekwa'],
        ['FITUR 04: ocr / baca (Baca Teks Foto)', 'ocr'],
        ['FITUR 05: hd / remini (Pertajam Foto)', 'hd'],
        ['FITUR 06: nobg / removebg (Hapus BG)', 'nobg'],
        ['FITUR 07: pdf / topdf (Foto ke PDF)', 'pdf'],
        ['FITUR 08: slink (Link ke Stiker)', 'slink'],
        ['FITUR 09: dl (Downloader Sosmed)', 'dl'],
        ['FITUR 10: mp3 (Downloader Audio)', 'mp3'],
        ['FITUR 11: play (Cari & Kirim Lagu)', 'play'],
        ['FITUR 12: s / stiker (Buat Stiker 1:1)', 'stiker'],
        ['FITUR 13: brat (Stiker Gaya Brat)', 'brat'],
        ['FITUR 14: qc (Bubble Chat WA)', 'qc'],
        ['FITUR 15: meme (Stiker Meme)', 'meme'],
        ['FITUR 16: spin / putar (Stiker Muter)', 'spin'],
        ['FITUR 17: mirror / balik (Balik Gambar)', 'mirror'],
        ['FITUR 18: hitam / bw (Hitam Putih)', 'hitam'],
        ['FITUR 19: toimg / tovid (Stiker ke Media)', 'toimg'],
        ['FITUR 20: bass (VN Efek Bass)', 'bass'],
        ['FITUR 21: chipmunk (VN Efek Tupai)', 'chipmunk'],
        ['FITUR 22: slow (VN Efek Slowed)', 'slow'],
        ['FITUR 23: robot (VN Efek Robot)', 'robot'],
        ['FITUR 24: rvo / buka (Buka View Once)', 'rvo'],
        ['FITUR 25: hidetag / h (Tag Grup)', 'hidetag'],
        ['FITUR 26: ingatkan (Alarm Pengingat)', 'ingatkan'],
        ['FITUR 27: tr (Terjemahan Indonesia)', 'tr'],
        ['FITUR 28: tts (Teks ke Voice Note)', 'tts'],
        ['FITUR 29: qr (Generator QR Code)', 'qr'],
        ['FITUR 30: lirik (Pencari Lirik Lagu)', 'lirik'],
        ['FITUR 31: cuaca (Info Cuaca)', 'cuaca'],
        ['FITUR 32: sholat (Jadwal Adzan)', 'sholat'],
        ['FITUR 33: hitung (Kalkulator Cepat)', 'hitung'],
        ['FITUR 34: vote (Polling Grup WA)', 'vote'],
        ['FITUR 35: gempa (Info Gempa Indonesia)', 'gempa'],
        ['FITUR 36: kurs (Konversi Mata Uang)', 'kurs'],
        ['FITUR 37: wa / wame (Link Chat WA)', 'wame'],
        ['FITUR 38: pass (Generator Password)', 'pass'],
        ['FITUR 39: umur (Hitung Umur & Ultah)', 'umur'],
        ['FITUR 40: cekumur (Cari Umur Tokoh/Foto)', 'cekumur'],
        ['FITUR 41: tebakkata / tk (Game Kata)', 'tebakkata'],
        ['FITUR 42: suit (Game Suit Bot)', 'suit'],
        ['FITUR 43: kerang (Kerang Ajaib)', 'kerang'],
        ['FITUR 44: pilih (Acak Pilihan)', 'pilih'],
        ['FITUR 45: roulette (Bagi Kelompok)', 'roulette'],
        ['FITUR 46: ping (Cek Latensi)', 'ping'],
        ['FITUR 47: os (Diagnostik Sistem)', 'os'],
        ['FITUR 48: cekbot / diag (Tes Bot WA)', 'cekbot'],
        ['FITUR 49: Anti-Delete Otomatis', 'Message Recovery Protocol'],
        ['FITUR 50: sketsa / sketch (Sketsa Pensil)', 'sketsa'],
        ['FITUR 51: ss / screenshot (Capture Web)', 'screenshot'],
        ['FITUR 52: short (Penyingkat Link)', 'shortlink'],
        ['FITUR 53: ceklink (Bongkar Link Pendek)', 'ceklink'],
        ['FITUR 54: patungan / splitbill (Patungan)', 'patungan'],
        ['FITUR 55: font / gaya (Font Estetik)', 'gaya'],
        ['FITUR 56: tomp3 / tovn (Ekstrak Audio)', 'tovn'],
        ['FITUR 57: kompres (Kompres Foto/Video)', 'kompres'],
        ['FITUR 58: rangkum / ringkas (Ringkas Teks)', 'rangkum'],
        ['FITUR 59: welcome on/off (Sambutan Grup)', 'group-participants.update'],
        ['FITUR 60: antilink on/off (Proteksi Link)', 'ANTILINK AUTO-GUARD'],
        ['FITUR 61: mt on/off (Peringatan Maintenance)', 'MAINTENANCE GUARD'],
        ['FITUR 62: .on / .off (Whitelist Keamanan)', 'WHITELIST ACCESS CONTROL'],
        ['FITUR 63: audiovid (Foto + Audio -> Video)', 'audiovid'],
        ['FITUR 64: liston / offall (Pantau Whitelist)', 'liston']
    ];

    for (const [label, key] of daftarFitur) {
        await check(label, () => {
            if (!code.includes(key)) throw new Error('Handler tidak ditemukan');
            return 'Terpasang';
        });
    }

    console.log('\n==========================================================');
    console.log('   TOTAL HASIL: ' + pass + ' BERHASIL  |  ' + fail + ' PERLU PERHATIAN');
    console.log('==========================================================\n');
}

runDiagnostics();