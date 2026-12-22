'use strict';
async function publicCommand(sock, from, msg, isOwner, session) {
    if (!isOwner) return sock.sendMessage(from, { text: '❌ ᴏɴʟʏ ᴏᴡɴᴇʀ ᴄᴀɴ ᴜsᴇ ᴛʜɪs ᴄᴏᴍᴍᴀɴᴅ.' }, { quoted: msg });
    session.isPublic = true;
    if (session.persistSettings) session.persistSettings();
    await sock.sendMessage(from, { text: '🌍 ʙᴏᴛ ɪs ɴᴏᴡ ɪɴ ᴘᴜʙʟɪᴄ ᴍᴏᴅᴇ. ᴇᴠᴇʀʏᴏɴᴇ ᴄᴀɴ ᴜsᴇ ɪᴛ.' }, { quoted: msg });
}
module.exports = publicCommand;
