'use strict';
const settings = require('../settings');

function formatUptime(sec) {
    sec = Math.floor(sec);
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const parts = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m) parts.push(`${m}m`);
    parts.push(`${s}s`);
    return parts.join(' ');
}

function menuText() {
    const p = settings.prefix;
    const line = (cmds) => cmds.map(c => `┃ ⋄ ${p}${c}`).join('\n');
    return (
`╭━━━〔 ${settings.botName} 〕━━━┈⊷
┃ 👑 *Owner:* ${settings.ownerName}
┃ ⚙️ *Prefix:* [ ${p} ]
┃ ⏱️ *Uptime:* ${formatUptime(process.uptime())}
╰━━━━━━━━━━━━━━━━━━┈⊷

╭━━〔 🤖 *GENERAL* 〕━━┈⊷
${line(['menu', 'alive', 'ping', 'uptime', 'owner', 'settings', 'age <DD/MM/YYYY>', 'calc <expression>'])}
╰━━━━━━━━━━━━━━━━━━┈⊷

╭━━〔 📥 *DOWNLOADERS* 〕━━┈⊷
${line(['song <name/link>', 'video <name/link>', 'movie <name>', 'naat <name>', 'tiktok <link>', 'insta <link>', 'instagram <link>', 'facebook <link>', 'apk <app name>', 'gdrive <link>'])}
╰━━━━━━━━━━━━━━━━━━┈⊷

╭━━〔 🛠️ *TOOLS* 〕━━┈⊷
${line(['translate <text> <lang>', 'wikipedia <query>', 'imagesearch <query>', 'api <query>', 'base64 <encode/decode> <text>', 'qrcode <text>', 'qrscan (reply to QR image)', 'ss <url>', 'dp <number>', 'imgtourl (reply to image)', 'resize (reply to image)', 'upscale (reply to image)', 'remini (reply to image)', 'vv (reply to view-once)', 'jid', 'wa <number>', 'mf <query>', 'mk <text>'])}
╰━━━━━━━━━━━━━━━━━━┈⊷

╭━━〔 🕌 *ISLAMIC* 〕━━┈⊷
${line(['quran <surah>', 'prayer <city>', 'dua', 'islamicdate', 'qibla <city>', 'hajj'])}
╰━━━━━━━━━━━━━━━━━━┈⊷

╭━━〔 👥 *GROUP (Admin)* 〕━━┈⊷
${line(['groupinfo', 'antilink on/off/kick', 'antistatus on/off', 'accept', 'kickoffline'])}
╰━━━━━━━━━━━━━━━━━━┈⊷

╭━━〔 👑 *OWNER ONLY* 〕━━┈⊷
${line(['public', 'private', 'ai on/off', 'anticall on/off', 'antidelete on/off', 'autoread on/off', 'autoreacts on/me/off', 'autoforward on/off/add/list', 'status on/off'])}
╰━━━━━━━━━━━━━━━━━━┈⊷

> © POWERED BY ${settings.botName}`
    );
}

async function menuCommand(sock, from, msg) {
    const text = menuText();
    try {
        await sock.sendMessage(from, { image: { url: settings.brandImage }, caption: text }, { quoted: msg });
    } catch (e) {
        await sock.sendMessage(from, { text }, { quoted: msg });
    }
}

async function aliveCommand(sock, from, msg) {
    await sock.sendMessage(from, {
        text: `✅ *${settings.botName} is Alive!*\n⏱️ Uptime: ${formatUptime(process.uptime())}\n⚙️ Prefix: [ ${settings.prefix} ]\n💡 Type ${settings.prefix}menu for all commands.`
    }, { quoted: msg });
}

async function uptimeCommand(sock, from, msg) {
    await sock.sendMessage(from, {
        text: `⏱️ *Bot Uptime:* ${formatUptime(process.uptime())}`
    }, { quoted: msg });
}

async function settingsCommand(sock, from, msg, session) {
    const s = (session && session.settings) || {};
    const on = (v) => v ? '✅ ON' : '❌ OFF';
    const react = s.autoReactMode && s.autoReactMode !== 'off'
        ? `✅ ON (${s.autoReactMode})` : '❌ OFF';
    const text =
`╭━━━〔 ⚙️ *MY SETTINGS* 〕━━━┈⊷
┃ 🌍 Mode: ${s.isPublic === false ? '🔐 Private' : '🌍 Public'}
┃ 🤖 AI Auto-Reply: ${on(s.aiEnabled)}
┃ 📞 Anti-Call: ${on(s.antiCall)}
┃ 🗑️ Anti-Delete: ${on(s.antiDelete)}
┃ 👁️ Auto-Read: ${on(s.autoRead)}
┃ 🎭 Auto-React: ${react}
┃ 📢 Auto-Forward: ${on(s.autoForward && s.autoForward.enabled)}
┃ 👀 Status Seen: ${on(s.autoSeen)}
┃ ❤️ Status Like: ${on(s.autoLike)}
┃ 📥 Status Download: ${on(s.autoDownload)}
╰━━━━━━━━━━━━━━━━━━┈⊷
💡 Change these from Telegram: /settings
> ${settings.botName}`;
    await sock.sendMessage(from, { text }, { quoted: msg });
}

module.exports = { menuCommand, aliveCommand, uptimeCommand, settingsCommand, menuText, formatUptime };
