'use strict';
/**
 * SHAHEEN-MD-BOT v2.0.0
 * Multi-session WhatsApp bot (Baileys) + Telegram pairing/settings panel + web panel.
 * All configuration comes from environment variables (see .env.example) and
 * DATA_DIR/settings.json (changed live from Telegram). No secrets in code.
 */
require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const fs = require('fs-extra');
const path = require('path');
const TelegramBot = require('node-telegram-bot-api');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    jidNormalizedUser,
    Browsers,
    delay,
} = require('@whiskeysockets/baileys');
const P = require('pino');
const settings = require('./settings');

let OpenAI = null;
try { ({ OpenAI } = require('openai')); } catch (e) { /* optional */ }

// ---------------------------------------------------------------------------
// Persistent data (DATA_DIR — mount a Railway Volume here, see README)
// ---------------------------------------------------------------------------
fs.ensureDirSync(settings.dataDir);
fs.ensureDirSync(settings.authDir);
const DATA_FILE = path.join(settings.dataDir, 'bot_data.json');

const DEFAULT_USER_SETTINGS = () => ({
    isPublic: true,
    aiEnabled: false,
    antiCall: false,
    antiDelete: false,
    autoRead: false,
    autoReactMode: 'off',           // off | all | me
    autoForward: { enabled: false, groups: [] },
    autoStatus: false,
    autoSeen: false,
    autoLike: false,
    autoDownload: false,
});

let botData = {
    antilinkGroups: {},
    antiStatusGroups: {},
    userSettings: {},
    userNames: {},
    totalBots: 0,
    registeredBots: [],
};
if (fs.existsSync(DATA_FILE)) {
    try {
        const loaded = fs.readJsonSync(DATA_FILE);
        botData = { ...botData, ...loaded };
        botData.antilinkGroups = loaded.antilinkGroups || {};
        botData.antiStatusGroups = loaded.antiStatusGroups || {};
        botData.userSettings = loaded.userSettings || {};
        botData.userNames = loaded.userNames || {};
        // Migrate legacy shapes (statusSettings / antiCall / antiDelete maps)
        for (const [uid, st] of Object.entries(loaded.statusSettings || {})) {
            const u = ensureUserSettings(uid);
            if (st.isPublic !== undefined) u.isPublic = st.isPublic;
            u.autoSeen = !!st.autoSeen; u.autoLike = !!st.autoLike;
            u.autoDownload = !!st.autoDownload;
            u.autoStatus = !!(st.autoStatus || u.autoSeen || u.autoLike || u.autoDownload);
        }
        for (const [uid, v] of Object.entries(loaded.antiCall || {})) ensureUserSettings(uid).antiCall = !!v;
        for (const [uid, v] of Object.entries(loaded.antiDelete || {})) {
            ensureUserSettings(uid).antiDelete = !!(v && (v === true || v.enabled));
        }
        delete botData.statusSettings; delete botData.antiCall; delete botData.antiDelete;
    } catch (e) {
        console.error('[data] Could not load bot_data.json, starting fresh:', e.message);
    }
}

function ensureUserSettings(userId) {
    const id = String(userId);
    if (!botData.userSettings[id] || typeof botData.userSettings[id] !== 'object') {
        botData.userSettings[id] = DEFAULT_USER_SETTINGS();
    }
    const u = botData.userSettings[id];
    const d = DEFAULT_USER_SETTINGS();
    for (const k of Object.keys(d)) if (u[k] === undefined) u[k] = d[k];
    if (!u.autoForward || typeof u.autoForward !== 'object') u.autoForward = { enabled: false, groups: [] };
    if (!Array.isArray(u.autoForward.groups)) u.autoForward.groups = [];
    return u;
}

function saveBotData() {
    try {
        settings.atomicWriteJson(DATA_FILE, botData);
    } catch (e) {
        console.error('[data] saveBotData failed:', e.message);
    }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
const cmd = {
    song: require('./commands/song'),
    naat: require('./commands/naat'),
    video: require('./commands/video'),
    movie: require('./commands/movie'),
    private: require('./commands/private'),
    public: require('./commands/public'),
    owner: require('./commands/owner'),
    ai: require('./commands/ai'),
    antilink: require('./commands/antilink'),
    antistatus: require('./commands/antistatus'),
    anticall: require('./commands/anticall'),
    antidelete: require('./commands/antidelete'),
    ping: require('./commands/ping'),
    autoreacts: require('./commands/autoreacts'),
    autoforward: require('./commands/autoforward'),
    autoread: require('./commands/autoread'),
    insta: require('./commands/insta'),
    instagram: require('./commands/instagram'),
    jid: require('./commands/jid'),
    tiktok: require('./commands/tiktok'),
    vv: require('./commands/vv'),
    groupinfo: require('./commands/groupinfo'),
    gdrive: require('./commands/gdrive'),
    mf: require('./commands/mf'),
    mk: require('./commands/mk'),
    translate: require('./commands/translate').handleTranslateCommand,
    apk: require('./commands/apk'),
    facebook: require('./commands/facebook'),
    accept: require('./commands/accept'),
    kickoffline: require('./commands/kickoffline'),
    dp: require('./commands/dp'),
    ss: require('./commands/ss'),
    resize: require('./commands/resize'),
    remini: require('./commands/remini'),
    imgtourl: require('./commands/imgtourl'),
    qrcode: require('./commands/qrcode'),
    qrscan: require('./commands/qrscan'),
    age: require('./commands/age'),
    calc: require('./commands/calc'),
    wikipedia: require('./commands/wikipedia'),
    api: require('./commands/api'),
    upscale: require('./commands/upscale'),
    imagesearch: require('./commands/imagesearch'),
    wa: require('./commands/wa'),
    base64: require('./commands/base64'),
    quran: require('./commands/quran'),
    prayer: require('./commands/prayer'),
    dua: require('./commands/dua'),
    islamicdate: require('./commands/islamicdate'),
    qibla: require('./commands/qibla'),
    hajj: require('./commands/hajj'),
    status: require('./commands/status'),
};
const general = require('./commands/general');
const { handleAutoread } = require('./commands/autoread');
const { handleAutoreact } = require('./commands/autoreacts');
const { handleAutoforward } = require('./commands/autoforward');
const { handleStatusUpdate } = require('./commands/autostatus');
const { storeMessage, handleMessageRevocation } = require('./commands/antidelete');

/**
 * Command router. ctx = { sock, from, msg, q, args, isOwner, isAdmin, session }
 * Owner commands get isOwner; group commands get (group admin OR owner).
 */
const ROUTES = {
    menu: (c) => general.menuCommand(c.sock, c.from, c.msg),
    help: (c) => general.menuCommand(c.sock, c.from, c.msg),
    alive: (c) => general.aliveCommand(c.sock, c.from, c.msg),
    uptime: (c) => general.uptimeCommand(c.sock, c.from, c.msg),
    runtime: (c) => general.uptimeCommand(c.sock, c.from, c.msg),
    settings: (c) => general.settingsCommand(c.sock, c.from, c.msg, c.session),
    mysettings: (c) => general.settingsCommand(c.sock, c.from, c.msg, c.session),
    ping: (c) => cmd.ping(c.sock, c.from, c.msg),
    owner: (c) => cmd.owner(c.sock, c.from, c.msg),
    age: (c) => cmd.age(c.sock, c.from, c.msg, c.q),
    calc: (c) => cmd.calc(c.sock, c.from, c.msg, c.q),
    // Owner-only toggles
    private: (c) => cmd.private(c.sock, c.from, c.msg, c.isOwner, c.session),
    public: (c) => cmd.public(c.sock, c.from, c.msg, c.isOwner, c.session),
    ai: (c) => cmd.ai(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    anticall: (c) => cmd.anticall(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    antidelete: (c) => cmd.antidelete(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    autoread: (c) => cmd.autoread(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    autoreacts: (c) => cmd.autoreacts(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    autoreact: (c) => cmd.autoreacts(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    autoforward: (c) => cmd.autoforward(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    autofwd: (c) => cmd.autoforward(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    status: (c) => cmd.status(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    autostatus: (c) => cmd.status(c.sock, c.from, c.msg, c.isOwner, c.session, c.args),
    // Group admin (or owner)
    antilink: (c) => cmd.antilink(c.sock, c.from, c.msg, c.isAdmin, botData, saveBotData, c.args),
    antistatus: (c) => cmd.antistatus(c.sock, c.from, c.msg, c.isAdmin, botData, saveBotData, c.args),
    accept: (c) => cmd.accept(c.sock, c.from, c.msg, c.isAdmin),
    kickoffline: (c) => cmd.kickoffline(c.sock, c.from, c.msg, c.isAdmin, botData, saveBotData, c.args),
    groupinfo: (c) => cmd.groupinfo(c.sock, c.from, c.msg),
    gcinfo: (c) => cmd.groupinfo(c.sock, c.from, c.msg),
    // Downloaders (parse query from the message themselves unless noted)
    song: (c) => cmd.song(c.sock, c.from, c.msg),
    play: (c) => cmd.song(c.sock, c.from, c.msg),
    video: (c) => cmd.video(c.sock, c.from, c.msg),
    ytv: (c) => cmd.video(c.sock, c.from, c.msg),
    movie: (c) => cmd.movie(c.sock, c.from, c.msg),
    naat: (c) => cmd.naat(c.sock, c.from, c.msg),
    apk: (c) => cmd.apk(c.sock, c.from, c.msg),
    facebook: (c) => cmd.facebook(c.sock, c.from, c.msg),
    fb: (c) => cmd.facebook(c.sock, c.from, c.msg),
    instagram: (c) => cmd.instagram(c.sock, c.from, c.msg),
    igdl: (c) => cmd.instagram(c.sock, c.from, c.msg),
    insta: (c) => cmd.insta(c.sock, c.from, c.msg, c.q),
    ig: (c) => cmd.insta(c.sock, c.from, c.msg, c.q),
    tiktok: (c) => cmd.tiktok(c.sock, c.from, c.msg, c.q),
    tt: (c) => cmd.tiktok(c.sock, c.from, c.msg, c.q),
    gdrive: (c) => cmd.gdrive(c.sock, c.from, c.msg, c.q),
    drive: (c) => cmd.gdrive(c.sock, c.from, c.msg, c.q),
    // Tools
    translate: (c) => cmd.translate(c.sock, c.from, c.msg, c.q),
    trt: (c) => cmd.translate(c.sock, c.from, c.msg, c.q),
    wikipedia: (c) => cmd.wikipedia(c.sock, c.from, c.msg, c.q),
    wiki: (c) => cmd.wikipedia(c.sock, c.from, c.msg, c.q),
    imagesearch: (c) => cmd.imagesearch(c.sock, c.from, c.msg, c.q),
    imgsearch: (c) => cmd.imagesearch(c.sock, c.from, c.msg, c.q),
    api: (c) => cmd.api(c.sock, c.from, c.msg, c.q),
    base64: (c) => cmd.base64(c.sock, c.from, c.msg, c.q),
    b64: (c) => cmd.base64(c.sock, c.from, c.msg, c.q),
    qrcode: (c) => cmd.qrcode(c.sock, c.from, c.msg, c.q),
    qr: (c) => cmd.qrcode(c.sock, c.from, c.msg, c.q),
    qrscan: (c) => cmd.qrscan(c.sock, c.from, c.msg, c.q),
    scanqr: (c) => cmd.qrscan(c.sock, c.from, c.msg, c.q),
    ss: (c) => cmd.ss(c.sock, c.from, c.msg, c.q),
    ssweb: (c) => cmd.ss(c.sock, c.from, c.msg, c.q),
    dp: (c) => cmd.dp(c.sock, c.from, c.msg, c.q),
    pp: (c) => cmd.dp(c.sock, c.from, c.msg, c.q),
    resize: (c) => cmd.resize(c.sock, c.from, c.msg, c.q),
    upscale: (c) => cmd.upscale(c.sock, c.from, c.msg, c.q),
    hd: (c) => cmd.upscale(c.sock, c.from, c.msg, c.q),
    remini: (c) => cmd.remini(c.sock, c.from, c.msg, c.q),
    enhance: (c) => cmd.remini(c.sock, c.from, c.msg, c.q),
    imgtourl: (c) => cmd.imgtourl(c.sock, c.from, c.msg, c.q),
    tourl: (c) => cmd.imgtourl(c.sock, c.from, c.msg, c.q),
    vv: (c) => cmd.vv(c.sock, c.from, c.msg, c.q),
    jid: (c) => cmd.jid(c.sock, c.from, c.msg, c.args),
    wa: (c) => cmd.wa(c.sock, c.from, c.msg, c.q),
    mf: (c) => cmd.mf(c.sock, c.from, c.msg, c.q),
    mk: (c) => cmd.mk(c.sock, c.from, c.msg, c.q),
    // Islamic
    quran: (c) => cmd.quran(c.sock, c.from, c.msg, c.q),
    prayer: (c) => cmd.prayer(c.sock, c.from, c.msg, c.q),
    namaz: (c) => cmd.prayer(c.sock, c.from, c.msg, c.q),
    dua: (c) => cmd.dua(c.sock, c.from, c.msg, c.q),
    islamicdate: (c) => cmd.islamicdate(c.sock, c.from, c.msg, c.q),
    hijri: (c) => cmd.islamicdate(c.sock, c.from, c.msg, c.q),
    qibla: (c) => cmd.qibla(c.sock, c.from, c.msg, c.q),
    hajj: (c) => cmd.hajj(c.sock, c.from, c.msg, c.q),
};

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
const sessions = {};        // userId -> BotSession
const userSockets = {};     // userId -> socket.io id (web panel)
const START_TIME = Date.now();

let openai = null;
if (process.env.OPENAI_API_KEY && OpenAI) {
    try {
        openai = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY,
            baseURL: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
        });
    } catch (e) { console.error('[ai] init failed:', e.message); }
}

const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com|wa\.me\/|t\.me\/|bit\.ly\/)/i;

function escapeHtml(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

class BotSession {
    constructor(userId) {
        this.userId = String(userId);
        this.sock = null;
        this.isConnected = false;
        this.isInitializing = false;
        this.settings = ensureUserSettings(this.userId);
        this.authPath = path.join(settings.authDir, this.userId);
        this.processedMessages = new Set();
        this.reconnectTimeout = null;
        this.reconnectAttempts = 0;
        this.lastConnectMessageTime = 0;
        this.tgChatId = null;
        this.tgUserInfo = null;
        this.destroyed = false;
    }

    // Back-compat accessors used by command files
    get isPublic() { return this.settings.isPublic !== false; }
    set isPublic(v) { this.settings.isPublic = !!v; }
    get aiEnabled() { return !!this.settings.aiEnabled; }
    set aiEnabled(v) { this.settings.aiEnabled = !!v; }

    persistSettings() { saveBotData(); }

    waNumber() {
        const id = this.sock && this.sock.user && this.sock.user.id;
        return id ? jidNormalizedUser(id).split('@')[0] : null;
    }

    sendLog(message, type = 'info') {
        const socketId = userSockets[this.userId];
        if (socketId && io) {
            io.to(socketId).emit('console', {
                timestamp: new Date().toLocaleTimeString(), message, type,
            });
        }
        console.log(`[${this.userId}] ${message}`);
    }

    sendConnectionStatus() {
        const socketId = userSockets[this.userId];
        if (socketId && io) {
            io.to(socketId).emit('connection-status', {
                connected: this.isConnected, user: this.userId,
            });
        }
        if (io) io.emit('total-active', Object.values(sessions).filter(s => s.isConnected).length);
    }

    async getAIResponse(userJid, userMessage) {
        if (!openai) return '❌ AI is not configured. Set OPENAI_API_KEY in environment variables.';
        try {
            const completion = await openai.chat.completions.create({
                model: process.env.AI_MODEL || 'gpt-3.5-turbo',
                messages: [
                    { role: 'system', content: `You are ${settings.botName}, a helpful WhatsApp assistant.` },
                    { role: 'user', content: userMessage },
                ],
                max_tokens: 300,
            });
            return (completion.choices[0].message.content || '').trim() || '❌ Empty AI response.';
        } catch (error) {
            return '❌ AI Error: ' + error.message;
        }
    }

    scheduleReconnect() {
        if (this.destroyed) return;
        if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
        this.reconnectAttempts += 1;
        const backoff = Math.min(5000 * Math.pow(2, this.reconnectAttempts - 1), 120000);
        this.sendLog(`Reconnecting in ${Math.round(backoff / 1000)}s (attempt ${this.reconnectAttempts})`, 'error');
        this.reconnectTimeout = setTimeout(() => {
            this.reconnectTimeout = null;
            this.initialize().catch(e => console.error(`[${this.userId}] reconnect failed:`, e.message));
        }, backoff);
        if (this.reconnectTimeout.unref) this.reconnectTimeout.unref();
    }

    async logout(notify = true) {
        this.destroyed = true;
        if (this.reconnectTimeout) { clearTimeout(this.reconnectTimeout); this.reconnectTimeout = null; }
        try { if (this.sock) await this.sock.logout(); } catch (e) { /* already gone */ }
        try { if (this.sock) this.sock.end(); } catch (e) { /* ignore */ }
        this.sock = null;
        this.isConnected = false;
        await fs.remove(this.authPath).catch(() => {});
        delete sessions[this.userId];
        this.sendConnectionStatus();
        if (notify && tgBot && this.tgChatId) {
            tgBot.sendMessage(this.tgChatId, '🔓 Your WhatsApp session has been logged out. Use /start → Pair WhatsApp to connect again.').catch(() => {});
        }
    }

    async initialize(pairingNumber = null) {
        if (this.isInitializing || this.destroyed) return;
        this.isInitializing = true;
        if (this.reconnectTimeout) { clearTimeout(this.reconnectTimeout); this.reconnectTimeout = null; }

        if (this.sock) {
            try {
                this.sock.ev.removeAllListeners();
                this.sock.end();
            } catch (e) { /* ignore */ }
            this.sock = null;
        }

        try {
            const { version } = await fetchLatestBaileysVersion();
            await fs.ensureDir(this.authPath);
            const { state, saveCreds } = await useMultiFileAuthState(this.authPath);

            this.sock = makeWASocket({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, P({ level: 'fatal' })),
                },
                printQRInTerminal: false,
                logger: P({ level: 'fatal' }),
                browser: Browsers.ubuntu('Chrome'),
                syncFullHistory: false,
                shouldSyncHistoryMessage: () => false,
                markOnlineOnConnect: false,
                keepAliveIntervalMs: 30000,
                connectTimeoutMs: 60000,
                defaultQueryTimeoutMs: 60000,
                emitOwnEvents: true,
                retryRequestDelayMs: 5000,
                maxMsgRetryCount: 5,
                getMessage: async () => undefined,
            });

            this.sock.ev.on('creds.update', saveCreds);
            this.sock.ev.on('call', (calls) => this.onCall(calls).catch(() => {}));
            this.sock.ev.on('messages.upsert', (m) => this.onMessages(m).catch(e =>
                console.error(`[${this.userId}] messages.upsert error:`, e.message)));
            this.sock.ev.on('connection.update', (u) => this.onConnectionUpdate(u).catch(e =>
                console.error(`[${this.userId}] connection.update error:`, e.message)));

            if (pairingNumber && !state.creds.registered) {
                await delay(3000);
                try {
                    let code = await this.sock.requestPairingCode(pairingNumber);
                    code = (code && code.match(/.{1,4}/g) || []).join('-') || code;
                    this.sendLog(`🔑 Pairing Code: ${code}`, 'success');
                    if (tgBot && this.tgChatId) {
                        await tgBot.sendPhoto(this.tgChatId, settings.brandImage, {
                            caption:
`╔════════════════════════╗
     🔑 <b>PAIRING CODE</b> 🔑
╚════════════════════════╝

   ➤  <code>${escapeHtml(code)}</code>

━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 <b>How to Link:</b>
1️⃣ Open WhatsApp
2️⃣ Settings → Linked Devices → Link a Device
3️⃣ "Link with phone number instead" → enter code
⏰ <i>Code expires soon — enter it quickly.</i>`,
                            parse_mode: 'HTML',
                        }).catch(() => tgBot.sendMessage(this.tgChatId, `🔑 Your pairing code: ${code}`));
                    }
                    const socketId = userSockets[this.userId];
                    if (socketId && io) io.to(socketId).emit('pairing-code', code);
                } catch (err) {
                    this.sendLog(`❌ Pairing error: ${err.message}`, 'error');
                    if (tgBot && this.tgChatId) {
                        tgBot.sendMessage(this.tgChatId, `❌ Pairing error: ${err.message}\nCheck the number (country code, no + or spaces) and try again.`).catch(() => {});
                    }
                    const socketId = userSockets[this.userId];
                    if (socketId && io) io.to(socketId).emit('pair-error', err.message);
                }
            }
        } catch (err) {
            console.error(`[${this.userId}] initialize failed:`, err.message);
            this.isInitializing = false;
            this.scheduleReconnect();
        }
    }

    async onCall(calls) {
        if (!this.settings.antiCall) return;
        for (const call of calls || []) {
            if (call.status === 'offer') {
                try {
                    await this.sock.rejectCall(call.id, call.from);
                    await this.sock.sendMessage(call.from, {
                        text: "⚠️ *ANTI-CALL:* I don't accept calls. Please send a message instead.",
                    });
                } catch (e) { /* silent */ }
            }
        }
    }

    async onConnectionUpdate(update) {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            this.isConnected = false;
            this.isInitializing = false;
            this.sendConnectionStatus();
            const statusCode = lastDisconnect && lastDisconnect.error &&
                lastDisconnect.error.output && lastDisconnect.error.output.statusCode;
            if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
                this.sendLog('Session logged out — cleaning auth data.', 'error');
                const tgChatId = this.tgChatId;
                await this.logout(false);
                if (tgBot && tgChatId) {
                    tgBot.sendMessage(tgChatId, '⚠️ Your WhatsApp session was logged out (unlinked). Use /start → Pair WhatsApp to connect again.').catch(() => {});
                }
            } else if (!this.destroyed) {
                this.scheduleReconnect();
            }
            return;
        }
        if (connection !== 'open') return;

        this.isConnected = true;
        this.isInitializing = false;
        this.reconnectAttempts = 0;
        this.sendConnectionStatus();
        const botNumber = this.waNumber();
        const botJid = botNumber ? `${botNumber}@s.whatsapp.net` : null;
        const displayName = botData.userNames[this.userId] ||
            (this.sock.user && this.sock.user.name) || this.userId;
        this.sendLog(`✅ Connected as +${botNumber || '?'}`, 'success');

        if (settings.whatsappChannelJid) {
            try { await this.sock.newsletterFollow(settings.whatsappChannelJid); } catch (e) { /* optional */ }
        }

        if (tgBot && this.tgChatId) {
            tgBot.sendPhoto(this.tgChatId, settings.brandImage, {
                caption:
`╔════════════════════════╗
     ✅ <b>BOT CONNECTED</b> ✅
╚════════════════════════╝
🎉 <b>Your WhatsApp Bot is now Active!</b>

📱 <b>Number:</b> +${escapeHtml(botNumber || '')}
🤖 <i>Type ${escapeHtml(settings.prefix)}menu in WhatsApp to see all commands.</i>
⚙️ <i>Manage settings here: /settings</i>

━━━━━━━━━━━━━━━━━━━━━━━━━━
🔗 <b>POWERED BY ${escapeHtml(settings.botName)}</b>`,
                parse_mode: 'HTML',
                reply_markup: mainKeyboard(this.tgChatId),
            }).catch(() => {});
        }

        if (settings.connectMessage && botJid &&
            Date.now() - this.lastConnectMessageTime > 60 * 60 * 1000) {
            this.lastConnectMessageTime = Date.now();
            const waMsg =
`╭━━━〔 ${settings.botName} 〕━━━┈⊷
┃ ✅ *Bot Connected Successfully!*
┃ 🟢 *Status:* Active & Online
┃ 👤 *Name:* ${displayName}
╰━━━━━━━━━━━━━━━━━━┈⊷
📢 *Join Our Official Channels:*
• *Telegram:* ${settings.telegramChannelLink}
• *YouTube:* ${settings.youtubeLink}
• *WhatsApp:* ${settings.whatsappChannelLink}

💡 _Type *${settings.prefix}menu* to see all commands._
> *POWERED BY:* ${settings.botName}`;
            try {
                await this.sock.sendMessage(botJid, { image: { url: settings.brandImage }, caption: waMsg });
            } catch (e) {
                try { await this.sock.sendMessage(botJid, { text: waMsg }); } catch (e2) { /* silent */ }
            }
        }

        notifyOwner(
`🎉 <b>[BOT CONNECTED]</b>
👤 <b>WA Number:</b> +${escapeHtml(botNumber || '?')}
📱 <b>Telegram User:</b> ${escapeHtml(this.tgUserInfo ? `${this.tgUserInfo.name} (${this.tgUserInfo.username})` : 'Unknown')}
🆔 <b>Telegram ID:</b> <code>${escapeHtml(this.tgChatId || 'N/A')}</code>
⏰ <b>Time:</b> ${escapeHtml(new Date().toLocaleString())}`
        ).catch(() => {});
    }

    async onMessages(m) {
        if (m.type !== 'notify') return;
        for (const msg of m.messages || []) {
            try {
                await this.handleMessage(msg, m);
            } catch (e) {
                console.error(`[${this.userId}] Message processing error:`, e.message);
            }
        }
    }

    async handleMessage(msg, m) {
        if (!msg || !msg.key || !msg.key.remoteJid) return;
        const from = msg.key.remoteJid;
        const isMe = !!msg.key.fromMe;
        const isGroup = from.endsWith('@g.us');
        const isStatus = from === 'status@broadcast';
        const prefix = settings.prefix;

        // Channel auto-react (global toggle, owner-controlled from Telegram /admin)
        if (settings.channelAutoReact && settings.whatsappChannelJid &&
            from === settings.whatsappChannelJid && !isMe && msg.message &&
            !msg.message.protocolMessage && !msg.message.reactionMessage) {
            try {
                const emojis = ['❤️', '🔥', '👏', '💯', '😍', '👍', '✨', '🙏', '🥰', '⚡'];
                await this.sock.sendMessage(from, {
                    react: { text: emojis[Math.floor(Math.random() * emojis.length)], key: msg.key },
                });
            } catch (e) { /* silent */ }
            // Auto-forward runs on own channel posts (fromMe) below.
        }

        // Deleted-message revocation
        if (msg.message && msg.message.protocolMessage &&
            msg.message.protocolMessage.type === 0) {
            await handleMessageRevocation(this.sock, msg, this.settings, this.userId);
            return;
        }

        const content = msg.message?.ephemeralMessage?.message ||
            msg.message?.viewOnceMessage?.message ||
            msg.message?.viewOnceMessageV2?.message ||
            msg.message;
        if (!content) return;
        const text = (content.conversation || content.extendedTextMessage?.text ||
            content.imageMessage?.caption || content.videoMessage?.caption || '').trim();

        // Dedupe (bounded)
        const msgId = msg.key.id;
        if (msgId) {
            if (this.processedMessages.has(msgId)) return;
            this.processedMessages.add(msgId);
            if (this.processedMessages.size > 1000) {
                const it = this.processedMessages.values();
                for (let i = 0; i < 500; i++) this.processedMessages.delete(it.next().value);
            }
        }

        if (isStatus) {
            if (!isMe) await handleStatusUpdate(this.sock, { messages: [msg] }, this.settings);
            return;
        }

        if (!isMe) {
            await handleAutoread(this.sock, msg, this.settings);
            await storeMessage(msg, this.settings, this.userId);
        }

        // Sender / owner / admin resolution
        const botNumber = this.waNumber();
        const sender = msg.key.participant || from;
        const senderNumber = String(sender).split('@')[0].split(':')[0];
        const isOwner = isMe || (botNumber && senderNumber === botNumber) ||
            (settings.ownerNumber && senderNumber === settings.ownerNumber);

        let isAdmin = isOwner;
        let groupMeta = null;
        const needsMeta = isGroup && (!isOwner &&
            (text.startsWith(prefix) || botData.antilinkGroups[from] || botData.antiStatusGroups[from]));
        if (needsMeta) {
            try {
                groupMeta = await this.sock.groupMetadata(from);
                const participant = (groupMeta.participants || []).find(p =>
                    String(p.id).split('@')[0].split(':')[0] === senderNumber);
                isAdmin = !!(participant && (participant.admin === 'admin' || participant.admin === 'superadmin'));
            } catch (e) { isAdmin = false; }
        }

        // --- Anti-link / anti-status enforcement (groups) ---
        if (isGroup && !isMe && !isOwner && !isAdmin &&
            (botData.antilinkGroups[from] || botData.antiStatusGroups[from])) {
            const enforced = await this.enforceGroupRules(msg, content, text, from, sender, groupMeta);
            if (enforced) return;
        }

        // --- Background features ---
        if (!isStatus) {
            await handleAutoreact(this.sock, msg, this.settings);
            await handleAutoforward(this.sock, msg, settings.whatsappChannelJid, this.settings);
        }

        if (from.endsWith('@newsletter')) return; // channel posts: no commands/AI

        // --- AI auto-reply (private chats) ---
        if (this.aiEnabled && !isMe && !isGroup && text && !text.startsWith(prefix)) {
            try {
                const aiResponse = await this.getAIResponse(from, text);
                await this.sock.sendMessage(from, { text: aiResponse }, { quoted: msg });
            } catch (e) { /* silent */ }
            return;
        }

        // --- Commands ---
        if (!text.startsWith(prefix)) return;
        if (!this.isPublic && !isOwner) return;

        const body = text.slice(prefix.length).trim();
        if (!body) return;
        const [rawName, ...args] = body.split(/\s+/);
        const commandName = rawName.toLowerCase();
        const q = args.join(' ');

        // Owner activity log (never crash on missing sock.user)
        if (settings.ownerTelegramId && String(this.tgChatId || '') !== settings.ownerTelegramId) {
            notifyOwner(
`📢 <b>[COMMAND LOG]</b>
👤 <b>Bot Number:</b> +${escapeHtml(botNumber || '?')}
💬 <b>Command:</b> <code>${escapeHtml(text.slice(0, 200))}</code>
📱 <b>Sender:</b> +${escapeHtml(senderNumber)}
📍 <b>Location:</b> ${isGroup ? 'Group' : 'Private'}`
            ).catch(() => {});
        }

        const handler = ROUTES[commandName];
        if (!handler) {
            // Short hint only in private chat / own messages — no group spam.
            if (!isGroup || isMe) {
                try {
                    await this.sock.sendMessage(from, {
                        text: `❓ Unknown command *${prefix}${commandName}*. Type *${prefix}menu* to see all commands.`,
                    }, { quoted: msg });
                } catch (e) { /* silent */ }
            }
            return;
        }
        try {
            await handler({
                sock: this.sock, from, msg, q, args,
                isOwner, isAdmin: isAdmin || isOwner, session: this,
            });
        } catch (e) {
            this.sendLog(`Command error (${commandName}): ${e.message}`, 'error');
            try {
                await this.sock.sendMessage(from, {
                    text: `❌ Error running ${prefix}${commandName}: ${e.message}`,
                }, { quoted: msg });
            } catch (e2) { /* silent */ }
        }
    }

    /** Returns true if the message was deleted/acted on. Fails silently. */
    async enforceGroupRules(msg, content, text, from, sender, groupMeta) {
        try {
            const antilinkMode = botData.antilinkGroups[from]; // 'del' | 'kick'
            const antistatusOn = !!botData.antiStatusGroups[from];
            const hasLink = !!text && LINK_RE.test(text);
            const ctx = content.extendedTextMessage?.contextInfo || {};
            const isStatusShare =
                !!content.groupStatusMentionMessage ||
                ctx.remoteJid === 'status@broadcast' ||
                (Array.isArray(ctx.mentionedJid) && ctx.mentionedJid.includes('status@broadcast'));

            const hitAntilink = antilinkMode && hasLink;
            const hitAntistatus = antistatusOn && isStatusShare;
            if (!hitAntilink && !hitAntistatus) return false;

            // Bot must be a group admin to delete/kick
            const meta = groupMeta || await this.sock.groupMetadata(from).catch(() => null);
            if (!meta) return false;
            const botNumber = this.waNumber();
            const botParticipant = (meta.participants || []).find(p =>
                String(p.id).split('@')[0].split(':')[0] === botNumber);
            const botIsAdmin = botParticipant &&
                (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin');
            if (!botIsAdmin) return false;

            await this.sock.sendMessage(from, { delete: msg.key }).catch(() => {});
            if (hitAntilink && antilinkMode === 'kick') {
                await this.sock.groupParticipantsUpdate(from, [sender], 'remove').catch(() => {});
                await this.sock.sendMessage(from, {
                    text: `🚫 @${sender.split('@')[0]} removed — links are not allowed in this group.`,
                    mentions: [sender],
                }).catch(() => {});
            } else {
                await this.sock.sendMessage(from, {
                    text: hitAntistatus
                        ? `⚠️ @${sender.split('@')[0]}, status sharing is not allowed in this group.`
                        : `⚠️ @${sender.split('@')[0]}, links are not allowed in this group.`,
                    mentions: [sender],
                }).catch(() => {});
            }
            return true;
        } catch (e) {
            return false;
        }
    }
}

async function loadExistingSessions() {
    try {
        const entries = await fs.readdir(settings.authDir).catch(() => []);
        for (const userId of entries) {
            if (!/^[A-Za-z0-9_-]+$/.test(userId)) continue;
            const authPath = path.join(settings.authDir, userId);
            const stat = await fs.stat(authPath).catch(() => null);
            if (!stat || !stat.isDirectory()) continue;
            if (!fs.existsSync(path.join(authPath, 'creds.json'))) continue;
            if (sessions[userId]) continue;
            console.log(`[System] Restoring session: ${userId}`);
            const session = new BotSession(userId);
            // Telegram-paired sessions use their Telegram chat id as userId.
            if (/^\d+$/.test(userId)) session.tgChatId = Number(userId);
            sessions[userId] = session;
            session.initialize().catch(err =>
                console.error(`[System] Failed to restore ${userId}:`, err.message));
        }
    } catch (err) {
        console.error('[System] loadExistingSessions error:', err.message);
    }
}

// ---------------------------------------------------------------------------
// Telegram panel (optional — bot runs web/WhatsApp-only without a token)
// ---------------------------------------------------------------------------
let tgBot = null;
const awaitingPairNumber = new Map();   // chatId -> expiry timestamp
const pairAttempts = new Map();         // chatId -> [timestamps]

function isTelegramOwner(chatId) {
    return !!settings.ownerTelegramId && String(chatId) === settings.ownerTelegramId;
}

async function notifyOwner(message) {
    if (!tgBot || !settings.ownerTelegramId) return;
    try {
        await tgBot.sendMessage(settings.ownerTelegramId, message, { parse_mode: 'HTML' });
    } catch (e) {
        console.error('Owner notification error:', e.message);
    }
}

async function isUserInChannel(userId) {
    if (!tgBot || !settings.telegramChannelId) return true;
    if (isTelegramOwner(userId)) return true;
    try {
        const member = await tgBot.getChatMember(settings.telegramChannelId, userId);
        return ['member', 'administrator', 'creator'].includes(member.status);
    } catch (e) {
        console.log('Force-join check error:', e.message);
        return false;
    }
}

function mainKeyboard(chatId) {
    const rows = [
        [{ text: '📱 Pair WhatsApp', callback_data: 'nav:pair' },
         { text: '⚙️ My Settings', callback_data: 'nav:settings' }],
        [{ text: '📊 Status', callback_data: 'nav:status' },
         { text: '❓ Help / Commands', callback_data: 'nav:help' }],
        [{ text: '📢 Channels', callback_data: 'nav:channels' },
         { text: '🔄 Reconnect', callback_data: 'nav:reconnect' }],
        [{ text: '🔓 Logout WhatsApp', callback_data: 'nav:logout' }],
    ];
    if (isTelegramOwner(chatId)) {
        rows.push([{ text: '👑 Admin Panel', callback_data: 'nav:admin' }]);
    }
    return { inline_keyboard: rows };
}

function channelsKeyboard() {
    return {
        inline_keyboard: [
            [{ text: '📢 Telegram Channel', url: settings.telegramChannelLink }],
            [{ text: '▶️ YouTube Channel', url: settings.youtubeLink }],
            [{ text: '📱 WhatsApp Channel', url: settings.whatsappChannelLink }],
            [{ text: '⬅️ Back', callback_data: 'nav:home' }],
        ],
    };
}

const TOGGLES = [
    ['isPublic', '🌍 Public Mode'],
    ['aiEnabled', '🤖 AI Auto-Reply'],
    ['antiCall', '📞 Anti-Call'],
    ['antiDelete', '🗑️ Anti-Delete'],
    ['autoRead', '👁️ Auto-Read'],
    ['autoSeen', '👀 Status Seen'],
    ['autoLike', '❤️ Status Like'],
    ['autoDownload', '📥 Status Download'],
];

function settingsKeyboard(userId) {
    const s = ensureUserSettings(userId);
    const rows = TOGGLES.map(([key, label]) => [{
        text: `${label}: ${s[key] ? '✅ ON' : '❌ OFF'}`,
        callback_data: `toggle:${key}`,
    }]);
    const reactLabel = s.autoReactMode === 'all' ? '✅ ALL'
        : s.autoReactMode === 'me' ? '👤 ME' : '❌ OFF';
    rows.push([{ text: `🎭 Auto-React: ${reactLabel}`, callback_data: 'toggle:autoReactMode' }]);
    rows.push([{
        text: `📢 Auto-Forward: ${s.autoForward.enabled ? '✅ ON' : '❌ OFF'}`,
        callback_data: 'toggle:autoForward',
    }]);
    rows.push([{ text: '⬅️ Back', callback_data: 'nav:home' }]);
    return { inline_keyboard: rows };
}

function settingsText(userId) {
    const session = sessions[String(userId)];
    const connected = session && session.isConnected;
    return `⚙️ <b>MY SETTINGS</b>\n\n` +
        `📱 WhatsApp: ${connected ? '✅ Connected (+' + escapeHtml(session.waNumber() || '?') + ')' : '❌ Not connected'}\n` +
        `<i>Tap a button to toggle. Changes save automatically.</i>\n` +
        `<i>Auto-Forward groups add karein WhatsApp se: ${escapeHtml(settings.prefix)}autoforward add (group mein)</i>`;
}

function adminKeyboard() {
    const on = (v) => v ? '✅ ON' : '❌ OFF';
    return {
        inline_keyboard: [
            [{ text: `🔒 Force Join: ${on(settings.forceJoin)}`, callback_data: 'admin:forceJoin' }],
            [{ text: `❤️ Channel Auto-React: ${on(settings.channelAutoReact)}`, callback_data: 'admin:channelAutoReact' }],
            [{ text: `👋 Connect Message: ${on(settings.connectMessage)}`, callback_data: 'admin:connectMessage' }],
            [{ text: '👥 Sessions List', callback_data: 'admin:sessions' }],
            [{ text: '⬅️ Back', callback_data: 'nav:home' }],
        ],
    };
}

function adminText() {
    return `👑 <b>ADMIN PANEL</b>\n\n` +
        `🤖 Bot Name: <b>${escapeHtml(settings.botName)}</b>\n` +
        `👤 Owner Name: <b>${escapeHtml(settings.ownerName)}</b>\n` +
        `⚙️ Prefix: <code>${escapeHtml(settings.prefix)}</code>\n\n` +
        `<i>Change with:</i>\n<code>/setname New Bot Name</code>\n` +
        `<code>/setowner Owner Name</code>\n<code>/setprefix !</code>\n` +
        `<code>/setownernumber 923001234567</code>`;
}

function formatUptime(sec) {
    sec = Math.floor(sec);
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${s}s`].filter(Boolean).join(' ');
}

function statusText(chatId) {
    const session = sessions[String(chatId)];
    const active = Object.values(sessions).filter(s => s.isConnected).length;
    return `📊 <b>STATUS</b>\n\n` +
        `🤖 Bot: <b>${escapeHtml(settings.botName)}</b>\n` +
        `📱 Your WhatsApp: ${session && session.isConnected
            ? '✅ Connected (+' + escapeHtml(session.waNumber() || '?') + ')'
            : '❌ Not connected'}\n` +
        `👥 Active Sessions: <b>${active}</b> / ${Object.keys(sessions).length}\n` +
        `⏱️ Server Uptime: <b>${formatUptime(process.uptime())}</b>\n` +
        `⚙️ Prefix: <code>${escapeHtml(settings.prefix)}</code>`;
}

const HELP_TEXT = () =>
`❓ <b>HELP / COMMANDS</b>

<b>Telegram:</b>
/start — Main menu
/pair — Pair WhatsApp number
/settings — Your toggles (buttons)
/status — Connection status
/reconnect — Reconnect your session
/logout — Logout WhatsApp
/help — This help
${''}<b>WhatsApp:</b> type <code>${escapeHtml(settings.prefix)}menu</code> to see all WhatsApp commands.

<i>Pairing: Pair WhatsApp → number bhejein (country code ke sath, maslan 923001234567) → code WhatsApp → Linked Devices mein enter karein.</i>`;

async function sendHome(chatId, editMessageId = null) {
    const text =
`╔════════════════════════╗
     🤖 <b>${escapeHtml(settings.botName)}</b> 🤖
╚════════════════════════╝

👋 <b>Welcome!</b>
👑 Owner: ${escapeHtml(settings.ownerName)}

📱 <i>Pair WhatsApp, settings change karein — sab buttons se, asaan!</i>
━━━━━━━━━━━━━━━━━━━━━━━━━━
⚡ <b>POWERED BY ${escapeHtml(settings.botName)}</b>`;
    if (editMessageId) {
        await tgBot.editMessageText(text, {
            chat_id: chatId, message_id: editMessageId,
            parse_mode: 'HTML', reply_markup: mainKeyboard(chatId),
        }).catch(() => tgBot.sendMessage(chatId, text, { parse_mode: 'HTML', reply_markup: mainKeyboard(chatId) }));
    } else {
        await tgBot.sendPhoto(chatId, settings.brandImage, {
            caption: text, parse_mode: 'HTML', reply_markup: mainKeyboard(chatId),
        }).catch(() => tgBot.sendMessage(chatId, text, { parse_mode: 'HTML', reply_markup: mainKeyboard(chatId) }));
    }
}

async function sendForceJoin(chatId) {
    const text =
`╔════════════════════════╗
     🔒 <b>ACCESS RESTRICTED</b> 🔒
╚════════════════════════╝

🤖 <b>${escapeHtml(settings.botName)}</b>
👑 <b>Owner:</b> ${escapeHtml(settings.ownerName)}

⚠️ <i>Bot use karne se pehle hamare channels join karein!</i>

✅ <i>Join karne ke baad <b>"I Joined"</b> button dabayein.</i>`;
    const kb = channelsKeyboard();
    kb.inline_keyboard.pop(); // remove Back
    kb.inline_keyboard.push([{ text: '✅ I Joined', callback_data: 'check_join' }]);
    await tgBot.sendPhoto(chatId, settings.brandImage, {
        caption: text, parse_mode: 'HTML', reply_markup: kb,
    }).catch(() => tgBot.sendMessage(chatId, text, { parse_mode: 'HTML', reply_markup: kb }));
}

function validPairNumber(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) return null;
    if (digits.startsWith('0')) return null; // needs country code
    return digits;
}

function pairRateLimited(chatId) {
    const now = Date.now();
    const list = (pairAttempts.get(chatId) || []).filter(t => now - t < 10 * 60 * 1000);
    if (list.length >= 5) { pairAttempts.set(chatId, list); return true; }
    list.push(now);
    pairAttempts.set(chatId, list);
    return false;
}

async function startPairing(chatId, rawNumber, fromUser) {
    const number = validPairNumber(rawNumber);
    if (!number) {
        await tgBot.sendMessage(chatId,
            '❌ Invalid number.\nCountry code ke sath sirf digits bhejein, maslan: <code>923001234567</code>\n(+ , spaces ya 0 se start na karein)',
            { parse_mode: 'HTML' });
        return;
    }
    if (pairRateLimited(chatId)) {
        await tgBot.sendMessage(chatId, '⏳ Too many pairing attempts. 10 minute baad dobara try karein.');
        return;
    }
    const userId = String(chatId);
    ensureUserSettings(userId);
    saveBotData();
    if (!sessions[userId] || sessions[userId].destroyed) sessions[userId] = new BotSession(userId);
    const session = sessions[userId];
    session.tgChatId = chatId;
    session.tgUserInfo = {
        id: chatId,
        name: fromUser ? `${fromUser.first_name || ''} ${fromUser.last_name || ''}`.trim() : '',
        username: fromUser && fromUser.username ? `@${fromUser.username}` : 'N/A',
    };
    if (session.isConnected) {
        await tgBot.sendMessage(chatId,
            `✅ Already connected: +${escapeHtml(session.waNumber() || '?')}\nLogout karne ke liye /logout use karein.`,
            { parse_mode: 'HTML', reply_markup: mainKeyboard(chatId) });
        return;
    }
    await tgBot.sendMessage(chatId,
        `⏳ <b>Requesting Pairing Code...</b>\n📱 Number: <code>${number}</code>\n<i>Kuch seconds wait karein...</i>`,
        { parse_mode: 'HTML' });
    session.isInitializing = false; // allow fresh attempt
    await session.initialize(number);
}

async function checkForceJoin(chatId) {
    if (!settings.forceJoin || !settings.telegramChannelId) return true;
    return isUserInChannel(chatId);
}

function initTelegram() {
    if (!settings.telegramBotToken) {
        console.log('[Telegram] TELEGRAM_BOT_TOKEN not set — Telegram panel disabled (web/WhatsApp only).');
        return;
    }
    tgBot = new TelegramBot(settings.telegramBotToken, { polling: true });

    tgBot.on('polling_error', (err) => {
        const msg = (err && err.message) || String(err);
        if (/409|conflict/i.test(msg)) {
            console.error('[Telegram] 409 Conflict: same bot token is polling somewhere else (dusri jagah bot chal raha hai). Ek hi instance rakhein.');
        } else {
            console.error('[Telegram] polling_error:', msg);
        }
    });
    tgBot.on('error', (err) => console.error('[Telegram] error:', err && err.message));

    if (tgBot.setMyCommands) {
        tgBot.setMyCommands([
            { command: 'start', description: 'Main menu' },
            { command: 'pair', description: 'Pair WhatsApp' },
            { command: 'settings', description: 'My settings (buttons)' },
            { command: 'status', description: 'Connection status' },
            { command: 'reconnect', description: 'Reconnect session' },
            { command: 'logout', description: 'Logout WhatsApp' },
            { command: 'help', description: 'Help / commands' },
            { command: 'admin', description: 'Admin panel (owner)' },
        ]).catch(() => {});
    }

    tgBot.on('message', async (msg) => {
        try {
            const chatId = msg.chat.id;
            const text = (msg.text || '').trim();
            if (!text) return;
            const [rawCmd, ...rest] = text.split(/\s+/);
            const command = rawCmd.toLowerCase().replace(/@\w+$/, '');
            const argText = rest.join(' ').trim();

            // Owner-only config commands
            if (['/setname', '/setowner', '/setprefix', '/setownernumber'].includes(command)) {
                if (!isTelegramOwner(chatId)) {
                    return tgBot.sendMessage(chatId, '❌ Only the bot owner can use this command.');
                }
                if (!argText) return tgBot.sendMessage(chatId, `Usage: ${command} <value>`);
                if (command === '/setname') settings.updateSettings({ botName: argText.slice(0, 60) });
                if (command === '/setowner') settings.updateSettings({ ownerName: argText.slice(0, 60) });
                if (command === '/setprefix') settings.updateSettings({ prefix: argText.slice(0, 3) });
                if (command === '/setownernumber') {
                    const num = argText.replace(/\D/g, '');
                    if (num.length < 10 || num.length > 15) {
                        return tgBot.sendMessage(chatId, '❌ Invalid number. Example: /setownernumber 923001234567');
                    }
                    settings.updateSettings({ ownerNumber: num });
                }
                return tgBot.sendMessage(chatId, '✅ Saved!', {
                    reply_markup: adminKeyboard(),
                }).then(() => tgBot.sendMessage(chatId, adminText(), { parse_mode: 'HTML' }));
            }

            if (command === '/admin') {
                if (!isTelegramOwner(chatId)) {
                    return tgBot.sendMessage(chatId, '❌ Only the bot owner can open the admin panel.');
                }
                return tgBot.sendMessage(chatId, adminText(), {
                    parse_mode: 'HTML', reply_markup: adminKeyboard(),
                });
            }

            if (command === '/help') {
                return tgBot.sendMessage(chatId, HELP_TEXT(), {
                    parse_mode: 'HTML', reply_markup: mainKeyboard(chatId),
                });
            }

            if (command === '/settings') {
                return tgBot.sendMessage(chatId, settingsText(chatId), {
                    parse_mode: 'HTML', reply_markup: settingsKeyboard(chatId),
                });
            }

            if (command === '/status') {
                return tgBot.sendMessage(chatId, statusText(chatId), {
                    parse_mode: 'HTML', reply_markup: mainKeyboard(chatId),
                });
            }

            if (command === '/logout') {
                return tgBot.sendMessage(chatId,
                    '🔓 <b>Logout WhatsApp?</b>\nSession delete ho jayegi, dobara pair karna hoga.',
                    {
                        parse_mode: 'HTML',
                        reply_markup: {
                            inline_keyboard: [[
                                { text: '✅ Yes, Logout', callback_data: 'logout:confirm' },
                                { text: '❌ Cancel', callback_data: 'nav:home' },
                            ]],
                        },
                    });
            }

            if (command === '/reconnect' || command === '/restart_session') {
                const session = sessions[String(chatId)];
                if (!session) {
                    return tgBot.sendMessage(chatId, '❌ No session found. Pehle Pair WhatsApp karein.', {
                        reply_markup: mainKeyboard(chatId),
                    });
                }
                session.tgChatId = chatId;
                session.destroyed = false;
                session.isInitializing = false;
                session.reconnectAttempts = 0;
                await tgBot.sendMessage(chatId, '🔄 Reconnecting your session...');
                await session.initialize();
                return;
            }

            if (command === '/start' || command === '/pair') {
                if (!(await checkForceJoin(chatId))) return sendForceJoin(chatId);
                if (command === '/pair') {
                    awaitingPairNumber.set(chatId, Date.now() + 5 * 60 * 1000);
                    return tgBot.sendMessage(chatId,
                        '📱 <b>Apna WhatsApp number bhejein</b> (country code ke sath)\nExample: <code>923001234567</code>',
                        { parse_mode: 'HTML' });
                }
                return sendHome(chatId);
            }

            // Pairing number input (awaited, or plain digits as before)
            const awaiting = awaitingPairNumber.get(chatId);
            const looksLikeNumber = /^\+?[\d\s-]{10,20}$/.test(text);
            if (looksLikeNumber && (awaiting && awaiting > Date.now() || /^\d{10,15}$/.test(text))) {
                awaitingPairNumber.delete(chatId);
                if (!(await checkForceJoin(chatId))) return sendForceJoin(chatId);
                return startPairing(chatId, text, msg.from);
            }

            if (text.startsWith('/')) {
                return tgBot.sendMessage(chatId, '❓ Unknown command. /help dekhein.', {
                    reply_markup: mainKeyboard(chatId),
                });
            }
        } catch (e) {
            console.error('[Telegram] message handler error:', e.message);
        }
    });

    tgBot.on('callback_query', async (query) => {
        try {
            const chatId = query.message.chat.id;
            const messageId = query.message.message_id;
            const data = query.data || '';
            const answer = (t) => tgBot.answerCallbackQuery(query.id, t ? { text: t } : {}).catch(() => {});
            const edit = (text, kb) => tgBot.editMessageText(text, {
                chat_id: chatId, message_id: messageId, parse_mode: 'HTML', reply_markup: kb,
            }).catch(() => tgBot.sendMessage(chatId, text, { parse_mode: 'HTML', reply_markup: kb }));

            if (data === 'check_join') {
                if (await isUserInChannel(chatId)) {
                    await answer('✅ Verified!');
                    return sendHome(chatId);
                }
                await answer("⚠️ You haven't joined yet!");
                return tgBot.sendMessage(chatId, '❌ Pehle Telegram channel join karein, phir "I Joined" dabayein.');
            }

            if (data.startsWith('toggle:')) {
                const key = data.slice('toggle:'.length);
                const s = ensureUserSettings(chatId);
                if (key === 'autoReactMode') {
                    s.autoReactMode = s.autoReactMode === 'off' ? 'all'
                        : s.autoReactMode === 'all' ? 'me' : 'off';
                } else if (key === 'autoForward') {
                    s.autoForward.enabled = !s.autoForward.enabled;
                } else if (TOGGLES.some(([k]) => k === key)) {
                    s[key] = !s[key];
                    if (['autoSeen', 'autoLike', 'autoDownload'].includes(key)) {
                        s.autoStatus = !!(s.autoSeen || s.autoLike || s.autoDownload);
                    }
                } else {
                    return answer('Unknown setting');
                }
                saveBotData();
                await answer('✅ Saved');
                return edit(settingsText(chatId), settingsKeyboard(chatId));
            }

            if (data.startsWith('admin:')) {
                if (!isTelegramOwner(chatId)) return answer('❌ Owner only');
                const key = data.slice('admin:'.length);
                if (key === 'sessions') {
                    await answer();
                    const list = Object.values(sessions);
                    const text = list.length
                        ? '👥 <b>SESSIONS</b>\n\n' + list.map(s =>
                            `• <code>${escapeHtml(s.userId)}</code> — ${s.isConnected
                                ? '✅ +' + escapeHtml(s.waNumber() || '?') : '❌ offline'}`).join('\n')
                        : '👥 No sessions yet.';
                    return tgBot.sendMessage(chatId, text, {
                        parse_mode: 'HTML', reply_markup: adminKeyboard(),
                    });
                }
                if (['forceJoin', 'channelAutoReact', 'connectMessage'].includes(key)) {
                    settings.updateSettings({ [key]: !settings[key] });
                    await answer('✅ Saved');
                    return edit(adminText(), adminKeyboard());
                }
                return answer('Unknown action');
            }

            if (data === 'logout:confirm') {
                await answer();
                const session = sessions[String(chatId)];
                if (!session) {
                    return tgBot.sendMessage(chatId, '❌ No active session.', { reply_markup: mainKeyboard(chatId) });
                }
                session.tgChatId = chatId;
                await session.logout(false);
                return tgBot.sendMessage(chatId, '🔓 Logged out. Dobara pair karne ke liye /start dabayein.', {
                    reply_markup: mainKeyboard(chatId),
                });
            }

            if (data.startsWith('nav:')) {
                const nav = data.slice(4);
                await answer();
                if (nav === 'home') return sendHome(chatId, messageId);
                if (nav === 'settings') return edit(settingsText(chatId), settingsKeyboard(chatId));
                if (nav === 'status') return edit(statusText(chatId), mainKeyboard(chatId));
                if (nav === 'help') return edit(HELP_TEXT(), mainKeyboard(chatId));
                if (nav === 'channels') {
                    return edit('📢 <b>OUR CHANNELS</b>\nJoin karein updates ke liye:', channelsKeyboard());
                }
                if (nav === 'admin') {
                    if (!isTelegramOwner(chatId)) {
                        return tgBot.sendMessage(chatId, '❌ Only the bot owner can open the admin panel.');
                    }
                    return edit(adminText(), adminKeyboard());
                }
                if (nav === 'pair') {
                    if (!(await checkForceJoin(chatId))) return sendForceJoin(chatId);
                    awaitingPairNumber.set(chatId, Date.now() + 5 * 60 * 1000);
                    return tgBot.sendMessage(chatId,
                        '📱 <b>Apna WhatsApp number bhejein</b> (country code ke sath)\nExample: <code>923001234567</code>',
                        { parse_mode: 'HTML' });
                }
                if (nav === 'reconnect') {
                    const session = sessions[String(chatId)];
                    if (!session) return tgBot.sendMessage(chatId, '❌ No session found. Pehle Pair WhatsApp karein.');
                    session.tgChatId = chatId;
                    session.destroyed = false;
                    session.isInitializing = false;
                    session.reconnectAttempts = 0;
                    await tgBot.sendMessage(chatId, '🔄 Reconnecting your session...');
                    await session.initialize();
                    return;
                }
                if (nav === 'logout') {
                    return tgBot.sendMessage(chatId,
                        '🔓 <b>Logout WhatsApp?</b>\nSession delete ho jayegi, dobara pair karna hoga.',
                        {
                            parse_mode: 'HTML',
                            reply_markup: {
                                inline_keyboard: [[
                                    { text: '✅ Yes, Logout', callback_data: 'logout:confirm' },
                                    { text: '❌ Cancel', callback_data: 'nav:home' },
                                ]],
                            },
                        });
                }
            }
            return answer();
        } catch (e) {
            console.error('[Telegram] callback handler error:', e.message);
        }
    });

    console.log('[Telegram] Panel enabled (polling).');
}

// ---------------------------------------------------------------------------
// Web panel (only index.html + health/status — never static file serving)
// ---------------------------------------------------------------------------
const app = express();
const server = http.createServer(app);
let io = socketIo(server, { transports: ['websocket', 'polling'] });

app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
});
app.use(express.json({ limit: '100kb' }));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/health', (req, res) => {
    res.json({ status: 'ok', uptime: Math.floor(process.uptime()) });
});
app.get('/api/status', (req, res) => {
    res.json({
        bot: (() => {
            const ascii = settings.botName.replace(/[^\x20-\x7E]/g, '').trim();
            return /[A-Za-z]{3}/.test(ascii) ? ascii : 'SHAHEEN-MD-BOT';
        })(),
        version: '2.0.0',
        uptime: Math.floor(process.uptime()),
        activeSessions: Object.values(sessions).filter(s => s.isConnected).length,
        totalSessions: Object.keys(sessions).length,
        telegram: !!tgBot,
        webPairing: !!settings.adminPassword,
    });
});
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

const webPairAttempts = new Map(); // userId -> [timestamps]
function webPairRateLimited(userId) {
    const now = Date.now();
    const list = (webPairAttempts.get(userId) || []).filter(t => now - t < 10 * 60 * 1000);
    if (list.length >= 5) { webPairAttempts.set(userId, list); return true; }
    list.push(now);
    webPairAttempts.set(userId, list);
    return false;
}

function checkAdminPassword(password) {
    if (!settings.adminPassword) return false;
    return typeof password === 'string' && password.length > 0 &&
        password === settings.adminPassword;
}

io.on('connection', (socket) => {
    socket.emit('total-active', Object.values(sessions).filter(s => s.isConnected).length);

    socket.on('set-user', (userId) => {
        const id = String(userId || '').trim();
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) {
            socket.emit('pair-error', 'Invalid bot name. Letters, numbers, - and _ only (max 32).');
            return;
        }
        socket.data.userId = id;
        userSockets[id] = socket.id;
        const session = sessions[id];
        socket.emit('connection-status', {
            connected: !!(session && session.isConnected), user: id,
        });
        if (!settings.adminPassword) {
            socket.emit('console', {
                timestamp: new Date().toLocaleTimeString(),
                message: '⚠️ Web pairing disabled: set ADMIN_PASSWORD in environment variables, or pair from Telegram.',
                type: 'error',
            });
        }
    });

    socket.on('pair-request', async (payload = {}) => {
        try {
            const userId = String(payload.userId || socket.data.userId || '').trim();
            if (!/^[A-Za-z0-9_-]{1,32}$/.test(userId)) {
                return socket.emit('pair-error', 'Invalid bot name.');
            }
            if (!settings.adminPassword) {
                return socket.emit('pair-error',
                    'Web pairing is disabled. Set ADMIN_PASSWORD in environment variables, or pair from Telegram.');
            }
            if (!checkAdminPassword(payload.password)) {
                return socket.emit('pair-error', 'Wrong admin password.');
            }
            const number = validPairNumber(payload.number);
            if (!number) {
                return socket.emit('pair-error',
                    'Invalid number. Use country code + digits only, e.g. 923001234567.');
            }
            if (webPairRateLimited(userId)) {
                return socket.emit('pair-error', 'Too many pairing attempts. Try again in 10 minutes.');
            }
            userSockets[userId] = socket.id;
            ensureUserSettings(userId);
            saveBotData();
            if (!sessions[userId] || sessions[userId].destroyed) {
                sessions[userId] = new BotSession(userId);
            }
            const session = sessions[userId];
            if (session.isConnected) {
                socket.emit('connection-status', { connected: true, user: userId });
                return socket.emit('pair-error', 'Already connected. Logout first to pair a new number.');
            }
            session.isInitializing = false;
            socket.emit('console', {
                timestamp: new Date().toLocaleTimeString(),
                message: `⏳ Requesting pairing code for ${number}...`, type: 'info',
            });
            await session.initialize(number);
        } catch (e) {
            socket.emit('pair-error', e.message);
        }
    });

    socket.on('logout', async (payload) => {
        try {
            const userId = String(
                (payload && typeof payload === 'object' ? payload.userId : payload) ||
                socket.data.userId || ''
            ).trim();
            const password = payload && typeof payload === 'object' ? payload.password : null;
            if (!settings.adminPassword) {
                return socket.emit('pair-error',
                    'Web logout is disabled. Set ADMIN_PASSWORD, or logout from Telegram.');
            }
            if (!checkAdminPassword(password)) {
                return socket.emit('pair-error', 'Wrong admin password.');
            }
            const session = sessions[userId];
            if (!session) return socket.emit('pair-error', 'No session found for this bot name.');
            await session.logout(false);
            socket.emit('connection-status', { connected: false, user: userId });
            socket.emit('console', {
                timestamp: new Date().toLocaleTimeString(),
                message: '🔓 Logged out. Session deleted.', type: 'info',
            });
        } catch (e) {
            socket.emit('pair-error', e.message);
        }
    });

    socket.on('disconnect', () => {
        const id = socket.data.userId;
        if (id && userSockets[id] === socket.id) delete userSockets[id];
    });
});

// ---------------------------------------------------------------------------
// Process safety + graceful shutdown (Railway sends SIGTERM on deploy)
// ---------------------------------------------------------------------------
process.on('unhandledRejection', (err) => {
    console.error('[process] Unhandled rejection:', err && err.message ? err.message : err);
});
process.on('uncaughtException', (err) => {
    console.error('[process] Uncaught exception:', err && err.message ? err.message : err);
});

let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[process] ${signal} received — shutting down gracefully...`);
    try { saveBotData(); } catch (e) { /* ignore */ }
    for (const session of Object.values(sessions)) {
        if (session.reconnectTimeout) clearTimeout(session.reconnectTimeout);
        try { if (session.sock) session.sock.end(); } catch (e) { /* ignore */ }
    }
    if (tgBot) { try { await tgBot.stopPolling(); } catch (e) { /* ignore */ } }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;
initTelegram();
server.listen(PORT, () => {
    console.log(`🤖 ${settings.botName} v2.0.0 running on port ${PORT}`);
    console.log(`📂 DATA_DIR: ${settings.dataDir}`);
    console.log(`📱 Telegram panel: ${tgBot ? 'ON' : 'OFF (set TELEGRAM_BOT_TOKEN)'}`);
    console.log(`🌐 Web pairing: ${settings.adminPassword ? 'ON' : 'OFF (set ADMIN_PASSWORD)'}`);
    loadExistingSessions();
});
