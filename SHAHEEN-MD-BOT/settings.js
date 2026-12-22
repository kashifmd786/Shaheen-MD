'use strict';
/**
 * Central settings for SHAHEEN-MD-BOT.
 *
 * Sources (highest priority first):
 *   1. DATA_DIR/settings.json  (changed live from Telegram /admin, persisted)
 *   2. Environment variables   (.env locally, Railway Variables in production)
 *   3. Built-in defaults below (branding/links only — never secrets)
 *
 * Secrets (Telegram token, API keys, admin password) come ONLY from env.
 */
const fs = require('fs');
const path = require('path');

try { require('dotenv').config(); } catch (e) { /* dotenv optional at runtime */ }

const ROOT = __dirname;
const dataDir = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.join(ROOT, 'data');
// Sessions live inside the persistent volume when DATA_DIR is set (Railway),
// otherwise in ./auth_info next to the code (local runs).
const authDir = process.env.DATA_DIR
    ? path.join(dataDir, 'auth_info')
    : path.join(ROOT, 'auth_info');

const bool = (v, dflt) => {
    if (v === undefined || v === null || v === '') return dflt;
    return ['1', 'true', 'yes', 'on'].includes(String(v).trim().toLowerCase());
};

const defaults = {
    botName: process.env.BOT_NAME || '𝗦𝗛𝗔𝗛𝗘𝗘𝗡-𝗠𝗗-𝗕𝗢𝗧',
    ownerName: process.env.OWNER_NAME || '𝗠𝗨𝗛𝗔𝗠𝗠𝗔𝗗-𝗞𝗔𝗦𝗛𝗜𝗙',
    ownerNumber: (process.env.OWNER_NUMBER || '').replace(/\D/g, ''),
    prefix: process.env.PREFIX || '.',
    forceJoin: bool(process.env.FORCE_JOIN, false),
    channelAutoReact: bool(process.env.CHANNEL_AUTO_REACT, true),
    connectMessage: bool(process.env.CONNECT_MESSAGE, true),
};

const SETTINGS_FILE = path.join(dataDir, 'settings.json');
const PERSISTED_KEYS = Object.keys(defaults);

function loadPersisted() {
    try {
        if (fs.existsSync(SETTINGS_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
            const out = {};
            for (const k of PERSISTED_KEYS) {
                if (parsed[k] !== undefined) out[k] = parsed[k];
            }
            return out;
        }
    } catch (e) {
        console.error('[settings] Could not read settings.json:', e.message);
    }
    return {};
}

const settings = {
    ...defaults,
    ...loadPersisted(),

    // --- Paths ---
    dataDir,
    authDir,
    settingsFile: SETTINGS_FILE,

    // --- Secrets / env-only config (never persisted, never hardcoded) ---
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
    ownerTelegramId: (process.env.OWNER_TELEGRAM_ID || '').trim(),
    adminPassword: process.env.ADMIN_PASSWORD || '',
    giphyApiKey: process.env.GIPHY_API_KEY || '',
    imgbbApiKey: process.env.IMGBB_API_KEY || '',
    downloaderApiKey: process.env.DOWNLOADER_API_KEY || '',
    apkApiKey: process.env.APK_API_KEY || '',

    // --- Branding / channels (env-overridable, safe defaults) ---
    telegramChannelId: process.env.TELEGRAM_CHANNEL_ID || '-1001579012349',
    telegramChannelLink: process.env.TELEGRAM_CHANNEL_LINK || 'https://t.me/shaheen_dev_786',
    youtubeLink: process.env.YOUTUBE_LINK || 'https://youtube.com/@shaheentvofficial',
    whatsappChannelLink: process.env.WHATSAPP_CHANNEL_LINK || 'https://whatsapp.com/channel/0029VaC5Nk40VycCVuNq362Q',
    whatsappChannelJid: process.env.WHATSAPP_CHANNEL_JID || '120363172485933238@newsletter',
    brandImage: process.env.BRAND_IMAGE || 'https://i.ibb.co/5g8z9zv7/1778181894254.png',
};

function atomicWriteJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
}

/**
 * Update runtime settings and persist them. Mutates the exported object so
 * modules that already `require('../settings')` see the new values.
 */
function updateSettings(patch = {}) {
    for (const k of PERSISTED_KEYS) {
        if (patch[k] !== undefined) settings[k] = patch[k];
    }
    if (typeof settings.prefix !== 'string' || !settings.prefix) settings.prefix = '.';
    settings.prefix = settings.prefix.slice(0, 3);
    settings.ownerNumber = String(settings.ownerNumber || '').replace(/\D/g, '');
    const toSave = {};
    for (const k of PERSISTED_KEYS) toSave[k] = settings[k];
    try {
        atomicWriteJson(SETTINGS_FILE, toSave);
    } catch (e) {
        console.error('[settings] Could not save settings.json:', e.message);
    }
    return settings;
}

settings.updateSettings = updateSettings;
settings.atomicWriteJson = atomicWriteJson;

module.exports = settings;
