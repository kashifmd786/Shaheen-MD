const { downloadContentFromMessage, jidNormalizedUser } = require('@whiskeysockets/baileys');

async function vvCommand(sock, from, msg, q) {
    // 🎬 Loading reactions
    const loadEmojis = ['⏳', '🔓', '👁️'];
    for (const emoji of loadEmojis) {
        try {
            await sock.sendMessage(from, { react: { text: emoji, key: msg.key } });
        } catch {}
    }

    // ✅ Quoted check
    const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    if (!quoted) return;

    // ✅ Media type detect
    const viewOnce = quoted.viewOnceMessageV2 || quoted.viewOnceMessage;
    const message = viewOnce ? viewOnce.message : quoted;
    const vType = Object.keys(message)[0];

    if (!['imageMessage', 'videoMessage', 'audioMessage'].includes(vType)) return;

    // ✅ Download
    try {
        const stream = await downloadContentFromMessage(
            message[vType],
            vType.replace('Message', '')
        );

        let buffer = Buffer.from([]);
        for await (const chunk of stream) {
            buffer = Buffer.concat([buffer, chunk]);
        }

        // ✅ Bot ke DM mein bhejo (bina caption)
        const ownerDM = jidNormalizedUser(sock.user.id);

        if (vType === 'imageMessage') {
            await sock.sendMessage(ownerDM, { image: buffer });
        } else if (vType === 'videoMessage') {
            await sock.sendMessage(ownerDM, { video: buffer });
        } else if (vType === 'audioMessage') {
            await sock.sendMessage(ownerDM, { audio: buffer, mimetype: 'audio/mp4' });
        }

    } catch (e) {
        console.log('VV Error:', e.message);
    }
}

module.exports = vvCommand;