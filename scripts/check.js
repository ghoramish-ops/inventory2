'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const files = ['server.js', 'playwright.config.js'];
function collectJavaScript(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collectJavaScript(fullPath);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(fullPath);
  }
}
for (const directory of ['db', 'public/js', 'tests', 'scripts']) collectJavaScript(directory);

let failed = false;
for (const file of [...new Set(files)]) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(result.stderr || result.stdout || ('Syntax check failed: ' + file + '\n'));
  }
}
if (failed) process.exitCode = 1;
else process.stdout.write('Syntax checks passed for ' + new Set(files).size + ' JavaScript files.\n');
