'use strict';
/** Syntax-check every .js file in the project (npm run check). */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', 'data', 'auth_info', 'tmp', 'temp', '.git']);
const files = [];

(function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.js')) files.push(full);
    }
})(ROOT);

let failed = 0;
for (const file of files.sort()) {
    try {
        execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
        console.log('OK  ', path.relative(ROOT, file));
    } catch (e) {
        failed++;
        console.error('FAIL', path.relative(ROOT, file));
        console.error(String(e.stderr || e.message));
    }
}
console.log(`\n${files.length - failed}/${files.length} files passed syntax check.`);
process.exit(failed ? 1 : 0);
