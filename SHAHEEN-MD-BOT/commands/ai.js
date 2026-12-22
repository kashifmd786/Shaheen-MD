'use strict';
const settings = require('../settings');

async function aiCommand(sock, from, msg, isOwner, session, args) {
    const p = settings.prefix;
    const action = (args && args[0] || '').toLowerCase();

    if (action === 'on' || action === 'off') {
        if (!isOwner) return sock.sendMessage(from, { text: '❌ Only owner can toggle AI auto-reply.' }, { quoted: msg });
        session.aiEnabled = action === 'on';
        if (session.persistSettings) session.persistSettings();
        return sock.sendMessage(from, {
            text: action === 'on' ? '✅ AI Auto-Reply Enabled!' : '❌ AI Auto-Reply Disabled!'
        }, { quoted: msg });
    }

    if (args && args.length > 0) {
        if (!isOwner) return sock.sendMessage(from, { text: '❌ Only owner can use this command.' }, { quoted: msg });
        const query = args.join(' ');
        try {
            await sock.sendMessage(from, { react: { text: '🤖', key: msg.key } });
            const response = await session.getAIResponse(from, query);
            await sock.sendMessage(from, { text: response }, { quoted: msg });
        } catch (e) {
            await sock.sendMessage(from, { text: '❌ AI Error: ' + e.message }, { quoted: msg });
        }
        return;
    }

    await sock.sendMessage(from, {
        text: `❌ Usage:\n${p}ai on/off - Toggle Auto-Reply (owner)\n${p}ai <query> - Ask AI something`
    }, { quoted: msg });
}

module.exports = aiCommand;
