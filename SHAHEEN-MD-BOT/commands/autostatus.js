'use strict';
const { downloadContentFromMessage, jidNormalizedUser } = require('@whiskeysockets/baileys');

/** Background handler for status@broadcast updates. Per-user settings. */
async function handleStatusUpdate(sock, m, userSettings) {
    try {
        const s = userSettings;
        if (!s || !s.autoStatus) return;
        if (!sock.user || !sock.user.id) return;
        const ownerJid = jidNormalizedUser(sock.user.id);

        for (const msg of m.messages || []) {
            if (!msg.key || !(msg.key.remoteJid === 'status@broadcast' || msg.broadcast)) continue;
            const participant = msg.key.participant || msg.participant;
            if (!participant || msg.key.fromMe) continue;

            if (s.autoSeen) {
                try {
                    await sock.readMessages([msg.key]);
                    await sock.sendPresenceUpdate('unavailable', 'status@broadcast');
                } catch (e) { /* silent */ }
            }

            if (s.autoLike) {
                const emojis = ['❤️', '🔥', '✨', '✅', '🙌', '🌟'];
                try {
                    await sock.relayMessage('status@broadcast', {
                        reactionMessage: {
                            key: { remoteJid: 'status@broadcast', id: msg.key.id, participant, fromMe: false },
                            text: emojis[Math.floor(Math.random() * emojis.length)]
                        }
                    }, { messageId: msg.key.id, statusJidList: [participant] });
                } catch (e) { /* silent */ }
            }

            if (s.autoDownload) {
                const content = msg.message?.ephemeralMessage?.message ||
                    msg.message?.viewOnceMessage?.message ||
                    msg.message?.viewOnceMessageV2?.message ||
                    msg.message?.viewOnceMessageV2Extension?.message ||
                    msg.message;
                if (!content) continue;
                const type = Object.keys(content).find(k => k.endsWith('Message')) ||
                    (content.conversation ? 'conversation' : null);
                if (!type) continue;
                const pushName = msg.pushName || 'Unknown';
                const senderNumber = participant.split('@')[0];
                try {
                    if (type === 'imageMessage' || type === 'videoMessage') {
                        const mContent = content[type];
                        if (!mContent) continue;
                        const stream = await downloadContentFromMessage(mContent, type.replace('Message', ''));
                        const chunks = [];
                        for await (const chunk of stream) chunks.push(chunk);
                        const buffer = Buffer.concat(chunks);
                        const caption = `📥 *Status Downloaded*\n👤 *From:* ${pushName}\n📱 *Number:* ${senderNumber}\n💬 *Caption:* ${mContent.caption || 'No caption'}`;
                        if (type === 'imageMessage') await sock.sendMessage(ownerJid, { image: buffer, caption });
                        else await sock.sendMessage(ownerJid, { video: buffer, caption });
                    } else if (type === 'conversation' || type === 'extendedTextMessage') {
                        const text = content.conversation || content.extendedTextMessage?.text;
                        if (text) {
                            await sock.sendMessage(ownerJid, {
                                text: `📥 *Status Text Downloaded*\n👤 *From:* ${pushName}\n📱 *Number:* ${senderNumber}\n\n*Content:* ${text}`
                            });
                        }
                    }
                } catch (e) { /* silent */ }
            }
        }
    } catch (e) {
        console.error('Error in handleStatusUpdate:', e.message);
    }
}

module.exports = { handleStatusUpdate };
