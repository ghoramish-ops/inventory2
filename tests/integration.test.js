'use strict';

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const port = 32000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'horalo-test-'));
const dbPath = path.join(tempDir, 'integration.sqlite');
let server;
let cookie = '';
let csrfToken = '';

async function waitForServer() {
  const deadline = Date.now() + 20000;
  let lastError;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Server exited early with code ${server.exitCode}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) {
        const setCookie = response.headers.get('set-cookie') || '';
        cookie = setCookie.split(';')[0];
        return response.json();
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server did not become healthy: ${lastError || 'timeout'}`);
}

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.method && options.method !== 'GET') {
    headers.Cookie = cookie;
    headers['X-CSRF-Token'] = csrfToken;
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return response;
}

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DB_PATH: dbPath, NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  server.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  const health = await waitForServer().catch((error) => {
    throw new Error(`${error.message}\n${stderr}`);
  });
  assert.equal(health.ok, true);
  const tokenResponse = await fetch(`${baseUrl}/api/csrf-token`);
  const tokenData = await tokenResponse.json();
  const csrfSetCookie = tokenResponse.headers.get('set-cookie') || '';
  cookie = csrfSetCookie.split(';')[0];
  csrfToken = tokenData.csrfToken;
  assert.equal(typeof csrfToken, 'string');
  assert.ok(csrfToken.length >= 32);
});

after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise((resolve) => {
      server.once('exit', resolve);
      setTimeout(resolve, 2000).unref();
    });
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('serves dashboard directly with no login and security headers', async () => {
  const response = await fetch(`${baseUrl}/dashboard`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/html/);
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(response.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  const html = await response.text();
  assert.match(html, /id="main-content"/);
  assert.doesNotMatch(html, /type="password"/i);
});

test('health, dashboard and all core read APIs return valid JSON', async () => {
  const routes = [
    '/api/health', '/api/dashboard', '/api/levels', '/api/alerts',
    '/api/products', '/api/categories', '/api/brands', '/api/variants',
    '/api/movements', '/api/warehouses', '/api/bins', '/api/sales',
    '/api/customers', '/api/quotes', '/api/invoices', '/api/returns',
    '/api/purchases', '/api/suppliers', '/api/reports/pnl',
    '/api/reports/valuation', '/api/settings', '/api/notifications',
    '/api/bookmarks', '/api/backup/export',
  ];
  for (const route of routes) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200, `${route} should return 200`);
    assert.ok(response.headers.get('content-type')?.includes('application/json'), `${route} should return JSON`);
    await response.json();
  }
  const dashboard = await (await fetch(`${baseUrl}/api/dashboard`)).json();
  assert.ok(dashboard.totalUnits > 0);
  assert.equal(dashboard.warehouses.length, 3);
});

test('rejects state-changing requests without CSRF and accepts valid token', async () => {
  const rejected = await fetch(`${baseUrl}/api/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ route: '/dashboard', label: 'Dashboard' }),
  });
  assert.equal(rejected.status, 403);

  const accepted = await api('/api/bookmarks', {
    method: 'POST',
    body: { route: '/dashboard', label: 'Dashboard integration test' },
  });
  assert.equal(accepted.status, 201);
  const rows = await (await api('/api/bookmarks')).json();
  assert.ok(rows.rows.some((row) => row.label === 'Dashboard integration test'));
});

test('settings update persists and invalid export returns a safe 404', async () => {
  const updated = await api('/api/settings', {
    method: 'PATCH',
    body: { theme: 'dark', palette: 'indigo' },
  });
  assert.equal(updated.status, 200);
  const settings = await updated.json();
  assert.equal(settings.theme, 'dark');
  assert.equal(settings.palette, 'indigo');

  const missing = await fetch(`${baseUrl}/api/export/not-a-real-export`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'Unknown export entity.' });
});

test('CSV export is available and has a safe attachment type', async () => {
  const response = await fetch(`${baseUrl}/api/export/products`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/csv/);
  assert.match(response.headers.get('content-disposition') || '', /attachment/);
  assert.match(await response.text(), /SKU,Product,Category,Brand/);
});
