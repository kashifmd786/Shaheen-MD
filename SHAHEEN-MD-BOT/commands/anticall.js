'use strict';
const settings = require('../settings');

/** .anticall on/off — owner only, persisted in session.settings. */
async function anticallCommand(sock, from, msg, isOwner, session, args) {
    if (!isOwner) return sock.sendMessage(from, { text: '❌ Only owner can use this command.' }, { quoted: msg });
    const action = (args && args[0] || '').toLowerCase();
    if (action !== 'on' && action !== 'off') {
        return sock.sendMessage(from, {
            text: `📞 *ANTI-CALL:* ${session.settings.antiCall ? '✅ ON' : '❌ OFF'}\nUsage: ${settings.prefix}anticall on/off`
        }, { quoted: msg });
    }
    session.settings.antiCall = action === 'on';
    if (session.persistSettings) session.persistSettings();
    await sock.sendMessage(from, {
        text: action === 'on' ? '✅ Anti-Call Enabled!' : '❌ Anti-Call Disabled!'
    }, { quoted: msg });
}

module.exports = anticallCommand;
