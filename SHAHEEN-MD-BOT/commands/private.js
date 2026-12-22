'use strict';
async function privateCommand(sock, from, msg, isOwner, session) {
    if (!isOwner) return sock.sendMessage(from, { text: '❌ ᴏɴʟʏ ᴏᴡɴᴇʀ ᴄᴀɴ ᴜsᴇ ᴛʜɪs ᴄᴏᴍᴍᴀɴᴅ.' }, { quoted: msg });
    session.isPublic = false;
    if (session.persistSettings) session.persistSettings();
    await sock.sendMessage(from, { text: '🔐 ʙᴏᴛ ɪs ɴᴏᴡ ɪɴ ᴘʀɪᴠᴀᴛᴇ ᴍᴏᴅᴇ. ᴏɴʟʏ ᴛʜᴇ ᴏᴡɴᴇʀ ᴄᴀɴ ᴜsᴇ ɪᴛ.' }, { quoted: msg });
}
module.exports = privateCommand;
