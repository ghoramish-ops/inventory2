'use strict';

const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const packageJson = require('../package.json');
const { seedDatabase } = require('../db/seed');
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
  assert.match(csrfSetCookie, /HttpOnly/i);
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

test('declares and enforces the supported Node.js runtime', () => {
  assert.equal(packageJson.engines.node, '>=22.13.0');
});

test('health endpoints are public and tolerate malformed cookies', async () => {
  const response = await fetch(`${baseUrl}/health`, { headers: { Cookie: 'bad=%E0%A4%A' } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  const apiHealth = await fetch(`${baseUrl}/api/health`);
  assert.equal(apiHealth.status, 200);
});

test('refuses a non-loopback bind unless public access is explicitly enabled', () => {
  const result = spawnSync(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, HOST: '0.0.0.0', ALLOW_PUBLIC: 'false', DB_PATH: path.join(tempDir, 'blocked.sqlite') },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout || ''}${result.stderr || ''}`, /Refusing to bind to non-loopback host/);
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



test('POS aggregates duplicate product lines before checking stock', async () => {
  const levels = await (await fetch(`${baseUrl}/api/levels`)).json();
  const product = levels.rows.find((row) => row.tac > 0);
  const warehouses = await (await fetch(`${baseUrl}/api/warehouses`)).json();
  const warehouse = warehouses.rows.find((row) => row.code === 'TAC');
  assert.ok(product && warehouse, 'seed data should include a stocked product in TAC');
  const stockBefore = product.tac;

  const response = await api('/api/sales', {
    method: 'POST',
    body: {
      warehouse_id: warehouse.id,
      items: [
        { product_id: product.id, qty: stockBefore },
        { product_id: product.id, qty: stockBefore },
      ],
    },
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Not enough stock/);
  const after = await (await fetch(`${baseUrl}/api/levels`)).json();
  assert.equal(after.rows.find((row) => row.id === product.id).tac, stockBefore);
});

test('return quantities and status transitions cannot duplicate inventory', async () => {
  const levels = await (await fetch(`${baseUrl}/api/levels`)).json();
  const product = levels.rows.find((row) => row.tac > 0);
  const warehouses = await (await fetch(`${baseUrl}/api/warehouses`)).json();
  const warehouse = warehouses.rows.find((row) => row.code === 'TAC');
  assert.ok(product && warehouse);

  const invalid = await api('/api/returns', {
    method: 'POST',
    body: { customer_name: 'Test Customer', product_id: product.id, warehouse_id: warehouse.id, qty: 0, reason: 'Invalid quantity' },
  });
  assert.equal(invalid.status, 400);

  const created = await api('/api/returns', {
    method: 'POST',
    body: { customer_name: 'Test Customer', product_id: product.id, warehouse_id: warehouse.id, qty: 1, reason: 'Integration test return' },
  });
  assert.equal(created.status, 201);
  const returnId = (await created.json()).id;
  const before = (await (await fetch(`${baseUrl}/api/levels`)).json()).rows.find((row) => row.id === product.id).tac;

  assert.equal((await api(`/api/returns/${returnId}`, { method: 'PATCH', body: { status: 'Received' } })).status, 200);
  assert.equal((await api(`/api/returns/${returnId}`, { method: 'PATCH', body: { status: 'Restocked' } })).status, 200);
  const repeated = await api(`/api/returns/${returnId}`, { method: 'PATCH', body: { status: 'Restocked' } });
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).unchanged, true);
  const backwards = await api(`/api/returns/${returnId}`, { method: 'PATCH', body: { status: 'Requested' } });
  assert.equal(backwards.status, 409);

  const after = (await (await fetch(`${baseUrl}/api/levels`)).json()).rows.find((row) => row.id === product.id).tac;
  assert.equal(after, before + 1);
});


test('purchase receiving updates only itemized products and is idempotent', async () => {
  const products = await (await fetch(`${baseUrl}/api/products`)).json();
  const product = products.rows.find((row) => !row.archived);
  const warehouses = await (await fetch(`${baseUrl}/api/warehouses`)).json();
  const warehouse = warehouses.rows.find((row) => row.code === 'TAC');
  assert.ok(product && warehouse);

  const levelsBefore = await (await fetch(`${baseUrl}/api/levels`)).json();
  const before = levelsBefore.rows.find((row) => row.id === product.id).tac;
  const created = await api('/api/purchases', {
    method: 'POST',
    body: {
      supplier_id: product.supplier_id,
      warehouse_id: warehouse.id,
      product_id: product.id,
      qty: 2,
      unit_cost: product.cost_price,
    },
  });
  assert.equal(created.status, 201);
  const order = await created.json();
  const openOrders = await (await fetch(`${baseUrl}/api/purchases?tab=open`)).json();
  assert.equal(openOrders.rows.find((row) => row.id === order.id).item_count, 1);

  const received = await api(`/api/purchases/${order.id}`, { method: 'PATCH', body: { status: 'Received' } });
  assert.equal(received.status, 200);
  const repeated = await api(`/api/purchases/${order.id}`, { method: 'PATCH', body: { status: 'Received' } });
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).unchanged, true);
  const levelsAfter = await (await fetch(`${baseUrl}/api/levels`)).json();
  assert.equal(levelsAfter.rows.find((row) => row.id === product.id).tac, before + 2);

  const legacy = openOrders.rows.find((row) => row.item_count === 0);
  if (legacy) {
    const rejected = await api(`/api/purchases/${legacy.id}`, { method: 'PATCH', body: { status: 'Received' } });
    assert.equal(rejected.status, 409);
  }
});


test('reorder action creates an itemized purchase order for the alerted product', async () => {
  const alerts = await (await fetch(`${baseUrl}/api/alerts?status=open`)).json();
  const alert = alerts.rows[0];
  assert.ok(alert, 'seed data should include an open stock alert');
  const before = (await (await fetch(`${baseUrl}/api/levels`)).json()).rows.find((row) => row.id === alert.product_id).tac;

  const created = await api(`/api/alerts/${alert.id}/reorder`, { method: 'POST', body: {} });
  assert.equal(created.status, 201);
  const result = await created.json();
  const orders = await (await fetch(`${baseUrl}/api/purchases?tab=open`)).json();
  const order = orders.rows.find((row) => row.po_number === result.po_number);
  assert.ok(order);
  assert.equal(order.item_count, 1);

  const received = await api(`/api/purchases/${order.id}`, { method: 'PATCH', body: { status: 'Received' } });
  assert.equal(received.status, 200);
  const after = (await (await fetch(`${baseUrl}/api/levels`)).json()).rows.find((row) => row.id === alert.product_id).tac;
  assert.equal(after, before + result.qty);
});


test('rejects impossible business dates instead of persisting malformed values', async () => {
  const products = await (await fetch(`${baseUrl}/api/products`)).json();
  const product = products.rows[0];
  const warehouses = await (await fetch(`${baseUrl}/api/warehouses`)).json();
  const warehouse = warehouses.rows[0];
  const badPurchase = await api('/api/purchases', {
    method: 'POST',
    body: {
      supplier_id: product.supplier_id,
      warehouse_id: warehouse.id,
      product_id: product.id,
      qty: 1,
      unit_cost: product.cost_price,
      due_date: '2026-02-30',
    },
  });
  assert.equal(badPurchase.status, 400);
  assert.match((await badPurchase.json()).error, /real date/);

  const badQuote = await api('/api/quotes', {
    method: 'POST',
    body: { customer_name: 'Date Test', note: 'Invalid date test', total: 10, valid_until: '2026-02-30' },
  });
  assert.equal(badQuote.status, 400);
  assert.match((await badQuote.json()).error, /real date/);
});


test('seed routine does not duplicate a database after its last product is removed', () => {
  const seedPath = path.join(tempDir, 'seed-guard.sqlite');
  const seedDb = new DatabaseSync(seedPath);
  seedDb.exec(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));
  seedDb.prepare('INSERT INTO warehouses (code, name, city, manager_name, capacity_units) VALUES (?, ?, ?, ?, ?)').run('TEST', 'Test Warehouse', 'Test City', 'Test Manager', 100);

  const result = seedDatabase(seedDb, { force: false });
  assert.deepEqual(result, { seeded: false, reason: 'already_populated' });
  assert.equal(seedDb.prepare('SELECT COUNT(*) AS count FROM warehouses').get().count, 1);
  seedDb.close();
});


test('backup export includes every persisted business table', async () => {
  const response = await fetch(`${baseUrl}/api/backup/export`);
  assert.equal(response.status, 200);
  const backup = await response.json();
  const tables = [
    'settings', 'warehouses', 'categories', 'brands', 'suppliers', 'products',
    'product_variants', 'stock_levels', 'stock_alerts', 'stock_movements',
    'customers', 'sales', 'sale_items', 'quotes', 'invoices', 'returns',
    'purchase_orders', 'purchase_order_items', 'pnl_monthly', 'notifications', 'bookmarks',
  ];
  for (const table of tables) {
    const key = table === 'settings' ? 'settings' : table;
    assert.ok(Object.hasOwn(backup, key), `backup should include ${key}`);
    if (key !== 'settings') assert.ok(Array.isArray(backup[key]), `${key} should be an array`);
  }
});


test('brand sales and stock totals are not multiplied by warehouse joins', async () => {
  const products = (await (await fetch(`${baseUrl}/api/products`)).json()).rows;
  const brands = (await (await fetch(`${baseUrl}/api/brands`)).json()).rows;
  for (const brand of brands) {
    const matching = products.filter((product) => product.brand_id === brand.id);
    const expectedUnits = matching.reduce((sum, product) => sum + product.on_hand, 0);
    const expectedSales = matching.reduce((sum, product) => sum + product.sold_30d * product.retail_price, 0);
    assert.equal(brand.product_count, matching.length);
    assert.equal(brand.on_hand, expectedUnits);
    assert.ok(Math.abs(brand.sales_30d - expectedSales) < 0.01);
  }
});


test('sales period filters use the actual current day and seven-day window', async () => {
  const all = await (await fetch(`${baseUrl}/api/sales?period=all`)).json();
  const today = await (await fetch(`${baseUrl}/api/sales?period=today`)).json();
  const sevenDays = await (await fetch(`${baseUrl}/api/sales?period=7d`)).json();
  const todayKey = new Date().toISOString().slice(0, 10);
  const cutoff = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  assert.deepEqual(today.rows.map((row) => row.id), all.rows.filter((row) => row.created_at.slice(0, 10) === todayKey).map((row) => row.id));
  assert.deepEqual(sevenDays.rows.map((row) => row.id), all.rows.filter((row) => row.created_at.slice(0, 10) >= cutoff).map((row) => row.id));
});

test('missing resource updates and invalid stock adjustments return client errors', async () => {
  const warehouses = await (await fetch(`${baseUrl}/api/warehouses`)).json();
  const warehouse = warehouses.rows[0];
  const adjustment = await api('/api/movements/adjust', {
    method: 'POST',
    body: { product_id: 999999, warehouse_id: warehouse.id, new_qty: 3 },
  });
  assert.equal(adjustment.status, 400);
  const products = await (await fetch(`${baseUrl}/api/products`)).json();
  const product = products.rows[0];
  const transfer = await api('/api/movements/transfer', {
    method: 'POST',
    body: { product_id: product.id, from_warehouse_id: warehouse.id, to_warehouse_id: 999999, qty: 1 },
  });
  assert.equal(transfer.status, 400);
  assert.equal((await api('/api/variants/999999', { method: 'PATCH', body: { qty: 2 } })).status, 404);
  assert.equal((await api('/api/quotes/999999', { method: 'PATCH', body: { status: 'Sent' } })).status, 404);
  assert.equal((await api('/api/invoices/999999', { method: 'PATCH', body: { status: 'Paid' } })).status, 404);
});

test('a quote can be converted into an invoice only once', async () => {
  const created = await api('/api/quotes', {
    method: 'POST',
    body: { customer_name: 'Conversion Test', note: 'One invoice only', total: 125 },
  });
  assert.equal(created.status, 201);
  const quote = await created.json();
  const first = await api(`/api/quotes/${quote.id}/convert`, { method: 'POST', body: {} });
  assert.equal(first.status, 201);
  const second = await api(`/api/quotes/${quote.id}/convert`, { method: 'POST', body: {} });
  assert.equal(second.status, 409);
  const invoices = await (await fetch(`${baseUrl}/api/invoices`)).json();
  assert.equal(invoices.rows.filter((invoice) => invoice.quote_id === quote.id).length, 1);
});


test('dashboard margin is calculated from current-month sales, not seeded P&L data', async () => {
  const levels = await (await fetch(`${baseUrl}/api/levels`)).json();
  const product = levels.rows.find((row) => row.tac > 0);
  const warehouses = await (await fetch(`${baseUrl}/api/warehouses`)).json();
  const warehouse = warehouses.rows.find((row) => row.code === 'TAC');
  assert.ok(product && warehouse);

  const sale = await api('/api/sales', {
    method: 'POST',
    body: { warehouse_id: warehouse.id, items: [{ product_id: product.id, qty: 1 }] },
  });
  assert.equal(sale.status, 201);

  const month = new Date().toISOString().slice(0, 7);
  const salesSummary = await (await fetch(`${baseUrl}/api/sales?period=all`)).json();
  const sales = salesSummary.rows.filter((row) => row.created_at.slice(0, 7) === month);
  const revenue = sales.reduce((sum, row) => sum + row.subtotal * (1 - row.discount_pct / 100), 0);
  const grossProfit = sales.reduce((sum, row) => sum + row.subtotal * (1 - row.discount_pct / 100) - row.cost_total, 0);
  const expected = revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(1)) : 0;
  assert.equal(salesSummary.kpis.revenue, Number(salesSummary.rows.reduce((sum, row) => sum + row.subtotal * (1 - row.discount_pct / 100), 0).toFixed(2)));
  const dashboard = await (await fetch(`${baseUrl}/api/dashboard`)).json();
  assert.equal(dashboard.marginPct, expected);
});


test('malformed JSON receives a 400 client error', async () => {
  const response = await fetch(`${baseUrl}/api/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalid',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Invalid JSON request body.' });
});

test('empty database returns real zero metrics and empty collections', async () => {
  const emptyDb = new DatabaseSync(dbPath);
  emptyDb.exec(`
    DELETE FROM sale_items;
    DELETE FROM sales;
    DELETE FROM stock_movements;
    DELETE FROM stock_alerts;
    DELETE FROM stock_levels;
    DELETE FROM product_variants;
    DELETE FROM returns;
    DELETE FROM purchase_order_items;
    DELETE FROM purchase_orders;
    DELETE FROM invoices;
    DELETE FROM quotes;
    DELETE FROM products;
    DELETE FROM pnl_monthly;
  `);
  emptyDb.close();

  const response = await fetch(`${baseUrl}/api/dashboard`);
  assert.equal(response.status, 200);
  const dashboard = await response.json();
  assert.equal(dashboard.totalUnits, 0);
  assert.equal(dashboard.valueAtCost, 0);
  assert.equal(dashboard.retailValue, 0);
  assert.equal(dashboard.salesToday, 0);
  assert.equal(dashboard.salesTodayOrders, 0);
  assert.equal(dashboard.marginPct, 0);
  assert.deepEqual(dashboard.sales7d, []);
  assert.deepEqual(dashboard.inOutTrend, []);
  assert.deepEqual(dashboard.bestSellers, []);
  assert.deepEqual(dashboard.nextToRestock, []);
  assert.deepEqual(dashboard.latestMovements, []);
  assert.equal(Object.hasOwn(dashboard, 'sparkline'), false);
  assert.ok(dashboard.warehouses.every((warehouse) => warehouse.units === 0 && warehouse.sharePct === 0));
});
