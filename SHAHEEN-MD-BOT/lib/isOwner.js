const settings = require('../settings');

function isOwner(senderId) {
    if (!settings.ownerNumber || !senderId) return false;
    return senderId.split('@')[0].split(':')[0] === settings.ownerNumber;
}

module.exports = isOwner;
