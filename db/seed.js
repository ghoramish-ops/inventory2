'use strict';

require('dotenv').config();
const { getDb, closeDb, runInTransaction } = require('./database');

function seedDatabase(db, { force = false } = {}) {
  const existing = db.prepare(`
    SELECT
      EXISTS(SELECT 1 FROM workspace_settings) AS has_settings,
      EXISTS(SELECT 1 FROM warehouses) AS has_warehouses,
      EXISTS(SELECT 1 FROM categories) AS has_categories,
      EXISTS(SELECT 1 FROM products) AS has_products
  `).get();
  if (!force && existing && Object.values(existing).some(Boolean)) {
    return { seeded: false, reason: 'already_populated' };
  }

  return runInTransaction(db, () => {
    if (force) {
      const tables = [
        'bookmarks', 'notifications', 'pnl_monthly', 'purchase_order_items', 'purchase_orders',
        'returns', 'invoices', 'quotes', 'sale_items', 'sales',
        'customers', 'stock_movements', 'stock_alerts', 'product_variants',
        'stock_levels', 'products', 'suppliers', 'brands', 'categories',
        'warehouses', 'workspace_settings',
      ];
      for (const t of tables) {
        db.exec(`DELETE FROM ${t};`);
      }
    }

    // 1. Workspace settings (no auth!)
    db.prepare(`
      INSERT OR REPLACE INTO workspace_settings (
        id, profile_name, profile_role, profile_email, company_name,
        company_currency, tax_rate, low_stock_threshold_days,
        notify_low_stock, notify_overdue_invoices, notify_po_updates,
        theme, palette
      ) VALUES (1, ?, ?, ?, ?, 'USD', 8.2, 14, 1, 1, 1, 'light', 'ember')
    `).run('Noor Castellanos', 'Operations lead', 'noor@harbourline.co', 'Harbourline Outdoor Co.');

    // 2. Warehouses (3)
    const insertWh = db.prepare(`
      INSERT INTO warehouses (code, name, city, manager_name, capacity_units, is_store)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const whIds = {};
    [
      ['TAC', 'Tacoma DC', 'Tacoma, WA', 'Owen Mercer', 900, 0],
      ['BOI', 'Boise Depot', 'Boise, ID', 'Priya Nair', 850, 0],
      ['FLG', 'Flagstaff Store', 'Flagstaff, AZ', 'Tessa Gallagher', 800, 1],
    ].forEach((row) => {
      const info = insertWh.run(...row);
      whIds[row[0]] = Number(info.lastInsertRowid);
    });

    // 3. Categories (7)
    const insertCat = db.prepare(`
      INSERT INTO categories (name, slug, description, color, icon)
      VALUES (?, ?, ?, ?, ?)
    `);
    const catIds = {};
    [
      ['Shelter', 'shelter', 'Ultralight tents, tarps, bivies, and groundsheets', '#c8501f', 'tent'],
      ['Sleep systems', 'sleep-systems', 'Down quilts, sleeping bags, and insulated pads', '#1f8f86', 'moon'],
      ['Packs', 'packs', 'Thru-hiking packs, daypacks, and dry bags', '#3f62c8', 'backpack'],
      ['Cook & water', 'cook-water', 'Titanium stoves, filters, bottles, and cookware', '#a14a06', 'flame'],
      ['Apparel', 'apparel', 'Insulated jackets, shells, and merino layers', '#7c3aed', 'shirt'],
      ['Footwear', 'footwear', 'Trail runners, alpine boots, and wool socks', '#126e35', 'footprints'],
      ['Light & navigation', 'light-navigation', 'Headlamps, lanterns, compasses, and GPS gear', '#0284c7', 'compass'],
    ].forEach((row) => {
      const info = insertCat.run(...row);
      catIds[row[0]] = Number(info.lastInsertRowid);
    });

    // 4. Brands (6)
    const insertBrand = db.prepare(`
      INSERT INTO brands (name, monogram, country, since_year, color)
      VALUES (?, ?, ?, ?, ?)
    `);
    const brandIds = {};
    [
      ['Fjellbu', 'FJ', 'Norway', 2011, '#c8501f'],
      ['Kestrel Works', 'KW', 'USA', 2015, '#1f8f86'],
      ['Alder & Pine', 'AP', 'Canada', 2009, '#126e35'],
      ['Cinder Gear', 'CG', 'USA', 2018, '#a14a06'],
      ['Valkyrie Alpine', 'VA', 'Austria', 2013, '#3f62c8'],
      ['Tidewater Co.', 'TW', 'UK', 2016, '#475569'],
    ].forEach((row) => {
      const info = insertBrand.run(...row);
      brandIds[row[0]] = Number(info.lastInsertRowid);
    });

    // 5. Suppliers (6)
    const insertSup = db.prepare(`
      INSERT INTO suppliers (name, initials, contact_name, email, city, lead_time_days, payment_terms, on_time_pct, color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const supIds = {};
    [
      ['Fjellbu Distribution', 'FD', 'Henrik Solberg', 'orders@fjellbu.no', 'Oslo', 12, 'Net 30', 96.4, '#c8501f'],
      ['Pacific Rim Gear Supply', 'PR', 'Maya Sato', 'wholesale@pacificrimgear.com', 'Seattle, WA', 5, 'Net 15', 98.1, '#1f8f86'],
      ['Northwind Textiles', 'NT', 'Claire Beaumont', 'supply@northwindtex.ca', 'Vancouver', 9, 'Net 30', 91.5, '#126e35'],
      ['Cinder Metalworks', 'CM', 'Devon Brooks', 'sales@cindermetal.us', 'Salt Lake City, UT', 6, 'Net 30', 94.8, '#a14a06'],
      ['Alpine Craft Imports', 'AC', 'Lukas Gruber', 'imports@alpinecraft.at', 'Innsbruck', 14, 'Net 45', 89.2, '#3f62c8'],
      ['Harbourline Direct', 'HD', 'Samira Haddad', 'ops@harbourlinedirect.uk', 'Bristol', 8, 'Net 15', 95.0, '#475569'],
    ].forEach((row) => {
      const info = insertSup.run(...row);
      supIds[row[0]] = Number(info.lastInsertRowid);
    });

    // 6. Products (37) with exact stock distribution
    const productDefs = [
      // [sku, name, category, brand, supplier, cost, retail, reorder, velocity, sold30, tac, boi, flg, icon, color]
      ['HLO-001', 'Kestrel Down Jacket · L / Slate', 'Apparel', 'Fjellbu', 'Fjellbu Distribution', 142, 298, 12, 1.8, 42, 0, 0, 0, 'shirt', '#c8501f'],
      ['HLO-002', 'Nordic Ridge 2P Tent', 'Shelter', 'Fjellbu', 'Fjellbu Distribution', 195, 420, 10, 1.1, 24, 14, 12, 16, 'tent', '#c8501f'],
      ['HLO-003', 'Solstice 3P Family Tent', 'Shelter', 'Alder & Pine', 'Northwind Textiles', 240, 510, 8, 0.7, 15, 11, 13, 14, 'tent', '#c8501f'],
      ['HLO-004', 'Ridgeway Ultralight Tarp', 'Shelter', 'Kestrel Works', 'Pacific Rim Gear Supply', 68, 145, 14, 0.9, 21, 18, 20, 19, 'tent', '#c8501f'],
      ['HLO-005', 'Alpine Storm Bivy', 'Shelter', 'Valkyrie Alpine', 'Alpine Craft Imports', 112, 245, 10, 0.8, 12, 2, 1, 2, 'tent', '#c8501f'],
      ['HLO-006', 'Tyvek Footprint 2P', 'Shelter', 'Tidewater Co.', 'Harbourline Direct', 16, 38, 20, 1.5, 36, 26, 24, 31, 'tent', '#c8501f'],
      ['HLO-007', 'Cloudloft 20°F Down Bag', 'Sleep systems', 'Fjellbu', 'Fjellbu Distribution', 160, 340, 10, 1.0, 28, 12, 16, 18, 'moon', '#1f8f86'],
      ['HLO-008', 'Trailhead 35°F Quilt', 'Sleep systems', 'Kestrel Works', 'Pacific Rim Gear Supply', 118, 255, 12, 1.2, 31, 3, 2, 2, 'moon', '#1f8f86'],
      ['HLO-009', 'ThermalCore Air Pad', 'Sleep systems', 'Alder & Pine', 'Northwind Textiles', 58, 128, 15, 1.4, 39, 17, 22, 24, 'moon', '#1f8f86'],
      ['HLO-010', 'Closed-Cell Foam Mat', 'Sleep systems', 'Tidewater Co.', 'Harbourline Direct', 19, 44, 18, 1.6, 44, 24, 27, 32, 'moon', '#1f8f86'],
      ['HLO-011', 'Bivy Down Pillow', 'Sleep systems', 'Kestrel Works', 'Pacific Rim Gear Supply', 18, 42, 16, 1.1, 29, 21, 19, 26, 'moon', '#1f8f86'],
      ['HLO-012', 'Glacier -5°F Expedition Bag', 'Sleep systems', 'Valkyrie Alpine', 'Alpine Craft Imports', 255, 540, 6, 0.3, 8, 5, 7, 9, 'moon', '#1f8f86'],
      ['HLO-013', 'Cascade 55L Pack', 'Packs', 'Kestrel Works', 'Pacific Rim Gear Supply', 124, 268, 10, 1.2, 34, 16, 15, 21, 'backpack', '#3f62c8'],
      ['HLO-014', 'Summit 28L Daypack', 'Packs', 'Alder & Pine', 'Northwind Textiles', 64, 139, 14, 1.7, 48, 18, 21, 25, 'backpack', '#3f62c8'],
      ['HLO-015', 'Scramble 18L Fastpack', 'Packs', 'Valkyrie Alpine', 'Alpine Craft Imports', 52, 118, 12, 1.1, 22, 3, 2, 1, 'backpack', '#3f62c8'],
      ['HLO-016', 'Drylock 20L Rolltop', 'Packs', 'Tidewater Co.', 'Harbourline Direct', 24, 54, 18, 1.4, 33, 20, 23, 28, 'backpack', '#3f62c8'],
      ['HLO-017', 'Pack Rain Cover M', 'Packs', 'Tidewater Co.', 'Harbourline Direct', 11, 26, 22, 1.3, 27, 24, 22, 29, 'backpack', '#3f62c8'],
      ['HLO-018', 'Ultralight Hip Belt Pocket', 'Packs', 'Kestrel Works', 'Pacific Rim Gear Supply', 14, 32, 16, 0.9, 19, 16, 14, 20, 'backpack', '#3f62c8'],
      ['HLO-019', 'Cinder Pocket Titanium Stove', 'Cook & water', 'Cinder Gear', 'Cinder Metalworks', 29, 68, 18, 2.1, 58, 22, 19, 27, 'flame', '#a14a06'],
      ['HLO-020', 'Titanium 900ml Pot', 'Cook & water', 'Cinder Gear', 'Cinder Metalworks', 24, 56, 16, 1.5, 41, 18, 21, 23, 'flame', '#a14a06'],
      ['HLO-021', 'StreamPure Squeeze Filter', 'Cook & water', 'Cinder Gear', 'Cinder Metalworks', 21, 48, 20, 2.4, 67, 2, 2, 3, 'flame', '#a14a06'],
      ['HLO-022', 'Insulated 750ml Bottle', 'Cook & water', 'Tidewater Co.', 'Harbourline Direct', 14, 34, 24, 1.9, 52, 25, 28, 34, 'flame', '#a14a06'],
      ['HLO-023', 'Titanium Long Spoon', 'Cook & water', 'Cinder Gear', 'Cinder Metalworks', 6, 16, 30, 2.0, 51, 35, 32, 41, 'flame', '#a14a06'],
      ['HLO-024', 'Collapsible Pour-Over', 'Cook & water', 'Cinder Gear', 'Cinder Metalworks', 12, 29, 14, 1.0, 23, 14, 17, 19, 'flame', '#a14a06'],
      ['HLO-025', 'Merino 200 Base Tee', 'Apparel', 'Fjellbu', 'Fjellbu Distribution', 34, 78, 18, 1.8, 49, 21, 19, 26, 'shirt', '#7c3aed'],
      ['HLO-026', 'Ridge Shell Rain Jacket', 'Apparel', 'Alder & Pine', 'Northwind Textiles', 105, 229, 12, 1.2, 30, 14, 12, 16, 'shirt', '#7c3aed'],
      ['HLO-027', 'Stretch Trail Shorts', 'Apparel', 'Kestrel Works', 'Pacific Rim Gear Supply', 29, 68, 15, 1.1, 25, 16, 18, 22, 'shirt', '#7c3aed'],
      ['HLO-028', 'Fleece Grid Midlayer', 'Apparel', 'Fjellbu', 'Fjellbu Distribution', 48, 108, 14, 1.3, 35, 2, 3, 2, 'shirt', '#7c3aed'],
      ['HLO-029', 'Alpine Softshell Pants', 'Apparel', 'Valkyrie Alpine', 'Alpine Craft Imports', 68, 149, 12, 0.9, 20, 13, 15, 17, 'shirt', '#7c3aed'],
      ['HLO-030', 'Talus Trail Runner Men', 'Footwear', 'Valkyrie Alpine', 'Alpine Craft Imports', 72, 158, 12, 1.5, 43, 15, 17, 21, 'footprints', '#126e35'],
      ['HLO-031', 'Talus Trail Runner Women', 'Footwear', 'Valkyrie Alpine', 'Alpine Craft Imports', 72, 158, 12, 1.4, 38, 14, 16, 19, 'footprints', '#126e35'],
      ['HLO-032', 'Granite Mid Waterproof Boot', 'Footwear', 'Alder & Pine', 'Northwind Textiles', 96, 215, 10, 0.9, 24, 12, 11, 15, 'footprints', '#126e35'],
      ['HLO-033', 'Merino Crew Socks 2-Pack', 'Footwear', 'Fjellbu', 'Fjellbu Distribution', 14, 34, 24, 2.3, 62, 29, 31, 38, 'footprints', '#126e35'],
      ['HLO-034', 'Beacon 450 Headlamp', 'Light & navigation', 'Cinder Gear', 'Cinder Metalworks', 26, 59, 16, 1.7, 46, 3, 1, 2, 'compass', '#0284c7'],
      ['HLO-035', 'Camp Lantern USB-C', 'Light & navigation', 'Tidewater Co.', 'Harbourline Direct', 22, 49, 14, 1.1, 28, 16, 18, 22, 'compass', '#0284c7'],
      ['HLO-036', 'Baseplate Sighting Compass', 'Light & navigation', 'Alder & Pine', 'Northwind Textiles', 16, 38, 15, 0.8, 19, 18, 16, 21, 'compass', '#0284c7'],
      ['HLO-037', 'SOLAR Mini Power Bank 10k', 'Light & navigation', 'Tidewater Co.', 'Harbourline Direct', 28, 64, 12, 1.0, 26, 13, 15, 19, 'compass', '#0284c7'],
    ];

    const insertProd = db.prepare(`
      INSERT INTO products (
        sku, name, category_id, brand_id, supplier_id,
        cost_price, retail_price, reorder_point, daily_velocity,
        sold_30d, archived, icon, color
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);
    const insertStock = db.prepare(`
      INSERT INTO stock_levels (product_id, warehouse_id, qty, bin_code)
      VALUES (?, ?, ?, ?)
    `);
    const insertAlert = db.prepare(`
      INSERT INTO stock_alerts (product_id, status, severity, note)
      VALUES (?, ?, ?, ?)
    `);

    const aisles = ['A', 'B', 'C', 'D', 'E', 'F'];
    const prodIds = {};
    productDefs.forEach((p, idx) => {
      const [sku, name, cat, brand, sup, cost, retail, reorder, vel, sold30, tac, boi, flg, icon, color] = p;
      const info = insertProd.run(sku, name, catIds[cat], brandIds[brand], supIds[sup], cost, retail, reorder, vel, sold30, icon, color);
      const pid = Number(info.lastInsertRowid);
      prodIds[sku] = pid;

      const aisle = aisles[idx % aisles.length];
      const slot = String((idx % 8) + 1).padStart(2, '0');
      insertStock.run(pid, whIds.TAC, tac, `${aisle}-${slot}`);
      insertStock.run(pid, whIds.BOI, boi, `${aisles[(idx + 2) % 6]}-${String(((idx + 3) % 8) + 1).padStart(2, '0')}`);
      insertStock.run(pid, whIds.FLG, flg, `${aisles[(idx + 4) % 6]}-${String(((idx + 5) % 8) + 1).padStart(2, '0')}`);

      const total = tac + boi + flg;
      if (total === 0) {
        insertAlert.run(pid, 'open', 'out', 'Out of stock across all warehouses. Inbound PO-2041 (14 units) in transit.');
      } else if (total < reorder) {
        insertAlert.run(pid, 'open', 'low', `Total stock (${total}) is below reorder point (${reorder}).`);
      }
    });

    // Add 1 snoozed alert for completeness (matching reference: Open 6, Snoozed 1)
    insertAlert.run(prodIds['HLO-012'], 'snoozed', 'low', 'Seasonal winter item; snoozed until next month.');

    // 7. Product variants (5 families, size x colour matrix)
    const insertVar = db.prepare(`
      INSERT INTO product_variants (family_name, sku, size, color_name, product_id, qty, reorder_point)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const families = [
      ['Kestrel Down Jacket', 'KDJ', prodIds['HLO-001'], ['S', 'M', 'L', 'XL'], ['Slate', 'Ember', 'Pine']],
      ['Merino 200 Base Tee', 'MBT', prodIds['HLO-025'], ['S', 'M', 'L', 'XL'], ['Charcoal', 'Sage', 'Navy']],
      ['Ridge Shell Rain Jacket', 'RSJ', prodIds['HLO-026'], ['S', 'M', 'L', 'XL'], ['Ochre', 'Graphite', 'Spruce']],
      ['Talus Trail Runner', 'TTR', prodIds['HLO-030'], ['8', '9', '10', '11'], ['Storm', 'Clay', 'Moss']],
      ['Fleece Grid Midlayer', 'FGM', prodIds['HLO-028'], ['S', 'M', 'L', 'XL'], ['Ash', 'Rust', 'Teal']],
    ];
    families.forEach(([fam, prefix, pid, sizes, colors], fi) => {
      sizes.forEach((size, si) => {
        colors.forEach((color, ci) => {
          const base = ((fi * 7 + si * 5 + ci * 3) % 14);
          const qty = (fi === 0 && size === 'L' && color === 'Slate') ? 0 : (base < 3 ? base : base + 2);
          insertVar.run(fam, `${prefix}-${size}-${color.slice(0, 2).toUpperCase()}`, size, color, pid, qty, 5);
        });
      });
    });

    // 8. Customers (14)
    const insertCust = db.prepare(`
      INSERT INTO customers (name, email, account_type, city, total_spend, last_sale_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const custData = [
      ['Cascade Guiding Collective', 'gear@cascadeguiding.com', 'Trade', 'Seattle, WA', 14820, '2026-12-28 14:15:00'],
      ['Elena Morales', 'elena.morales@outlook.com', 'Retail', 'Portland, OR', 1290, '2026-12-28 11:02:00'],
      ['Boise Alpine Club', 'treasurer@boisealpine.org', 'Trade', 'Boise, ID', 9430, '2026-12-27 16:40:00'],
      ['Marcus Chen', 'marcus.chen@gmail.com', 'Retail', 'Tacoma, WA', 784, '2026-12-27 09:20:00'],
      ['Red Rock Outfitters', 'buyers@redrockoutfit.com', 'Trade', 'Flagstaff, AZ', 11250, '2026-12-26 15:10:00'],
      ['Sienna Patel', 'sienna.patel@proton.me', 'Retail', 'Bend, OR', 642, '2026-12-26 13:05:00'],
      ['Jonah Kowalski', 'j.kowalski@fastmail.com', 'Retail', 'Spokane, WA', 980, '2026-12-25 17:30:00'],
      ['Wasatch Trail Scouts', 'ops@wasatchscouts.org', 'Trade', 'Salt Lake City, UT', 6890, '2026-12-24 10:45:00'],
      ['Amara Okafor', 'amara.okafor@gmail.com', 'Retail', 'Flagstaff, AZ', 520, '2026-12-23 12:18:00'],
      ['Liam Henderson', 'liam.h@icloud.com', 'Retail', 'Boise, ID', 1140, '2026-12-22 14:55:00'],
      ['Pacific Ridge Lodge', 'supply@pacificridgelodge.com', 'Trade', 'Ashford, WA', 8320, '2026-12-21 09:30:00'],
      ['Hana Takahashi', 'hana.t@gmail.com', 'Retail', 'Eugene, OR', 435, '2026-12-20 16:22:00'],
      ['Gabe Lindholm', 'gabe.lindholm@hey.com', 'Retail', 'Missoula, MT', 876, '2026-12-19 11:48:00'],
      ['Canyonlands Backpacking', 'info@canyonlandspack.com', 'Trade', 'Moab, UT', 5410, '2026-12-18 15:00:00'],
    ];
    const custIds = custData.map((c) => Number(insertCust.run(...c).lastInsertRowid));

    // 9. Sales (59) across the last 7 days
    const insertSale = db.prepare(`
      INSERT INTO sales (
        sale_number, customer_id, customer_name, channel, warehouse_id,
        items_count, subtotal, discount_pct, tax_amount, total, cost_total, payment_method, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertSaleItem = db.prepare(`
      INSERT INTO sale_items (sale_id, product_id, product_name, qty, unit_price, unit_cost)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const channels = ['Till', 'Online', 'Trade'];
    const payMethods = ['Card', 'Cash', 'Account'];
    const whKeys = ['TAC', 'BOI', 'FLG'];
    for (let i = 0; i < 59; i++) {
      const daysAgo = i < 4 ? 0 : (i % 7);
      const pIdx = (i * 5) % productDefs.length;
      const prod = productDefs[pIdx];
      const pid = prodIds[prod[0]];
      const qty = (i % 4 === 0) ? 2 : 1;
      const unitPrice = prod[6];
      const unitCost = prod[5];
      const subtotal = Number((unitPrice * qty).toFixed(2));
      const disc = i % 9 === 0 ? 5 : 0;
      const discounted = subtotal * (1 - disc / 100);
      const tax = Number((discounted * 0.082).toFixed(2));
      const total = Number((discounted + tax).toFixed(2));
      const costTotal = Number((unitCost * qty).toFixed(2));
      const cIdx = i % custData.length;
      const channel = channels[i % 3];
      const pay = channel === 'Trade' ? 'Account' : payMethods[i % 2];
      const whKey = whKeys[i % 3];
      const hour = String(9 + (i % 9)).padStart(2, '0');
      const min = String((i * 7) % 60).padStart(2, '0');
      const d = new Date(Date.UTC(2026, 11, 29 - daysAgo, Number(hour), Number(min), 0));
      const ts = d.toISOString().slice(0, 19).replace('T', ' ');
      const saleNum = `SL-${String(4100 + i)}`;
      const sInfo = insertSale.run(
        saleNum,
        i % 5 === 0 ? null : custIds[cIdx],
        i % 5 === 0 ? 'Walk-in customer' : custData[cIdx][0],
        channel,
        whIds[whKey],
        qty,
        subtotal,
        disc,
        tax,
        total,
        costTotal,
        pay,
        ts
      );
      insertSaleItem.run(Number(sInfo.lastInsertRowid), pid, prod[1], qty, unitPrice, unitCost);
    }

    // 10. Stock movements (48)
    const insertMov = db.prepare(`
      INSERT INTO stock_movements (movement_type, product_id, warehouse_id, target_warehouse_id, qty_delta, reference, actor, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const movTypes = ['sale', 'received', 'transfer', 'count', 'return', 'writeoff'];
    for (let i = 0; i < 48; i++) {
      const mType = i < 10 ? 'sale' : movTypes[i % movTypes.length];
      const prod = productDefs[(i * 3) % productDefs.length];
      const pid = prodIds[prod[0]];
      const whKey = whKeys[i % 3];
      const tWh = mType === 'transfer' ? whIds[whKeys[(i + 1) % 3]] : null;
      const delta = (mType === 'sale' || mType === 'writeoff') ? -((i % 3) + 1) : ((i % 6) + 2);
      const ref = mType === 'sale' ? `SL-${4100 + (i % 59)}` :
                  mType === 'received' ? `PO-${2030 + (i % 10)}` :
                  mType === 'transfer' ? `TR-${800 + i}` :
                  mType === 'return' ? `RT-${300 + (i % 6)}` : `CT-${500 + i}`;
      const d = new Date(Date.UTC(2026, 11, 29 - Math.floor(i / 4), 10 + (i % 8), (i * 11) % 60, 0));
      insertMov.run(mType, pid, whIds[whKey], tWh, delta, ref, i % 3 === 0 ? 'Noor Castellanos' : (i % 3 === 1 ? 'Owen Mercer' : 'Priya Nair'), `${mType} movement recorded`, d.toISOString().slice(0, 19).replace('T', ' '));
    }

    // 11. Quotes (6: 3 Open, 2 Won, 1 Lost)
    const insertQuote = db.prepare(`
      INSERT INTO quotes (quote_number, customer_id, customer_name, note, total, valid_until, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    [
      ['QT-1041', custIds[0], custData[0][0], 'Winter guide team insulated kit (12 jackets + 12 packs)', 6816, '2027-01-12', 'Sent', '2026-12-27 10:20:00'],
      ['QT-1042', custIds[4], custData[4][0], 'Spring canyon season headlamps & filters restock', 2340, '2027-01-15', 'Sent', '2026-12-26 14:05:00'],
      ['QT-1043', custIds[7], custData[7][0], 'Scout troop shelter bundle (6 tents + footprints)', 3288, '2027-01-20', 'Draft', '2026-12-28 09:40:00'],
      ['QT-1038', custIds[2], custData[2][0], 'Boise club autumn sleeping bag order', 4080, '2026-12-10', 'Won', '2026-12-01 11:30:00'],
      ['QT-1039', custIds[10], custData[10][0], 'Lodge guest daypacks & bottles', 2772, '2026-12-15', 'Won', '2026-12-04 16:10:00'],
      ['QT-1035', custIds[13], custData[13][0], 'Annual footwear replacement quote', 1896, '2026-12-08', 'Lost', '2026-11-28 13:15:00'],
    ].forEach((q) => insertQuote.run(...q));

    // 12. Invoices (7: 4 Unpaid/Overdue, 3 Paid)
    const insertInv = db.prepare(`
      INSERT INTO invoices (invoice_number, customer_id, customer_name, issued_at, due_at, total, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    [
      ['INV-3081', custIds[0], custData[0][0], '2026-11-20', '2026-12-20', 1485, 'Overdue'],
      ['INV-3082', custIds[2], custData[2][0], '2026-11-25', '2026-12-25', 1060, 'Overdue'],
      ['INV-3083', custIds[4], custData[4][0], '2026-12-10', '2027-01-09', 1248, 'Unpaid'],
      ['INV-3084', custIds[7], custData[7][0], '2026-12-18', '2027-01-17', 920, 'Unpaid'],
      ['INV-3078', custIds[10], custData[10][0], '2026-11-15', '2026-12-15', 1320, 'Paid'],
      ['INV-3079', custIds[13], custData[13][0], '2026-11-22', '2026-12-22', 842, 'Paid'],
      ['INV-3080', custIds[0], custData[0][0], '2026-12-01', '2026-12-31', 610, 'Paid'],
    ].forEach((inv) => insertInv.run(...inv));

    // 13. Returns (5: 3 active, 2 processed)
    const insertRet = db.prepare(`
      INSERT INTO returns (return_number, customer_name, product_id, product_name, warehouse_id, qty, reason, retail_value, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    [
      ['RT-301', 'Marcus Chen', prodIds['HLO-030'], 'Talus Trail Runner Men', whIds.TAC, 1, 'Size exchange — half size small', 158, 'Requested'],
      ['RT-302', 'Sienna Patel', prodIds['HLO-026'], 'Ridge Shell Rain Jacket', whIds.BOI, 1, 'Zipper stiff on cuff', 229, 'Received'],
      ['RT-303', 'Amara Okafor', prodIds['HLO-034'], 'Beacon 450 Headlamp', whIds.FLG, 1, 'Battery latch cracked', 59, 'Requested'],
      ['RT-298', 'Elena Morales', prodIds['HLO-014'], 'Summit 28L Daypack', whIds.TAC, 1, 'Changed mind', 139, 'Restocked'],
      ['RT-299', 'Liam Henderson', prodIds['HLO-021'], 'StreamPure Squeeze Filter', whIds.BOI, 1, 'Damaged seal', 48, 'Written off'],
    ].forEach((r) => insertRet.run(...r));

    // 14. Purchase orders (6: 4 Open, 2 Received)
    const insertPo = db.prepare(`
      INSERT INTO purchase_orders (po_number, supplier_id, warehouse_id, status, due_date, items_summary, units_total, total_cost)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    [
      ['PO-2041', supIds['Fjellbu Distribution'], whIds.TAC, 'Ordered', '2027-01-04', 'Kestrel Down Jacket × 14, Fleece Grid Midlayer × 10', 24, 2468],
      ['PO-2042', supIds['Cinder Metalworks'], whIds.BOI, 'Ordered', '2027-01-06', 'StreamPure Squeeze Filter × 24, Beacon 450 Headlamp × 18', 42, 972],
      ['PO-2043', supIds['Pacific Rim Gear Supply'], whIds.FLG, 'Draft', '2027-01-10', 'Trailhead 35°F Quilt × 10', 10, 1180],
      ['PO-2044', supIds['Alpine Craft Imports'], whIds.TAC, 'Ordered', '2027-01-14', 'Alpine Storm Bivy × 8, Scramble 18L Fastpack × 12', 20, 1520],
      ['PO-2038', supIds['Northwind Textiles'], whIds.BOI, 'Received', '2026-12-12', 'Solstice 3P Family Tent × 10, ThermalCore Air Pad × 20', 30, 3560],
      ['PO-2039', supIds['Harbourline Direct'], whIds.FLG, 'Received', '2026-12-18', 'Drylock 20L Rolltop × 25, Insulated 750ml Bottle × 30', 55, 1020],
    ].forEach((po) => insertPo.run(...po));

    // 15. P&L monthly (12 months)
    const insertPnl = db.prepare(`
      INSERT INTO pnl_monthly (month_key, month_label, revenue, cogs, payroll, rent, marketing, logistics, other_opex, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const pnlRows = [
      ['2026-01', 'Jan', 108400, 56368, 22100, 8400, 5400, 4200, 2900, 1],
      ['2026-02', 'Feb', 112900, 58708, 22100, 8400, 5600, 4300, 2950, 2],
      ['2026-03', 'Mar', 124500, 64740, 22800, 8400, 6100, 4700, 3100, 3],
      ['2026-04', 'Apr', 132200, 68744, 22800, 8400, 6400, 5100, 3200, 4],
      ['2026-05', 'May', 141800, 73736, 23400, 8600, 6800, 5400, 3300, 5],
      ['2026-06', 'Jun', 150200, 78104, 23400, 8600, 7200, 5700, 3400, 6],
      ['2026-07', 'Jul', 138600, 72072, 23600, 8600, 6900, 5300, 3100, 7],
      ['2026-08', 'Aug', 142100, 73892, 23600, 8600, 7100, 5450, 3150, 8],
      ['2026-09', 'Sep', 129400, 67288, 23800, 8600, 6200, 4950, 3050, 9],
      ['2026-10', 'Oct', 136800, 71136, 23800, 8600, 6500, 5200, 3100, 10],
      ['2026-11', 'Nov', 149200, 77584, 24200, 8600, 7600, 5800, 3400, 11],
      ['2026-12', 'Dec', 154282, 78219, 24200, 8600, 8200, 6100, 3500, 12],
    ];
    pnlRows.forEach((r) => insertPnl.run(...r));

    // 16. Notifications
    const insertNotif = db.prepare(`
      INSERT INTO notifications (title, body, severity, is_read, link_route)
      VALUES (?, ?, ?, ?, ?)
    `);
    [
      ['Out of stock: Kestrel Down Jacket', 'Zero units across all 3 warehouses. PO-2041 is in transit.', 'bad', 0, '/alerts'],
      ['2 overdue invoices ($2,545)', 'Cascade Guiding Collective and Boise Alpine Club are past due.', 'warn', 0, '/invoices'],
      ['PO-2041 expected Jan 4', 'Fjellbu Distribution confirmed 24 units arriving at Tacoma DC.', 'info', 0, '/purchases'],
      ['Low stock: Beacon 450 Headlamp', 'Only 6 units remaining across all sites.', 'warn', 0, '/alerts'],
    ].forEach((n) => insertNotif.run(...n));

    // 17. Bookmarks
    const insertBm = db.prepare(`INSERT INTO bookmarks (route, label) VALUES (?, ?)`);
    [
      ['/levels', 'Stock levels'],
      ['/alerts', 'Stock alerts'],
      ['/pos', 'Point of sale'],
    ].forEach((b) => insertBm.run(...b));

    return { seeded: true, products: productDefs.length, sales: 59, customers: custData.length };
  });
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  const db = getDb();
  const result = seedDatabase(db, { force });
  console.log('Seed result:', JSON.stringify(result));
  closeDb();
}

module.exports = { seedDatabase };
