'use strict';
const settings = require('../settings');

/**
 * Safe arithmetic evaluator (recursive descent, no eval).
 * Supports + - * / % ^ parentheses, decimals, unary minus, constants pi/e.
 */
function evaluate(expr) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
        const ch = expr[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (/[0-9.]/.test(ch)) {
            let num = '';
            while (i < expr.length && /[0-9.]/.test(expr[i])) num += expr[i++];
            const val = parseFloat(num);
            if (isNaN(val)) throw new Error('Invalid number: ' + num);
            tokens.push({ t: 'num', v: val });
            continue;
        }
        if (/[a-z]/i.test(ch)) {
            let word = '';
            while (i < expr.length && /[a-z]/i.test(expr[i])) word += expr[i++];
            const w = word.toLowerCase();
            if (w === 'pi') tokens.push({ t: 'num', v: Math.PI });
            else if (w === 'e') tokens.push({ t: 'num', v: Math.E });
            else throw new Error('Unknown name: ' + word);
            continue;
        }
        if ('+-*/%^()'.includes(ch)) { tokens.push({ t: ch }); i++; continue; }
        throw new Error('Invalid character: ' + ch);
    }
    if (!tokens.length) throw new Error('Empty expression');

    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseExpr() {
        let v = parseTerm();
        while (peek() && (peek().t === '+' || peek().t === '-')) {
            const op = next().t;
            const r = parseTerm();
            v = op === '+' ? v + r : v - r;
        }
        return v;
    }
    function parseTerm() {
        let v = parsePower();
        while (peek() && ['*', '/', '%'].includes(peek().t)) {
            const op = next().t;
            const r = parsePower();
            if (op === '*') v *= r;
            else if (op === '/') { if (r === 0) throw new Error('Division by zero'); v /= r; }
            else { if (r === 0) throw new Error('Division by zero'); v %= r; }
        }
        return v;
    }
    function parsePower() {
        const base = parseUnary();
        if (peek() && peek().t === '^') {
            next();
            return Math.pow(base, parsePower()); // right-associative
        }
        return base;
    }
    function parseUnary() {
        if (peek() && peek().t === '-') { next(); return -parseUnary(); }
        if (peek() && peek().t === '+') { next(); return parseUnary(); }
        return parseAtom();
    }
    function parseAtom() {
        const tok = next();
        if (!tok) throw new Error('Unexpected end of expression');
        if (tok.t === 'num') return tok.v;
        if (tok.t === '(') {
            const v = parseExpr();
            if (!peek() || peek().t !== ')') throw new Error('Missing closing bracket');
            next();
            return v;
        }
        throw new Error('Unexpected token: ' + tok.t);
    }

    const result = parseExpr();
    if (pos !== tokens.length) throw new Error('Invalid expression');
    if (!isFinite(result)) throw new Error('Result is not a finite number');
    return result;
}

async function calcCommand(sock, from, msg, q) {
    const p = settings.prefix;
    const expr = (q || '').trim();
    if (!expr) {
        return sock.sendMessage(from, {
            text: `🧮 *CALCULATOR*\n\nUsage: ${p}calc 25*4+10\nSupports: + - * / % ^ ( ) pi e\nExample: ${p}calc (100-20)/4`
        }, { quoted: msg });
    }
    try {
        const result = evaluate(expr);
        const pretty = Number.isInteger(result) ? String(result) : String(Math.round(result * 1e10) / 1e10);
        await sock.sendMessage(from, { text: `🧮 *${expr}* = *${pretty}*` }, { quoted: msg });
    } catch (e) {
        await sock.sendMessage(from, { text: `❌ ${e.message}\nExample: ${p}calc (100-20)/4` }, { quoted: msg });
    }
}

module.exports = calcCommand;
module.exports.evaluate = evaluate;
