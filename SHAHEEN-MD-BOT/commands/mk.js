const axios = require('axios');

// ═══════════════════════════════════════════════════════════
// 🎨 STYLISH TEXT CONVERTER
// Pehla letter BOLD, baaki SMALL CAPS
// ═══════════════════════════════════════════════════════════

// Bold characters (A-Z, a-z)
const boldMap = {
    'a': '𝐚', 'b': '𝐛', 'c': '𝐜', 'd': '𝐝', 'e': '𝐞', 'f': '𝐟', 'g': '𝐠',
    'h': '𝐡', 'i': '𝐢', 'j': '𝐣', 'k': '𝐤', 'l': '𝐥', 'm': '𝐦', 'n': '𝐧',
    'o': '𝐨', 'p': '𝐩', 'q': '𝐪', 'r': '𝐫', 's': '𝐬', 't': '𝐭', 'u': '𝐮',
    'v': '𝐯', 'w': '𝐰', 'x': '𝐱', 'y': '𝐲', 'z': '𝐳',
    'A': '𝐀', 'B': '𝐁', 'C': '𝐂', 'D': '𝐃', 'E': '𝐄', 'F': '𝐅', 'G': '𝐆',
    'H': '𝐇', 'I': '𝐈', 'J': '𝐉', 'K': '𝐊', 'L': '𝐋', 'M': '𝐌', 'N': '𝐍',
    'O': '𝐎', 'P': '𝐏', 'Q': '𝐐', 'R': '𝐑', 'S': '𝐒', 'T': '𝐓', 'U': '𝐔',
    'V': '𝐕', 'W': '𝐖', 'X': '𝐗', 'Y': '𝐘', 'Z': '𝐙'
};

// Small caps characters (a-z)
const smallCapsMap = {
    'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ꜰ', 'g': 'ɢ',
    'h': 'ʜ', 'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ', 'n': 'ɴ',
    'o': 'ᴏ', 'p': 'ᴘ', 'q': 'ǫ', 'r': 'ʀ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ',
    'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x', 'y': 'ʏ', 'z': 'ᴢ',
    'A': 'ᴀ', 'B': 'ʙ', 'C': 'ᴄ', 'D': 'ᴅ', 'E': 'ᴇ', 'F': 'ꜰ', 'G': 'ɢ',
    'H': 'ʜ', 'I': 'ɪ', 'J': 'ᴊ', 'K': 'ᴋ', 'L': 'ʟ', 'M': 'ᴍ', 'N': 'ɴ',
    'O': 'ᴏ', 'P': 'ᴘ', 'Q': 'ǫ', 'R': 'ʀ', 'S': 's', 'T': 'ᴛ', 'U': 'ᴜ',
    'V': 'ᴠ', 'W': 'ᴡ', 'X': 'x', 'Y': 'ʏ', 'Z': 'ᴢ'
};

// 🎨 Function: Pehla letter Bold + baaki Small Caps
function stylishWord(word) {
    if (!word || word.length === 0) return '';
    
    // Pehla letter bold
    const firstChar = word[0];
    const firstBold = boldMap[firstChar] || boldMap[firstChar.toLowerCase()] || firstChar;
    
    // Baaki letters small caps
    const restSmallCaps = word.slice(1).split('').map(char => {
        return smallCapsMap[char] || smallCapsMap[char.toLowerCase()] || char;
    }).join('');
    
    return firstBold + restSmallCaps;
}

// 🎨 Function: Poora sentence stylish karo
function stylishSentence(text) {
    if (!text) return '';
    return text.split(' ').map(word => {
        // Agar word mein punctuation hai to alag karo
        const match = word.match(/^([^\w]*)(\w+)([^\w]*)$/);
        if (match) {
            const [, prefix, wordOnly, suffix] = match;
            return prefix + stylishWord(wordOnly) + suffix;
        }
        return word;
    }).join(' ');
}

// ═══════════════════════════════════════════════════════════
// 🎬 SIDHU COMMAND
// ═══════════════════════════════════════════════════════════

async function sidhuCommand(sock, from, msg, q) {
    try {
        const loadEmojis = ['🎬', '⭐', '🔥'];
        for (const emoji of loadEmojis) {
            await sock.sendMessage(from, { react: { text: emoji, key: msg.key } });
        }

        // ═══════════════════════════════════════════
        // 🎬 YAHAN APNI VIDEO KA URL DAALEIN
        // ═══════════════════════════════════════════
        const SIDHU_VIDEO_URL = "https://ik.imagekit.io/amanphoto/69fa6b3f889630701f9e4da3e1780036_1790096858520.mp4";

        // ═══════════════════════════════════════════
        // 📋 SIDHU KI DETAILS
        // ═══════════════════════════════════════════
        const SIDHU_INFO = {
            name: "Sidhu Moose Wala",
            realName: "Shubhdeep Singh Sidhu",
            birthday: "11 June 1993",
            birthplace: "Moosa, Mansa, Punjab",
            country: "India 🇮🇳",
            profession: "Singer, Rapper, Actor",
            famous: "Legend of Punjabi Music",
            
            movies: [
                "Moosa Jatt (2021)",
                "Jatt Jeona Morh (2021)",
                "Teri Meri Jodi (2019)"
            ],
            
            songs: [
                "So High",
                "Legend",
                "295",
                "Same Beef",
                "Just Listen",
                "Self Made",
                "Badfella",
                "Levels"
            ],
            
            awards: [
                "Best Male Vocalist",
                "Most Popular Song",
                "Best Music Video"
            ],
            
            instagram: "@sidhu_moosewala",
            youtube: "Sidhu Moose Wala",
            spotify: "Sidhu Moose Wala",
            
            quote: "Koi kuch bhi kehnda, moose wala kalla hi aa"
        };

        // ═══════════════════════════════════════════
        // 🎨 Stylish Caption
        // ═══════════════════════════════════════════
        const caption = 
`╭━━━━━━━━━━━━━━━━⊷
├━𓊈𓆩𝗦𝗛𝗔𝗛𝗘𝗘𝗡-𝗠𝗗-𝗕𝗢𝗧𖤝︎𓆪
┆🎤 𝐒𝐈𝐃𝐇𝐔 𝐌𝐎𝐎𝐒𝐄 𝐖𝐀𝐋𝐀
╰━━━━━━━━━━━━━━━━⊷

👤 *𝐍ᴀᴍᴇ:* ${SIDHU_INFO.name}
📛 *𝐑ᴇᴀʟ 𝐍ᴀᴍᴇ:* ${SIDHU_INFO.realName}
🎂 *𝐁ɪʀᴛʜᴅᴀʏ:* ${SIDHU_INFO.birthday}
📍 *𝐁ɪʀᴛʜᴘʟᴀᴄᴇ:* ${SIDHU_INFO.birthplace}
🌍 *𝐂ᴏᴜɴᴛʀʏ:* ${SIDHU_INFO.country}
💼 *𝐏ʀᴏꜰᴇssɪᴏɴ:* ${SIDHU_INFO.profession}
⭐ *𝐅ᴀᴍᴏᴜs:* ${SIDHU_INFO.famous}

╭━━━━━━━━━━━━━━⊷
┆🎬 *𝐌ᴏᴠɪᴇs*
╰━━━━━━━━━━━━━━⊷
${SIDHU_INFO.movies.map(m => `• ${m}`).join('\n')}

╭━━━━━━━━━━━━━━⊷
┆🎵 *𝐒ᴏɴɢs*
╰━━━━━━━━━━━━━━⊷
${SIDHU_INFO.songs.map(s => `• ${s}`).join('\n')}

╭━━━━━━━━━━━━━━⊷
┆🏆 *𝐀ᴡᴀʀᴅs*
╰━━━━━━━━━━━━━━⊷
${SIDHU_INFO.awards.map(a => `• ${a}`).join('\n')}

╭━━━━━━━━━━━━━━⊷
┆🌐 *𝐒ᴏᴄɪᴀʟ 𝐌ᴇᴅɪᴀ*
╰━━━━━━━━━━━━━━⊷
📸 Instagram: ${SIDHU_INFO.instagram}
▶️ YouTube: ${SIDHU_INFO.youtube}
🎧 Spotify: ${SIDHU_INFO.spotify}

╭━━━━━━━━━━━━━━⊷
┆💬 *𝐐ᴜᴏᴛᴇ*
╰━━━━━━━━━━━━━━⊷
"${SIDHU_INFO.quote}"

> ©𝐏𝙾𝚆𝙴𝚁𝙳 𝐁𝚈 𝗦𝗛𝗔𝗛𝗘𝗘𝗡-𝗠𝗗-𝗕𝗢𝗧`;

        // ═══════════════════════════════════════════
        // 🎬 Video Send Karo
        // ═══════════════════════════════════════════
        try {
            await sock.sendMessage(from, {
                video: { url: SIDHU_VIDEO_URL },
                mimetype: "video/mp4",
                caption: caption,
                contextInfo: {
                    forwardingScore: 999,
                    isForwarded: true,
                    forwardedNewsletterMessageInfo: {
                        newsletterJid: '120363172485933238@newsletter',
                        newsletterName: '𝗦𝗛𝗔𝗛𝗘𝗘𝗡-𝗠𝗗-𝗕𝗢𝗧',
                        serverMessageId: -1
                    }
                }
            }, { quoted: msg });
        } catch (videoErr) {
            console.log('Video failed:', videoErr.message);
            
            try {
                await sock.sendMessage(from, {
                    document: { url: SIDHU_VIDEO_URL },
                    mimetype: "video/mp4",
                    fileName: "Sidhu_Moose_Wala.mp4",
                    caption: caption
                }, { quoted: msg });
            } catch (docErr) {
                await sock.sendMessage(from, { text: caption }, { quoted: msg });
            }
        }

    } catch (e) {
        console.log('SIDHU Error:', e.message);
        await sock.sendMessage(from, {
            text: `╭━━━━━━━━━━━━━━━⊷
├━𓊈𓆩𝗦𝗛𝗔𝗛𝗘𝗘𝗡-𝗠𝗗-𝗕𝗢𝗧𖤝︎𓆪
┆❌ 𝐄ʀʀᴏʀ
╰━━━━━━━━━━━━━━━⊷

⚠️ Kuch masla ho gaya.
┆Dobara try karein.

> ©𝐏𝙾𝚆𝙴𝚁𝙳 𝐁𝚈 𝗦𝗛𝗔𝗛𝗘𝗘𝗡-𝗠𝗗-𝗕𝗢𝗧`
        }, { quoted: msg });
    }
}

module.exports = sidhuCommand;