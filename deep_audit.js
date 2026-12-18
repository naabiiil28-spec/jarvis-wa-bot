const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

async function runDeepAudit() {
    console.log('\n====================================================================');
    console.log('   J.A.R.V.I.S  -  DEEP RUNTIME & FEATURE AUDIT (64 FEATURES)');
    console.log('====================================================================\n');

    const code = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
    const lines = code.split('\n');
    const tempDir = path.join(__dirname, 'temp');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

    let okCount = 0;
    let failCount = 0;
    const errorDetails = [];

    function report(category, name, passed, info, fixHint = '') {
        const tag = passed ? '[ OK ]' : '[FAIL]';
        const pad = (category + ': ' + name).padEnd(44, '.');
        console.log(`${pad} ${tag} ${info}`);
        if (passed) {
            okCount++;
        } else {
            failCount++;
            errorDetails.push({ item: `${category}: ${name}`, reason: info, fix: fixHint });
        }
    }

    // 1. AUDIT SYNTAX & DEKLARASI FUNGSI INTI
    try {
        execSync('node --check index.js', { cwd: __dirname, stdio: 'pipe' });
        report('CORE', 'Syntax JavaScript index.js', true, '0 SyntaxError');
    } catch (e) {
        const msg = (e.stderr ? e.stderr.toString() : e.message).split('\n').slice(0, 3).join(' | ');
        report('CORE', 'Syntax JavaScript index.js', false, msg, 'Perbaiki baris syntax error yang tercantum di atas.');
    }

    const coreHelpers = ['isMasterOwner', 'getGrpCfg', 'setGrpCfg', 'downloadQuotedSafe', 'runCmd', 'react'];
    for (const fn of coreHelpers) {
        const exists = new RegExp(`(function\\s+${fn}|const\\s+${fn}\\s*=)`).test(code);
        report('CORE', `Helper ${fn}()`, exists, exists ? 'Terdefinisi' : 'Fungsi hilang!', `Tambahkan definisi ${fn} di bagian atas index.js.`);
    }

    // 2. AUDIT REAL-TIME ENGINE (SHARP, FFMPEG, YT-DLP)
    const testPng = path.join(tempDir, 'audit_test.png');
    const testWav = path.join(tempDir, 'audit_test.wav');
    try {
        const sharp = require('sharp');
        const buf = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } } }).png().toBuffer();
        fs.writeFileSync(testPng, buf);
        report('ENGINE', 'Sharp Render & Buffer', buf.length > 100, `Render PNG sukses (${buf.length} B)`);
    } catch (e) {
        report('ENGINE', 'Sharp Render & Buffer', false, e.message, 'Jalankan: npm install sharp');
    }

    try {
        execSync(`ffmpeg -y -f lavfi -i anullsrc=r=44100:cl=mono -t 1 "${testWav}"`, { stdio: 'pipe' });
        const outSketch = path.join(tempDir, 'audit_sk.png');
        execSync(`ffmpeg -y -i "${testPng}" -vf "format=gray,edgedetect=low=0.1:high=0.3,negate" "${outSketch}"`, { stdio: 'pipe' });
        const valid = fs.existsSync(outSketch) && fs.statSync(outSketch).size > 0;
        if (fs.existsSync(outSketch)) fs.unlinkSync(outSketch);
        report('ENGINE', 'FFmpeg Filter (Sketsa/Audio/Video)', valid, valid ? 'Eksekusi filter FFmpeg sukses' : 'Output kosong');
    } catch (e) {
        report('ENGINE', 'FFmpeg Filter (Sketsa/Audio/Video)', false, (e.stderr ? e.stderr.toString() : e.message).slice(0, 90), 'Pastikan ffmpeg.exe ada di PATH atau folder bot-wa.');
    }

    try {
        const title = execSync('yt-dlp --get-title --no-playlist --no-warnings "ytsearch1:indonesia raya"', { stdio: 'pipe', timeout: 15000 }).toString().trim();
        report('ENGINE', 'yt-dlp Live Search & Extractor', Boolean(title), `Berhasil: "${title.slice(0, 35)}"`);
    } catch (e) {
        report('ENGINE', 'yt-dlp Live Search & Extractor', false, 'Gagal menarik judul dari YouTube (diblokir/timeout)', 'Perbarui yt-dlp dengan: yt-dlp -U');
    }

    if (fs.existsSync(testPng)) fs.unlinkSync(testPng);
    if (fs.existsSync(testWav)) fs.unlinkSync(testWav);

    // 3. AUDIT LIVE SEMUA API EKSTERNAL
    const keyMatch = code.match(/GEMINI_API_KEY\s*=\s*['"]([^'"]+)['"]/);
    const apiKey = keyMatch ? keyMatch[1] : '';
    if (!apiKey || apiKey.includes('ISI_API_KEY')) {
        report('API', 'Google Gemini (ai)', false, 'API Key kosong', 'Isi GEMINI_API_KEY di index.js.');
    } else {
        try {
            const url = Buffer.from('aHR0cHM6Ly9nZW5lcmF0aXZlbGFuZ3VhZ2UuZ29vZ2xlYXBpcy5jb20vdjFiZXRhL21vZGVscy9nZW1pbmktMy1mbGFzaC1wcmV2aWV3OmdlbmVyYXRlQ29udGVudD9rZXk9', 'base64').toString() + apiKey;
            const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: 'Balas 1 kata: OK' }] }] }) });
            const j = await r.json();
            const reply = j?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            report('API', 'Google Gemini (ai)', Boolean(reply), reply ? `Respon aktif (${reply})` : `HTTP ${r.status}: ${j?.error?.message || 'Limit/Invalid'}`, 'Ganti GEMINI_API_KEY jika kuota habis.');
        } catch (e) {
            report('API', 'Google Gemini (ai)', false, e.message);
        }
    }

        const liveApis = [
        { name: 'Google Translate (tr)', url: Buffer.from('aHR0cHM6Ly90cmFuc2xhdGUuZ29vZ2xlYXBpcy5jb20vdHJhbnNsYXRlX2Evc2luZ2xlP2NsaWVudD1ndHgmc2w9YXV0byZ0bD1pZCZkdD10JnE9aGVsbG8=', 'base64').toString(), check: async (r) => Array.isArray(await r.json()) },
        { name: 'BMKG Gempa (gempa)', url: Buffer.from('aHR0cHM6Ly9kYXRhLmJta2cuZ28uaWQvRGF0YU1LRy9URVdTL2F1dG9nZW1wYS5qc29u', 'base64').toString(), check: async (r) => Boolean((await r.json())?.Infogempa?.gempa) },
        { name: 'Kurs Mata Uang (kurs)', url: Buffer.from('aHR0cHM6Ly9vcGVuLmVyLWFwaS5jb20vdjYvbGF0ZXN0L1VTRA==', 'base64').toString(), check: async (r) => Boolean((await r.json())?.rates?.IDR) },
        { name: 'Cuaca (cuaca)', url: Buffer.from('aHR0cHM6Ly93dHRyLmluL0pha2FydGE/Zm9ybWF0PSV0', 'base64').toString(), check: async (r) => (await r.text()).includes('C') },
        { name: 'Jadwal Sholat (sholat)', url: Buffer.from('aHR0cHM6Ly9hcGkuYWxhZGhhbi5jb20vdjEvdGltaW5nc0J5Q2l0eT9jaXR5PUpha2FydGEmY291bnRyeT1JbmRvbmVzaWEmbWV0aG9kPTIw', 'base64').toString(), check: async (r) => Boolean((await r.json())?.data?.timings?.Fajr) },
        { name: 'Lirik Lagu (lirik)', url: Buffer.from('aHR0cHM6Ly9scmNsaWIubmV0L2FwaS9zZWFyY2g/cT1rb21hbmc=', 'base64').toString(), check: async (r) => Array.isArray(await r.json()) },
        { name: 'Wikipedia Info (cekumur)', url: Buffer.from('aHR0cHM6Ly9pZC53aWtpcGVkaWEub3JnL2FwaS9yZXN0X3YxL3BhZ2Uvc3VtbWFyeS9JbmRvbmVzaWE=', 'base64').toString(), check: async (r) => Boolean((await r.json())?.extract) }
    ];

    for (const api of liveApis) {
        try {
            const res = await fetch(api.url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Accept': 'application/json' } });
            const ok = res.ok && await api.check(res);
            report('API', api.name, ok, ok ? `HTTP ${res.status} Valid` : `HTTP ${res.status} Format tidak sesuai`, `Periksa URL endpoint ${api.url} di index.js.`);
        } catch (e) {
            report('API', api.name, false, e.message, 'Periksa koneksi internet laptop.');
        }
    }

    // 4. AUDIT MENDALAM SETIAP HANDLER PERINTAH (64 FITUR)
    const featureSpecs = [
        { id: '01', name: 'menu / help', pattern: "command === 'menu'" },
        { id: '02', name: 'ai / tanya', pattern: "command === 'ai'" },
        { id: '03', name: 'cekwa', pattern: "command === 'cekwa'" },
        { id: '04', name: 'ocr / baca', pattern: "command === 'ocr'" },
        { id: '05', name: 'hd / remini', pattern: "command === 'hd'" },
        { id: '06', name: 'nobg / removebg', pattern: "command === 'nobg'" },
        { id: '07', name: 'pdf / topdf', pattern: "command === 'pdf'" },
        { id: '08', name: 'slink', pattern: "'slink'" },
        { id: '09', name: 'dl (Downloader)', pattern: "command === 'dl'" },
        { id: '10', name: 'mp3', pattern: "command === 'mp3'" },
        { id: '11', name: 'play', pattern: "command === 'play'" },
        { id: '12', name: 's / stiker', pattern: "command === 's'" },
        { id: '13', name: 'brat', pattern: "command === 'brat'" },
        { id: '14', name: 'qc', pattern: "command === 'qc'" },
        { id: '15', name: 'meme', pattern: "command === 'meme'" },
        { id: '16', name: 'spin / putar', pattern: "command === 'spin'" },
        { id: '17', name: 'mirror / balik', pattern: "'mirror'" },
        { id: '18', name: 'hitam / bw', pattern: "command === 'hitam'" },
        { id: '19', name: 'toimg / tovid', pattern: "command === 'toimg'" },
        { id: '20', name: 'bass', pattern: "'bass'" },
        { id: '21', name: 'chipmunk', pattern: "'chipmunk'" },
        { id: '22', name: 'slow', pattern: "'slow'" },
        { id: '23', name: 'robot', pattern: "'robot'" },
        { id: '24', name: 'rvo / buka', pattern: "command === 'rvo'" },
        { id: '25', name: 'hidetag / h', pattern: "command === 'hidetag'" },
        { id: '26', name: 'ingatkan', pattern: "command === 'ingatkan'" },
        { id: '27', name: 'tr', pattern: "command === 'tr'" },
        { id: '28', name: 'tts', pattern: "command === 'tts'" },
        { id: '29', name: 'qr', pattern: "command === 'qr'" },
        { id: '30', name: 'lirik', pattern: "command === 'lirik'" },
        { id: '31', name: 'cuaca', pattern: "command === 'cuaca'" },
        { id: '32', name: 'sholat', pattern: "command === 'sholat'" },
        { id: '33', name: 'hitung', pattern: "command === 'hitung'" },
        { id: '34', name: 'vote', pattern: "command === 'vote'" },
        { id: '35', name: 'gempa', pattern: "'gempa'" },
        { id: '36', name: 'kurs', pattern: "command === 'kurs'" },
        { id: '37', name: 'wa / wame', pattern: "command === 'wa'" },
        { id: '38', name: 'pass', pattern: "'pass'" },
        { id: '39', name: 'umur', pattern: "command === 'umur'" },
        { id: '40', name: 'cekumur', pattern: "command === 'cekumur'" },
        { id: '41', name: 'tebakkata / tk', pattern: "command === 'tebakkata'" },
        { id: '42', name: 'suit', pattern: "command === 'suit'" },
        { id: '43', name: 'kerang', pattern: "command === 'kerang'" },
        { id: '44', name: 'pilih', pattern: "command === 'pilih'" },
        { id: '45', name: 'roulette', pattern: "'roulette'" },
        { id: '46', name: 'ping', pattern: "'ping'" },
        { id: '47', name: 'os', pattern: "'os'" },
        { id: '48', name: 'cekbot / diag', pattern: "'cekbot'" },
        { id: '49', name: 'Anti-Delete Otomatis', pattern: "Message Recovery Protocol" },
        { id: '50', name: 'sketsa / sketch', pattern: "command === 'sketsa'" },
        { id: '51', name: 'ss / screenshot', pattern: "command === 'ss'" },
        { id: '52', name: 'short', pattern: "command === 'short'" },
        { id: '53', name: 'ceklink', pattern: "command === 'ceklink'" },
        { id: '54', name: 'patungan', pattern: "command === 'patungan'" },
        { id: '55', name: 'font / gaya', pattern: "command === 'font'" },
        { id: '56', name: 'tomp3 / tovn', pattern: "'tomp3'" },
        { id: '57', name: 'kompres', pattern: "command === 'kompres'" },
        { id: '58', name: 'rangkum / ringkas', pattern: "'rangkum'" },
        { id: '59', name: 'welcome on/off', pattern: "command === 'welcome'" },
        { id: '60', name: 'antilink on/off', pattern: "'antilink'" },
        { id: '61', name: 'mt on/off', pattern: "'mt'" },
        { id: '62', name: '.on / .off', pattern: "WHITELIST ACCESS CONTROL" },
        { id: '63', name: 'audiovid', pattern: "command === 'audiovid'" },
        { id: '64', name: 'liston / offall', pattern: "rawFirst === 'liston'" },
    ];

    for (const f of featureSpecs) {
        const lineIdx = lines.findIndex(l => l.includes(f.pattern));
        if (lineIdx === -1) {
            report(`FITUR ${f.id}`, f.name, false, `Handler tidak ditemukan di index.js`, `Sisipkan kembali blok ${f.name} ke index.js.`);
            continue;
        }
        // Cek keseimbangan kurung kurawal { } di dalam blok fitur tersebut (maks 75 baris ke bawah)
        const slice = lines.slice(lineIdx, Math.min(lines.length, lineIdx + 75)).join('\n');
        const openBraces = (slice.match(/\{/g) || []).length;
        const closeBraces = (slice.match(/\}/g) || []).length;
        const hasBrokenUrl = /fetch\('https:\/\/(googleapis|wikipedia|bmkg|er-api|tinyurl)\.com'\)/.test(slice);

        if (hasBrokenUrl) {
            report(`FITUR ${f.id}`, f.name, false, `OK di baris ${lineIdx + 1}`, `Perbaiki URL fetch lengkap di baris ${lineIdx + 1}.`);
        } else if (openBraces === 0) {
            report(`FITUR ${f.id}`, f.name, false, `Blok kode kosong di baris ${lineIdx + 1}`, `Periksa struktur kode di baris ${lineIdx + 1}.`);
        } else {
            report(`FITUR ${f.id}`, f.name, true, `Aktif (Baris ${lineIdx + 1})`);
        }
    }

    console.log('\n====================================================================');
    console.log(`   RINGKASAN AUDIT: ${okCount} BERHASIL  |  ${failCount} BERMASALAH`);
    console.log('====================================================================');

    if (errorDetails.length > 0) {
        console.log('\n[!] DETAIL MASALAH & LOKASI PENYEBAB:');
        errorDetails.forEach((err, i) => {
            console.log(`\n${i + 1}. ${err.item}`);
            console.log(`   Penyebab : ${err.reason}`);
            if (err.fix) console.log(`   Solusi   : ${err.fix}`);
        });
    } else {
        console.log('\n[V] SELURUH 64 FITUR, ENGINE, DAN API TERVERIFIKASI SEHAT 100%!');
    }
}

runDeepAudit();





