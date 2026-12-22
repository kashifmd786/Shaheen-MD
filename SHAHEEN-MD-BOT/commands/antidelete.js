'use strict';
/**
 * Anti-Delete (per user — toggle in session.settings.antiDelete).
 * Stores recent incoming messages in memory (bounded, expiring) and
 * reports deleted ones to the session owner's own chat.
 */
const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const settings = require('../settings');

const MAX_STORED = 500;                 // per process, across sessions
const EXPIRY_MS = 6 * 60 * 60 * 1000;   // 6 hours
const messageStore = new Map();         // `${userId}:${msgId}` -> entry

function tempDir() {
    const dir = path.join(settings.dataDir, 'tmp', 'antidelete');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function prune() {
    const now = Date.now();
    for (const [key, entry] of messageStore) {
        if (now - entry.ts > EXPIRY_MS) {
            if (entry.mediaPath) fs.promises.unlink(entry.mediaPath).catch(() => {});
            messageStore.delete(key);
        }
    }
    while (messageStore.size > MAX_STORED) {
        const oldestKey = messageStore.keys().next().value;
        const oldest = messageStore.get(oldestKey);
        if (oldest && oldest.mediaPath) fs.promises.unlink(oldest.mediaPath).catch(() => {});
        messageStore.delete(oldestKey);
    }
}

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
}

async function antideleteCommand(sock, from, msg, isOwner, session, args) {
    if (!isOwner) return sock.sendMessage(from, { text: '❌ Only owner can use this command.' }, { quoted: msg });
    const p = settings.prefix;
    const action = (args && args[0] || '').toLowerCase();
    if (action !== 'on' && action !== 'off') {
        return sock.sendMessage(from, {
            text: `🗑️ *ANTI-DELETE:* ${session.settings.antiDelete ? '✅ Enabled' : '❌ Disabled'}\n\n${p}antidelete on - Enable\n${p}antidelete off - Disable`
        }, { quoted: msg });
    }
    session.settings.antiDelete = action === 'on';
    if (session.persistSettings) session.persistSettings();
    await sock.sendMessage(from, { text: `*Antidelete ${action === 'on' ? 'enabled' : 'disabled'}*` }, { quoted: msg });
}

async function storeMessage(message, userSettings, userId) {
    try {
        if (!userSettings || !userSettings.antiDelete) return;
        if (!message.key || !message.key.id || message.key.fromMe) return;
        const msg = message.message?.ephemeralMessage?.message ||
            message.message?.viewOnceMessage?.message ||
            message.message?.viewOnceMessageV2?.message ||
            message.message;
        if (!msg || msg.protocolMessage || msg.reactionMessage) return;

        let content = '';
        let mediaType = '';
        let mediaPath = '';
        const mediaKinds = [
            ['imageMessage', 'image', 'jpg'],
            ['stickerMessage', 'sticker', 'webp'],
            ['videoMessage', 'video', 'mp4'],
            ['audioMessage', 'audio', 'mp3'],
        ];
        if (msg.conversation) content = msg.conversation;
        else if (msg.extendedTextMessage?.text) content = msg.extendedTextMessage.text;
        else {
            for (const [key, kind, ext] of mediaKinds) {
                if (msg[key]) {
                    mediaType = kind;
                    content = msg[key].caption || '';
                    const stream = await downloadContentFromMessage(msg[key], kind);
                    const buffer = await streamToBuffer(stream);
                    mediaPath = path.join(tempDir(), `${userId}-${message.key.id}.${ext}`);
                    await fs.promises.writeFile(mediaPath, buffer);
                    break;
                }
            }
        }
        if (!content && !mediaType) return;

        prune();
        messageStore.set(`${userId}:${message.key.id}`, {
            content,
            mediaType,
            mediaPath,
            sender: message.key.participant || message.key.remoteJid,
            ts: Date.now(),
        });
    } catch (e) { /* silent */ }
}

async function handleMessageRevocation(sock, revocationMessage, userSettings, userId) {
    try {
        if (!userSettings || !userSettings.antiDelete) return;
        const proto = revocationMessage.message && revocationMessage.message.protocolMessage;
        if (!proto || !proto.key || !proto.key.id) return;
        if (!sock.user || !sock.user.id) return;

        const key = `${userId}:${proto.key.id}`;
        const original = messageStore.get(key);
        if (!original) return;
        messageStore.delete(key);

        const ownerNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';
        const deletedBy = revocationMessage.key.participant || revocationMessage.key.remoteJid;
        if (deletedBy === ownerNumber) return;

        const senderName = original.sender.split('@')[0];
        let report =
`╭━━━〔 🗑️ *ANTI-DELETE REPORT* 〕━━━┈⊷
┃ 👤 *Sender:* @${senderName}
┃ 🗑️ *Deleted By:* @${deletedBy.split('@')[0]}
┃ 🕒 *Time:* ${new Date().toLocaleTimeString()}
┃ 📂 *Type:* ${original.mediaType || 'Text'}
╰━━━━━━━━━━━━━━━━━━┈⊷`;
        if (original.content) report += `\n\n📝 *Message Content:*\n${original.content}`;

        await sock.sendMessage(ownerNumber, { text: report, mentions: [deletedBy, original.sender] });

        if (original.mediaType && original.mediaPath && fs.existsSync(original.mediaPath)) {
            const caption = `*Deleted ${original.mediaType}* from @${senderName}`;
            const opts = { caption, mentions: [original.sender] };
            if (original.mediaType === 'image') await sock.sendMessage(ownerNumber, { image: { url: original.mediaPath }, ...opts });
            else if (original.mediaType === 'sticker') await sock.sendMessage(ownerNumber, { sticker: { url: original.mediaPath }, mentions: [original.sender] });
            else if (original.mediaType === 'video') await sock.sendMessage(ownerNumber, { video: { url: original.mediaPath }, ...opts });
            else if (original.mediaType === 'audio') await sock.sendMessage(ownerNumber, { audio: { url: original.mediaPath }, mimetype: 'audio/mp4', mentions: [original.sender] });
            setTimeout(() => fs.promises.unlink(original.mediaPath).catch(() => {}), 5000).unref();
        }
    } catch (e) { /* silent */ }
}

module.exports = antideleteCommand;
module.exports.antideleteCommand = antideleteCommand;
module.exports.storeMessage = storeMessage;
module.exports.handleMessageRevocation = handleMessageRevocation;
