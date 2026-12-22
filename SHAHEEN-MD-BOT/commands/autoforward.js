'use strict';
/**
 * Auto-Forward (per user — state in session.settings.autoForward):
 *   .autoforward on/off       Forwarding toggle
 *   .autoforward add          Add current group
 *   .autoforward del <#>      Remove group by list number
 *   .autoforward list         Show groups
 * Forwards the owner's own WhatsApp channel posts to the listed groups.
 */
const settings = require('../settings');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const FOOTER = `╰➣© POWERED BY ${settings.botName}`;

function ensureConfig(session) {
    if (!session.settings.autoForward || typeof session.settings.autoForward !== 'object') {
        session.settings.autoForward = { enabled: false, groups: [] };
    }
    if (!Array.isArray(session.settings.autoForward.groups)) session.settings.autoForward.groups = [];
    return session.settings.autoForward;
}

async function autoforwardCommand(sock, from, msg, isOwner, session, args) {
    if (!isOwner) {
        return sock.sendMessage(from, { text: `❌ *ACCESS DENIED*\nSirf bot owner hi yeh command use kar sakta hai.\n${FOOTER}` }, { quoted: msg });
    }
    const p = settings.prefix;
    const action = (args && args[0] || '').toLowerCase();
    const config = ensureConfig(session);
    const save = () => { if (session.persistSettings) session.persistSettings(); };
    const reply = (text) => sock.sendMessage(from, { text: `${text}\n${FOOTER}` }, { quoted: msg });

    if (action === 'on') {
        config.enabled = true; save();
        return reply(`✅ *AUTOFORWARD: ON*\n📢 Channel posts ${config.groups.length} groups mein auto forward hongi.\n➕ Group add: ${p}autoforward add (group mein likhein)`);
    }
    if (action === 'off') {
        config.enabled = false; save();
        return reply('❌ *AUTOFORWARD: OFF*\nGroups ki list save rehti hai.');
    }
    if (action === 'add') {
        if (!from.endsWith('@g.us')) return reply(`⚠️ *GROUP MEIN USE KAREIN*\nUs group mein jayein jahan forward karna hai, phir likhein: ${p}autoforward add`);
        if (config.groups.includes(from)) return reply('⚠️ *PEHLE SE ADDED*\nYeh group list mein maujood hai.');
        config.groups.push(from); save();
        return reply(`✅ *GROUP ADDED!*\n📊 Total groups: ${config.groups.length}\n👀 List: ${p}autoforward list`);
    }
    if (action === 'del' || action === 'remove' || action === 'delete') {
        const idx = parseInt(args[1], 10) - 1;
        if (isNaN(idx) || idx < 0 || idx >= config.groups.length) {
            return reply(`⚠️ *SAHI NUMBER DALEIN*\nPehle ${p}autoforward list dekhein, phir: ${p}autoforward del 1`);
        }
        const removed = config.groups.splice(idx, 1); save();
        return reply(`🗑️ *GROUP REMOVED*\n➖ ${removed[0].split('@')[0]}\n📊 Baqi groups: ${config.groups.length}`);
    }
    if (action === 'list') {
        if (!config.groups.length) return reply(`📭 *LIST KHALI HAI*\nGroup mein jaake likhein: ${p}autoforward add`);
        let listText = '';
        for (let i = 0; i < config.groups.length; i++) {
            let name = config.groups[i].split('@')[0];
            try {
                const meta = await sock.groupMetadata(config.groups[i]);
                if (meta && meta.subject) name = meta.subject;
            } catch (e) { /* keep jid */ }
            listText += `${i + 1}. ${name}\n`;
        }
        return reply(`📋 *FORWARD GROUPS (${config.groups.length})*\n${listText}🗑️ Delete: ${p}autoforward del <number>`);
    }
    return reply(`📢 *AUTOFORWARD SETTINGS*\n📌 *Status:* ${config.enabled ? '✅ ON' : '❌ OFF'}\n📊 *Groups:* ${config.groups.length}\n\n💡 *Usage:*\n• ${p}autoforward on/off\n• ${p}autoforward add (group mein)\n• ${p}autoforward del 1\n• ${p}autoforward list`);
}

async function handleAutoforward(sock, message, channelJid, userSettings) {
    try {
        const config = userSettings && userSettings.autoForward;
        if (!config || !config.enabled || !Array.isArray(config.groups) || !config.groups.length) return false;
        if (!channelJid || message.key.remoteJid !== channelJid) return false;
        if (!message.key.fromMe) return false; // only the posting session forwards
        const m = message.message || {};
        const isRealPost = m.imageMessage || m.videoMessage || m.conversation || m.extendedTextMessage;
        if (!isRealPost || m.reactionMessage || m.protocolMessage) return false;

        let ok = 0;
        for (const groupJid of config.groups) {
            try {
                await sock.sendMessage(groupJid, { forward: message });
                ok++;
            } catch (e) { /* continue with next group */ }
            await sleep(2000 + Math.floor(Math.random() * 3000));
        }
        console.log(`[autoforward] Forwarded to ${ok}/${config.groups.length} groups`);
        return true;
    } catch (e) {
        console.error('Autoforward error:', e.message);
        return false;
    }
}

module.exports = autoforwardCommand;
module.exports.autoforwardCommand = autoforwardCommand;
module.exports.handleAutoforward = handleAutoforward;
