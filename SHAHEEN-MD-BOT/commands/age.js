'use strict';
const settings = require('../settings');

/** .age DD/MM/YYYY  (also accepts DD-MM-YYYY, YYYY-MM-DD, DD.MM.YYYY) */
async function ageCommand(sock, from, msg, q) {
    const p = settings.prefix;
    const input = (q || '').trim();
    const m = input.match(/^(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{1,4})$/);
    if (!m) {
        return sock.sendMessage(from, {
            text: `🎂 *AGE CALCULATOR*\n\nUsage: ${p}age DD/MM/YYYY\nExample: ${p}age 15/08/2000`
        }, { quoted: msg });
    }
    let [, a, b, c] = m.map(Number);
    let day, month, year;
    if (String(m[1]).length === 4) { year = a; month = b; day = c; }
    else { day = a; month = b; year = c; }
    if (year < 100) year += year > 30 ? 1900 : 2000;

    const dob = new Date(year, month - 1, day);
    const now = new Date();
    if (isNaN(dob.getTime()) || dob.getDate() !== day || dob.getMonth() !== month - 1 || dob > now) {
        return sock.sendMessage(from, { text: '❌ Invalid date. Example: ' + p + 'age 15/08/2000' }, { quoted: msg });
    }

    let years = now.getFullYear() - dob.getFullYear();
    let months = now.getMonth() - dob.getMonth();
    let days = now.getDate() - dob.getDate();
    if (days < 0) {
        months--;
        days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    }
    if (months < 0) { years--; months += 12; }

    const totalDays = Math.floor((now - dob) / 86400000);
    let nextBirthday = new Date(now.getFullYear(), month - 1, day);
    if (nextBirthday <= now) nextBirthday = new Date(now.getFullYear() + 1, month - 1, day);
    const daysToBirthday = Math.ceil((nextBirthday - now) / 86400000);

    const text =
        `🎂 *AGE CALCULATOR*\n` +
        `━━━━━━━━━━━━━━━\n` +
        `📅 *Date of Birth:* ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}\n` +
        `🎉 *Age:* ${years} years, ${months} months, ${days} days\n` +
        `📆 *Total Days:* ${totalDays.toLocaleString()}\n` +
        `🎁 *Next Birthday:* in ${daysToBirthday} day${daysToBirthday === 1 ? '' : 's'}\n` +
        `━━━━━━━━━━━━━━━\n> ${settings.botName}`;
    await sock.sendMessage(from, { text }, { quoted: msg });
}

module.exports = ageCommand;
