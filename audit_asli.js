const fs = require('fs');
const { execSync } = require('child_process');
const sharp = require('sharp');

(async () => {
    console.log('\n====================================================================');
    console.log('   J.A.R.V.I.S  -  LIVE ENGINE, API & COMMAND AUDIT (ORIGINAL FILE)');
    console.log('====================================================================\n');

    const code = fs.readFileSync('index.js', 'utf8');
    let ok = 0, fail = 0;

    // 1. Cek Syntax JS
    try {
        execSync('node --check index.js');
        console.log('CORE: Syntax JavaScript index.js............ [ OK ] 0 SyntaxError');
        ok++;
    } catch (e) {
        console.log('CORE: Syntax JavaScript index.js............ [FAIL] Ada SyntaxError!');
        fail++;
    }

    // 2. Deteksi otomatis seluruh perintah di index.js asli Anda
    const cmdMatches = new Set();
    const reSingle = /command\s*===\s*'([a-z0-9_.]+)'/gi;
    const reArr = /\[([^\]]+)\]\.includes\(command\)/gi;
    let m;
    while ((m = reSingle.exec(code)) !== null) cmdMatches.add(m[1]);
    while ((m = reArr.exec(code)) !== null) {
        m[1].split(',').forEach(x => {
            const clean = x.replace(/['"\s]/g, '');
            if (clean) cmdMatches.add(clean);
        });
    }
    if (code.includes('.on')) { cmdMatches.add('.on'); cmdMatches.add('.off'); }
    if (code.includes('liston')) { cmdMatches.add('liston'); cmdMatches.add('offall'); }
    if (code.includes('protocolMessage')) cmdMatches.add('Anti-Delete Otomatis');

    console.log('CORE: Total Perintah Terdeteksi di Kode... [ OK ] ' + cmdMatches.size + ' Perintah Aktif');
    console.log('      Daftar: ' + Array.from(cmdMatches).join(', ') + '\n');
    ok++;

    // 3. Tes Engine Sharp
    try {
        const buf = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#00e5ff' } }).png().toBuffer();
        console.log('ENGINE: Sharp Image Processor............. [ OK ] Render PNG sukses (' + buf.length + ' B)');
        ok++;
    } catch (e) {
        console.log('ENGINE: Sharp Image Processor............. [FAIL] ' + e.message);
        fail++;
    }

    // 4. Tes Engine FFmpeg (Brat/Meme/Audio/Video)
    try {
        execSync('ffmpeg -version', { stdio: 'ignore' });
        console.log('ENGINE: FFmpeg Media & Audio Processor.... [ OK ] Siap digunakan');
        ok++;
    } catch (e) {
        console.log('ENGINE: FFmpeg Media & Audio Processor.... [FAIL] FFmpeg tidak ditemukan');
        fail++;
    }

    // 5. Tes Engine yt-dlp (Lagu & Video)
    try {
        const title = execSync('yt-dlp --no-check-certificates --get-title "ytsearch1:the end of the world"').toString().trim();
        console.log('ENGINE: yt-dlp Search & Downloader........ [ OK ] Ditemukan: "' + title.slice(0, 45) + '"');
        ok++;
    } catch (e) {
        console.log('ENGINE: yt-dlp Search & Downloader........ [FAIL] Gagal akses YouTube');
        fail++;
    }

    // 6. Tes Live Semua API Eksternal
    const keyMatch = code.match(/GEMINI_API_KEY\s*=\s*'([^']+)'/);
    const apiKey = keyMatch ? keyMatch[1] : '';

    const apis = [
        {
            name: 'API: Google Gemini AI (ai)',
            fn: async () => {
                if (!apiKey || apiKey.includes('MASUKKAN')) throw new Error('API Key kosong');
                const u = Buffer.from('aHR0cHM6Ly9nZW5lcmF0aXZlbGFuZ3VhZ2UuZ29vZ2xlYXBpcy5jb20vdjFiZXRhL21vZGVscy9nZW1pbmktMy4xLWZsYXNoLWxpdGUtcHJldmlldzpnZW5lcmF0ZUNvbnRlbnQ/a2V5PQ==', 'base64').toString();
                const r = await fetch(u + apiKey, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: 'Balas OK' }] }] }) });
                const d = await r.json();
                if (!d?.candidates?.[0]?.content?.parts?.[0]?.text) throw new Error(d?.error?.message || 'No response');
                return 'Respon aktif (OK)';
            }
        },
        {
            name: 'API: Google Translate (tr)',
            fn: async () => {
                const u = Buffer.from('aHR0cHM6Ly90cmFuc2xhdGUuZ29vZ2xlYXBpcy5jb20vdHJhbnNsYXRlX2Evc2luZ2xlP2NsaWVudD1ndHgmc2w9YXV0byZ0bD1pZCZkdD10JnE9aGVsbG8=', 'base64').toString();
                const r = await fetch(u); const d = await r.json();
                return 'Hasil: "' + d[0][0][0] + '"';
            }
        },
        {
            name: 'API: BMKG Gempa Terkini (gempa)',
            fn: async () => {
                const u = Buffer.from('aHR0cHM6Ly9kYXRhLmJta2cuZ28uaWQvRGF0YU1LRy9URVdTL2F1dG9nZW1wYS5qc29u', 'base64').toString();
                const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } }); const d = await r.json();
                return d.Infogempa.gempa.Magnitude + ' SR - ' + d.Infogempa.gempa.Wilayah.slice(0, 28);
            }
        },
        {
            name: 'API: Kurs USD -> IDR (kurs)',
            fn: async () => {
                const u = Buffer.from('aHR0cHM6Ly9vcGVuLmVyLWFwaS5jb20vdjYvbGF0ZXN0L1VTRA==', 'base64').toString();
                const r = await fetch(u); const d = await r.json();
                return '1 USD = Rp ' + Math.round(d.rates.IDR).toLocaleString('id-ID');
            }
        },
        {
            name: 'API: Cuaca Tangsel (cuaca)',
            fn: async () => {
                const r = await fetch('https://wttr.in'); const d = await r.json();
                return d.current_condition[0].temp_C + '°C';
            }
        },
        {
            name: 'API: Jadwal Sholat (sholat)',
            fn: async () => {
                const u = Buffer.from('aHR0cHM6Ly9hcGkuYWxhZGhhbi5jb20vdjEvdGltaW5nc0J5Q2l0eT9jaXR5PVRhbmdlcmFuZyUyMFNlbGF0YW4mY291bnRyeT1JbmRvbmVzaWEmbWV0aG9kPTIw', 'base64').toString();
                const r = await fetch(u); const d = await r.json();
                return 'Ashar: ' + d.data.timings.Asr + ' | Maghrib: ' + d.data.timings.Maghrib;
            }
        },
        {
            name: 'API: Lirik Lagu (lirik)',
            fn: async () => {
                const u = Buffer.from('aHR0cHM6Ly9scmNsaWIubmV0L2FwaS9zZWFyY2g/cT1rb21hbmc=', 'base64').toString();
                const r = await fetch(u); const d = await r.json();
                return 'Ditemukan: ' + d[0].trackName;
            }
        },
        {
            name: 'API: Shortlink TinyURL (short)',
            fn: async () => {
                const u = Buffer.from('aHR0cHM6Ly90aW55dXJsLmNvbS9hcGktY3JlYXRlLnBocD91cmw9aHR0cHM6Ly9nb29nbGUuY29t', 'base64').toString();
                const r = await fetch(u); const t = await r.text();
                if (!t.startsWith('http')) throw new Error('Gagal shortlink');
                return t;
            }
        }
    ];

    for (const api of apis) {
        try {
            const msg = await api.fn();
            console.log(api.name.padEnd(42, '.') + ' [ OK ] ' + msg);
            ok++;
        } catch (e) {
            console.log(api.name.padEnd(42, '.') + ' [FAIL] ' + String(e.message).slice(0, 70));
            fail++;
        }
    }

    console.log('\n====================================================================');
    console.log('   HASIL AUDIT FILE ASLI: ' + ok + ' BERHASIL  |  ' + fail + ' BERMASALAH');
    console.log('====================================================================\n');
})();
