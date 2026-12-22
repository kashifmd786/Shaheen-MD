const settings = require('../settings');
module.exports = {
    channelInfo: {
        contextInfo: {
            forwardingScore: 999,
            isForwarded: true,
            forwardedNewsletterMessageInfo: {
                newsletterJid: settings.whatsappChannelJid,
                newsletterName: settings.botName,
                serverMessageId: -1
            }
        }
    }
};
