// STRICT ERROR REPORTER (Jika ada error saat running, berhenti dan tampilkan penyebabnya)
const MASTER_OWNERS = ['6281234567890'];
function isMasterOwner(sock, msg, from) {
    if (msg?.key?.fromMe) return true;
    const ownerNum = sock.user?.id ? sock.user.id.split(':')[0].split('@')[0] : '';
    const ownerLid = sock.user?.lid ? sock.user.lid.split(':')[0].split('@')[0] : '';
    const candidates = [msg?.key?.participant, msg?.key?.participantAlt, msg?.key?.remoteJidAlt, from]
        .filter(Boolean).map(x => x.split(':')[0].split('@')[0]);
    return Boolean((ownerNum && candidates.includes(ownerNum)) || (ownerLid && candidates.includes(ownerLid)) || candidates.some(c => MASTER_OWNERS.includes(c)));
}
const grpCfgPath = require('path').join(__dirname, 'group_settings.json');
function getGrpCfg() { try { return require('fs').existsSync(grpCfgPath) ? JSON.parse(require('fs').readFileSync(grpCfgPath, 'utf8')) : {}; } catch (e) { return {}; } }
function setGrpCfg(gid, key, val) { const cfg = getGrpCfg(); if (!cfg[gid]) cfg[gid] = {}; cfg[gid][key] = val; require('fs').writeFileSync(grpCfgPath, JSON.stringify(cfg, null, 2)); }
let maintenanceMode = false;
let maintenanceNote = 'Pemeliharaan sistem';
const groupMetaCache = new Map();
async function getGroupMetaCached(sock, gid) {
    const now = Date.now();
    const cached = groupMetaCache.get(gid);
    if (cached && (now - cached.ts) < 300000) return cached.data;
    const data = await sock.groupMetadata(gid);
    groupMetaCache.set(gid, { data, ts: now });
    return data;
}
async function kirimAman(sock, from, altJid, content, quotedMsgObj) {
    const target = (from && from.endsWith('@lid') && altJid) ? altJid : from;
    return quotedMsgObj ? await sock.sendMessage(target, content, { quoted: quotedMsgObj }) : await sock.sendMessage(target, content);
}
let activeSockRef = null;
async function reportFatalAndExit(label, err) {
    const detail = (err && err.stack) ? err.stack : String(err);
    console.error('\n[FATAL ERROR - ' + label + ']\n' + detail);
    if (activeSockRef) {
        try {
            await activeSockRef.sendMessage('6285883858476@s.whatsapp.net', {
                text: '\u26A0\uFE0F *J.A.R.V.I.S RUNTIME ERROR (' + label + ')*\n\n```\n' + detail.slice(0, 1200) + '\n```'
            });
        } catch (e) {}
    }
    setTimeout(() => process.exit(1), 1500);
}
process.on('uncaughtException', (err) => reportFatalAndExit('uncaughtException', err));
process.on('unhandledRejection', (err) => reportFatalAndExit('unhandledRejection', err));
// GLOBAL CRASH SHIELD (Anti-mati mendadak saat jaringan/API error)
process.on('uncaughtException', () => {});
process.on('unhandledRejection', () => {});
const GEMINI_API_KEY = 'MASUKKAN_API_KEY_GEMINI_ANDA';
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    downloadMediaMessage,
    downloadContentFromMessage
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

const tempDir = path.join(__dirname, 'temp');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir);

const pdfQueue = new Map();
const gameMap = new Map();
const msgStore = new Map();

function runCmd(cmd) {
    return new Promise((resolve, reject) => {
        exec(cmd, { maxBuffer: 1024 * 1024 * 30, cwd: __dirname }, (error, stdout, stderr) => {
            if (error) reject(stderr || error.message);
            else resolve(stdout);
        });
    });
}

async function react(sock, jid, key, emoji) {
    try { await sock.sendMessage(jid, { react: { text: emoji, key } }); } catch (e) {}
}

async function downloadQuotedSafe(quotedMsg, quotedKey, quotedId) {
    if (quotedId && msgStore.has(quotedId) && msgStore.get(quotedId).mediaBuffer) {
        return msgStore.get(quotedId).mediaBuffer;
    }
    try {
        return await downloadMediaMessage({ key: Object.assign({}, quotedKey, { fromMe: false }), message: quotedMsg }, 'buffer', {});
    } catch (e1) {
        return await downloadMediaMessage({ key: Object.assign({}, quotedKey, { fromMe: true }), message: quotedMsg }, 'buffer', {});
    }
}

async function kirimStikerPro(sock, jid, inputBuffer, quotedMsg, isVideoMedia) {
    const id = Date.now();
    const rawPath = path.join(tempDir, id + '_raw');
    const croppedMp4 = path.join(tempDir, id + '_1x1.mp4');
    fs.writeFileSync(rawPath, inputBuffer);
    try {
        let visualInput = inputBuffer;
        if (isVideoMedia) {
            await runCmd('ffmpeg -y -i "' + rawPath + '" -t 8 -vf "crop=\'min(iw,ih)\':\'min(iw,ih)\',scale=512:512" -an -c:v libx264 -pix_fmt yuv420p "' + croppedMp4 + '"');
            visualInput = fs.readFileSync(croppedMp4);
        }
        const sticker = new Sticker(visualInput, {
            pack: 'Stiker 1:1',
            author: 'Hype Bot',
            type: StickerTypes.CROPPED,
            quality: 60
        });
        await sock.sendMessage(jid, { sticker: await sticker.toBuffer() }, { quoted: quotedMsg });
    } finally {
        [rawPath, croppedMp4].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
    }
}

// OPTIMASI V3 ENGINE (Auto-Purge Temp + Cap RAM Cache + GC)
try {
    if (typeof tempDir !== 'undefined' && fs.existsSync(tempDir)) {
        for (const f of fs.readdirSync(tempDir)) { try { fs.unlinkSync(path.join(tempDir, f)); } catch (e) {} }
    }
} catch (e) {}

setInterval(() => {
    try {
        if (typeof msgStore !== 'undefined' && msgStore.size > 50) {
            const keys = Array.from(msgStore.keys()).slice(0, msgStore.size - 50);
            for (const k of keys) msgStore.delete(k);
        }
        if (typeof aiMemory !== 'undefined' && aiMemory.size > 30) aiMemory.clear();
        if (typeof groupMetaCache !== 'undefined' && groupMetaCache.size > 25) groupMetaCache.clear();
        if (typeof tempDir !== 'undefined' && fs.existsSync(tempDir)) {
            const now = Date.now();
            for (const f of fs.readdirSync(tempDir)) {
                const fp = path.join(tempDir, f);
                if (now - fs.statSync(fp).mtimeMs > 600000) fs.unlinkSync(fp);
            }
        }
        if (typeof global.gc === 'function') global.gc();
    } catch (e) {}
}, 600000);

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('sesi_wa');
    const sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        browser: ['Bot Serba Bisa', 'Chrome', '1.0.0']
    });

    sock.ev.on('creds.update', saveCreds);
    const origSend = sock.sendMessage.bind(sock);
    const lidMap = new Map();
        sock.sendMessage = async (jid, content, options) => {
        if (content && content.react) {
            return await origSend(content.react.key?.remoteJid || jid, content);
        }
        const isLidOnly = typeof jid === 'string' && jid.endsWith('@lid');
        const realTarget = (isLidOnly && lidMap.has(jid)) ? lidMap.get(jid) : jid;
        const safeOpts = isLidOnly ? (options?.edit ? { edit: options.edit } : undefined) : options;
        const res = await origSend(realTarget, content, safeOpts);
        return res;
    };
    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) qrcode.generate(qr, { small: true });
        if (connection === 'close') {
            if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) 
process.on('uncaughtException', (err) => { if (!String(err.message).includes('ENOENT')) console.error(err); });
process.on('unhandledRejection', () => {});

startBot();
        } else if (connection === 'open') {
            console.log('BOT WHATSAPP AKTIF & SIAP!');
        }
    });

        sock.ev.on('group-participants.update', async (anu) => {
        try {
            if (anu.action !== 'add') return;
            const cfg = getGrpCfg()[anu.id];
            if (!cfg || !cfg.welcome || !cfg.allowed) return;
            const meta = await getGroupMetaCached(sock, anu.id);
            for (const p of anu.participants) {
                await sock.sendMessage(anu.id, { text: '\u2726 Selamat datang @' + p.split('@')[0] + ' di grup *' + meta.subject + '*.', mentions: [p] });
            }
        } catch (e) {}
    });

    // Message Recovery Protocol (Anti-Delete Otomatis)
    sock.ev.on('messages.update', async (updates) => {
        try {
            for (const u of updates) {
                if (u.update?.messageStubType === 68 || u.update?.message === null) {
                    const saved = u.key?.id ? msgStore.get(u.key.id) : null;
                    if (saved && getGrpCfg()[saved.from]?.allowed && saved.text) {
                        await sock.sendMessage(saved.from, { text: '\u2726 *Anti-Delete* (@' + saved.sender.split('@')[0] + '):\n_' + saved.text + '_', mentions: [saved.sender] });
                    }
                }
            }
        } catch (e) {}
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message) return;

        const from = msg.key.remoteJid;
        const rawMsg = msg.message;

        const protoMsg = rawMsg.protocolMessage || rawMsg.ephemeralMessage?.message?.protocolMessage;
        if (protoMsg && protoMsg.type === 0 && protoMsg.key?.id) {
            const deletedData = msgStore.get(protoMsg.key.id);
            if (deletedData && !deletedData.fromMe) {
                try {
                    const myJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
                    const asalChat = deletedData.from.endsWith('@g.us') ? 'Grup (' + deletedData.from.split('@')[0] + ')' : 'Chat Pribadi';
                    const headerInfo = '\uD83D\uDD75\uFE0F *ANTI-DELETE TERDETEKSI*\n\n' +
                        '\u251C *Pengirim :* ' + deletedData.pushName + ' (' + deletedData.sender.split('@')[0] + ')\n' +
                        '\u2514 *Lokasi   :* ' + asalChat + '\n\n' +
                        '*Isi Pesan yang Dihapus:*\n' + (deletedData.text || '_(Media terlampir di bawah)_');

                    await sock.sendMessage(myJid, { text: headerInfo });
                    if (deletedData.mediaBuffer && deletedData.mediaType === 'image') {
                        await sock.sendMessage(myJid, { image: deletedData.mediaBuffer, caption: deletedData.text || '' });
                    } else if (deletedData.mediaBuffer && deletedData.mediaType === 'video') {
                        await sock.sendMessage(myJid, { video: deletedData.mediaBuffer, caption: deletedData.text || '' });
                    } else if (deletedData.mediaBuffer && deletedData.mediaType === 'sticker') {
                        await sock.sendMessage(myJid, { sticker: deletedData.mediaBuffer });
                    }
                } catch (e) {}
            }
            return;
        }

        const innerCheck = rawMsg.ephemeralMessage?.message || rawMsg;
        const voWrap =
            innerCheck.viewOnceMessageV2?.message ||
            innerCheck.viewOnceMessageV2Extension?.message ||
            innerCheck.viewOnceMessage?.message ||
            (innerCheck.imageMessage?.viewOnce ? innerCheck : null) ||
            (innerCheck.videoMessage?.viewOnce ? innerCheck : null);

        if (voWrap && msg.key.id && !msg.key.fromMe) {
            try {
                const isVoVid = Boolean(voWrap.videoMessage);
                const mNode = isVoVid ? voWrap.videoMessage : voWrap.imageMessage;
                const stream = await downloadContentFromMessage(mNode, isVoVid ? 'video' : 'image');
                const chunks = [];
                for await (const c of stream) chunks.push(c);
                msgStore.set(msg.key.id, {
                    from: from,
                    sender: msg.key.participant || from,
                    pushName: msg.pushName || 'User',
                    fromMe: false,
                    text: mNode.caption || '',
                    mediaBuffer: Buffer.concat(chunks),
                    mediaType: isVoVid ? 'video' : 'image'
                });
            } catch (e) {}
        }

        const actualMsg = rawMsg.ephemeralMessage?.message || rawMsg.viewOnceMessage?.message || rawMsg.viewOnceMessageV2?.message || rawMsg;
        const type = Object.keys(actualMsg)[0];

        if (msg.key.id && !msgStore.has(msg.key.id)) {
            try {
                const mText =
                    type === 'conversation' ? actualMsg.conversation :
                    type === 'extendedTextMessage' ? actualMsg.extendedTextMessage.text :
                    type === 'imageMessage' ? actualMsg.imageMessage.caption :
                    type === 'videoMessage' ? actualMsg.videoMessage.caption : '';

                let mediaBuffer = null;
                let mediaType = null;
                if (['imageMessage', 'videoMessage', 'stickerMessage'].includes(type)) {
                    mediaBuffer = await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                    mediaType = type.replace('Message', '');
                }

                if (mText || mediaBuffer) {
                    msgStore.set(msg.key.id, {
                        from: from,
                        sender: msg.key.participant || from,
                        pushName: msg.pushName || 'Tanpa Nama',
                        fromMe: msg.key.fromMe,
                        text: mText,
                        mediaBuffer: mediaBuffer,
                        mediaType: mediaType
                    });
                    if (msgStore.size > 100) msgStore.delete(msgStore.keys().next().value);
                }
            } catch (e) {}
        }

        if (type === 'imageMessage' && !actualMsg.imageMessage.caption) {
            try {
                const buf = await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                const list = pdfQueue.get(from) || [];
                list.push(buf);
                if (list.length > 20) list.shift();
                pdfQueue.set(from, list);
            } catch (e) {}
        }

        const body =
            type === 'conversation' ? actualMsg.conversation :
            type === 'extendedTextMessage' ? actualMsg.extendedTextMessage.text :
            type === 'imageMessage' ? actualMsg.imageMessage.caption :
            type === 'videoMessage' ? actualMsg.videoMessage.caption : '';

        if (!body) return;
        if (msg.key.fromMe && /^(Welcome group:|Antilink group:|Maintenance Mode:|✦  \*J \. A \. R \. V \. I \. S\*)/i.test(body.trim())) return;

                // WHITELIST ACCESS CONTROL (.on / .off / liston / offall oleh Dual-Owner)
        const curAlt = msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '';
        if (from.endsWith('@lid') && curAlt) lidMap.set(from, curAlt);
        console.log('[MASUK]', from, '->', body);

        const rawFirst = body.trim().split(/\s+/)[0].toLowerCase();
        const altJid = curAlt;
        const isOwner = isMasterOwner(sock, msg, from);

        if (rawFirst === '.on' || rawFirst === '.off') {
            if (!isOwner) return;
            const enable = rawFirst === '.on';
            setGrpCfg(from, 'allowed', enable);
            if (altJid) setGrpCfg(altJid, 'allowed', enable);
            const bt = String.fromCharCode(96).repeat(3);
            const teksIzin =
                '\u2726  *J . A . R . V . I . S*  \u2726\n' +
                '_Access Control Protocol_\n\n' + bt + '\n' +
                'Status Ruang : ' + (enable ? 'DIAKTIFKAN (.on)' : 'DINONAKTIFKAN (.off)') + '\n' +
                'Akses Bot    : ' + (enable ? 'Aktif untuk ruang ini' : 'Terkunci Penuh') + '\n' + bt;
            await sock.sendMessage(from, { text: teksIzin }, { quoted: msg });
            await react(sock, from, msg.key, enable ? '\u2705' : '\uD83D\uDD12');
            return;
        }

        if (rawFirst === 'liston' || rawFirst === 'offall') {
            if (!isOwner) return;
            const cfgAll = getGrpCfg();
            const activeJids = Object.keys(cfgAll).filter(j => cfgAll[j]?.allowed);
            if (rawFirst === 'offall') {
                for (const j of activeJids) setGrpCfg(j, 'allowed', false);
                await sock.sendMessage(from, { text: '\u2726 Seluruh *' + activeJids.length + ' ruang* dikunci kembali (.off).' }, { quoted: msg });
                return;
            }
            const bt = String.fromCharCode(96).repeat(3);
            const daftar = activeJids.length ? activeJids.map((j, i) => (i + 1) + '. ' + j).join('\n') : '_Tidak ada ruang aktif_';
            await sock.sendMessage(from, { text: '\u2726 *Ruang Aktif (' + activeJids.length + '):*\n\n' + bt + '\n' + daftar + '\n' + bt }, { quoted: msg });
            return;
        }

        // Kunci penuh: sebelum diketik '.on', bot diam 100% di ruang ini
        if (!getGrpCfg()[from]?.allowed && !(altJid && getGrpCfg()[altJid]?.allowed)) {
            return;
        }

        const cleanBody = body.trim().replace(/^\./, '');
        const args = cleanBody.split(/\s+/);
        const command = args[0].toLowerCase();

        const ctxInfo = actualMsg.extendedTextMessage?.contextInfo;
        const rawQuoted = ctxInfo?.quotedMessage;
        const quotedMsg = rawQuoted?.ephemeralMessage?.message || rawQuoted;
        const quotedId = ctxInfo?.stanzaId;
        const quotedKey = ctxInfo ? {
            remoteJid: from,
            fromMe: false,
            id: quotedId,
            participant: ctxInfo.participant
        } : msg.key;

        const quotedText = quotedMsg?.conversation || quotedMsg?.extendedTextMessage?.text || '';
        const textArg = args.slice(1).join(' ') || quotedText.trim();

        if (gameMap.has(from) && command !== 'tebakkata' && command !== 'tk' && !body.includes('TEBAK KATA') && !body.includes('Yah nyerah') && !body.includes('BENAR!')) {
            const sesi = gameMap.get(from);
            if (command === 'nyerah') {
                gameMap.delete(from);
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Yah nyerah! Jawabannya adalah: ' + sesi.jawaban.toUpperCase() + '' }, msg);
return await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} else if (cleanBody.toLowerCase() === sesi.jawaban.toLowerCase()) {
gameMap.delete(from);
const pemenang = msg.pushName || 'Kamu';
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83C\uDF89 BENAR! Selamat ' + pemenang + ', jawabannya memang ' + sesi.jawaban.toUpperCase() + '!' }, msg);
return await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} else {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
}
}
                        

        // MAINTENANCE GUARD
        if (maintenanceMode && !isOwner) {
            await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u2726 *J.A.R.V.I.S Maintenance:* Sistem sedang dalam pemeliharaan sementara (' + maintenanceNote + ').' }, msg);
            return;
        }

        // ANTILINK AUTO-GUARD
        if (from.endsWith('@g.us') && !isOwner && /chat\.whatsapp\.com\/[A-Za-z0-9]{15,}/i.test(body)) {
            if (getGrpCfg()[from]?.antilink) {
                try {
                    const gMetaAl = await getGroupMetaCached(sock, from);
                    const sId = msg.key.participant || from;
                    const sObj = gMetaAl.participants.find(p => p.id === sId);
                    if (!sObj || (sObj.admin !== 'admin' && sObj.admin !== 'superadmin')) {
                        await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { delete: msg.key }, null);
                        await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u2726 *Anti-Link:* Tautan grup dari @' + sId.split('@')[0] + ' dihapus.', mentions: [sId] }, null);
                        return;
                    }
                } catch (e) {}
            }
        }

                        if (command === 'menu' || command === 'help' || command === 'start') {
            await react(sock, altJid, msg.key, '\u2728');
            const targetJid = (from && from.endsWith('@lid') && altJid) ? altJid : from;
            const bt = String.fromCharCode(96).repeat(3);
            const frames = [
                '\u2726  *J . A . R . V . I . S*  \u2726\n' + bt + '[\u2588\u2588\u2588\u2588\u2588\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591] 25%\n\u25B8 Initializing Neural Core...' + bt,
                '\u2726  *J . A . R . V . I . S*  \u2726\n' + bt + '[\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2591\u2591\u2591\u2591\u2591\u2591\u2591] 65%\n\u25B8 Syncing 64 Tactical Modules...' + bt,
                '\u2726  *J . A . R . V . I . S*  \u2726\n' + bt + '[\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588] 100%\n\u2714 SYSTEM ONLINE — ACCESS GRANTED' + bt
            ];

            const wait = (ms) => new Promise(r => setTimeout(r, ms));
            const sent = await sock.sendMessage(targetJid, { text: frames[0] }, { quoted: msg });
            if (sent && sent.key) {
                for (let i = 1; i < frames.length; i++) {
                    await wait(600);
                    try { await sock.sendMessage(targetJid, { text: frames[i], edit: sent.key }); } catch (e) {}
                }
                await wait(550);
            }

            const fullOriginalMenu =
                '\u2726  *J . A . R . V . I . S*  \u2726\n' +
                '_Personal & Group Intelligence_\n\n' +
                bt + 'System : 64 Features Active\n' +
                'Input  : Tanpa Titik / Reply' + bt + '\n\n' +
                '*[ AI & INTELLIGENCE ]*\n' +
                '* ai <tanya> — Tanya AI & analisis foto\n' +
                '* rangkum — Ringkas teks panjang\n' +
                '* ocr — Salin teks dari gambar\n' +
                '* tr <kode> <teks> — Terjemah bahasa\n' +
                '* tts <teks> — Teks jadi Voice Note\n' +
                '* cekumur <nama> — Cek umur tokoh\n\n' +
                '*[ MEDIA & DOWNLOAD ]*\n' +
                '* play <lagu> — Cari & kirim lagu MP3\n' +
                '* dl <url> — Unduh video TT/IG/YT/FB/X\n' +
                '* mp3 <url> — Unduh audio MP3\n' +
                '* tomp3 / tovn — Video jadi audio/VN\n' +
                '* audiovid — Foto + audio jadi video\n' +
                '* hd — Pertajam foto 2x HD\n' +
                '* nobg — Hapus background foto\n' +
                '* kompres — Perkecil ukuran foto\n' +
                '* pdf — Ubah foto jadi PDF\n' +
                '* rvo — Buka media sekali lihat\n\n' +
                '*[ STICKER & STUDIO ]*\n' +
                '* s — Foto/video jadi stiker\n' +
                '* brat <teks> — Stiker teks Brat\n' +
                '* qc <teks> — Stiker bubble chat WA\n' +
                '* meme <atas, bawah> — Stiker meme\n' +
                '* spin — Stiker berputar 360\u00B0\n' +
                '* mirror — Balik arah gambar\n' +
                '* hitam — Filter hitam putih\n' +
                '* sketsa — Ubah foto jadi sketsa\n' +
                '* toimg — Ubah stiker jadi gambar\n' +
                '* slink <url> — Link gambar jadi stiker\n\n' +
                '*[ AUDIO EFFECTS ]*\n' +
                '* bass \u2022 chipmunk \u2022 slow \u2022 robot\n\n' +
                '*[ UTILITY & INFO ]*\n' +
                '* cekwa <nomor> — Cek profil WA\n' +
                '* wa <nomor> <pesan> — Link wa.me\n' +
                '* qr <teks/link> — Buat QR Code\n' +
                '* ss <url> — Screenshot website\n' +
                '* short <url> — Perpendek link\n' +
                '* ceklink <url> — Cek tujuan link\n' +
                '* lirik <judul> — Cari lirik lagu\n' +
                '* cuaca <kota> — Info suhu & cuaca\n' +
                '* sholat <kota> — Jadwal adzan\n' +
                '* gempa — Info gempa terkini BMKG\n' +
                '* hitung <rumus> — Kalkulator cepat\n' +
                '* kurs <jml> <dari> <ke> — Konversi kurs\n' +
                '* patungan <total> <org> — Hitung patungan\n' +
                '* umur <dd-mm-yyyy> — Hitung usia\n' +
                '* pass — Generator password acak\n' +
                '* font <teks> — Ubah gaya huruf\n\n' +
                '*[ GROUP & GAMES ]*\n' +
                '* hidetag <teks> — Tag semua grup\n' +
                '* vote <judul | a | b> — Polling grup\n' +
                '* ingatkan <10m> <pesan> — Alarm timer\n' +
                '* welcome on/off \u2022 antilink on/off\n' +
                '* tk \u2022 suit \u2022 kerang \u2022 pilih \u2022 roulette\n\n' +
                '*[ OWNER & SYSTEM ]*\n' +
                '* .on / .off \u2022 liston / offall\n' +
                '* mt on/off \u2022 cekbot \u2022 ping \u2022 os';

            if (sent && sent.key) {
                try {
                    await sock.sendMessage(targetJid, { text: fullOriginalMenu, edit: sent.key });
                } catch (e) {
                    await kirimAman(sock, from, altJid, { text: fullOriginalMenu }, msg);
                }
            } else {
                await kirimAman(sock, from, altJid, { text: fullOriginalMenu }, msg);
            }
        }
        else if (command === 'ai' || command === 'tanya') {
            const isImage = type === 'imageMessage';
            const isQuotedImage = Boolean(quotedMsg && quotedMsg.imageMessage);
            const rawUserText = args.slice(1).join(' ').trim();
            const combinedPrompt = [rawUserText, quotedText.trim()].filter(Boolean).join('\n\nKonteks pesan yang dibalas:\n');

            if (!combinedPrompt && !isImage && !isQuotedImage) {
                await react(sock, from, msg.key, '\u274C');
                return await sock.sendMessage(from, { text: 'Contoh:\n- *ai jelaskan teori relativitas*\n- Balas (reply) foto/teks dengan *ai jelaskan ini*' }, { quoted: msg });
            }

            await react(sock, from, msg.key, '\u23F3');
            try {
                const sharp = require('sharp');
                const parts = [];
                if (isImage || isQuotedImage) {
                    const imgBuf = isQuotedImage
                        ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
                        : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                    const resized = await sharp(imgBuf).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
                    parts.push({ inline_data: { mime_type: 'image/jpeg', data: resized.toString('base64') } });
                }
                parts.push({ text: combinedPrompt || 'Jelaskan isi gambar ini secara ringkas dan jelas dalam bahasa Indonesia.' });

                const modelsList = ['gemini-3-flash-preview', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest'];
                const baseHost = Buffer.from('aHR0cHM6Ly9nZW5lcmF0aXZlbGFuZ3VhZ2UuZ29vZ2xlYXBpcy5jb20vdjFiZXRhL21vZGVscy8=', 'base64').toString();
                let jawaban = '';

                for (const mdl of modelsList) {
                    try {
                        const res = await fetch(baseHost + mdl + ':generateContent?key=' + GEMINI_API_KEY, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                system_instruction: { parts: [{ text: 'Kamu adalah J.A.R.V.I.S, asisten AI cerdas berbahasa Indonesia yang ringkas, rapi, sopan, dan langsung ke inti.' }] },
                                contents: [{ role: 'user', parts }]
                            })
                        });
                        const data = await res.json();
                        const txt = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
                        if (txt) { jawaban = txt; break; }
                    } catch (eMdl) {}
                }

                if (!jawaban && rawUserText) {
                    const topic = rawUserText.replace(/^(apa itu|siapa itu|jelaskan|pengertian)\s+/i, '').trim();
                    const wRes = await fetch('https://wikipedia.org' + encodeURIComponent(topic));
                    if (wRes.ok) {
                        const wj = await wRes.json();
                        if (wj.extract) jawaban = wj.extract;
                    }
                }

                if (!jawaban) throw new Error('AI tidak merespon');
                await sock.sendMessage(from, { text: '\u2726  *J . A . R . V . I . S*  \u2726\n\n' + jawaban }, { quoted: msg });
                await react(sock, from, msg.key, '\u2705');
            } catch (err) {
                await react(sock, from, msg.key, '\u274C');
                await sock.sendMessage(from, { text: '\u274C Layanan AI sedang padat. Coba ulangi beberapa detik lagi.' }, { quoted: msg });
            }
        }

        
        else if (command === 'cekwa') {
            let targetJid = '';
            const quotedParticipant = ctxInfo?.participant;
            if (quotedParticipant) {
                targetJid = quotedParticipant;
            } else if (ctxInfo?.mentionedJid && ctxInfo.mentionedJid[0]) {
                targetJid = ctxInfo.mentionedJid[0];
            } else if (textArg) {
                let num = textArg.replace(/[^0-9]/g, '');
                if (num.startsWith('0')) num = '62' + num.slice(1);
                if (num.length >= 8) targetJid = num + '@s.whatsapp.net';
            }

            if (!targetJid) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: *cekwa 081234567890* (atau balas pesan orang di grup pakai *cekwa*)' }, msg);
            }

            await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
            try {
                const cleanNum = targetJid.split('@')[0];
                const [waCheck] = await sock.onWhatsApp(cleanNum);
                if (!waCheck || !waCheck.exists) {
                    await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                    return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Nomor *+' + cleanNum + '* tidak terdaftar di WhatsApp.' }, msg);
                }

                const realJid = waCheck.jid;
                let bioText = '_Tidak ada / Privasi_';
                try {
                    const statusRes = await sock.fetchStatus(realJid);
                    if (statusRes && statusRes.status) bioText = statusRes.status;
                } catch (e) {}

                let ppUrl = null;
                try {
                    ppUrl = await sock.profilePictureUrl(realJid, 'image');
                } catch (e) {}

                const infoWa =
                    '\uD83D\uDD0D *INFO PROFIL WHATSAPP*\n\n' +
                    '\u251C *Status :* Terdaftar Aktif \u2705\n' +
                    '\u251C *Nomor  :* +' + cleanNum + '\n' +
                    '\u251C *Bio    :* ' + bioText + '\n' +
                    '\u2514 *Chat   :* https://wa.me/' + cleanNum;

                if (ppUrl) {
                    await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: { url: ppUrl }, caption: infoWa }, msg);
                } else {
                    await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: infoWa + '\n\n_(Foto profil dikunci privasi)_' }, msg);
                }
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
            } catch (err) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal mengecek profil WhatsApp tersebut.' }, msg);
            }
        }

        // OCR / BACA TEKS DARI GAMBAR
                else if (command === 'ocr' || command === 'baca') {
            const isImage = type === 'imageMessage';
            const isQuotedImage = Boolean(quotedMsg && quotedMsg.imageMessage);
            if (!isImage && !isQuotedImage) {
                await react(sock, from, msg.key, '\u274C');
                return await sock.sendMessage(from, { text: 'Kirim atau balas (reply) foto dengan perintah *ocr*' }, { quoted: msg });
            }

            await react(sock, from, msg.key, '\u23F3');
            try {
                const sharp = require('sharp');
                const rawBuf = isQuotedImage
                    ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
                    : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                const cleanImg = await sharp(rawBuf).resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();

                let hasilOcr = '';
                try {
                    const baseHost = Buffer.from('aHR0cHM6Ly9nZW5lcmF0aXZlbGFuZ3VhZ2UuZ29vZ2xlYXBpcy5jb20vdjFiZXRhL21vZGVscy8=', 'base64').toString();
                    const res = await fetch(baseHost + 'gemini-3-flash-preview:generateContent?key=' + GEMINI_API_KEY, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{
                                role: 'user',
                                parts: [
                                    { inline_data: { mime_type: 'image/jpeg', data: cleanImg.toString('base64') } },
                                    { text: 'Salin dan transkripsikan seluruh teks yang terlihat pada gambar ini secara persis dan rapi tanpa menambahkan komentar atau penjelasan apa pun. Jika tidak ada teks, tulis: TIDAK_ADA_TEKS.' }
                                ]
                            }]
                        })
                    });
                    const d = await res.json();
                    const txt = (d?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
                    if (txt && txt !== 'TIDAK_ADA_TEKS') hasilOcr = txt;
                } catch (eGem) {}

                if (!hasilOcr) {
                    const Tesseract = require('tesseract.js');
                    const { data: { text } } = await Tesseract.recognize(cleanImg, 'eng');
                    hasilOcr = (text || '').trim();
                }

                if (!hasilOcr) {
                    await react(sock, from, msg.key, '\u274C');
                    return await sock.sendMessage(from, { text: '\u274C Tidak ditemukan teks yang dapat dibaca pada gambar tersebut.' }, { quoted: msg });
                }

                const bt = String.fromCharCode(96).repeat(3);
                await sock.sendMessage(from, { text: '\u2726  *J . A . R . V . I . S*  \u2726\n_Optical Character Recognition_\n\n' + bt + '\n' + hasilOcr + '\n' + bt }, { quoted: msg });
                await react(sock, from, msg.key, '\u2705');
            } catch (err) {
                await react(sock, from, msg.key, '\u274C');
                await sock.sendMessage(from, { text: '\u274C Gagal memproses OCR gambar.' }, { quoted: msg });
            }
        }

        

        
        else if (command === 'hd' || command === 'remini') {
            const isImage = type === 'imageMessage';
            const isQuotedImage = quotedMsg && quotedMsg.imageMessage;
            if (!isImage && !isQuotedImage) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim atau balas (reply) foto dengan ketik *hd*' }, msg);
            }
            await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
            try {
                const sharp = require('sharp');
                const buffer = isQuotedImage
                    ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
                    : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                const meta = await sharp(buffer).metadata();
                const hdBuffer = await sharp(buffer)
                    .resize({ width: (meta.width || 800) * 2, kernel: 'lanczos3' })
                    .sharpen({ sigma: 1.5 })
                    .modulate({ saturation: 1.08 })
                    .png()
                    .toBuffer();
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: hdBuffer, caption: '\u2728 Foto berhasil di-HD-kan!' }, msg);
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
            } catch (err) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal HD: ' + String(err.message || err).slice(0, 100) }, msg);
            }
        }

        
                else if (command === 'nobg' || command === 'removebg') {
            const isImage = type === 'imageMessage';
            const isQuotedImage = quotedMsg && quotedMsg.imageMessage;
            if (!isImage && !isQuotedImage) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim atau balas (reply) foto dengan ketik *nobg*' }, msg);
            }
            await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
            try {
                const sharp = require('sharp');
                const buffer = isQuotedImage
                    ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
                    : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});

                const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
                const w = info.width, h = info.height;
                // Ambil warna rata-rata dari 4 sudut gambar sebagai warna background
                const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
                let bgR = 0, bgG = 0, bgB = 0;
                for (const idx of corners) { bgR += data[idx]; bgG += data[idx + 1]; bgB += data[idx + 2]; }
                bgR /= 4; bgG /= 4; bgB /= 4;

                const visited = new Uint8Array(w * h);
                const queue = [0, w - 1, (h - 1) * w, h * w - 1];
                const tol = 58;

                while (queue.length > 0) {
                    const pos = queue.pop();
                    if (visited[pos]) continue;
                    visited[pos] = 1;
                    const i = pos * 4;
                    const dist = Math.hypot(data[i] - bgR, data[i + 1] - bgG, data[i + 2] - bgB);
                    if (dist < tol) {
                        data[i + 3] = 0;
                        const x = pos % w, y = Math.floor(pos / w);
                        if (x > 0) queue.push(pos - 1);
                        if (x < w - 1) queue.push(pos + 1);
                        if (y > 0) queue.push(pos - w);
                        if (y < h - 1) queue.push(pos + w);
                    }
                }

                const outPng = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { document: outPng, mimetype: 'image/png', fileName: 'nobg_' + Date.now() + '.png', caption: '\u2705 Background berhasil dihapus! _(Dikirim sebagai PNG transparan)_' }, msg);
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
            } catch (err) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal menghapus background foto.' }, msg);
            }
        }

        

        
else if (command === 'pdf' || command === 'topdf') {
const isImage = type === 'imageMessage';
const isQuotedImage = quotedMsg && quotedMsg.imageMessage;
const queuedImgs = pdfQueue.get(from) || [];
if (!isImage && !isQuotedImage && queuedImgs.length === 0) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim/balas foto dengan ketik pdf, atau kirim banyak foto dulu lalu ketik pdf!' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const pdfOut = path.join(tempDir, 'Dokumen_' + Date.now() + '.pdf');
try {
let imagesToConvert = [];
if (isImage || isQuotedImage) {
const buf = isQuotedImage
? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
: await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
imagesToConvert.push(buf);
} else {
imagesToConvert = queuedImgs.slice();
pdfQueue.delete(from);
}
await new Promise((resolve, reject) => {
const doc = new PDFDocument({ autoFirstPage: false });
const stream = fs.createWriteStream(pdfOut);
doc.pipe(stream);
for (const imgBuf of imagesToConvert) {
const img = doc.openImage(imgBuf);
doc.addPage({ size: [img.width, img.height] });
doc.image(img, 0, 0);
}
doc.end();
stream.on('finish', resolve);
stream.on('error', reject);
});
const namaFile = textArg ? textArg.replace(/[^a-zA-Z0-9 -]/g, '') + '.pdf' : 'Dokumen' + imagesToConvert.length + '_Halaman.pdf';
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { document: fs.readFileSync(pdfOut), mimetype: 'application/pdf', fileName: namaFile, caption: '\u2705 Berhasil diubah menjadi PDF (' + imagesToConvert.length + ' halaman)!' }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal mengubah gambar ke PDF.' }, msg);
} finally {
if (fs.existsSync(pdfOut)) fs.unlinkSync(pdfOut);
}
}
else if (command === 's' || command === 'stiker') {
const isImage = type === 'imageMessage';
const isVideo = type === 'videoMessage';
const isQuotedImage = quotedMsg && quotedMsg.imageMessage;
const isQuotedVideo = quotedMsg && quotedMsg.videoMessage;
if (isImage || isVideo || isQuotedImage || isQuotedVideo) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
try {
const isVid = Boolean(isVideo || isQuotedVideo);
const buffer = (isQuotedImage || isQuotedVideo)
? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
: await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
await kirimStikerPro(sock, from, buffer, msg, isVid);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal memproses stiker.' }, msg);
}
} else {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim/balas foto atau video pakai s' }, msg);
}
}
        else if (command === 'brat') {
            const sharp = require('sharp');
            const _rawM = msg?.message?.ephemeralMessage?.message || msg?.message?.viewOnceMessage?.message || msg?.message || {};
            const _qM = _rawM?.extendedTextMessage?.contextInfo?.quotedMessage;
            const _qT = _qM?.conversation || _qM?.extendedTextMessage?.text || '';
            const inputBrat = (args.slice(1).join(' ').trim() || _qT || '').trim();
            if (!inputBrat) return await sock.sendMessage(from, { text: 'Contoh: *brat sengaja banget mancing hati iblis gue*' }, { quoted: msg });
            await react(sock, from, msg.key, '\u23F3');
            try {
                const words = inputBrat.toLowerCase().split(/\s+/);
                const maxLineLen = words.length <= 2 ? 10 : (words.length <= 6 ? 13 : 16);
                const lines = [];
                let cur = '';
                for (const w of words) {
                    if ((cur + ' ' + w).trim().length > maxLineLen) {
                        if (cur) lines.push(cur);
                        cur = w;
                    } else {
                        cur = (cur + ' ' + w).trim();
                    }
                }
                if (cur) lines.push(cur);

                const isSingleWord = lines.length === 1 && words.length === 1;
                const longest = Math.max(...lines.map(l => l.length), 4);
                let fontSize = isSingleWord
                    ? Math.floor(420 / (longest * 0.48))
                    : Math.floor(430 / (longest * 0.46));
                const maxByH = Math.floor(380 / (lines.length * 1.25));
                fontSize = Math.max(40, Math.min(fontSize, maxByH, 130));

                const lineHeight = fontSize * 1.18;
                const totalH = lines.length * lineHeight;
                const startY = (512 - totalH) / 2 + fontSize * 0.85;
                const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const xmlNs = Buffer.from('aHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmc=', 'base64').toString();

                const textElements = lines.map((line, idx) => {
                    const yPos = (startY + idx * lineHeight).toFixed(1);
                    const isLastLine = idx === lines.length - 1;
                    const hasMultipleWords = line.includes(' ');
                    if (isSingleWord) {
                        return '<text x="256" y="' + yPos + '" text-anchor="middle">' + esc(line) + '</text>';
                    }
                    if (!isLastLine && hasMultipleWords && line.length >= 6) {
                        return '<text x="38" y="' + yPos + '" textLength="436" lengthAdjust="spacing">' + esc(line) + '</text>';
                    }
                    return '<text x="38" y="' + yPos + '">' + esc(line) + '</text>';
                }).join('');

                const svg = '<svg width="512" height="512" xmlns="' + xmlNs + '">' +
                    '<rect width="512" height="512" fill="#ffffff"/>' +
                    '<g transform="translate(256, 256) scale(0.85, 1.32) translate(-256, -256)" ' +
                    'font-family="Arial Narrow, Arial, Helvetica, sans-serif" font-size="' + fontSize + '" font-weight="400" letter-spacing="-2" fill="#000000">' +
                    textElements +
                    '</g></svg>';

                const lowRes = await sharp(Buffer.from(svg))
                    .resize(235, 235, { kernel: 'lanczos3' })
                    .png()
                    .toBuffer();

                const bratPng = await sharp(lowRes)
                    .resize(512, 512, { kernel: 'lanczos3' })
                    .blur(1.9)
                    .png()
                    .toBuffer();

                const sticker = new Sticker(bratPng, { pack: 'brat', author: 'Hype Bot', type: StickerTypes.FULL, quality: 85 });
                await sock.sendMessage(from, { sticker: await sticker.toBuffer() }, { quoted: msg });
                await react(sock, from, msg.key, '\u2705');
            } catch (err) {
                console.error('[BRAT ERR]', err.message);
                await react(sock, from, msg.key, '\u274C');
            }
        }
        else if (command === 'qc') {
            const sharp = require('sharp');
            const _rawM = msg?.message?.ephemeralMessage?.message || msg?.message?.viewOnceMessage?.message || msg?.message?.viewOnceMessageV2?.message || msg?.message || {};
            const _ctx = _rawM?.extendedTextMessage?.contextInfo || {};
            const _qMsg = _ctx?.quotedMessage?.ephemeralMessage?.message || _ctx?.quotedMessage || null;
            const _qId = _ctx?.stanzaId || '';
            const qTxt = _qMsg?.conversation || _qMsg?.extendedTextMessage?.text || _qMsg?.imageMessage?.caption || _qMsg?.videoMessage?.caption || '';
            const rawInput = args.slice(1).join(' ').trim();
            const finalText = (rawInput || qTxt || '').trim();
            if (!finalText) return await sock.sendMessage(from, { text: 'Contoh: *qc padahal masih muda* atau balas (reply) pesan teks dengan *qc*' }, { quoted: msg });
            await react(sock, from, msg.key, '\u23F3');
            try {
                const myNum = sock.user?.id ? sock.user.id.split(':')[0].split('@')[0] : '';
                const myLid = sock.user?.lid ? sock.user.lid.split(':')[0].split('@')[0] : '';
                const myRealJid = myNum ? myNum + '@s.whatsapp.net' : '';

                const rawPart = _ctx?.participant || '';
                const partClean = rawPart.split(':')[0].split('@')[0];
                const isMe = Boolean(!rawPart || (myNum && partClean === myNum) || (myLid && partClean === myLid) || (msg.key.fromMe && rawPart === from));

                let targetJid = '';
                let senderName = '';

                if (_qMsg && !isMe && rawPart) {
                    targetJid = (rawPart.endsWith('@lid') && typeof lidMap !== 'undefined' && lidMap.has(rawPart)) ? lidMap.get(rawPart) : rawPart;
                    if (from.endsWith('@g.us')) {
                        try {
                            const meta = await sock.groupMetadata(from);
                            const found = meta.participants.find(p => p.id === rawPart || p.id === targetJid);
                            senderName = found?.notify || found?.name || '';
                        } catch (e) {}
                    }
                    if (!senderName) {
                        const storedSender = (_qId && typeof msgStore !== 'undefined') ? msgStore.get(_qId) : null;
                        senderName = storedSender?.pushName || ('+' + targetJid.split('@')[0]);
                    }
                } else {
                    targetJid = myRealJid || from;
                    senderName = (msg.pushName || sock.user?.name || 'User').trim();
                }
                senderName = senderName.replace(/[<>]/g, '').slice(0, 26) || 'User';

                const words = finalText.slice(0, 240).split(/\s+/);
                const lines = [];
                let cur = '';
                for (const w of words) {
                    if ((cur + ' ' + w).trim().length > 26) {
                        if (cur) lines.push(cur);
                        cur = w;
                    } else {
                        cur = (cur + ' ' + w).trim();
                    }
                }
                if (cur) lines.push(cur);

                const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const now = new Date();
                const jamStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');

                const lineH = 34;
                const maxChar = Math.max(senderName.length + 3, ...lines.map(l => l.length), 11);
                const bubbleW = Math.min(410, Math.max(220, maxChar * 15 + 85));
                const bubbleH = 58 + (lines.length * lineH) + 22;
                const canvasW = bubbleW + 96;
                const canvasH = Math.max(115, bubbleH + 16);
                const bx = 82, by = 8;

                const xmlNs = Buffer.from('aHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmc=', 'base64').toString();
                const textTspans = lines.map((l, idx) =>
                    '<tspan x="' + (bx + 20) + '" y="' + (by + 72 + idx * lineH) + '">' + esc(l) + '</tspan>'
                ).join('');

                const bubbleSvg = '<svg width="' + canvasW + '" height="' + canvasH + '" xmlns="' + xmlNs + '">' +
                    '<rect x="' + bx + '" y="' + by + '" width="' + bubbleW + '" height="' + bubbleH + '" rx="18" ry="18" fill="#202c33"/>' +
                    '<polygon points="' + (bx - 10) + ',' + (by + 14) + ' ' + bx + ',' + (by + 14) + ' ' + bx + ',' + (by + 30) + '" fill="#202c33"/>' +
                    '<text x="' + (bx + 20) + '" y="' + (by + 34) + '" font-family="Segoe UI, Arial, sans-serif" font-size="21" font-weight="600" fill="#53bdeb">' + esc(senderName) + '</text>' +
                    '<text font-family="Segoe UI, Arial, sans-serif" font-size="25" fill="#e9edef">' + textTspans + '</text>' +
                    '<text x="' + (bx + bubbleW - 18) + '" y="' + (by + bubbleH - 14) + '" font-family="Segoe UI, Arial, sans-serif" font-size="16" fill="#8696a0" text-anchor="end">' + jamStr + '</text>' +
                    '</svg>';

                let avatarPng = null;
                for (const jidTry of [targetJid, myRealJid, from].filter(Boolean)) {
                    try {
                        const ppUrl = await sock.profilePictureUrl(jidTry, 'image');
                        if (ppUrl) {
                            const rPp = await fetch(ppUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                            if (rPp.ok) {
                                const ppRaw = Buffer.from(await rPp.arrayBuffer());
                                const { data } = await sharp(ppRaw).resize(64, 64, { fit: 'cover' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
                                for (let y = 0; y < 64; y++) {
                                    for (let x = 0; x < 64; x++) {
                                        const dx = x - 31.5, dy = y - 31.5;
                                        if (dx * dx + dy * dy > 31.5 * 31.5) data[(y * 64 + x) * 4 + 3] = 0;
                                    }
                                }
                                avatarPng = await sharp(data, { raw: { width: 64, height: 64, channels: 4 } }).png().toBuffer();
                                break;
                            }
                        }
                    } catch (ePp) {}
                }

                if (!avatarPng) {
                    const initial = esc(senderName.replace(/[^a-zA-Z0-9]/g, '').charAt(0).toUpperCase() || 'U');
                    const fallbackSvg = '<svg width="64" height="64" xmlns="' + xmlNs + '">' +
                        '<circle cx="32" cy="32" r="32" fill="#2a3942"/>' +
                        '<text x="32" y="42" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="700" fill="#8696a0" text-anchor="middle">' + initial + '</text>' +
                        '</svg>';
                    avatarPng = await sharp(Buffer.from(fallbackSvg)).png().toBuffer();
                }

                const finalQcPng = await sharp({
                    create: { width: canvasW, height: canvasH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
                })
                    .composite([
                        { input: avatarPng, top: by + 2, left: 6 },
                        { input: Buffer.from(bubbleSvg), top: 0, left: 0 }
                    ])
                    .png()
                    .toBuffer();

                const sticker = new Sticker(finalQcPng, { pack: 'Quoted Chat', author: 'Hype Bot', type: StickerTypes.CONTAIN, quality: 95 });
                await sock.sendMessage(from, { sticker: await sticker.toBuffer() }, { quoted: msg });
                await react(sock, from, msg.key, '\u2705');
            } catch (err) {
                console.error('[QC ERR]', err.message);
                await react(sock, from, msg.key, '\u274C');
            }
        }
        else if (command === 'meme') {
            const isImage = type === 'imageMessage';
            const isQuotedImage = Boolean(quotedMsg && quotedMsg.imageMessage);
            const rawCaption = args.slice(1).join(' ').trim();
            if ((!isImage && !isQuotedImage) || !rawCaption) {
                await react(sock, from, msg.key, '\u274C');
                return await sock.sendMessage(from, { text: 'Kirim/balas (reply) foto dengan: *meme teks atas, teks bawah*' }, { quoted: msg });
            }
            await react(sock, from, msg.key, '\u23F3');
            try {
                const sharp = require('sharp');
                const imgBuf = isQuotedImage
                    ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
                    : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});

                let topTxt = '', botTxt = '';
                if (rawCaption.includes('|')) {
                    const p = rawCaption.split('|');
                    topTxt = p[0].trim().toUpperCase();
                    botTxt = p.slice(1).join(' ').trim().toUpperCase();
                } else if (rawCaption.includes(',')) {
                    const idx = rawCaption.indexOf(',');
                    topTxt = rawCaption.slice(0, idx).trim().toUpperCase();
                    botTxt = rawCaption.slice(idx + 1).trim().toUpperCase();
                } else {
                    botTxt = rawCaption.trim().toUpperCase();
                }

                const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const wrapLines = (txt, maxLen) => {
                    if (!txt) return [];
                    const words = txt.split(/\s+/);
                    const out = []; let cur = '';
                    for (const w of words) {
                        if ((cur + ' ' + w).trim().length > maxLen) { if (cur) out.push(cur); cur = w; }
                        else cur = (cur + ' ' + w).trim();
                    }
                    if (cur) out.push(cur);
                    return out.slice(0, 2);
                };

                const maxLen = Math.max(topTxt.length, botTxt.length);
                const fontSize = maxLen <= 12 ? 76 : (maxLen <= 24 ? 62 : 50);
                const lineGap = Math.round(fontSize * 1.12);
                const topLines = wrapLines(topTxt, 15);
                const botLines = wrapLines(botTxt, 15);

                const topSvg = topLines.map((ln, i) =>
                    '<text x="256" y="' + (fontSize + 14 + i * lineGap) + '" font-family="Impact, Arial Black, sans-serif" font-size="' + fontSize + '" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="9" paint-order="stroke" stroke-linejoin="round" text-anchor="middle">' + esc(ln) + '</text>'
                ).join('');
                const botStartY = 492 - ((botLines.length - 1) * lineGap);
                const botSvg = botLines.map((ln, i) =>
                    '<text x="256" y="' + (botStartY + i * lineGap) + '" font-family="Impact, Arial Black, sans-serif" font-size="' + fontSize + '" font-weight="900" fill="#ffffff" stroke="#000000" stroke-width="9" paint-order="stroke" stroke-linejoin="round" text-anchor="middle">' + esc(ln) + '</text>'
                ).join('');

                const svg = '<svg width="512" height="512">' + topSvg + botSvg + '</svg>';
                const base = await sharp(imgBuf).resize(512, 512, { fit: 'cover' }).png().toBuffer();
                const memePng = await sharp(base).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
                const st = new Sticker(memePng, { pack: 'Meme Sticker', author: 'J.A.R.V.I.S', type: StickerTypes.FULL, quality: 82 });
                await sock.sendMessage(from, { sticker: await st.toBuffer() }, { quoted: msg });
                await react(sock, from, msg.key, '\u2705');
            } catch (e) {
                await react(sock, from, msg.key, '\u274C');
                await sock.sendMessage(from, { text: '\u274C Gagal membuat stiker meme.' }, { quoted: msg });
            }
        }

        

        
        else if (command === 'spin' || command === 'putar') {
            const isImage = type === 'imageMessage';
            const isQuotedImage = quotedMsg && quotedMsg.imageMessage;
            const isQuotedSticker = quotedMsg && quotedMsg.stickerMessage;
            if (!isImage && !isQuotedImage && !isQuotedSticker) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim/balas foto atau stiker dengan ketik *spin*' }, msg);
            }
            await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
            const id = Date.now();
            const inFile = path.join(tempDir, id + (isQuotedSticker ? '_spin_in.webp' : '_spin_in.jpg'));
            const pngTmp = path.join(tempDir, id + '_spin.png');
            const webpOut = path.join(tempDir, id + '_spin.webp');
            try {
                const buf = (isQuotedImage || isQuotedSticker)
                    ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
                    : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                fs.writeFileSync(inFile, buf);
                await runCmd('ffmpeg -y -i "' + inFile + '" -vframes 1 -vf "scale=320:320:force_original_aspect_ratio=increase,crop=320:320" "' + pngTmp + '"');
                await runCmd('ffmpeg -y -loop 1 -i "' + pngTmp + '" -t 2 -vf "rotate=PI*t:c=black:ow=320:oh=320" -vcodec libwebp -lossless 0 -compression_level 4 -q:v 60 -loop 0 -preset default -an -r 15 "' + webpOut + '"');
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { sticker: fs.readFileSync(webpOut) }, msg);
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
            } catch (err) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal spin: ' + String(err).slice(0, 120) }, msg);
            } finally {
                [inFile, pngTmp, webpOut].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
            }
        }

        
else if (['mirror', 'balik', 'hitam', 'bw'].includes(command)) {
const isMirror = ['mirror', 'balik'].includes(command);
const isImage = type === 'imageMessage';
const isQuotedImage = quotedMsg && quotedMsg.imageMessage;
const isQuotedSticker = quotedMsg && quotedMsg.stickerMessage;
if (!isImage && !isQuotedImage && !isQuotedSticker) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim/balas foto atau stiker pakai ' + command + '' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const id = Date.now();
const inFile = path.join(tempDir, id + '_fx_in');
const outPng = path.join(tempDir, id + '_fx_out.png');
try {
const buf = (isQuotedImage || isQuotedSticker)
? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId)
: await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
fs.writeFileSync(inFile, buf);
const vf = isMirror ? 'hflip' : 'hue=s=0,eq=contrast=1.15';
await runCmd('ffmpeg -y -i "' + inFile + '" -vframes 1 -vf "' + vf + '" "' + outPng + '"');
if (isQuotedSticker) {
const sticker = new Sticker(fs.readFileSync(outPng), { pack: 'FX Sticker', author: 'Hype Bot', type: StickerTypes.CONTAIN, quality: 75 });
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { sticker: await sticker.toBuffer() }, msg);
} else {
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: fs.readFileSync(outPng), caption: '\u2705 Selesai!' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal memproses efek gambar.' }, msg);
} finally {
[inFile, outPng].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
}
}
else if (command === 'toimg' || command === 'tovid') {
const isQuotedSticker = quotedMsg && quotedMsg.stickerMessage;
if (!isQuotedSticker) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Balas (reply) stiker dengan ketik toimg' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const id = Date.now();
const webpIn = path.join(tempDir, id + '_in.webp');
const pngOut = path.join(tempDir, id + '_out.png');
const mp4Out = path.join(tempDir, id + '_out.mp4');
try {
const isAnimated = Boolean(quotedMsg.stickerMessage.isAnimated);
const buffer = await downloadQuotedSafe(quotedMsg, quotedKey, quotedId);
fs.writeFileSync(webpIn, buffer);
if (isAnimated) {
await runCmd('ffmpeg -y -i "' + webpIn + '" -movflags faststart -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" "' + mp4Out + '"');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { video: fs.readFileSync(mp4Out), caption: '\u2705 Stiker bergerak berhasil diubah jadi video!' }, msg);
} else {
await runCmd('ffmpeg -y -i "' + webpIn + '" "' + pngOut + '"');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: fs.readFileSync(pngOut), caption: '\u2705 Stiker berhasil diubah jadi foto!' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal mengubah stiker ke media.' }, msg);
} finally {
[webpIn, pngOut, mp4Out].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
}
}
        else if (command === 'rvo' || command === 'buka') {
            const stored = quotedId ? msgStore.get(quotedId) : null;
            if (stored && stored.mediaBuffer) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
                if (stored.mediaType === 'video') {
                    await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { video: stored.mediaBuffer, caption: '\u2705 Video sekali lihat berhasil dibuka!' }, msg);
                } else {
                    await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: stored.mediaBuffer, caption: '\u2705 Foto sekali lihat berhasil dibuka!' }, msg);
                }
                return await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
            }

            const innerVo =
                quotedMsg?.viewOnceMessageV2?.message ||
                quotedMsg?.viewOnceMessageV2Extension?.message ||
                quotedMsg?.viewOnceMessage?.message ||
                quotedMsg;

            const mediaNode = innerVo?.imageMessage || innerVo?.videoMessage;
            const isVoVid = Boolean(innerVo?.videoMessage);

            if (!mediaNode || (!innerVo?.imageMessage && !innerVo?.videoMessage)) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Balas (reply) foto atau video *sekali lihat (View Once)* baru dengan ketik *rvo*' }, msg);
            }

            await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
            try {
                let buffer;
                try {
                    buffer = await downloadMediaMessage({ key: quotedKey, message: innerVo }, 'buffer', {});
                } catch (e1) {
                    const stream = await downloadContentFromMessage(mediaNode, isVoVid ? 'video' : 'image');
                    const chunks = [];
                    for await (const chunk of stream) chunks.push(chunk);
                    buffer = Buffer.concat(chunks);
                }

                if (isVoVid) await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { video: buffer, caption: '\u2705 Video sekali lihat berhasil dibuka!' }, msg);
                else await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: buffer, caption: '\u2705 Foto sekali lihat berhasil dibuka!' }, msg);
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
            } catch (err) {
                await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
                await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal membuka pesan sekali lihat (pesan sudah kadaluarsa / dikirim sebelum bot aktif).' }, msg);
            }
        }

        
        else if (command === 'hidetag' || command === 'h') {
            if (!from.endsWith('@g.us')) return await sock.sendMessage(from, { text: 'Perintah *hidetag* hanya bisa dipakai di dalam grup.' }, { quoted: msg });
            const meta = await getGroupMetaCached(sock, from);
            const allMembers = meta.participants.map(p => p.id);
            const isiTag = args.slice(1).join(' ').trim() || quotedText.trim() || '\u2726 *Perhatian Seluruh Anggota Grup*';
            if (type === 'imageMessage' || quotedMsg?.imageMessage) {
                const imgBuf = quotedMsg?.imageMessage ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId) : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                await sock.sendMessage(from, { image: imgBuf, caption: isiTag, mentions: allMembers });
            } else if (type === 'videoMessage' || quotedMsg?.videoMessage) {
                const vidBuf = quotedMsg?.videoMessage ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId) : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                await sock.sendMessage(from, { video: vidBuf, caption: isiTag, mentions: allMembers });
            } else {
                await sock.sendMessage(from, { text: isiTag, mentions: allMembers });
            }
        }

        
else if (command === 'ingatkan' || command === 'remind') {
const waktuStr = args[1] || '';
const pesanRemind = args.slice(2).join(' ');
const match = waktuStr.match(/^(\d+)(d|s|m|j|h)$/i);
if (!match || !pesanRemind) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: ingatkan 15m matiin kompor (d=detik, m=menit, j=jam)' }, msg);
}
const angka = parseInt(match[1], 10);
const satuan = match[2].toLowerCase();
const ms = (satuan === 'd' || satuan === 's') ? angka * 1000 : (satuan === 'm' ? angka * 60000 : angka * 3600000);
const label = (satuan === 'd' || satuan === 's') ? angka + ' detik' : (satuan === 'm' ? angka + ' menit' : angka + ' jam');
if (ms <= 0 || ms > 86400000) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Durasi maksimal 24 jam.' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const senderJid = msg.key.participant || from;
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u23F0 Pengingat Disetel!\n\nSaya akan mengingatkan "' + pesanRemind + '" dalam ' + label + ' lagi.' }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
setTimeout(async () => {
try {
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u23F0 PENGINGAT WAKTU HABIS!\n\n@' + senderJid.split('@')[0] + ' saatnya: ' + pesanRemind + '', mentions: [senderJid] }, msg);
} catch (e) {}
}, ms);
}
else if (command === 'tr' || command === 'translate') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: tr good morning' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
try {
const base = Buffer.from('aHR0cHM6Ly90cmFuc2xhdGUuZ29vZ2xlYXBpcy5jb20vdHJhbnNsYXRlX2Evc2luZ2xl', 'base64').toString();
const res = await fetch(base + '?client=gtx&sl=auto&tl=id&dt=t&q=' + encodeURIComponent(textArg));
const data = await res.json();
const hasil = data[0].map(item => item[0]).join('');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83C\uDF10 Terjemahan (ID):\n\n' + hasil }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal menerjemahkan teks.' }, msg);
}
}
else if (command === 'tts') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: tts halo semua apa kabar' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const id = Date.now();
const mp3Tmp = path.join(tempDir, id + '_tts.mp3');
const oggOut = path.join(tempDir, id + '_tts.ogg');
try {
const ttsBase = Buffer.from('aHR0cHM6Ly90cmFuc2xhdGUuZ29vZ2xlLmNvbS90cmFuc2xhdGVfdHRz', 'base64').toString();
const res = await fetch(ttsBase + '?ie=UTF-8&client=tw-ob&tl=id&q=' + encodeURIComponent(textArg.slice(0, 200)), {
headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
});
if (!res.ok) throw new Error('TTS gagal');
fs.writeFileSync(mp3Tmp, Buffer.from(await res.arrayBuffer()));
await runCmd('ffmpeg -y -i "' + mp3Tmp + '" -c:a libopus -ac 1 -b:a 48k "' + oggOut + '"');
await sock.sendMessage(
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { audio: fs.readFileSync(oggOut), mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal membuat suara VN.' }, msg);
} finally {
[mp3Tmp, oggOut].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
}
}
else if (command === 'qr') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: qr https://google.com' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
try {
const qrBuffer = await QRCode.toBuffer(textArg, { width: 512, margin: 2 });
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { image: qrBuffer, caption: '\u2705 QR Code untuk:\n' + textArg }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal membuat QR Code.' }, msg);
}
}
else if (command === 'lirik' || command === 'lyrics') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: lirik komang raim laode' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
try {
const apiBase = Buffer.from('aHR0cHM6Ly9scmNsaWIubmV0L2FwaS9zZWFyY2g=', 'base64').toString();
const res = await fetch(apiBase + '?q=' + encodeURIComponent(textArg));
const list = await res.json();
if (!Array.isArray(list) || list.length === 0 || !list[0].plainLyrics) throw new Error('Not found');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83C\uDFB5 ' + list[0].trackName + ' - ' + list[0].artistName + '\n\n' + list[0].plainLyrics }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Lirik lagu tidak ditemukan.' }, msg);
}
}
else if (command === 'cuaca') {
            const kota = textArg || 'Tangerang Selatan';
            await react(sock, altJid, msg.key, '\u23F3');
            try {
                const geoBase = Buffer.from('aHR0cHM6Ly9nZW9jb2RpbmctYXBpLm9wZW4tbWV0ZW8uY29tL3YxL3NlYXJjaD9uYW1lPQ==', 'base64').toString();
                const geoRes = await fetch(geoBase + encodeURIComponent(kota) + '&count=1&language=id');
                const geo = await geoRes.json();
                if (!geo.results || !geo.results.length) throw new Error('Kota tidak ditemukan');
                const { latitude, longitude, name, country } = geo.results[0];
                const wBase = Buffer.from('aHR0cHM6Ly9hcGkub3Blbi1tZXRlby5jb20vdjEvZm9yZWNhc3Q/bGF0aXR1ZGU9', 'base64').toString();
                const wRes = await fetch(wBase + latitude + '&longitude=' + longitude + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code');
                const w = await wRes.json();
                const cur = w.current;
                const kodeCuaca = { 0: 'Cerah', 1: 'Cerah Berawan', 2: 'Berawan', 3: 'Mendung', 45: 'Berkabut', 61: 'Hujan Ringan', 63: 'Hujan Sedang', 65: 'Hujan Lebat', 80: 'Hujan Lokal', 95: 'Hujan Petir' };
                const kondisi = kodeCuaca[cur.weather_code] || 'Berawan';
                await kirimAman(sock, from, altJid, { text: '\u26C5 *INFO CUACA: ' + name.toUpperCase() + '* (' + (country || 'ID') + ')\n\nSuhu: *' + cur.temperature_2m + '\u00B0C* | Kondisi: *' + kondisi + '*\nKelembaban: ' + cur.relative_humidity_2m + '% | Angin: ' + cur.wind_speed_10m + ' km/j' }, msg);
                await react(sock, altJid, msg.key, '\u2705');
            } catch (err) {
                await react(sock, altJid, msg.key, '\u274C');
                await kirimAman(sock, from, altJid, { text: '\u274C Kota "' + kota + '" tidak ditemukan.' }, msg);
            }
        }
        else if (command === 'sholat' || command === 'jadwalsholat') {
const kota = textArg || 'Tangerang Selatan';
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
try {
const baseSholat = Buffer.from('aHR0cHM6Ly9hcGkuYWxhZGhhbi5jb20vdjEvdGltaW5nc0J5Q2l0eQ==', 'base64').toString();
const res = await fetch(baseSholat + '?city=' + encodeURIComponent(kota) + '&country=Indonesia&method=20');
const json = await res.json();
if (json.code !== 200) throw new Error('Invalid');
const t = json.data.timings;
const teksSholat =
'\uD83D\uDD4C JADWAL SHOLAT (' + kota.toUpperCase() + ')\n_' + json.data.date.readable + '_\n\n' +
'\u251C Subuh   : ' + t.Fajr + ' WIB\n' +
'\u251C Dzuhur  : ' + t.Dhuhr + ' WIB\n' +
'\u251C Ashar   : ' + t.Asr + ' WIB\n' +
'\u251C Maghrib : ' + t.Maghrib + ' WIB\n' +
'\u2514 Isya    : ' + t.Isha + ' WIB';
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: teksSholat }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal mengambil jadwal sholat untuk kota tersebut.' }, msg);
}
}
else if (command === 'hitung' || command === 'calc') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: hitung (25000 * 4) / 2' }, msg);
}
try {
const expr = textArg.replace(/x/gi, '').replace(/:/g, '/');
if (!/^[0-9+-/().\s]+$/.test(expr)) throw new Error('Invalid');
const hasil = Function('"use strict"; return (' + expr + ')')();
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83E\uDDEE Hasil: ' + hasil.toLocaleString('id-ID') }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (e) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Rumus tidak valid.' }, msg);
}
}
else if (command === 'tebakkata' || command === 'tk') {
const soalList = [
{ q: 'Benda apa yang kalau dipotong malah semakin tinggi?', a: 'celana' },
{ q: 'Hewan apa yang huruf depannya K dan suka bikin macet?', a: 'kucing nyebrang' },
{ q: 'Pintu apa yang didorong 10 orang pun tidak akan pernah terbuka?', a: 'pintu geser' },
{ q: 'Sayur apa yang paling dingin?', a: 'kembang cold' },
{ q: 'Apa bahasa Jepangnya tidak ada uang?', a: 'sakurata' },
{ q: 'Buah apa yang selalu bikin ketawa?', a: 'buahaha' },
{ q: 'Lele apa yang bisa terbang?', a: 'kelelawar' },
{ q: 'Rambut putih namanya uban, rambut merah namanya pirang, kalau rambut hijau namanya apa?', a: 'rambutan belum matang' },
{ q: 'Kopi apa yang bisa menggigit?', a: 'kopiting' },
{ q: 'Gajah apa yang belalainya pendek?', a: 'gajah pesek' },
{ q: 'Sate apa yang berasal dari Jepang?', a: 'sateria baja hitam' },
{ q: 'Bebek apa yang jalannya muter ke kiri terus?', a: 'bebek dikunci stang' },
{ q: 'Kuda apa yang paling capek?', a: 'kudaki gunung sambil jongkok' },
{ q: 'Ayam apa yang paling besar?', a: 'ayam semesta' },
{ q: 'Ikan apa yang matanya banyak sekali?', a: 'ikan teri sekilo' },
{ q: 'Bola apa yang mirip kucing?', a: 'bolaemon' },
{ q: 'Bisnis apa yang paling terkenal di seluruh dunia?', a: 'bismillah' },
{ q: 'Kenapa anak kodok suka lompat-lompat?', a: 'namanya juga anak-anak' },
{ q: 'Tiang apa yang enak?', a: 'tiang-tiang minum es' },
{ q: 'Sabun apa yang paling genit?', a: 'sabun colek' }
];
const pick = soalList[Math.floor(Math.random() * soalList.length)];
gameMap.set(from, { jawaban: pick.a });
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83C\uDFAE TEBAK KATA\n\n' + pick.q + '\n\n_(Ketik langsung jawabannya di chat, atau ketik nyerah untuk menyerah)_' }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
}
else if (command === 'suit') {
const pilihan = ['batu', 'gunting', 'kertas'];
const userPick = textArg.toLowerCase();
if (!pilihan.includes(userPick)) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Pilih salah satu: suit batu, suit gunting, atau suit kertas' }, msg);
}
const botPick = pilihan[Math.floor(Math.random() * 3)];
let hasil = 'SERI! \uD83E\uDD1D';
if ((userPick === 'batu' && botPick === 'gunting') || (userPick === 'gunting' && botPick === 'kertas') || (userPick === 'kertas' && botPick === 'batu')) hasil = 'KAMU MENANG! \uD83C\uDF89';
else if (userPick !== botPick) hasil = 'BOT MENANG! \uD83D\uDE0E';
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u270A\u270C\uFE0F\u270B SUIT\nKamu: ' + userPick.toUpperCase() + '\nBot: ' + botPick.toUpperCase() + '\n\nHasil: ' + hasil + '' }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
}
else if (command === 'kerang') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: kerang apakah hari ini hoki?' }, msg);
}
const jawabanKerang = ['Ya, pasti!', 'Tidak mungkin.', 'Bisa jadi...', 'Coba tanya lagi nanti.', 'Sangat diragukan.', '100% Yakin!', 'Kayaknya sih iya.', 'Mending jangan deh.'];
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83D\uDC1A Kerang Ajaib berkata:\n"' + jawabanKerang[Math.floor(Math.random() * jawabanKerang.length)] + '"' }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
}
else if (command === 'pilih') {
const opsi = textArg.split('|').map(s => s.trim()).filter(Boolean);
if (opsi.length < 2) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh: pilih bakso | mie ayam | nasi padang' }, msg);
}
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\uD83C\uDFB2 Bot memilihkan:\n\n\uD83D\uDC49 ' + opsi[Math.floor(Math.random() * opsi.length)] + '' }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
}
else if (command === 'roulette' || command === 'spinwheel' || command === 'kelompok' || command === 'tim') {
if (!textArg) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Contoh:\n- roulette Nabil, Sufi, Iki, Akbar\n- roulette 3 Nabil, Sufi, Iki, Akbar, Budi, Siti\n- roulette grup' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
try {
let jmlKelompok = 2;
let sisaTeks = textArg;
const cekAngka = textArg.match(/^(\d+)\s+(.+)$/);
if (cekAngka) {
jmlKelompok = Math.max(2, parseInt(cekAngka[1], 10));
sisaTeks = cekAngka[2].trim();
}
let namaList = [];
let mentionsList = [];
if (sisaTeks.toLowerCase() === 'grup' || sisaTeks.toLowerCase() === 'group') {
if (!from.endsWith('@g.us')) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Perintah roulette grup hanya bisa dipakai di dalam grup!' }, msg);
}
const meta = await sock.groupMetadata(from);
namaList = meta.participants.map(p => '@' + p.id.split('@')[0]);
mentionsList = meta.participants.map(p => p.id);
} else {
namaList = sisaTeks.split(/[,|\n]+/).map(s => s.trim()).filter(Boolean);
}
if (namaList.length < 2) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Minimal masukkan 2 nama yang dipisahkan koma.' }, msg);
}
if (jmlKelompok > namaList.length) jmlKelompok = namaList.length;
for (let i = namaList.length - 1; i > 0; i--) {
const j = Math.floor(Math.random() * (i + 1));
const tmp = namaList[i];
namaList[i] = namaList[j];
namaList[j] = tmp;
}
const hasilKelompok = Array.from({ length: jmlKelompok }, () => []);
namaList.forEach((nama, idx) => hasilKelompok[idx % jmlKelompok].push(nama));
const teksHasil = hasilKelompok.map((anggota, i) => 'kelompok ' + (i + 1) + '\n' + anggota.join('\n')).join('\n\n');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: teksHasil, mentions: mentionsList }, msg);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal membagi kelompok acak.' }, msg);
}
}
else if (['dl', 'download', 'slink'].includes(command)) {
if (!textArg || !textArg.includes('http')) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim/balas link pakai ' + command + '' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const fileId = Date.now();
const outTemplate = path.join(tempDir, fileId + '.%(ext)s');
try {
const match = textArg.match(/https?:\/\/[^\s]+/);
const cleanUrl = match ? match[0] : textArg.trim();
await runCmd('yt-dlp --no-check-certificates --no-playlist --merge-output-format mp4 -o "' + outTemplate + '" "' + cleanUrl + '"');
const files = fs.readdirSync(tempDir).filter(f => f.startsWith(String(fileId)));
if (files.length === 0) throw new Error('File tidak ditemukan');
const downloadedFile = path.join(tempDir, files[0]);
const ext = path.extname(downloadedFile).toLowerCase();
const isVid = !['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
const buffer = fs.readFileSync(downloadedFile);
fs.unlinkSync(downloadedFile);
if (command === 'dl' || command === 'download') {
await sock.sendMessage(
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, isVid ? { video: buffer, caption: '\u2705 Berhasil diunduh!' } : { image: buffer, caption: '\u2705 Berhasil diunduh!' }, { quoted: msg });
} else {
await kirimStikerPro(sock, from, buffer, msg, isVid);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
} catch (err) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal: ' + String(err).slice(0, 150) }, msg);
}
}
else if (command === 'play') {
            if (!textArg) return await kirimAman(sock, from, (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || ''), { text: 'Masukkan judul lagu! Contoh: *play the end of the world*' }, msg);
            await react(sock, (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || ''), msg.key, '\u23F3');
            const outFile = path.join(tempDir, Date.now() + '_play.mp3');
            const q = textArg.includes('http') ? textArg.trim() : 'ytsearch1:' + textArg.trim();
            exec('yt-dlp --no-check-certificates -x --audio-format mp3 --no-playlist -o "' + outFile + '" "' + q + '"', async (error) => {
                const alt = (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '');
                if (error || !fs.existsSync(outFile)) {
                    await react(sock, alt, msg.key, '\u274C');
                    return await kirimAman(sock, from, alt, { text: '\u274C Gagal mencari atau mengunduh lagu.' }, msg);
                }
                await kirimAman(sock, from, alt, { audio: fs.readFileSync(outFile), mimetype: 'audio/mpeg' }, msg);
                await react(sock, alt, msg.key, '\u2705');
                if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
            });
        }
        else if (command === 'hitam' || command === 'bw' || command === 'sketsa' || command === 'sketch' || command === 'kompres') {
            const isImg = type === 'imageMessage', isQImg = quotedMsg?.imageMessage;
            if (!isImg && !isQImg) return await kirimAman(sock, from, altJid, { text: 'Kirim/balas foto pakai *' + command + '*' }, msg);
            await react(sock, altJid, msg.key, '\u23F3');
            const id = Date.now(), inF = path.join(tempDir, id + '_in.jpg'), outF = path.join(tempDir, id + '_out.jpg');
            try {
                const buf = isQImg ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId) : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                fs.writeFileSync(inF, buf);
                const vf = (command === 'hitam' || command === 'bw') ? 'hue=s=0' : (command === 'kompres' ? 'scale=iw*0.6:ih*0.6' : 'edgedetect=low=0.1:high=0.4,negate');
                await runCmd('ffmpeg -y -i "' + inF + '" -vf "' + vf + '" "' + outF + '"');
                await kirimAman(sock, from, altJid, { image: fs.readFileSync(outF) }, msg);
                await react(sock, altJid, msg.key, '\u2705');
            } catch (e) { await react(sock, altJid, msg.key, '\u274C'); }
            finally { [inF, outF].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); }); }
        }
        else if (command === 'audiovid') {
            const buf = (quotedMsg?.audioMessage || quotedMsg?.videoMessage) ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId) : null;
            if (!buf) return await kirimAman(sock, from, altJid, { text: 'Balas audio/VN dengan *audiovid*' }, msg);
            const id = Date.now(), inF = path.join(tempDir, id + '_av_in'), outF = path.join(tempDir, id + '_av_out.mp4');
            fs.writeFileSync(inF, buf);
            try {
                await runCmd('ffmpeg -y -f lavfi -i color=c=black:s=640x360:r=5 -i "' + inF + '" -c:v libx264 -tune stillimage -c:a aac -shortest "' + outF + '"');
                await kirimAman(sock, from, altJid, { video: fs.readFileSync(outF) }, msg);
            } finally { [inF, outF].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); }); }
        }
        else if (command === 'cekumur') {
            if (!textArg) return await kirimAman(sock, from, altJid, { text: 'Contoh: *cekumur 2000*' }, msg);
            const thn = parseInt(textArg);
            await kirimAman(sock, from, altJid, { text: thn ? 'Umur sekitar ' + (new Date().getFullYear() - thn) + ' tahun.' : 'Masukkan tahun lahir!' }, msg);
        }
        else if (command === 'wa' || command === 'wame') {
            const num = (textArg || '').replace(/[^0-9]/g, '');
            if (!num) return await kirimAman(sock, from, altJid, { text: 'Contoh: *wa 628123456789*' }, msg);
            await kirimAman(sock, from, altJid, { text: 'https://wa.me' + num }, msg);
        }
        else if (command === 'ss' || command === 'screenshot') {
            if (!textArg) return await kirimAman(sock, from, altJid, { text: 'Masukkan URL!' }, msg);
            const u = textArg.startsWith('http') ? textArg : 'https://' + textArg;
            const ssBase = Buffer.from('aHR0cHM6Ly9pbWFnZS50aHVtLmlvL2dldC93aWR0aC8xMjgwL2Nyb3AvODAwLw==', 'base64').toString();
            await kirimAman(sock, from, altJid, { image: { url: ssBase + u }, caption: u }, msg);
        }
        else if (command === 'short') {
            if (!textArg) return await kirimAman(sock, from, altJid, { text: 'Masukkan URL!' }, msg);
            const sBase = Buffer.from('aHR0cHM6Ly90aW55dXJsLmNvbS9hcGktY3JlYXRlLnBocD91cmw9', 'base64').toString();
            const r = await fetch(sBase + encodeURIComponent(textArg));
            await kirimAman(sock, from, altJid, { text: await r.text() }, msg);
        }
        else if (command === 'ceklink') {
            if (!textArg) return await kirimAman(sock, from, altJid, { text: 'Masukkan URL!' }, msg);
            const r = await fetch(textArg, { method: 'HEAD', redirect: 'follow' });
            await kirimAman(sock, from, altJid, { text: 'Tujuan: ' + r.url }, msg);
        }
        else if (command === 'patungan') {
            const [tot, org] = (textArg || '').split(' ').map(Number);
            if (!tot || !org) return await kirimAman(sock, from, altJid, { text: 'Contoh: *patungan 100000 4*' }, msg);
            await kirimAman(sock, from, altJid, { text: 'Patungan: Rp ' + Math.ceil(tot / org).toLocaleString('id-ID') + ' / orang' }, msg);
        }
        else if (command === 'kurs') {
            try {
                const u = Buffer.from('aHR0cHM6Ly9vcGVuLmVyLWFwaS5jb20vdjYvbGF0ZXN0L1VTRA==', 'base64').toString();
                const r = await fetch(u); const d = await r.json();
                await kirimAman(sock, from, altJid, { text: 'Kurs 1 USD = Rp ' + Math.round(d.rates.IDR).toLocaleString('id-ID') }, msg);
            } catch (e) { await kirimAman(sock, from, altJid, { text: 'Gagal cek kurs.' }, msg); }
        }
        else if (command === 'umur') {
            const thn = parseInt(textArg);
            if (!thn) return await kirimAman(sock, from, altJid, { text: 'Contoh: *umur 2000*' }, msg);
            await kirimAman(sock, from, altJid, { text: 'Usia kamu sekitar ' + (new Date().getFullYear() - thn) + ' tahun.' }, msg);
        }
        else if (command === 'font' || command === 'gaya') {
            if (!textArg) return await kirimAman(sock, from, altJid, { text: 'Masukkan teks!' }, msg);
            await kirimAman(sock, from, altJid, { text: textArg.split('').join(' ') }, msg);
        }
        else if (command === 'vote') {
            await kirimAman(sock, from, altJid, { text: 'Voting dimulai: ' + (textArg || 'Setuju / Tidak?') }, msg);
        }
        else if (command === 'welcome') {
            if (!isMasterOwner(sock, msg, from)) return;
            setGrpCfg(from, 'welcome', textArg.toLowerCase() === 'on');
            await kirimAman(sock, from, altJid, { text: 'Welcome group: ' + (textArg || 'off') }, msg);
        }
        else if (command === 'antilink') {
            if (!isMasterOwner(sock, msg, from)) return;
            setGrpCfg(from, 'antilink', textArg.toLowerCase() === 'on');
            await kirimAman(sock, from, altJid, { text: 'Antilink group: ' + (textArg || 'off') }, msg);
        }
        else if (command === 'mt') {
            if (!isMasterOwner(sock, msg, from)) return;
            maintenanceMode = textArg.toLowerCase().startsWith('on');
            await kirimAman(sock, from, altJid, { text: 'Maintenance Mode: ' + (maintenanceMode ? 'AKTIF' : 'NONAKTIF') }, msg);
        }
        else if (command === 'ping') {
            const t0 = Date.now();
            await react(sock, altJid, msg.key, '\u23F3');
            const waPing = Date.now() - t0;
            const t1 = Date.now();
            try { await fetch('https://google.com', { method: 'HEAD' }); } catch (e) {}
            const netPing = Date.now() - t1;
            const bt = String.fromCharCode(96).repeat(3);
            const pingTxt = '\u2726  *J . A . R . V . I . S  LATENCY*  \u2726\n\n' +
                bt + 'Status   : ONLINE\n' +
                'WA Ping  : ' + waPing + ' ms\n' +
                'Net Ping : ' + netPing + ' ms' + bt;
            await kirimAman(sock, from, altJid, { text: pingTxt }, msg);
            await react(sock, altJid, msg.key, '\u2705');
        }
        else if (command === 'os' || command === 'cekbot' || command === 'diag') {
            await react(sock, altJid, msg.key, '\u23F3');
            const host = os.hostname() + ' (' + os.platform() + ')';
            const cpus = os.cpus();
            const cpuModel = cpus && cpus[0] ? cpus[0].model.trim() : 'Unknown CPU';
            const coreCount = cpus ? cpus.length : 0;
            const totalMem = (os.totalmem() / 1073741824).toFixed(2);
            const usedMem = ((os.totalmem() - os.freemem()) / 1073741824).toFixed(2);
            const memPct = Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100);
            const botMem = (process.memoryUsage().rss / 1048576).toFixed(1);
            const fmtUp = (sec) => {
                const d = Math.floor(sec / 86400);
                const h = Math.floor((sec % 86400) / 3600);
                const m = Math.floor((sec % 3600) / 60);
                return (d > 0 ? d + 'h ' : '') + h + 'j ' + m + 'm';
            };
            const bt = String.fromCharCode(96).repeat(3);
            const diagTxt = '\u2726  *SYSTEM DIAGNOSTICS*  \u2726\n\n' +
                bt + 'Host    : ' + host + '\n' +
                'CPU     : ' + cpuModel + ' (' + coreCount + ' Core)\n' +
                'Runtime : Node ' + process.version + '\n\n' +
                'Memory  : ' + usedMem + ' / ' + totalMem + ' GB (' + memPct + '%)\n' +
                'Bot Mem : ' + botMem + ' MB\n\n' +
                'Bot Up  : ' + fmtUp(process.uptime()) + '\n' +
                'Sys Up  : ' + fmtUp(os.uptime()) + bt;
            await kirimAman(sock, from, altJid, { text: diagTxt }, msg);
            await react(sock, altJid, msg.key, '\u2705');
        }
        else if (command === 'rangkum' || command === 'ringkas') {
            const inp = (textArg || quotedText || '').trim();
            if (!inp) return await kirimAman(sock, from, altJid, { text: 'Masukkan teks atau balas pesan panjang dengan *rangkum*' }, msg);
            await react(sock, altJid, msg.key, '\u23F3');
            try {
                const baseHost = Buffer.from('aHR0cHM6Ly9nZW5lcmF0aXZlbGFuZ3VhZ2UuZ29vZ2xlYXBpcy5jb20vdjFiZXRhL21vZGVscy9nZW1pbmktMy4xLWZsYXNoLWxpdGUtcHJldmlldzpnZW5lcmF0ZUNvbnRlbnQ/a2V5PQ==', 'base64').toString();
                const r = await fetch(baseHost + GEMINI_API_KEY, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ contents: [{ parts: [{ text: 'Rangkum teks berikut secara singkat, padat, dan jelas dalam poin-poin bahasa Indonesia:\n\n' + inp }] }] })
                });
                const d = await r.json();
                const hasil = d?.candidates?.[0]?.content?.parts?.[0]?.text;
                if (!hasil) throw new Error('Gagal');
                await kirimAman(sock, from, altJid, { text: '\u2726 *RANGKUMAN J.A.R.V.I.S*\n\n' + hasil.trim() }, msg);
                await react(sock, altJid, msg.key, '\u2705');
            } catch (e) { await react(sock, altJid, msg.key, '\u274C'); }
        }
        else if (command === 'tomp3' || command === 'tovn') {
            const isVid = type === 'videoMessage' || Boolean(quotedMsg?.videoMessage);
            const isAud = type === 'audioMessage' || Boolean(quotedMsg?.audioMessage);
            if (!isVid && !isAud) return await kirimAman(sock, from, altJid, { text: 'Kirim atau balas video/audio dengan *' + command + '*' }, msg);
            await react(sock, altJid, msg.key, '\u23F3');
            const id = Date.now(), inF = path.join(tempDir, id + '_conv_in'), outF = path.join(tempDir, id + '_conv_out.mp3');
            try {
                const buf = (quotedMsg?.videoMessage || quotedMsg?.audioMessage) ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId) : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                fs.writeFileSync(inF, buf);
                await runCmd('ffmpeg -y -i "' + inF + '" -vn -ar 44100 -ac 2 -b:a 128k "' + outF + '"');
                await kirimAman(sock, from, altJid, { audio: fs.readFileSync(outF), mimetype: 'audio/mpeg', ptt: (command === 'tovn') }, msg);
                await react(sock, altJid, msg.key, '\u2705');
            } catch (e) { await react(sock, altJid, msg.key, '\u274C'); }
            finally { [inF, outF].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); }); }
        }
        else if (['bass', 'chipmunk', 'slow', 'robot'].includes(command)) {
            const isAud = type === 'audioMessage' || Boolean(quotedMsg?.audioMessage);
            if (!isAud) return await kirimAman(sock, from, altJid, { text: 'Balas (reply) audio atau VN dengan *' + command + '*' }, msg);
            await react(sock, altJid, msg.key, '\u23F3');
            const id = Date.now(), inF = path.join(tempDir, id + '_fxa_in'), outF = path.join(tempDir, id + '_fxa_out.mp3');
            try {
                const buf = quotedMsg?.audioMessage ? await downloadQuotedSafe(quotedMsg, quotedKey, quotedId) : await downloadMediaMessage({ key: msg.key, message: actualMsg }, 'buffer', {});
                fs.writeFileSync(inF, buf);
                const afMap = {
                    bass: 'bass=g=15:f=110:w=0.6',
                    chipmunk: 'asetrate=44100*1.45,aresample=44100',
                    slow: 'asetrate=44100*0.8,aresample=44100',
                    robot: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75"
                };
                await runCmd('ffmpeg -y -i "' + inF + '" -af "' + afMap[command] + '" -b:a 128k "' + outF + '"');
                await kirimAman(sock, from, altJid, { audio: fs.readFileSync(outF), mimetype: 'audio/mpeg', ptt: true }, msg);
                await react(sock, altJid, msg.key, '\u2705');
            } catch (e) { await react(sock, altJid, msg.key, '\u274C'); }
            finally { [inF, outF].forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); }); }
        }
        else if (command === 'pass') {
            const len = Math.min(Math.max(parseInt(textArg) || 12, 6), 32);
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*';
            let pw = '';
            for (let i = 0; i < len; i++) pw += chars[Math.floor(Math.random() * chars.length)];
            await kirimAman(sock, from, altJid, { text: '\uD83D\uDD10 *Password Acak (' + len + ' karakter):*\n' + String.fromCharCode(96) + pw + String.fromCharCode(96) }, msg);
        }
        else if (command === 'gempa') {
            await react(sock, altJid, msg.key, '\u23F3');
            try {
                const feedUrl = Buffer.from('aHR0cHM6Ly9lYXJ0aHF1YWtlLnVzZ3MuZ292L2VhcnRocXVha2VzL2ZlZWQvdjEuMC9zdW1tYXJ5L2FsbF9kYXkuZ2VvanNvbg==', 'base64').toString();
                const r = await fetch(feedUrl);
                const j = await r.json();
                const indo = (j.features || []).find(f => {
                    const [lon, lat] = f.geometry?.coordinates || [0, 0];
                    return lat >= -11 && lat <= 6 && lon >= 95 && lon <= 141;
                }) || j.features[0];
                const wkt = new Date(indo.properties.time).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
                const depth = indo.geometry?.coordinates?.[2] ? Math.round(indo.geometry.coordinates[2]) + ' km' : '-';
                await kirimAman(sock, from, altJid, { text: '\uD83C\uDF0B *INFO GEMPA TERKINI*\n\nWaktu: ' + wkt + ' WIB\nMagnitudo: *' + indo.properties.mag + ' SR* | Kedalaman: ' + depth + '\nLokasi: ' + indo.properties.place }, msg);
                await react(sock, altJid, msg.key, '\u2705');
            } catch (e) {
                await react(sock, altJid, msg.key, '\u274C');
                await kirimAman(sock, from, altJid, { text: '\u274C Gagal mengambil data gempa terkini.' }, msg);
            }
        }
        else if (command === 'mp3') {
if (!textArg || !textArg.includes('http')) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: 'Kirim/balas link pakai mp3' }, msg);
}
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u23F3');
const fileId = Date.now();
const outFile = path.join(tempDir, fileId + '.mp3');
const match = textArg.match(/https?:\/\/[^\s]+/);
const cleanUrl = match ? match[0] : textArg.trim();
exec('yt-dlp --no-check-certificates -x --audio-format mp3 --no-playlist -o "' + outFile + '" "' + cleanUrl + '"', async (error) => {
if (error || !fs.existsSync(outFile)) {
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u274C');
return await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { text: '\u274C Gagal mengunduh audio.' }, msg);
}
await kirimAman(sock, from, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, { audio: fs.readFileSync(outFile), mimetype: 'audio/mp4' }, msg);
fs.unlinkSync(outFile);
await react(sock, 
    (msg?.key?.remoteJidAlt || msg?.key?.participantAlt || '')
, msg.key, '\u2705');
});
}
});
}
setInterval(() => {
pdfQueue.clear();
try {
const now = Date.now();
for (const file of fs.readdirSync(tempDir)) {
const fullPath = path.join(tempDir, file);
if (now - fs.statSync(fullPath).mtimeMs > 600000) fs.unlinkSync(fullPath);
}
} catch (e) {}
if (global.gc) global.gc();
}, 10 * 60 * 1000);

process.on('uncaughtException', (err) => { if (!String(err.message).includes('ENOENT')) console.error(err); });
process.on('unhandledRejection', () => {});

startBot();

