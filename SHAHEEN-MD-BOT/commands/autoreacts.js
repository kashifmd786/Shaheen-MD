'use strict';
/**
 * Auto-React (per user — state in session.settings.autoReactMode):
 *   .autoreacts on   -> react to all messages
 *   .autoreacts me   -> react only to owner's own posts
 *   .autoreacts off  -> disabled
 */
const settings = require('../settings');
const REACT_EMOJIS = ['❤️', '👍', '🔥', '👏', '😮', '😂', '🙌', '✨', '⭐', '✅', '🤖', '⚡', '🌟', '💯', '🌈', '💎', '👑', '🎉', '🧿', '🍀'];
const FOOTER = `╰➣© POWERED BY ${settings.botName}`;

async function autoreactsCommand(sock, from, msg, isOwner, session, args) {
    if (!isOwner) {
        return sock.sendMessage(from, { text: `❌ *ACCESS DENIED*\nSirf bot owner hi yeh command use kar sakta hai.\n${FOOTER}` }, { quoted: msg });
    }
    const p = settings.prefix;
    const action = (args && args[0] || '').toLowerCase();
    const s = session.settings;

    if (action === 'on' || action === 'all') s.autoReactMode = 'all';
    else if (action === 'me') s.autoReactMode = 'me';
    else if (action === 'off') s.autoReactMode = 'off';
    else {
        return sock.sendMessage(from, {
            text: `🎭 *AUTO-REACTS SETTINGS*\n📌 *Mode:* ${s.autoReactMode || 'off'}\n\n💡 *Usage:*\n• ${p}autoreacts on — Sab par react\n• ${p}autoreacts me — Sirf aapke posts par\n• ${p}autoreacts off — Band kare\n${FOOTER}`
        }, { quoted: msg });
    }
    if (session.persistSettings) session.persistSettings();
    const label = s.autoReactMode === 'all' ? '✅ *AUTO-REACTS: ON* (sab messages)'
        : s.autoReactMode === 'me' ? '👤 *AUTO-REACTS: ME MODE* (sirf aapke posts)'
        : '❌ *AUTO-REACTS: OFF*';
    await sock.sendMessage(from, { text: `${label}\n${FOOTER}` }, { quoted: msg });
}

async function handleAutoreact(sock, message, userSettings) {
    try {
        const mode = userSettings && userSettings.autoReactMode;
        if (!mode || mode === 'off') return false;
        const content = message.message?.conversation ||
            message.message?.extendedTextMessage?.text ||
            message.message?.imageMessage?.caption || '';
        if (content.trim().startsWith(settings.prefix)) return false;
        if (mode === 'me' && !message.key.fromMe) return false;
        const emoji = REACT_EMOJIS[Math.floor(Math.random() * REACT_EMOJIS.length)];
        await sock.sendMessage(message.key.remoteJid, { react: { text: emoji, key: message.key } });
        return true;
    } catch (e) {
        return false;
    }
}

module.exports = autoreactsCommand;
module.exports.autoreactsCommand = autoreactsCommand;
module.exports.handleAutoreact = handleAutoreact;
