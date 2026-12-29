-- Horalo Clone SQLite Schema (NO AUTH TABLES)
-- Requires: PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS workspace_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  profile_name TEXT NOT NULL DEFAULT 'Noor Castellanos',
  profile_role TEXT NOT NULL DEFAULT 'Operations lead',
  profile_email TEXT NOT NULL DEFAULT 'noor@harbourline.co',
  company_name TEXT NOT NULL DEFAULT 'Harbourline Outdoor Co.',
  company_currency TEXT NOT NULL DEFAULT 'USD',
  tax_rate REAL NOT NULL DEFAULT 8.2 CHECK (tax_rate >= 0 AND tax_rate <= 50),
  low_stock_threshold_days INTEGER NOT NULL DEFAULT 14 CHECK (low_stock_threshold_days >= 1),
  notify_low_stock INTEGER NOT NULL DEFAULT 1 CHECK (notify_low_stock IN (0,1)),
  notify_overdue_invoices INTEGER NOT NULL DEFAULT 1 CHECK (notify_overdue_invoices IN (0,1)),
  notify_po_updates INTEGER NOT NULL DEFAULT 1 CHECK (notify_po_updates IN (0,1)),
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark')),
  palette TEXT NOT NULL DEFAULT 'ember' CHECK (palette IN ('ember','indigo','pine','glacier','graphite')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  manager_name TEXT NOT NULL,
  capacity_units INTEGER NOT NULL DEFAULT 1000 CHECK (capacity_units > 0),
  is_store INTEGER NOT NULL DEFAULT 0 CHECK (is_store IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#c8501f',
  icon TEXT NOT NULL DEFAULT 'box',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  monogram TEXT NOT NULL,
  country TEXT NOT NULL,
  since_year INTEGER NOT NULL,
  color TEXT NOT NULL DEFAULT '#1f8f86',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  initials TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT NOT NULL,
  lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days >= 1),
  payment_terms TEXT NOT NULL DEFAULT 'Net 30',
  on_time_pct REAL NOT NULL DEFAULT 95.0 CHECK (on_time_pct >= 0 AND on_time_pct <= 100),
  color TEXT NOT NULL DEFAULT '#3f62c8',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id INTEGER NOT NULL,
  brand_id INTEGER NOT NULL,
  supplier_id INTEGER NOT NULL,
  cost_price REAL NOT NULL CHECK (cost_price >= 0),
  retail_price REAL NOT NULL CHECK (retail_price >= 0),
  reorder_point INTEGER NOT NULL DEFAULT 10 CHECK (reorder_point >= 0),
  daily_velocity REAL NOT NULL DEFAULT 1.0 CHECK (daily_velocity >= 0),
  sold_30d INTEGER NOT NULL DEFAULT 0 CHECK (sold_30d >= 0),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  icon TEXT NOT NULL DEFAULT 'box',
  color TEXT NOT NULL DEFAULT '#c8501f',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE RESTRICT,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS stock_levels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  warehouse_id INTEGER NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  bin_code TEXT NOT NULL DEFAULT 'A-01',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (product_id, warehouse_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  family_name TEXT NOT NULL,
  sku TEXT NOT NULL UNIQUE,
  size TEXT NOT NULL,
  color_name TEXT NOT NULL,
  product_id INTEGER,
  qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  reorder_point INTEGER NOT NULL DEFAULT 5 CHECK (reorder_point >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS stock_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','snoozed','resolved')),
  severity TEXT NOT NULL DEFAULT 'low' CHECK (severity IN ('out','low')),
  snoozed_until TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('sale','received','transfer','count','return','writeoff')),
  product_id INTEGER NOT NULL,
  warehouse_id INTEGER NOT NULL,
  target_warehouse_id INTEGER,
  qty_delta INTEGER NOT NULL,
  reference TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'Noor Castellanos',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE,
  FOREIGN KEY (target_warehouse_id) REFERENCES warehouses(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  account_type TEXT NOT NULL DEFAULT 'Retail' CHECK (account_type IN ('Retail','Trade')),
  city TEXT NOT NULL,
  total_spend REAL NOT NULL DEFAULT 0 CHECK (total_spend >= 0),
  last_sale_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in customer',
  channel TEXT NOT NULL DEFAULT 'Till' CHECK (channel IN ('Till','Online','Trade')),
  warehouse_id INTEGER NOT NULL,
  items_count INTEGER NOT NULL DEFAULT 1 CHECK (items_count >= 1),
  subtotal REAL NOT NULL CHECK (subtotal >= 0),
  discount_pct REAL NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 50),
  tax_amount REAL NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total REAL NOT NULL CHECK (total >= 0),
  cost_total REAL NOT NULL DEFAULT 0 CHECK (cost_total >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Card' CHECK (payment_method IN ('Card','Cash','Account')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  product_name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty >= 1),
  unit_price REAL NOT NULL CHECK (unit_price >= 0),
  unit_cost REAL NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER,
  customer_name TEXT NOT NULL,
  note TEXT NOT NULL,
  total REAL NOT NULL CHECK (total >= 0),
  valid_until TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Sent' CHECK (status IN ('Draft','Sent','Won','Lost')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER,
  customer_name TEXT NOT NULL,
  quote_id INTEGER,
  issued_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  total REAL NOT NULL CHECK (total >= 0),
  status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (status IN ('Unpaid','Overdue','Paid')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  return_number TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  product_name TEXT NOT NULL,
  warehouse_id INTEGER NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 1),
  reason TEXT NOT NULL,
  retail_value REAL NOT NULL CHECK (retail_value >= 0),
  status TEXT NOT NULL DEFAULT 'Requested' CHECK (status IN ('Requested','Received','Restocked','Written off')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_number TEXT NOT NULL UNIQUE,
  supplier_id INTEGER NOT NULL,
  warehouse_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Ordered','Received')),
  due_date TEXT NOT NULL,
  items_summary TEXT NOT NULL,
  units_total INTEGER NOT NULL DEFAULT 0 CHECK (units_total >= 0),
  total_cost REAL NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty >= 1),
  unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS pnl_monthly (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_key TEXT NOT NULL UNIQUE,
  month_label TEXT NOT NULL,
  revenue REAL NOT NULL DEFAULT 0,
  cogs REAL NOT NULL DEFAULT 0,
  payroll REAL NOT NULL DEFAULT 0,
  rent REAL NOT NULL DEFAULT 0,
  marketing REAL NOT NULL DEFAULT 0,
  logistics REAL NOT NULL DEFAULT 0,
  other_opex REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warn','bad','good')),
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  link_route TEXT NOT NULL DEFAULT '/dashboard',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for fast search, filtering, and joins
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
CREATE INDEX IF NOT EXISTS idx_products_supplier ON products(supplier_id);
CREATE INDEX IF NOT EXISTS idx_products_archived ON products(archived);
CREATE INDEX IF NOT EXISTS idx_stock_levels_product ON stock_levels(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_levels_warehouse ON stock_levels(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_type ON stock_movements(movement_type);
CREATE INDEX IF NOT EXISTS idx_stock_alerts_status ON stock_alerts(status);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_channel ON sales(channel);
CREATE INDEX IF NOT EXISTS idx_sales_warehouse ON sales(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);
CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_po_items_order ON purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_po_items_product ON purchase_order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_returns_status ON returns(status);
