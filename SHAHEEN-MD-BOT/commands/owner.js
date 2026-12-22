'use strict';
const settings = require('../settings');

async function ownerCommand(sock, from, msg) {
    const lines = [
        `👤 *BOT OWNER:* ${settings.ownerName}`,
        settings.ownerNumber ? `📱 *NUMBER:* +${settings.ownerNumber}` : null,
        `🔗 *OFFICIAL WHATSAPP CHANNEL:*`,
        `> *${settings.whatsappChannelLink}*`,
        `📢 *TELEGRAM:* ${settings.telegramChannelLink}`,
    ].filter(Boolean);
    await sock.sendMessage(from, { text: lines.join('\n') }, { quoted: msg });
}

module.exports = ownerCommand;
