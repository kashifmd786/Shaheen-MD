'use strict';
const settings = require('../settings');

/**
 * .status — auto status seen/like/download toggles (owner only).
 * State lives in session.settings (persisted per user in bot_data.json).
 */
async function statusCommand(sock, from, msg, isOwner, session, args) {
    if (!isOwner) return sock.sendMessage(from, { text: '❌ Only owner can use this command.' }, { quoted: msg });
    const s = session.settings;
    const p = settings.prefix;
    const action = (args && args[0] || '').toLowerCase();
    const val = (args && args[1] || '').toLowerCase();
    const save = () => { if (session.persistSettings) session.persistSettings(); };
    const reply = (text) => sock.sendMessage(from, { text }, { quoted: msg });

    const syncMaster = () => { s.autoStatus = !!(s.autoSeen || s.autoLike || s.autoDownload); };

    if (!action) {
        return reply(
`╭━━━〔 📊 *STATUS SETTINGS* 〕━━━┈⊷
┃ ⋄ Auto Seen: ${s.autoSeen ? '✅' : '❌'}
┃ ⋄ Auto Like: ${s.autoLike ? '✅' : '❌'}
┃ ⋄ Auto Download: ${s.autoDownload ? '✅' : '❌'}
╰━━━━━━━━━━━━━━━━━━┈⊷

*Commands:*
${p}status on/off - Toggle All
${p}status seen on/off
${p}status like on/off
${p}status download on/off`);
    }

    if (action === 'on' || action === 'off') {
        const v = action === 'on';
        s.autoSeen = v; s.autoLike = v; s.autoDownload = v; syncMaster(); save();
        return reply(v ? '✅ *ALL STATUS FEATURES: ON*' : '❌ *ALL STATUS FEATURES: OFF*');
    }

    const map = { seen: 'autoSeen', like: 'autoLike', download: 'autoDownload' };
    if (map[action] && (val === 'on' || val === 'off')) {
        s[map[action]] = val === 'on';
        syncMaster(); save();
        const label = action[0].toUpperCase() + action.slice(1);
        return reply(`${val === 'on' ? '✅' : '❌'} *Auto ${label}: ${val.toUpperCase()}*`);
    }

    return reply(`❌ Usage:\n${p}status on/off\n${p}status seen/like/download on/off`);
}

module.exports = statusCommand;
