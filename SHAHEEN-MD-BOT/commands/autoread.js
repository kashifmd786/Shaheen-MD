'use strict';
const settings = require('../settings');

/** .autoread on/off — owner only. State lives in session.settings (persisted). */
async function autoreadCommand(sock, from, msg, isOwner, session, args) {
    if (!isOwner) {
        return sock.sendMessage(from, { text: '❌ Only owner can use this command.' }, { quoted: msg });
    }
    const action = (args && args[0] || '').toLowerCase();
    const s = session && session.settings;
    if (!s) return sock.sendMessage(from, { text: '❌ Session settings unavailable.' }, { quoted: msg });

    if (action === 'on') s.autoRead = true;
    else if (action === 'off') s.autoRead = false;
    else {
        return sock.sendMessage(from, {
            text: `👁️ *AUTO-READ:* ${s.autoRead ? '✅ ON' : '❌ OFF'}\n\nUsage:\n${settings.prefix}autoread on\n${settings.prefix}autoread off`
        }, { quoted: msg });
    }
    if (session.persistSettings) session.persistSettings();
    await sock.sendMessage(from, {
        text: s.autoRead ? '✅ *Auto-Read Enabled!* Messages will be marked as read.' : '❌ *Auto-Read Disabled!*'
    }, { quoted: msg });
}

/** Background handler — called from index.js for incoming messages. */
async function handleAutoread(sock, msg, userSettings) {
    try {
        if (!userSettings || !userSettings.autoRead) return;
        if (!msg || !msg.key || msg.key.fromMe) return;
        if (msg.key.remoteJid === 'status@broadcast') return;
        await sock.readMessages([msg.key]);
    } catch (e) { /* fail silently */ }
}

module.exports = autoreadCommand;
module.exports.autoreadCommand = autoreadCommand;
module.exports.handleAutoread = handleAutoread;
