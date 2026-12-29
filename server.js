'use strict';

const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
if (nodeMajor < 22 || (nodeMajor === 22 && nodeMinor < 13)) {
  throw new Error('Node.js 22.13.0 or newer is required; running ' + process.versions.node + '.');
}

require('dotenv').config();
const crypto = require('node:crypto');
const path = require('node:path');
const net = require('node:net');
const express = require('express');
const { getDb, runInTransaction } = require('./db/database');
const { seedDatabase } = require('./db/seed');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = (process.env.HOST || '').trim() || '127.0.0.1';
const allowPublic = String(process.env.ALLOW_PUBLIC || '').toLowerCase() === 'true';

function isLoopbackHost(host) {
  const rawHost = String(host).toLowerCase();
  const normalized = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  if (normalized === 'localhost') return true;
  const version = net.isIP(normalized);
  if (version === 6) return normalized === '::1';
  if (version === 4) return Number(normalized.split('.')[0]) === 127;
  return false;
}

if (!isLoopbackHost(HOST) && !allowPublic) {
  throw new Error('Refusing to bind to non-loopback host "' + HOST + '" without ALLOW_PUBLIC=true. This app has no authentication.');
}
const BODY_LIMIT = process.env.BODY_LIMIT || '1mb';
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60000;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX) || 300;

const db = getDb();
seedDatabase(db, { force: false });

function getActorName() {
  const settings = db.prepare('SELECT profile_name FROM workspace_settings WHERE id=1').get();
  return sanitizeStr(settings && settings.profile_name, 100) || 'System';
}

app.disable('x-powered-by');
app.use(express.json({ limit: BODY_LIMIT }));
app.use(express.urlencoded({ extended: false, limit: BODY_LIMIT }));
app.use((req, res, next) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {};
  next();
});

// Security headers (strict CSP, no unsafe-inline scripts)
app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
});

// Simple cookie parser (no extra dependency)
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    let v;
    try { v = decodeURIComponent(rawValue); } catch (_) { v = rawValue; }
    out[k] = v;
  }
  return out;
}

// CSRF token middleware (double-submit cookie, no auth/session)
const CSRF_COOKIE = 'horalo_csrf';
app.use((req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  let token = cookies[CSRF_COOKIE];
  if (!token || token.length < 32) {
    token = crypto.randomBytes(24).toString('hex');
    res.setHeader(
      'Set-Cookie',
      `${CSRF_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`
    );
  }
  req.csrfToken = token;
  next();
});

// Sliding-window rate limiter per IP
const rateBuckets = new Map();
app.use('/api/', (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || 'local';
  const now = Date.now();
  let bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start > RATE_LIMIT_WINDOW_MS) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  if (bucket.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: 'Too many requests. Please slow down.' });
  }
  next();
});

// Verify CSRF token on mutating API calls
function verifyCsrf(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const headerToken = req.headers['x-csrf-token'];
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[CSRF_COOKIE];
  if (!headerToken || !cookieToken || headerToken !== cookieToken) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token.' });
  }
  next();
}

// Helpers
function createReference(prefix) {
  return prefix + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
}

function sanitizeStr(val, max = 200) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}
function toPosInt(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : fallback;
}
function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function toNonNegNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.max(0, Number(n.toFixed(2))) : fallback;
}
function csvCell(val) {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
function sendCsv(res, filename, headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const r of rows) lines.push(r.map(csvCell).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines.join('\r\n'));
}
function recalcAlertsForProduct(productId) {
  const p = db.prepare('SELECT id, reorder_point FROM products WHERE id = ?').get(productId);
  if (!p) return;
  const sum = db.prepare('SELECT COALESCE(SUM(qty),0) AS total FROM stock_levels WHERE product_id = ?').get(productId).total;
  const open = db.prepare("SELECT id FROM stock_alerts WHERE product_id = ? AND status IN ('open','snoozed')").get(productId);
  if (sum === 0) {
    if (open) {
      db.prepare("UPDATE stock_alerts SET severity='out', status='open', note='Out of stock across all warehouses.', updated_at=datetime('now') WHERE id=?").run(open.id);
    } else {
      db.prepare("INSERT INTO stock_alerts (product_id, status, severity, note) VALUES (?, 'open', 'out', 'Out of stock across all warehouses.')").run(productId);
    }
  } else if (sum < p.reorder_point) {
    if (open) {
      db.prepare("UPDATE stock_alerts SET severity='low', note=?, updated_at=datetime('now') WHERE id=?").run(`Total stock (${sum}) is below reorder point (${p.reorder_point}).`, open.id);
    } else {
      db.prepare("INSERT INTO stock_alerts (product_id, status, severity, note) VALUES (?, 'open', 'low', ?)").run(productId, `Total stock (${sum}) is below reorder point (${p.reorder_point}).`);
    }
  } else if (open) {
    db.prepare("UPDATE stock_alerts SET status='resolved', updated_at=datetime('now') WHERE id=?").run(open.id);
  }
}

function getWarehouseFilterId(whParam) {
  if (!whParam || whParam === 'all') return null;
  const row = db.prepare('SELECT id FROM warehouses WHERE code = ? OR id = ?').get(String(whParam).toUpperCase(), Number(whParam) || -1);
  return row ? row.id : null;
}

// Public static files
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// Health endpoints are intentionally public and read-only.
function healthHandler(req, res) {
  res.json({ ok: true, service: 'horalo-clone', authRequired: false, ts: new Date().toISOString() });
}
app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

// API routes
app.get('/api/csrf-token', (req, res) => {
  res.json({ csrfToken: req.csrfToken });
});

app.use('/api/', verifyCsrf);

// Global search (Ctrl+K)
app.get('/api/search', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80);
  if (!q) return res.json({ products: [], customers: [], orders: [] });
  const like = `%${q}%`;
  const products = db.prepare(`
    SELECT p.id, p.sku, p.name, p.retail_price,
      (SELECT COALESCE(SUM(sl.qty),0) FROM stock_levels sl WHERE sl.product_id = p.id) AS on_hand
    FROM products p WHERE p.archived = 0 AND (p.name LIKE ? OR p.sku LIKE ?) LIMIT 8
  `).all(like, like);
  const customers = db.prepare(`
    SELECT id, name, email, account_type, city FROM customers
    WHERE name LIKE ? OR email LIKE ? OR city LIKE ? LIMIT 6
  `).all(like, like, like);
  const orders = db.prepare(`
    SELECT id, po_number, status, total_cost FROM purchase_orders
    WHERE po_number LIKE ? OR items_summary LIKE ? LIMIT 5
  `).all(like, like);
  res.json({ products, customers, orders });
});

// Dashboard aggregate
app.get('/api/dashboard', (req, res) => {
  const whId = getWarehouseFilterId(req.query.warehouse);
  const whStats = db.prepare(`
    SELECT w.id, w.code, w.name, w.capacity_units,
      COALESCE(SUM(sl.qty),0) AS units,
      COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost
    FROM warehouses w
    LEFT JOIN stock_levels sl ON sl.warehouse_id = w.id
    LEFT JOIN products p ON p.id = sl.product_id AND p.archived = 0
    GROUP BY w.id ORDER BY w.id
  `).all();

  const totalUnitsAll = whStats.reduce((s, w) => s + w.units, 0);
  const scopedStock = whId
    ? db.prepare(`
        SELECT COALESCE(SUM(sl.qty),0) AS units,
               COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost,
               COALESCE(SUM(sl.qty * p.retail_price),0) AS at_retail
        FROM stock_levels sl JOIN products p ON p.id = sl.product_id
        WHERE p.archived = 0 AND sl.warehouse_id = ?
      `).get(whId)
    : db.prepare(`
        SELECT COALESCE(SUM(sl.qty),0) AS units,
               COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost,
               COALESCE(SUM(sl.qty * p.retail_price),0) AS at_retail
        FROM stock_levels sl JOIN products p ON p.id = sl.product_id
        WHERE p.archived = 0
      `).get();

  const salesTodayRow = db.prepare(`
    SELECT COALESCE(SUM(total),0) AS total, COUNT(*) AS cnt FROM sales
    WHERE substr(created_at,1,10) = date('now')
    ${whId ? 'AND warehouse_id = ?' : ''}
  `).get(...(whId ? [whId] : []));

  const sales7d = db.prepare(`
    SELECT substr(created_at,1,10) AS day, ROUND(SUM(total),2) AS revenue, COUNT(*) AS orders
    FROM sales WHERE substr(created_at,1,10) >= date('now','-6 days')
    ${whId ? 'AND warehouse_id = ?' : ''}
    GROUP BY day ORDER BY day DESC
  `).all(...(whId ? [whId] : [])).reverse();

  const bestSellers = db.prepare(`
    SELECT p.id, p.sku, p.name, p.sold_30d, p.color, p.retail_price
    FROM products p WHERE p.archived = 0 AND p.sold_30d > 0
    ORDER BY p.sold_30d DESC LIMIT 6
  `).all();

  const nextToRestock = db.prepare(`
    SELECT p.id, p.sku, p.name, p.reorder_point, p.daily_velocity,
      s.name AS supplier_name,
      COALESCE(SUM(sl.qty),0) AS on_hand
    FROM products p
    JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN stock_levels sl ON sl.product_id = p.id
    WHERE p.archived = 0
    GROUP BY p.id
    HAVING on_hand < p.reorder_point
    ORDER BY on_hand ASC, (CASE WHEN p.daily_velocity > 0 THEN on_hand / p.daily_velocity ELSE 999 END) ASC
    LIMIT 5
  `).all();

  const latestMovements = db.prepare(`
    SELECT m.id, m.movement_type, m.qty_delta, m.reference, m.created_at,
      p.name AS product_name, w.code AS warehouse_code
    FROM stock_movements m
    JOIN products p ON p.id = m.product_id
    JOIN warehouses w ON w.id = m.warehouse_id
    ${whId ? 'WHERE m.warehouse_id = ?' : ''}
    ORDER BY m.created_at DESC, m.id DESC LIMIT 6
  `).all(...(whId ? [whId] : []));

  const byCategory = db.prepare(`
    SELECT c.id, c.name, c.color,
      COALESCE(SUM(sl.qty),0) AS units,
      COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id AND p.archived = 0
    LEFT JOIN stock_levels sl ON sl.product_id = p.id ${whId ? 'AND sl.warehouse_id = ?' : ''}
    GROUP BY c.id ORDER BY at_cost DESC
  `).all(...(whId ? [whId] : []));

  const marginRow = db.prepare(`
    SELECT
      COALESCE(SUM(subtotal * (1 - discount_pct / 100.0) - cost_total),0) AS gp,
      COALESCE(SUM(subtotal * (1 - discount_pct / 100.0)),0) AS rev
    FROM sales WHERE substr(created_at,1,7) = strftime('%Y-%m', 'now')
  `).get();
  const marginPct = marginRow && marginRow.rev > 0 ? Number(((marginRow.gp / marginRow.rev) * 100).toFixed(1)) : 0;

  const openAlertsCount = db.prepare("SELECT COUNT(*) AS cnt FROM stock_alerts WHERE status = 'open'").get().cnt;

  const inOutTrend = db.prepare(`
    SELECT substr(created_at,1,10) AS day,
      SUM(CASE WHEN qty_delta > 0 THEN qty_delta ELSE 0 END) AS units_in,
      SUM(CASE WHEN qty_delta < 0 THEN ABS(qty_delta) ELSE 0 END) AS units_out
    FROM stock_movements ${whId ? 'WHERE warehouse_id = ?' : ''}
    GROUP BY day ORDER BY day DESC LIMIT 10
  `).all(...(whId ? [whId] : [])).reverse();

  res.json({
    totalUnits: scopedStock.units,
    valueAtCost: Number(scopedStock.at_cost.toFixed(2)),
    retailValue: Number(scopedStock.at_retail.toFixed(2)),
    salesToday: Number(salesTodayRow.total.toFixed(2)),
    salesTodayOrders: salesTodayRow.cnt,
    marginPct,
    openAlertsCount,
    warehouses: whStats.map((w) => ({
      ...w,
      sharePct: totalUnitsAll > 0 ? Math.round((w.units / totalUnitsAll) * 100) : 0,
    })),
    sales7d,
    sales7dTotal: Number(sales7d.reduce((s, d) => s + d.revenue, 0).toFixed(2)),
    inOutTrend,
    bestSellers,
    nextToRestock,
    latestMovements,
    byCategory,
  });
});

// Stock levels
app.get('/api/levels', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80);
  const category = sanitizeStr(req.query.category || '', 60);
  const status = sanitizeStr(req.query.status || 'all', 20);
  const sort = sanitizeStr(req.query.sort || 'soonest', 30);

  let rows = db.prepare(`
    SELECT p.id, p.sku, p.name, p.reorder_point, p.daily_velocity, p.color, p.icon,
      c.name AS category_name,
      COALESCE(MAX(CASE WHEN w.code='TAC' THEN sl.qty END),0) AS tac,
      COALESCE(MAX(CASE WHEN w.code='BOI' THEN sl.qty END),0) AS boi,
      COALESCE(MAX(CASE WHEN w.code='FLG' THEN sl.qty END),0) AS flg,
      COALESCE(SUM(sl.qty),0) AS on_hand
    FROM products p
    JOIN categories c ON c.id = p.category_id
    LEFT JOIN stock_levels sl ON sl.product_id = p.id
    LEFT JOIN warehouses w ON w.id = sl.warehouse_id
    WHERE p.archived = 0
    GROUP BY p.id
  `).all();

  rows = rows.map((r) => {
    const daysLeft = r.daily_velocity > 0 ? Math.round(r.on_hand / r.daily_velocity) : 999;
    const st = r.on_hand === 0 ? 'out' : (r.on_hand < r.reorder_point ? 'low' : 'healthy');
    return { ...r, days_left: daysLeft, status: st };
  });

  const counts = {
    all: rows.length,
    low: rows.filter((r) => r.status === 'low').length,
    out: rows.filter((r) => r.status === 'out').length,
    healthy: rows.filter((r) => r.status === 'healthy').length,
  };

  if (q) {
    const lq = q.toLowerCase();
    rows = rows.filter((r) => r.name.toLowerCase().includes(lq) || r.sku.toLowerCase().includes(lq));
  }
  if (category && category !== 'all') rows = rows.filter((r) => r.category_name === category);
  if (status !== 'all') rows = rows.filter((r) => r.status === status);

  if (sort === 'soonest') rows.sort((a, b) => a.days_left - b.days_left);
  else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'low_qty') rows.sort((a, b) => a.on_hand - b.on_hand);
  else if (sort === 'high_qty') rows.sort((a, b) => b.on_hand - a.on_hand);

  res.json({ rows, counts });
});

// Stock alerts
app.get('/api/alerts', (req, res) => {
  const status = sanitizeStr(req.query.status || 'open', 20);
  const allRows = db.prepare(`
    SELECT a.id, a.product_id, a.status, a.severity, a.note, a.snoozed_until, a.updated_at,
      p.sku, p.name, p.reorder_point, p.daily_velocity, p.cost_price,
      s.id AS supplier_id, s.name AS supplier_name,
      COALESCE(MAX(CASE WHEN w.code='TAC' THEN sl.qty END),0) AS tac,
      COALESCE(MAX(CASE WHEN w.code='BOI' THEN sl.qty END),0) AS boi,
      COALESCE(MAX(CASE WHEN w.code='FLG' THEN sl.qty END),0) AS flg,
      COALESCE(SUM(sl.qty),0) AS on_hand
    FROM stock_alerts a
    JOIN products p ON p.id = a.product_id
    JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN stock_levels sl ON sl.product_id = p.id
    LEFT JOIN warehouses w ON w.id = sl.warehouse_id
    GROUP BY a.id
    ORDER BY (CASE WHEN a.severity='out' THEN 0 ELSE 1 END), on_hand ASC
  `).all();

  const counts = {
    open: allRows.filter((r) => r.status === 'open').length,
    snoozed: allRows.filter((r) => r.status === 'snoozed').length,
    resolved: allRows.filter((r) => r.status === 'resolved').length,
  };
  const rows = status === 'all' ? allRows : allRows.filter((r) => r.status === status);
  res.json({ rows, counts });
});

app.patch('/api/alerts/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const status = sanitizeStr(req.body.status || '', 20);
  if (!['open', 'snoozed', 'resolved'].includes(status)) {
    return res.status(400).json({ error: 'Invalid alert status.' });
  }
  const existing = db.prepare('SELECT id FROM stock_alerts WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Alert not found.' });
  const snoozedUntil = status === 'snoozed' ? new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) : null;
  db.prepare("UPDATE stock_alerts SET status=?, snoozed_until=?, updated_at=datetime('now') WHERE id=?").run(status, snoozedUntil, id);
  res.json({ ok: true, id, status });
});

app.post('/api/alerts/:id/reorder', (req, res) => {
  const id = toPosInt(req.params.id);
  const alert = db.prepare(`
    SELECT a.id, a.product_id, p.name, p.supplier_id, p.cost_price, p.reorder_point
    FROM stock_alerts a JOIN products p ON p.id = a.product_id WHERE a.id = ?
  `).get(id);
  if (!alert) return res.status(404).json({ error: 'Alert not found.' });
  if (!alert.supplier_id) return res.status(409).json({ error: 'Assign a supplier to this product before reordering.' });
  const qty = Math.max(alert.reorder_point * 2, 12);
  const tac = db.prepare("SELECT id FROM warehouses WHERE code='TAC'").get();
  const poNum = createReference('PO');
  const due = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  runInTransaction(db, () => {
    const poInfo = db.prepare(`
      INSERT INTO purchase_orders (po_number, supplier_id, warehouse_id, status, due_date, items_summary, units_total, total_cost)
      VALUES (?, ?, ?, 'Ordered', ?, ?, ?, ?)
    `).run(poNum, alert.supplier_id, tac.id, due, `${alert.name} × ${qty}`, qty, Number((qty * alert.cost_price).toFixed(2)));
    db.prepare('INSERT INTO purchase_order_items (purchase_order_id, product_id, qty, unit_cost) VALUES (?, ?, ?, ?)').run(Number(poInfo.lastInsertRowid), alert.product_id, qty, alert.cost_price);
    db.prepare("UPDATE stock_alerts SET status='resolved', note=?, updated_at=datetime('now') WHERE id=?").run(`Reordered on ${poNum} (${qty} units).`, id);
    db.prepare("INSERT INTO notifications (title, body, severity, link_route) VALUES (?, ?, 'good', '/purchases')").run(`Created ${poNum}`, `Ordered ${qty} × ${alert.name} for Tacoma DC.`);
  });
  res.status(201).json({ ok: true, po_number: poNum, qty });
});

app.post('/api/alerts/reorder-all', (req, res) => {
  const openAlerts = db.prepare(`
    SELECT a.id, a.product_id, p.name, p.supplier_id, p.cost_price, p.reorder_point
    FROM stock_alerts a JOIN products p ON p.id = a.product_id WHERE a.status = 'open' AND p.supplier_id IS NOT NULL
  `).all();
  if (!openAlerts.length) return res.json({ ok: true, created: 0 });
  const tac = db.prepare("SELECT id FROM warehouses WHERE code='TAC'").get();
  const created = [];
  runInTransaction(db, () => {
    for (const a of openAlerts) {
      const qty = Math.max(a.reorder_point * 2, 12);
      const poNum = createReference('PO');
      const due = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
      const poInfo = db.prepare(`
        INSERT INTO purchase_orders (po_number, supplier_id, warehouse_id, status, due_date, items_summary, units_total, total_cost)
        VALUES (?, ?, ?, 'Ordered', ?, ?, ?, ?)
      `).run(poNum, a.supplier_id, tac.id, due, `${a.name} × ${qty}`, qty, Number((qty * a.cost_price).toFixed(2)));
      db.prepare('INSERT INTO purchase_order_items (purchase_order_id, product_id, qty, unit_cost) VALUES (?, ?, ?, ?)').run(Number(poInfo.lastInsertRowid), a.product_id, qty, a.cost_price);
      db.prepare("UPDATE stock_alerts SET status='resolved', note=?, updated_at=datetime('now') WHERE id=?").run(`Bulk reordered on ${poNum}.`, a.id);
      created.push(poNum);
    }
  });
  res.status(201).json({ ok: true, created: created.length, orders: created });
});

// Products CRUD
app.get('/api/products', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80);
  const category = sanitizeStr(req.query.category || '', 60);
  const brand = sanitizeStr(req.query.brand || '', 60);
  const sort = sanitizeStr(req.query.sort || 'name', 30);
  const archived = req.query.archived === '1' ? 1 : 0;

  let rows = db.prepare(`
    SELECT p.*, c.name AS category_name, b.name AS brand_name, s.name AS supplier_name,
      COALESCE(SUM(sl.qty),0) AS on_hand
    FROM products p
    JOIN categories c ON c.id = p.category_id
    JOIN brands b ON b.id = p.brand_id
    JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN stock_levels sl ON sl.product_id = p.id
    WHERE p.archived = ?
    GROUP BY p.id
  `).all(archived);

  if (q) {
    const lq = q.toLowerCase();
    rows = rows.filter((r) => r.name.toLowerCase().includes(lq) || r.sku.toLowerCase().includes(lq) || r.brand_name.toLowerCase().includes(lq));
  }
  if (category && category !== 'all') rows = rows.filter((r) => r.category_name === category);
  if (brand && brand !== 'all') rows = rows.filter((r) => r.brand_name === brand);

  if (sort === 'price_desc') rows.sort((a, b) => b.retail_price - a.retail_price);
  else if (sort === 'stock_desc') rows.sort((a, b) => b.on_hand - a.on_hand);
  else if (sort === 'newest') rows.sort((a, b) => b.id - a.id);
  else rows.sort((a, b) => a.name.localeCompare(b.name));

  res.json({ rows });
});

app.post('/api/products', (req, res) => {
  const sku = sanitizeStr(req.body.sku, 40).toUpperCase();
  const name = sanitizeStr(req.body.name, 120);
  const categoryId = toPosInt(req.body.category_id);
  const brandId = toPosInt(req.body.brand_id);
  const supplierId = toPosInt(req.body.supplier_id);
  const cost = toNonNegNum(req.body.cost_price);
  const retail = toNonNegNum(req.body.retail_price);
  const reorder = toPosInt(req.body.reorder_point, 10);
  const initialQty = toPosInt(req.body.initial_qty, 0);

  if (!sku || !name || !categoryId || !brandId || !supplierId) {
    return res.status(400).json({ error: 'SKU, name, category, brand, and supplier are required.' });
  }
  const cat = db.prepare('SELECT color, icon FROM categories WHERE id = ?').get(categoryId);
  if (!cat) return res.status(400).json({ error: 'Invalid category.' });

  try {
    const id = runInTransaction(db, () => {
      const info = db.prepare(`
        INSERT INTO products (sku, name, category_id, brand_id, supplier_id, cost_price, retail_price, reorder_point, daily_velocity, sold_30d, icon, color)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0.8, 0, ?, ?)
      `).run(sku, name, categoryId, brandId, supplierId, cost, retail, reorder, cat.icon, cat.color);
      const pid = Number(info.lastInsertRowid);
      const warehouses = db.prepare('SELECT id FROM warehouses ORDER BY id').all();
      warehouses.forEach((w, idx) => {
        db.prepare('INSERT INTO stock_levels (product_id, warehouse_id, qty, bin_code) VALUES (?, ?, ?, ?)').run(pid, w.id, idx === 0 ? initialQty : 0, `A-0${(pid % 8) + 1}`);
      });
      if (initialQty > 0 && warehouses[0]) {
        db.prepare("INSERT INTO stock_movements (movement_type, product_id, warehouse_id, qty_delta, reference, actor, note) VALUES ('count', ?, ?, ?, ?, ?, 'Initial stock')").run(pid, warehouses[0].id, initialQty, `NEW-${sku}`, getActorName());
      }
      recalcAlertsForProduct(pid);
      return pid;
    });
    res.status(201).json({ ok: true, id });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'A product with that SKU already exists.' });
    }
    throw err;
  }
});

app.patch('/api/products/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  const name = req.body.name !== undefined ? sanitizeStr(req.body.name, 120) : existing.name;
  const cost = req.body.cost_price !== undefined ? toNonNegNum(req.body.cost_price) : existing.cost_price;
  const retail = req.body.retail_price !== undefined ? toNonNegNum(req.body.retail_price) : existing.retail_price;
  const reorder = req.body.reorder_point !== undefined ? toPosInt(req.body.reorder_point) : existing.reorder_point;
  const archived = req.body.archived !== undefined ? (req.body.archived ? 1 : 0) : existing.archived;
  if (!name) return res.status(400).json({ error: 'Product name cannot be empty.' });
  db.prepare("UPDATE products SET name=?, cost_price=?, retail_price=?, reorder_point=?, archived=?, updated_at=datetime('now') WHERE id=?").run(name, cost, retail, reorder, archived, id);
  recalcAlertsForProduct(id);
  res.json({ ok: true, id });
});

app.delete('/api/products/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  try {
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    res.json({ ok: true, id });
  } catch (_) {
    db.prepare("UPDATE products SET archived=1, updated_at=datetime('now') WHERE id=?").run(id);
    res.json({ ok: true, id, archived: true });
  }
});

// Categories
app.get('/api/categories', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  let rows = db.prepare(`
    SELECT c.*,
      COUNT(DISTINCT p.id) AS product_count,
      COALESCE(SUM(sl.qty),0) AS units,
      COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id AND p.archived = 0
    LEFT JOIN stock_levels sl ON sl.product_id = p.id
    GROUP BY c.id ORDER BY c.name
  `).all();
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q));
  res.json({ rows });
});

app.post('/api/categories', (req, res) => {
  const name = sanitizeStr(req.body.name, 60);
  const description = sanitizeStr(req.body.description || '', 200);
  const color = sanitizeStr(req.body.color || '#c8501f', 20);
  if (!name) return res.status(400).json({ error: 'Category name is required.' });
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const info = db.prepare('INSERT INTO categories (name, slug, description, color) VALUES (?, ?, ?, ?)').run(name, slug, description, color);
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  } catch (_) {
    res.status(409).json({ error: 'Category already exists.' });
  }
});

// Brands
app.get('/api/brands', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const sort = sanitizeStr(req.query.sort || 'sales', 20);
  let rows = db.prepare(`
    SELECT b.*,
      COUNT(p.id) AS product_count,
      COALESCE(SUM(p.on_hand),0) AS on_hand,
      COALESCE(SUM(p.sales_30d),0) AS sales_30d,
      COALESCE(AVG(p.margin_pct),0) AS margin_pct
    FROM brands b
    LEFT JOIN (
      SELECT p.id, p.brand_id,
        COALESCE(SUM(sl.qty),0) AS on_hand,
        p.sold_30d * p.retail_price AS sales_30d,
        CASE WHEN p.retail_price > 0 THEN ((p.retail_price - p.cost_price) / p.retail_price) * 100 ELSE 0 END AS margin_pct
      FROM products p
      LEFT JOIN stock_levels sl ON sl.product_id = p.id
      WHERE p.archived = 0
      GROUP BY p.id
    ) p ON p.brand_id = b.id
    GROUP BY b.id
  `).all();
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.country.toLowerCase().includes(q));
  if (sort === 'units') rows.sort((a, b) => b.on_hand - a.on_hand);
  else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
  else rows.sort((a, b) => b.sales_30d - a.sales_30d);
  res.json({ rows });
});

app.post('/api/brands', (req, res) => {
  const name = sanitizeStr(req.body.name, 60);
  const country = sanitizeStr(req.body.country || 'USA', 60);
  const sinceYear = toPosInt(req.body.since_year, 2024);
  if (!name) return res.status(400).json({ error: 'Brand name is required.' });
  const monogram = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  try {
    const info = db.prepare('INSERT INTO brands (name, monogram, country, since_year) VALUES (?, ?, ?, ?)').run(name, monogram, country, sinceYear);
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  } catch (_) {
    res.status(409).json({ error: 'Brand already exists.' });
  }
});

// Variants
app.get('/api/variants', (req, res) => {
  const rows = db.prepare('SELECT * FROM product_variants ORDER BY family_name, id').all();
  const familiesMap = new Map();
  for (const r of rows) {
    if (!familiesMap.has(r.family_name)) {
      familiesMap.set(r.family_name, { family_name: r.family_name, variants: [], total_units: 0, low_count: 0 });
    }
    const f = familiesMap.get(r.family_name);
    f.variants.push(r);
    f.total_units += r.qty;
    if (r.qty < r.reorder_point) f.low_count += 1;
  }
  res.json({ families: Array.from(familiesMap.values()) });
});

app.post('/api/variants', (req, res) => {
  const familyName = sanitizeStr(req.body.family_name, 80);
  const sku = sanitizeStr(req.body.sku, 40).toUpperCase();
  const size = sanitizeStr(req.body.size, 16);
  const colorName = sanitizeStr(req.body.color_name, 30);
  const qty = toPosInt(req.body.qty, 0);
  if (!familyName || !sku || !size || !colorName) {
    return res.status(400).json({ error: 'Family, SKU, size, and color are required.' });
  }
  try {
    const info = db.prepare('INSERT INTO product_variants (family_name, sku, size, color_name, qty) VALUES (?, ?, ?, ?, ?)').run(familyName, sku, size, colorName, qty);
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  } catch (_) {
    res.status(409).json({ error: 'Variant SKU already exists.' });
  }
});

app.patch('/api/variants/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const qty = toPosInt(req.body.qty);
  const existing = db.prepare('SELECT id FROM product_variants WHERE id=?').get(id);
  if (!existing) return res.status(404).json({ error: 'Variant not found.' });
  db.prepare('UPDATE product_variants SET qty = ? WHERE id = ?').run(qty, id);
  res.json({ ok: true, id, qty });
});

// Stock movements
app.get('/api/movements', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const type = sanitizeStr(req.query.type || 'all', 20);
  const whId = getWarehouseFilterId(req.query.warehouse);
  const limit = Math.min(toPosInt(req.query.limit, 40), 200);
  const offset = toPosInt(req.query.offset, 0);

  let rows = db.prepare(`
    SELECT m.*, p.name AS product_name, p.sku,
      w.code AS warehouse_code, w.name AS warehouse_name,
      tw.code AS target_code
    FROM stock_movements m
    JOIN products p ON p.id = m.product_id
    JOIN warehouses w ON w.id = m.warehouse_id
    LEFT JOIN warehouses tw ON tw.id = m.target_warehouse_id
    ORDER BY m.created_at DESC, m.id DESC
  `).all();

  if (type !== 'all') rows = rows.filter((r) => r.movement_type === type);
  if (whId) rows = rows.filter((r) => r.warehouse_id === whId);
  if (q) rows = rows.filter((r) => r.product_name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q) || r.reference.toLowerCase().includes(q));

  const total = rows.length;
  res.json({ rows: rows.slice(offset, offset + limit), total, hasMore: offset + limit < total });
});

app.post('/api/movements/transfer', (req, res) => {
  const productId = toPosInt(req.body.product_id);
  const fromWhId = toPosInt(req.body.from_warehouse_id);
  const toWhId = toPosInt(req.body.to_warehouse_id);
  const qty = toPosInt(req.body.qty);
  if (!productId || !fromWhId || !toWhId || qty < 1 || fromWhId === toWhId) {
    return res.status(400).json({ error: 'Select product, distinct warehouses, and quantity ≥ 1.' });
  }
  if (!db.prepare('SELECT id FROM products WHERE id=? AND archived=0').get(productId)) {
    return res.status(400).json({ error: 'Select an active product.' });
  }
  if (!db.prepare('SELECT id FROM warehouses WHERE id=?').get(fromWhId) || !db.prepare('SELECT id FROM warehouses WHERE id=?').get(toWhId)) {
    return res.status(400).json({ error: 'Select valid source and destination warehouses.' });
  }
  const src = db.prepare('SELECT qty FROM stock_levels WHERE product_id=? AND warehouse_id=?').get(productId, fromWhId);
  if (!src || src.qty < qty) {
    return res.status(400).json({ error: `Insufficient stock at source warehouse (${src ? src.qty : 0} available).` });
  }
  const ref = createReference('TR');
  runInTransaction(db, () => {
    db.prepare("UPDATE stock_levels SET qty = qty - ?, updated_at=datetime('now') WHERE product_id=? AND warehouse_id=?").run(qty, productId, fromWhId);
    const dst = db.prepare('SELECT id FROM stock_levels WHERE product_id=? AND warehouse_id=?').get(productId, toWhId);
    if (dst) {
      db.prepare("UPDATE stock_levels SET qty = qty + ?, updated_at=datetime('now') WHERE id=?").run(qty, dst.id);
    } else {
      db.prepare("INSERT INTO stock_levels (product_id, warehouse_id, qty, bin_code) VALUES (?, ?, ?, 'A-01')").run(productId, toWhId, qty);
    }
    db.prepare("INSERT INTO stock_movements (movement_type, product_id, warehouse_id, target_warehouse_id, qty_delta, reference, actor, note) VALUES ('transfer', ?, ?, ?, ?, ?, ?, 'Stock transfer')").run(productId, fromWhId, toWhId, qty, ref, getActorName());
  });
  res.status(201).json({ ok: true, reference: ref });
});

app.post('/api/movements/adjust', (req, res) => {
  const productId = toPosInt(req.body.product_id);
  const warehouseId = toPosInt(req.body.warehouse_id);
  const newQty = toPosInt(req.body.new_qty);
  const note = sanitizeStr(req.body.note || 'Cycle count adjustment', 150);
  if (!productId || !warehouseId) return res.status(400).json({ error: 'Product and warehouse are required.' });
  if (!db.prepare('SELECT id FROM products WHERE id=? AND archived=0').get(productId)) {
    return res.status(400).json({ error: 'Select an active product.' });
  }
  if (!db.prepare('SELECT id FROM warehouses WHERE id=?').get(warehouseId)) {
    return res.status(400).json({ error: 'Select a valid warehouse.' });
  }
  const cur = db.prepare('SELECT qty FROM stock_levels WHERE product_id=? AND warehouse_id=?').get(productId, warehouseId);
  const oldQty = cur ? cur.qty : 0;
  const delta = newQty - oldQty;
  const ref = createReference('CT');
  runInTransaction(db, () => {
    if (cur) {
      db.prepare("UPDATE stock_levels SET qty=?, updated_at=datetime('now') WHERE product_id=? AND warehouse_id=?").run(newQty, productId, warehouseId);
    } else {
      db.prepare("INSERT INTO stock_levels (product_id, warehouse_id, qty, bin_code) VALUES (?, ?, ?, 'A-01')").run(productId, warehouseId, newQty);
    }
    db.prepare("INSERT INTO stock_movements (movement_type, product_id, warehouse_id, qty_delta, reference, actor, note) VALUES ('count', ?, ?, ?, ?, ?, ?)").run(productId, warehouseId, delta, ref, getActorName(), note);
    recalcAlertsForProduct(productId);
  });
  res.status(201).json({ ok: true, reference: ref, delta });
});

// Warehouses & Bins
app.get('/api/warehouses', (req, res) => {
  const warehouses = db.prepare('SELECT * FROM warehouses ORDER BY id').all();
  const out = warehouses.map((w) => {
    const totals = db.prepare(`
      SELECT COALESCE(SUM(sl.qty),0) AS units,
             COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost,
             COUNT(DISTINCT sl.bin_code) AS bins_used
      FROM stock_levels sl JOIN products p ON p.id = sl.product_id
      WHERE sl.warehouse_id = ? AND p.archived = 0
    `).get(w.id);
    const inbound = db.prepare("SELECT COUNT(*) AS cnt FROM purchase_orders WHERE warehouse_id=? AND status IN ('Draft','Ordered')").get(w.id).cnt;
    const lowItems = db.prepare(`
      SELECT p.id, p.name, sl.qty, sl.bin_code FROM stock_levels sl
      JOIN products p ON p.id = sl.product_id
      WHERE sl.warehouse_id = ? AND p.archived = 0 AND sl.qty <= 3
      ORDER BY sl.qty ASC LIMIT 4
    `).all(w.id);
    return {
      ...w,
      units: totals.units,
      at_cost: Number(totals.at_cost.toFixed(2)),
      bins_used: totals.bins_used,
      inbound_pos: inbound,
      utilization_pct: Math.min(100, Math.round((totals.units / w.capacity_units) * 100)),
      low_items: lowItems,
    };
  });
  res.json({ rows: out });
});

app.get('/api/bins', (req, res) => {
  const whId = getWarehouseFilterId(req.query.warehouse) || 1;
  const rows = db.prepare(`
    SELECT sl.bin_code, sl.qty, p.id AS product_id, p.name AS product_name, p.sku
    FROM stock_levels sl JOIN products p ON p.id = sl.product_id
    WHERE sl.warehouse_id = ? AND p.archived = 0
  `).all(whId);
  const byBin = {};
  for (const r of rows) {
    if (!byBin[r.bin_code]) byBin[r.bin_code] = { bin_code: r.bin_code, units: 0, items: [] };
    byBin[r.bin_code].units += r.qty;
    byBin[r.bin_code].items.push({ product_id: r.product_id, name: r.product_name, sku: r.sku, qty: r.qty });
  }
  const aisles = ['A', 'B', 'C', 'D', 'E', 'F'];
  const grid = [];
  for (const a of aisles) {
    for (let s = 1; s <= 8; s++) {
      const code = `${a}-${String(s).padStart(2, '0')}`;
      grid.push(byBin[code] || { bin_code: code, units: 0, items: [] });
    }
  }
  res.json({ warehouse_id: whId, grid });
});

// Sales & POS
app.get('/api/sales', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const channel = sanitizeStr(req.query.channel || 'all', 20);
  const period = sanitizeStr(req.query.period || 'all', 20);
  let rows = db.prepare(`
    SELECT s.*, w.code AS warehouse_code FROM sales s
    JOIN warehouses w ON w.id = s.warehouse_id
    ORDER BY s.created_at DESC, s.id DESC
  `).all();
  if (channel !== 'all') rows = rows.filter((r) => r.channel === channel);
  if (period === 'today') {
    const today = new Date().toISOString().slice(0, 10);
    rows = rows.filter((r) => r.created_at.slice(0, 10) === today);
  } else if (period === '7d') {
    const cutoff = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    rows = rows.filter((r) => r.created_at.slice(0, 10) >= cutoff);
  }
  if (q) rows = rows.filter((r) => r.sale_number.toLowerCase().includes(q) || r.customer_name.toLowerCase().includes(q));
  const revenue = rows.reduce((s, r) => s + r.subtotal * (1 - r.discount_pct / 100), 0);
  const cost = rows.reduce((s, r) => s + r.cost_total, 0);
  const count = rows.length;
  res.json({
    rows,
    kpis: {
      revenue: Number(revenue.toFixed(2)),
      count,
      avg_ticket: count ? Number((revenue / count).toFixed(2)) : 0,
      gross_margin_pct: revenue > 0 ? Number((((revenue - cost) / revenue) * 100).toFixed(1)) : 0,
    },
  });
});

app.post('/api/sales', (req, res) => {
  const whId = toPosInt(req.body.warehouse_id, 1);
  const customerId = req.body.customer_id ? toPosInt(req.body.customer_id) : null;
  const discountPct = Math.min(50, toNonNegNum(req.body.discount_pct, 0));
  const paymentMethod = ['Card', 'Cash', 'Account'].includes(req.body.payment_method) ? req.body.payment_method : 'Card';
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: 'Ticket is empty.' });
  if (!db.prepare('SELECT id FROM warehouses WHERE id=?').get(whId)) {
    return res.status(400).json({ error: 'Invalid warehouse.' });
  }

  const settings = db.prepare('SELECT tax_rate FROM workspace_settings WHERE id=1').get();
  const taxRate = settings ? settings.tax_rate / 100 : 0;
  const cust = customerId ? db.prepare('SELECT id, name FROM customers WHERE id=?').get(customerId) : null;
  if (customerId && !cust) return res.status(400).json({ error: 'Customer not found.' });
  const saleNum = createReference('SL');

  try {
    const result = runInTransaction(db, () => {
      let subtotal = 0;
      let costTotal = 0;
      let itemsCount = 0;
      const lineItems = [];
      const requested = new Map();
      for (const item of items) {
        const pid = toPosInt(item.product_id);
        const qty = toPosInt(item.qty);
        if (!pid || qty < 1) throw new Error('BAD_ITEM');
        requested.set(pid, (requested.get(pid) || 0) + qty);
      }
      for (const [pid, qty] of requested) {
        const p = db.prepare('SELECT id, name, cost_price, retail_price FROM products WHERE id=? AND archived=0').get(pid);
        if (!p) throw new Error('PROD_NOT_FOUND');
        const st = db.prepare('SELECT qty FROM stock_levels WHERE product_id=? AND warehouse_id=?').get(pid, whId);
        if (!st || st.qty < qty) throw new Error(`INSUFFICIENT:${p.name}`);
        subtotal += p.retail_price * qty;
        costTotal += p.cost_price * qty;
        itemsCount += qty;
        lineItems.push({ pid, name: p.name, qty, price: p.retail_price, cost: p.cost_price });
      }
      const discounted = subtotal * (1 - discountPct / 100);
      const tax = Number((discounted * taxRate).toFixed(2));
      const total = Number((discounted + tax).toFixed(2));
      const sInfo = db.prepare(`
        INSERT INTO sales (sale_number, customer_id, customer_name, channel, warehouse_id, items_count, subtotal, discount_pct, tax_amount, total, cost_total, payment_method)
        VALUES (?, ?, ?, 'Till', ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(saleNum, cust ? cust.id : null, cust ? cust.name : 'Walk-in customer', whId, itemsCount, Number(subtotal.toFixed(2)), discountPct, tax, total, Number(costTotal.toFixed(2)), paymentMethod);
      const saleId = Number(sInfo.lastInsertRowid);
      for (const li of lineItems) {
        db.prepare('INSERT INTO sale_items (sale_id, product_id, product_name, qty, unit_price, unit_cost) VALUES (?, ?, ?, ?, ?, ?)').run(saleId, li.pid, li.name, li.qty, li.price, li.cost);
        db.prepare("UPDATE stock_levels SET qty = qty - ?, updated_at=datetime('now') WHERE product_id=? AND warehouse_id=?").run(li.qty, li.pid, whId);
        db.prepare('UPDATE products SET sold_30d = sold_30d + ? WHERE id=?').run(li.qty, li.pid);
        db.prepare("INSERT INTO stock_movements (movement_type, product_id, warehouse_id, qty_delta, reference, actor, note) VALUES ('sale', ?, ?, ?, ?, ?, 'POS checkout')").run(li.pid, whId, -li.qty, saleNum, getActorName());
        recalcAlertsForProduct(li.pid);
      }
      if (cust) {
        db.prepare("UPDATE customers SET total_spend = total_spend + ?, last_sale_at=datetime('now') WHERE id=?").run(total, cust.id);
      }
      return { id: saleId, sale_number: saleNum, total };
    });
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    const msg = String(err.message || '');
    if (msg.startsWith('INSUFFICIENT:')) return res.status(400).json({ error: `Not enough stock for ${msg.slice(13)}.` });
    if (msg === 'BAD_ITEM' || msg === 'PROD_NOT_FOUND') return res.status(400).json({ error: 'Invalid ticket item.' });
    throw err;
  }
});

// Customers CRUD
app.get('/api/customers', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const type = sanitizeStr(req.query.type || 'all', 20);
  let rows = db.prepare('SELECT * FROM customers ORDER BY total_spend DESC').all();
  if (type !== 'all') rows = rows.filter((r) => r.account_type === type);
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q) || r.city.toLowerCase().includes(q));
  res.json({ rows });
});

app.post('/api/customers', (req, res) => {
  const name = sanitizeStr(req.body.name, 100);
  const email = sanitizeStr(req.body.email, 120).toLowerCase();
  const accountType = req.body.account_type === 'Trade' ? 'Trade' : 'Retail';
  const city = sanitizeStr(req.body.city || '', 80);
  if (!name || !email || !email.includes('@')) return res.status(400).json({ error: 'Valid name and email are required.' });
  try {
    const info = db.prepare('INSERT INTO customers (name, email, account_type, city) VALUES (?, ?, ?, ?)').run(name, email, accountType, city || 'Tacoma, WA');
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  } catch (_) {
    res.status(409).json({ error: 'Customer email already exists.' });
  }
});

app.delete('/api/customers/:id', (req, res) => {
  db.prepare('DELETE FROM customers WHERE id = ?').run(toPosInt(req.params.id));
  res.json({ ok: true });
});

// Quotes
app.get('/api/quotes', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const status = sanitizeStr(req.query.status || 'open', 20);
  const all = db.prepare('SELECT * FROM quotes ORDER BY created_at DESC, id DESC').all();
  const counts = {
    open: all.filter((r) => r.status === 'Sent' || r.status === 'Draft').length,
    won: all.filter((r) => r.status === 'Won').length,
    lost: all.filter((r) => r.status === 'Lost').length,
  };
  let rows = all;
  if (status === 'open') rows = rows.filter((r) => r.status === 'Sent' || r.status === 'Draft');
  else if (status === 'won') rows = rows.filter((r) => r.status === 'Won');
  else if (status === 'lost') rows = rows.filter((r) => r.status === 'Lost');
  if (q) rows = rows.filter((r) => r.quote_number.toLowerCase().includes(q) || r.customer_name.toLowerCase().includes(q) || r.note.toLowerCase().includes(q));
  res.json({ rows, counts });
});

app.post('/api/quotes', (req, res) => {
  const customerName = sanitizeStr(req.body.customer_name, 100);
  const note = sanitizeStr(req.body.note, 200);
  const total = toNonNegNum(req.body.total);
  const suppliedValidUntil = sanitizeStr(req.body.valid_until, 20);
  if (suppliedValidUntil && !isValidIsoDate(suppliedValidUntil)) {
    return res.status(400).json({ error: 'Quote validity date must be a real date in YYYY-MM-DD format.' });
  }
  const validUntil = suppliedValidUntil || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  if (!customerName || !note) return res.status(400).json({ error: 'Customer and note are required.' });
  const qNum = createReference('QT');
  const info = db.prepare("INSERT INTO quotes (quote_number, customer_name, note, total, valid_until, status) VALUES (?, ?, ?, ?, ?, 'Sent')").run(qNum, customerName, note, total, validUntil);
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), quote_number: qNum });
});

app.patch('/api/quotes/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const status = sanitizeStr(req.body.status, 20);
  if (!['Draft', 'Sent', 'Won', 'Lost'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  if (!db.prepare('SELECT id FROM quotes WHERE id=?').get(id)) return res.status(404).json({ error: 'Quote not found.' });
  db.prepare('UPDATE quotes SET status=? WHERE id=?').run(status, id);
  res.json({ ok: true });
});

app.post('/api/quotes/:id/convert', (req, res) => {
  const q = db.prepare('SELECT * FROM quotes WHERE id=?').get(toPosInt(req.params.id));
  if (!q) return res.status(404).json({ error: 'Quote not found.' });
  if (q.status === 'Lost') return res.status(409).json({ error: 'A lost quote cannot be converted to an invoice.' });
  if (db.prepare('SELECT id FROM invoices WHERE quote_id=?').get(q.id)) {
    return res.status(409).json({ error: 'This quote has already been converted to an invoice.' });
  }
  const invNum = createReference('INV');
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  runInTransaction(db, () => {
    db.prepare("INSERT INTO invoices (invoice_number, customer_id, customer_name, quote_id, issued_at, due_at, total, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'Unpaid')").run(invNum, q.customer_id, q.customer_name, q.id, today, due, q.total);
    db.prepare("UPDATE quotes SET status='Won' WHERE id=?").run(q.id);
  });
  res.status(201).json({ ok: true, invoice_number: invNum });
});

// Invoices
app.get('/api/invoices', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const status = sanitizeStr(req.query.status || 'all', 20);
  const all = db.prepare('SELECT * FROM invoices ORDER BY issued_at DESC, id DESC').all();
  const owed = all.filter((r) => r.status !== 'Paid').reduce((s, r) => s + r.total, 0);
  const overdue = all.filter((r) => r.status === 'Overdue').reduce((s, r) => s + r.total, 0);
  const paid = all.filter((r) => r.status === 'Paid').reduce((s, r) => s + r.total, 0);
  let rows = all;
  if (status === 'unpaid') rows = rows.filter((r) => r.status === 'Unpaid' || r.status === 'Overdue');
  else if (status === 'paid') rows = rows.filter((r) => r.status === 'Paid');
  if (q) rows = rows.filter((r) => r.invoice_number.toLowerCase().includes(q) || r.customer_name.toLowerCase().includes(q));
  res.json({ rows, kpis: { owed, overdue, paid }, counts: { all: all.length, unpaid: all.filter((r) => r.status !== 'Paid').length, paid: all.filter((r) => r.status === 'Paid').length } });
});

app.patch('/api/invoices/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const status = sanitizeStr(req.body.status, 20);
  if (!['Unpaid', 'Overdue', 'Paid'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  if (!db.prepare('SELECT id FROM invoices WHERE id=?').get(id)) return res.status(404).json({ error: 'Invoice not found.' });
  db.prepare('UPDATE invoices SET status=? WHERE id=?').run(status, id);
  res.json({ ok: true });
});

// Returns
app.get('/api/returns', (req, res) => {
  const tab = sanitizeStr(req.query.tab || 'open', 20);
  const all = db.prepare(`
    SELECT r.*, w.code AS warehouse_code FROM returns r
    JOIN warehouses w ON w.id = r.warehouse_id ORDER BY r.id DESC
  `).all();
  const rows = tab === 'processed'
    ? all.filter((r) => r.status === 'Restocked' || r.status === 'Written off')
    : all.filter((r) => r.status === 'Requested' || r.status === 'Received');
  res.json({ rows, counts: { open: all.filter((r) => r.status === 'Requested' || r.status === 'Received').length, processed: all.filter((r) => r.status === 'Restocked' || r.status === 'Written off').length } });
});

app.post('/api/returns', (req, res) => {
  const customerName = sanitizeStr(req.body.customer_name, 100);
  const productId = toPosInt(req.body.product_id);
  const warehouseId = toPosInt(req.body.warehouse_id, 1);
  const qty = toPosInt(req.body.qty, 0);
  const reason = sanitizeStr(req.body.reason, 180);
  const p = db.prepare('SELECT name, retail_price FROM products WHERE id=? AND archived=0').get(productId);
  if (!customerName || !p || !reason || qty < 1) {
    return res.status(400).json({ error: 'Customer, active product, reason, and a quantity of at least one are required.' });
  }
  if (!db.prepare('SELECT id FROM warehouses WHERE id=?').get(warehouseId)) {
    return res.status(400).json({ error: 'Invalid warehouse.' });
  }
  const rtNum = createReference('RT');
  const info = db.prepare("INSERT INTO returns (return_number, customer_name, product_id, product_name, warehouse_id, qty, reason, retail_value, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Requested')").run(rtNum, customerName, productId, p.name, warehouseId, qty, reason, Number((p.retail_price * qty).toFixed(2)));
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid), return_number: rtNum });
});

app.patch('/api/returns/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const status = sanitizeStr(req.body.status, 20);
  if (!['Requested', 'Received', 'Restocked', 'Written off'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const ret = db.prepare('SELECT * FROM returns WHERE id=?').get(id);
  if (!ret) return res.status(404).json({ error: 'Return not found.' });
  if (status === ret.status) return res.json({ ok: true, unchanged: true });
  const allowedNext = {
    Requested: ['Received', 'Restocked', 'Written off'],
    Received: ['Restocked', 'Written off'],
    Restocked: [],
    'Written off': [],
  };
  if (!allowedNext[ret.status].includes(status)) {
    return res.status(409).json({ error: 'A processed return cannot be moved backwards or processed again.' });
  }
  runInTransaction(db, () => {
    db.prepare('UPDATE returns SET status=? WHERE id=?').run(status, id);
    if (status === 'Restocked') {
      db.prepare(`
        INSERT INTO stock_levels (product_id, warehouse_id, qty, bin_code)
        VALUES (?, ?, ?, 'A-01')
        ON CONFLICT(product_id, warehouse_id)
        DO UPDATE SET qty=stock_levels.qty + excluded.qty, updated_at=datetime('now')
      `).run(ret.product_id, ret.warehouse_id, ret.qty);
      db.prepare("INSERT INTO stock_movements (movement_type, product_id, warehouse_id, qty_delta, reference, actor, note) VALUES ('return', ?, ?, ?, ?, ?, 'Return restocked')").run(ret.product_id, ret.warehouse_id, ret.qty, ret.return_number, getActorName());
      recalcAlertsForProduct(ret.product_id);
    }
  });
  res.json({ ok: true });
});

// Purchase orders & Suppliers
app.get('/api/purchases', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  const tab = sanitizeStr(req.query.tab || 'open', 20);
  const all = db.prepare(`
    SELECT po.*, s.name AS supplier_name, s.initials, s.color AS supplier_color, w.code AS warehouse_code, w.name AS warehouse_name,
      (SELECT COUNT(*) FROM purchase_order_items poi WHERE poi.purchase_order_id = po.id) AS item_count
    FROM purchase_orders po
    JOIN suppliers s ON s.id = po.supplier_id
    JOIN warehouses w ON w.id = po.warehouse_id
    ORDER BY po.id DESC
  `).all();
  let rows = tab === 'received' ? all.filter((r) => r.status === 'Received') : all.filter((r) => r.status !== 'Received');
  if (q) rows = rows.filter((r) => r.po_number.toLowerCase().includes(q) || r.supplier_name.toLowerCase().includes(q) || r.items_summary.toLowerCase().includes(q));
  res.json({ rows, counts: { open: all.filter((r) => r.status !== 'Received').length, received: all.filter((r) => r.status === 'Received').length } });
});

app.post('/api/purchases', (req, res) => {
  const supplierId = toPosInt(req.body.supplier_id);
  const warehouseId = toPosInt(req.body.warehouse_id);
  const requestedItems = Array.isArray(req.body.items) ? req.body.items : [req.body];
  if (!supplierId || !db.prepare('SELECT id FROM suppliers WHERE id=?').get(supplierId)) {
    return res.status(400).json({ error: 'Select a valid supplier.' });
  }
  if (!warehouseId || !db.prepare('SELECT id FROM warehouses WHERE id=?').get(warehouseId)) {
    return res.status(400).json({ error: 'Select a valid destination warehouse.' });
  }
  if (!requestedItems.length) return res.status(400).json({ error: 'At least one product line is required.' });

  const items = [];
  for (const item of requestedItems) {
    const productId = toPosInt(item.product_id);
    const qty = toPosInt(item.qty);
    const product = db.prepare('SELECT id, name, archived, cost_price FROM products WHERE id=?').get(productId);
    if (!product || product.archived || qty < 1) {
      return res.status(400).json({ error: 'Each purchase line needs an active product and a quantity of at least one.' });
    }
    const unitCost = item.unit_cost === undefined ? product.cost_price : toNonNegNum(item.unit_cost, -1);
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      return res.status(400).json({ error: 'Each purchase line needs a valid non-negative unit cost.' });
    }
    items.push({ product_id: product.id, product_name: product.name, qty, unit_cost: unitCost });
  }

  const suppliedDueDate = sanitizeStr(req.body.due_date, 20);
  if (suppliedDueDate && !isValidIsoDate(suppliedDueDate)) {
    return res.status(400).json({ error: 'Purchase due date must be a real date in YYYY-MM-DD format.' });
  }
  const dueDate = suppliedDueDate || new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const unitsTotal = items.reduce((sum, item) => sum + item.qty, 0);
  const totalCost = Number(items.reduce((sum, item) => sum + item.qty * item.unit_cost, 0).toFixed(2));
  const itemsSummary = items.map((item) => `${item.product_name} × ${item.qty}`).join(', ').slice(0, 200);
  const poNum = 'PO-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
  const info = runInTransaction(db, () => {
    const inserted = db.prepare("INSERT INTO purchase_orders (po_number, supplier_id, warehouse_id, status, due_date, items_summary, units_total, total_cost) VALUES (?, ?, ?, 'Draft', ?, ?, ?, ?)").run(poNum, supplierId, warehouseId, dueDate, itemsSummary, unitsTotal, totalCost);
    const id = Number(inserted.lastInsertRowid);
    const addLine = db.prepare('INSERT INTO purchase_order_items (purchase_order_id, product_id, qty, unit_cost) VALUES (?, ?, ?, ?)');
    for (const item of items) addLine.run(id, item.product_id, item.qty, item.unit_cost);
    return id;
  });
  res.status(201).json({ ok: true, id: info, po_number: poNum });
});

app.patch('/api/purchases/:id', (req, res) => {
  const id = toPosInt(req.params.id);
  const status = sanitizeStr(req.body.status, 20);
  if (!['Draft', 'Ordered', 'Received'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  const po = db.prepare('SELECT * FROM purchase_orders WHERE id=?').get(id);
  if (!po) return res.status(404).json({ error: 'PO not found.' });
  if (status === po.status) return res.json({ ok: true, unchanged: true });
  if (po.status === 'Received') return res.status(409).json({ error: 'A received purchase order cannot be reopened or received again.' });

  const lines = db.prepare('SELECT product_id, qty, unit_cost FROM purchase_order_items WHERE purchase_order_id=?').all(id);
  if (status === 'Received' && !lines.length) {
    return res.status(409).json({ error: 'This order has no itemized products and cannot update inventory. Create a new itemized purchase order.' });
  }
  runInTransaction(db, () => {
    db.prepare('UPDATE purchase_orders SET status=? WHERE id=?').run(status, id);
    if (status === 'Received') {
      for (const line of lines) {
        db.prepare(`
          INSERT INTO stock_levels (product_id, warehouse_id, qty, bin_code)
          VALUES (?, ?, ?, 'A-01')
          ON CONFLICT(product_id, warehouse_id)
          DO UPDATE SET qty=stock_levels.qty + excluded.qty, updated_at=datetime('now')
        `).run(line.product_id, po.warehouse_id, line.qty);
        db.prepare("INSERT INTO stock_movements (movement_type, product_id, warehouse_id, qty_delta, reference, actor, note) VALUES ('received', ?, ?, ?, ?, ?, 'PO received')").run(line.product_id, po.warehouse_id, line.qty, po.po_number, getActorName());
        recalcAlertsForProduct(line.product_id);
      }
    }
  });
  res.json({ ok: true });
});

app.get('/api/suppliers', (req, res) => {
  const q = sanitizeStr(req.query.q || '', 80).toLowerCase();
  let rows = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM products p WHERE p.supplier_id = s.id AND p.archived = 0) AS product_count,
      (SELECT COALESCE(SUM(po.total_cost),0) FROM purchase_orders po WHERE po.supplier_id = s.id AND po.status IN ('Draft','Ordered')) AS on_order_value,
      (SELECT COUNT(*) FROM stock_alerts a JOIN products p ON p.id = a.product_id WHERE p.supplier_id = s.id AND a.status = 'open') AS alert_count
    FROM suppliers s ORDER BY s.name
  `).all();
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.contact_name.toLowerCase().includes(q) || r.city.toLowerCase().includes(q));
  res.json({ rows });
});

app.post('/api/suppliers', (req, res) => {
  const name = sanitizeStr(req.body.name, 100);
  const contactName = sanitizeStr(req.body.contact_name, 100);
  const email = sanitizeStr(req.body.email, 120);
  const city = sanitizeStr(req.body.city, 80);
  const lead = toPosInt(req.body.lead_time_days, 7);
  const terms = sanitizeStr(req.body.payment_terms || 'Net 30', 20);
  if (!name || !contactName || !email) return res.status(400).json({ error: 'Name, contact, and email are required.' });
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  try {
    const info = db.prepare('INSERT INTO suppliers (name, initials, contact_name, email, city, lead_time_days, payment_terms) VALUES (?, ?, ?, ?, ?, ?, ?)').run(name, initials, contactName, email, city || 'Seattle, WA', lead, terms);
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  } catch (_) {
    res.status(409).json({ error: 'Supplier already exists.' });
  }
});

// Reports
app.get('/api/reports/pnl', (req, res) => {
  const months = Math.min(12, Math.max(3, toPosInt(req.query.months, 6)));
  const rows = db.prepare('SELECT * FROM pnl_monthly ORDER BY sort_order DESC LIMIT ?').all(months).reverse();
  const mapped = rows.map((r) => {
    const gp = r.revenue - r.cogs;
    const opex = r.payroll + r.rent + r.marketing + r.logistics + r.other_opex;
    const net = gp - opex;
    return { ...r, gross_profit: gp, opex, net_profit: net };
  });
  const totRev = mapped.reduce((s, r) => s + r.revenue, 0);
  const totGp = mapped.reduce((s, r) => s + r.gross_profit, 0);
  const totOpex = mapped.reduce((s, r) => s + r.opex, 0);
  const totNet = mapped.reduce((s, r) => s + r.net_profit, 0);
  res.json({
    rows: mapped,
    kpis: {
      revenue: totRev,
      gross_profit: totGp,
      gross_margin_pct: totRev ? Number(((totGp / totRev) * 100).toFixed(1)) : 0,
      opex: totOpex,
      net_profit: totNet,
      net_margin_pct: totRev ? Number(((totNet / totRev) * 100).toFixed(1)) : 0,
    },
  });
});

app.get('/api/reports/valuation', (req, res) => {
  const byWarehouse = db.prepare(`
    SELECT w.name AS label, w.code,
      COALESCE(SUM(sl.qty),0) AS units,
      COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost,
      COALESCE(SUM(sl.qty * p.retail_price),0) AS at_retail
    FROM warehouses w
    LEFT JOIN stock_levels sl ON sl.warehouse_id = w.id
    LEFT JOIN products p ON p.id = sl.product_id AND p.archived = 0
    GROUP BY w.id ORDER BY at_cost DESC
  `).all();
  const byCategory = db.prepare(`
    SELECT c.name AS label, c.color,
      COALESCE(SUM(sl.qty),0) AS units,
      COALESCE(SUM(sl.qty * p.cost_price),0) AS at_cost,
      COALESCE(SUM(sl.qty * p.retail_price),0) AS at_retail
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id AND p.archived = 0
    LEFT JOIN stock_levels sl ON sl.product_id = p.id
    GROUP BY c.id ORDER BY at_cost DESC
  `).all();
  const totCost = byWarehouse.reduce((s, r) => s + r.at_cost, 0);
  const totRetail = byWarehouse.reduce((s, r) => s + r.at_retail, 0);
  res.json({
    byWarehouse,
    byCategory,
    totals: {
      units: byWarehouse.reduce((s, r) => s + r.units, 0),
      at_cost: Number(totCost.toFixed(2)),
      at_retail: Number(totRetail.toFixed(2)),
      margin_value: Number((totRetail - totCost).toFixed(2)),
      margin_pct: totRetail > 0 ? Number((((totRetail - totCost) / totRetail) * 100).toFixed(1)) : 0,
    },
  });
});

// Settings, notifications, bookmarks, backup
app.get('/api/settings', (req, res) => {
  res.json(db.prepare('SELECT * FROM workspace_settings WHERE id = 1').get());
});

app.patch('/api/settings', (req, res) => {
  const cur = db.prepare('SELECT * FROM workspace_settings WHERE id = 1').get();
  const profileName = req.body.profile_name !== undefined ? sanitizeStr(req.body.profile_name, 80) : cur.profile_name;
  const profileRole = req.body.profile_role !== undefined ? sanitizeStr(req.body.profile_role, 80) : cur.profile_role;
  const profileEmail = req.body.profile_email !== undefined ? sanitizeStr(req.body.profile_email, 120) : cur.profile_email;
  const companyName = req.body.company_name !== undefined ? sanitizeStr(req.body.company_name, 100) : cur.company_name;
  const taxRate = req.body.tax_rate !== undefined ? Math.min(50, toNonNegNum(req.body.tax_rate)) : cur.tax_rate;
  const lowDays = req.body.low_stock_threshold_days !== undefined ? Math.max(1, toPosInt(req.body.low_stock_threshold_days, 14)) : cur.low_stock_threshold_days;
  const theme = ['light', 'dark'].includes(req.body.theme) ? req.body.theme : cur.theme;
  const palette = ['ember', 'indigo', 'pine', 'glacier', 'graphite'].includes(req.body.palette) ? req.body.palette : cur.palette;
  const nLow = req.body.notify_low_stock !== undefined ? (req.body.notify_low_stock ? 1 : 0) : cur.notify_low_stock;
  const nInv = req.body.notify_overdue_invoices !== undefined ? (req.body.notify_overdue_invoices ? 1 : 0) : cur.notify_overdue_invoices;
  const nPo = req.body.notify_po_updates !== undefined ? (req.body.notify_po_updates ? 1 : 0) : cur.notify_po_updates;

  db.prepare(`
    UPDATE workspace_settings SET
      profile_name=?, profile_role=?, profile_email=?, company_name=?,
      tax_rate=?, low_stock_threshold_days=?, theme=?, palette=?,
      notify_low_stock=?, notify_overdue_invoices=?, notify_po_updates=?,
      updated_at=datetime('now')
    WHERE id=1
  `).run(profileName, profileRole, profileEmail, companyName, taxRate, lowDays, theme, palette, nLow, nInv, nPo);
  res.json(db.prepare('SELECT * FROM workspace_settings WHERE id = 1').get());
});

app.get('/api/notifications', (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 20').all();
  res.json({ rows, unread: rows.filter((r) => !r.is_read).length });
});

app.patch('/api/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1').run();
  res.json({ ok: true });
});

app.get('/api/bookmarks', (req, res) => {
  res.json({ rows: db.prepare('SELECT * FROM bookmarks ORDER BY id').all() });
});

app.post('/api/bookmarks', (req, res) => {
  const route = sanitizeStr(req.body.route, 60);
  const label = sanitizeStr(req.body.label, 60);
  if (!route.startsWith('/') || !label) return res.status(400).json({ error: 'Invalid bookmark.' });
  db.prepare('INSERT OR IGNORE INTO bookmarks (route, label) VALUES (?, ?)').run(route, label);
  res.status(201).json({ ok: true });
});

app.delete('/api/bookmarks', (req, res) => {
  const route = sanitizeStr(req.query.route || (req.body && req.body.route) || '', 60);
  db.prepare('DELETE FROM bookmarks WHERE route = ?').run(route);
  res.json({ ok: true });
});

app.get('/api/backup/export', (req, res) => {
  const payload = {
    exported_at: new Date().toISOString(),
    settings: db.prepare('SELECT * FROM workspace_settings WHERE id=1').get(),
    warehouses: db.prepare('SELECT * FROM warehouses').all(),
    categories: db.prepare('SELECT * FROM categories').all(),
    brands: db.prepare('SELECT * FROM brands').all(),
    suppliers: db.prepare('SELECT * FROM suppliers').all(),
    products: db.prepare('SELECT * FROM products').all(),
    product_variants: db.prepare('SELECT * FROM product_variants').all(),
    stock_levels: db.prepare('SELECT * FROM stock_levels').all(),
    stock_alerts: db.prepare('SELECT * FROM stock_alerts').all(),
    stock_movements: db.prepare('SELECT * FROM stock_movements').all(),
    customers: db.prepare('SELECT * FROM customers').all(),
    sales: db.prepare('SELECT * FROM sales').all(),
    sale_items: db.prepare('SELECT * FROM sale_items').all(),
    quotes: db.prepare('SELECT * FROM quotes').all(),
    invoices: db.prepare('SELECT * FROM invoices').all(),
    returns: db.prepare('SELECT * FROM returns').all(),
    purchase_orders: db.prepare('SELECT * FROM purchase_orders').all(),
    purchase_order_items: db.prepare('SELECT * FROM purchase_order_items').all(),
    pnl_monthly: db.prepare('SELECT * FROM pnl_monthly').all(),
    notifications: db.prepare('SELECT * FROM notifications').all(),
    bookmarks: db.prepare('SELECT * FROM bookmarks').all(),
  };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="horalo-backup.json"');
  res.send(JSON.stringify(payload, null, 2));
});

// CSV Exports
app.get('/api/export/:entity', (req, res) => {
  const entity = sanitizeStr(req.params.entity, 30);
  if (entity === 'products' || entity === 'levels' || entity === 'stock') {
    const rows = db.prepare(`
      SELECT p.sku, p.name, c.name AS category, b.name AS brand, p.cost_price, p.retail_price,
        COALESCE(MAX(CASE WHEN w.code='TAC' THEN sl.qty END),0) AS tac,
        COALESCE(MAX(CASE WHEN w.code='BOI' THEN sl.qty END),0) AS boi,
        COALESCE(MAX(CASE WHEN w.code='FLG' THEN sl.qty END),0) AS flg,
        COALESCE(SUM(sl.qty),0) AS total
      FROM products p JOIN categories c ON c.id=p.category_id JOIN brands b ON b.id=p.brand_id
      LEFT JOIN stock_levels sl ON sl.product_id=p.id LEFT JOIN warehouses w ON w.id=sl.warehouse_id
      WHERE p.archived=0 GROUP BY p.id ORDER BY p.sku
    `).all();
    return sendCsv(res, `horalo-${entity}.csv`, ['SKU', 'Product', 'Category', 'Brand', 'Cost', 'Retail', 'TAC', 'BOI', 'FLG', 'OnHand'], rows.map((r) => [r.sku, r.name, r.category, r.brand, r.cost_price, r.retail_price, r.tac, r.boi, r.flg, r.total]));
  }
  if (entity === 'movements') {
    const rows = db.prepare('SELECT m.created_at, m.movement_type, p.sku, p.name, m.qty_delta, w.code, m.reference, m.actor FROM stock_movements m JOIN products p ON p.id=m.product_id JOIN warehouses w ON w.id=m.warehouse_id ORDER BY m.created_at DESC').all();
    return sendCsv(res, 'horalo-movements.csv', ['When', 'Type', 'SKU', 'Product', 'QtyDelta', 'Warehouse', 'Reference', 'By'], rows.map((r) => [r.created_at, r.movement_type, r.sku, r.name, r.qty_delta, r.code, r.reference, r.actor]));
  }
  if (entity === 'sales') {
    const rows = db.prepare('SELECT s.sale_number, s.created_at, s.customer_name, s.channel, w.code, s.items_count, s.total, s.payment_method FROM sales s JOIN warehouses w ON w.id=s.warehouse_id ORDER BY s.created_at DESC').all();
    return sendCsv(res, 'horalo-sales.csv', ['Sale', 'Date', 'Customer', 'Channel', 'Warehouse', 'Items', 'Total', 'Paid'], rows.map((r) => [r.sale_number, r.created_at, r.customer_name, r.channel, r.code, r.items_count, r.total, r.payment_method]));
  }
  if (entity === 'invoices') {
    const rows = db.prepare('SELECT invoice_number, customer_name, issued_at, due_at, total, status FROM invoices ORDER BY issued_at DESC').all();
    return sendCsv(res, 'horalo-invoices.csv', ['Invoice', 'Customer', 'Issued', 'Due', 'Total', 'Status'], rows.map((r) => [r.invoice_number, r.customer_name, r.issued_at, r.due_at, r.total, r.status]));
  }
  if (entity === 'valuation') {
    const rows = db.prepare(`SELECT w.name, COALESCE(SUM(sl.qty),0) AS units, COALESCE(SUM(sl.qty*p.cost_price),0) AS at_cost, COALESCE(SUM(sl.qty*p.retail_price),0) AS at_retail FROM warehouses w LEFT JOIN stock_levels sl ON sl.warehouse_id=w.id LEFT JOIN products p ON p.id=sl.product_id AND p.archived=0 GROUP BY w.id`).all();
    return sendCsv(res, 'horalo-valuation.csv', ['Warehouse', 'Units', 'AtCost', 'AtRetail'], rows.map((r) => [r.name, r.units, r.at_cost, r.at_retail]));
  }
  res.status(404).json({ error: 'Unknown export entity.' });
});

// SPA fallback — opens directly to dashboard without auth
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Safe error handler (never expose internals)
app.use((err, req, res, _next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload is too large.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error('[server error]', err && err.message ? err.message : err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

app.listen(PORT, HOST, () => {
  console.log(`Horalo Clone listening on http://${HOST}:${PORT} (direct-to-dashboard, no auth)`);
});
