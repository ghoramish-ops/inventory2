window.PagesInventory = (() => {
  async function products(el) {
    let filter = { q: '', category: 'all', brand: 'all', sort: 'name', archived: '0', view: 'grid' };
    const [cats, brands] = await Promise.all([API.get('/api/categories'), API.get('/api/brands')]);

    async function render() {
      const qs = new URLSearchParams({ q: filter.q, category: filter.category, brand: filter.brand, sort: filter.sort, archived: filter.archived }).toString();
      const data = await API.get(`/api/products?${qs}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Products</h1><p class="page-subtitle">${data.rows.length} catalog items</p></div>
          <div class="page-actions">
            <button type="button" class="btn btn-sm" id="pr-export">Export</button>
            <button type="button" class="btn btn-primary btn-sm" id="pr-new">New product</button>
          </div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <div class="toolbar-group">
              <input class="input" id="pr-q" placeholder="Search products or SKUs" value="${UI.esc(filter.q)}" />
              <select class="select" id="pr-cat"><option value="all">All categories</option>${cats.rows.map((c) => `<option value="${UI.esc(c.name)}" ${filter.category === c.name ? 'selected' : ''}>${UI.esc(c.name)}</option>`).join('')}</select>
              <select class="select" id="pr-brand"><option value="all">All brands</option>${brands.rows.map((b) => `<option value="${UI.esc(b.name)}" ${filter.brand === b.name ? 'selected' : ''}>${UI.esc(b.name)}</option>`).join('')}</select>
              <select class="select" id="pr-sort">
                <option value="name" ${filter.sort === 'name' ? 'selected' : ''}>Name A–Z</option>
                <option value="price_desc" ${filter.sort === 'price_desc' ? 'selected' : ''}>Price, high first</option>
                <option value="stock_desc" ${filter.sort === 'stock_desc' ? 'selected' : ''}>Most in stock</option>
                <option value="newest" ${filter.sort === 'newest' ? 'selected' : ''}>Newest</option>
              </select>
            </div>
            <div class="toolbar-group">
              <button type="button" class="chip ${filter.archived === '1' ? 'active' : ''}" id="pr-arch">${filter.archived === '1' ? 'Showing Archived' : 'Archived'}</button>
              <div class="tabs">
                <button type="button" class="tab-btn ${filter.view === 'grid' ? 'active' : ''}" data-pv="grid">Grid</button>
                <button type="button" class="tab-btn ${filter.view === 'table' ? 'active' : ''}" data-pv="table">Table</button>
              </div>
            </div>
          </div>
          ${filter.view === 'grid' ? `
            <div class="grid grid-4">
              ${data.rows.map((p) => {
                const st = p.on_hand === 0 ? 'badge-bad' : (p.on_hand < p.reorder_point ? 'badge-warn' : 'badge-good');
                const pct = Math.min(100, Math.round((p.on_hand / Math.max(p.reorder_point * 3, 1)) * 100));
                return `<div class="card" style="box-shadow:none;background:var(--card-2);padding:14px;">
                  <div class="flex-between mb-2">
                    <span class="icon-tile" style="background:${UI.esc(p.color)}">${Icons.svg(p.icon, 16)}</span>
                    <span class="badge ${st}">${p.on_hand === 0 ? 'Out' : (p.on_hand < p.reorder_point ? 'Low' : p.on_hand + ' in')}</span>
                  </div>
                  <div class="row-title">${UI.esc(p.name)}</div>
                  <div class="row-sub">${UI.esc(p.sku)} · ${UI.esc(p.brand_name)}</div>
                  <div class="progress-track mt-2"><div class="progress-fill ${p.on_hand === 0 ? 'bad' : (p.on_hand < p.reorder_point ? 'warn' : 'good')}" style="width:${pct}%"></div></div>
                  <div class="flex-between mt-3">
                    <strong>${UI.money(p.retail_price)}</strong>
                    <span class="row-sub">${p.sold_30d} sold · 30 d</span>
                  </div>
                  <div class="flex-between mt-2">
                    <button type="button" class="btn btn-ghost btn-sm" data-edit-prod="${p.id}">Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm" style="color:var(--bad);" data-del-prod="${p.id}">${p.archived ? 'Delete' : 'Archive'}</button>
                  </div>
                </div>`;
              }).join('')}
            </div>
          ` : `
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>Product</th><th>Category</th><th>Brand</th><th class="num">Cost</th><th class="num">Retail</th><th class="num">On hand</th><th></th></tr></thead>
              <tbody>${data.rows.map((p) => `<tr>
                <td><div class="row-title">${UI.esc(p.name)}</div><div class="row-sub">${UI.esc(p.sku)}</div></td>
                <td>${UI.esc(p.category_name)}</td><td>${UI.esc(p.brand_name)}</td>
                <td class="num">${UI.money(p.cost_price)}</td><td class="num fw-600">${UI.money(p.retail_price)}</td>
                <td class="num">${p.on_hand}</td>
                <td class="num"><button type="button" class="btn btn-ghost btn-sm" data-edit-prod="${p.id}">Edit</button></td>
              </tr>`).join('')}</tbody>
            </table></div>
          `}
        </div>`;

      el.querySelector('#pr-export').onclick = () => API.exportCsv('products');
      el.querySelector('#pr-new').onclick = () => App.openQuickAdd('product', render);
      el.querySelector('#pr-q').onchange = (e) => { filter.q = e.target.value; render(); };
      el.querySelector('#pr-cat').onchange = (e) => { filter.category = e.target.value; render(); };
      el.querySelector('#pr-brand').onchange = (e) => { filter.brand = e.target.value; render(); };
      el.querySelector('#pr-sort').onchange = (e) => { filter.sort = e.target.value; render(); };
      el.querySelector('#pr-arch').onclick = () => { filter.archived = filter.archived === '1' ? '0' : '1'; render(); };
      el.querySelectorAll('[data-pv]').forEach((b) => b.onclick = () => { filter.view = b.dataset.pv; render(); });
      el.querySelectorAll('[data-edit-prod]').forEach((b) => b.onclick = () => {
        const p = data.rows.find((x) => String(x.id) === b.dataset.editProd);
        if (!p) return;
        UI.openModal({
          title: `Edit ${p.sku}`,
          bodyHtml: `
            <div class="field"><label>Name</label><input class="input" name="name" value="${UI.esc(p.name)}" required /></div>
            <div class="form-row-2">
              <div class="field"><label>Cost ($)</label><input class="input" name="cost_price" type="number" step="0.01" min="0" value="${p.cost_price}" required /></div>
              <div class="field"><label>Retail ($)</label><input class="input" name="retail_price" type="number" step="0.01" min="0" value="${p.retail_price}" required /></div>
            </div>
            <div class="field"><label>Reorder point</label><input class="input" name="reorder_point" type="number" min="0" value="${p.reorder_point}" required /></div>`,
          onSubmit: async (form) => {
            await API.patch(`/api/products/${p.id}`, form);
            UI.toast('Product updated', 'good');
            render();
          },
        });
      });
      el.querySelectorAll('[data-del-prod]').forEach((b) => b.onclick = async () => {
        const p = data.rows.find((x) => String(x.id) === b.dataset.delProd);
        if (!p) return;
        if (!p.archived) {
          await API.patch(`/api/products/${p.id}`, { archived: true });
          UI.toast(`${p.sku} archived`);
        } else {
          await API.del(`/api/products/${p.id}`);
          UI.toast(`${p.sku} deleted`);
        }
        render();
      });
    }
    await render();
  }

  async function categories(el) {
    let q = '';
    async function render() {
      const data = await API.get(`/api/categories?q=${encodeURIComponent(q)}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Categories</h1><p class="page-subtitle">Organize catalog groups and valuation</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="cat-new">New category</button></div>
        </div>
        <div class="mb-3"><input class="input" id="cat-q" placeholder="Search categories" value="${UI.esc(q)}" /></div>
        <div class="grid grid-3 anim-in">
          ${data.rows.map((c) => `
            <div class="card">
              <div class="flex-between mb-2">
                <span class="icon-tile" style="background:${UI.esc(c.color)}">${Icons.svg(c.icon, 18)}</span>
                <span class="badge badge-neutral">${c.product_count} SKUs</span>
              </div>
              <div class="card-title">${UI.esc(c.name)}</div>
              <p class="row-sub mt-2">${UI.esc(c.description)}</p>
              <div class="mini-boxes mt-3" style="grid-template-columns:repeat(3,1fr);">
                <div class="mini-box"><strong>${c.product_count}</strong><span>Products</span></div>
                <div class="mini-box"><strong>${UI.num(c.units)}</strong><span>Units</span></div>
                <div class="mini-box"><strong>${UI.money(c.at_cost)}</strong><span>At cost</span></div>
              </div>
            </div>`).join('')}
        </div>`;
      el.querySelector('#cat-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelector('#cat-new').onclick = () => UI.openModal({
        title: 'New category',
        bodyHtml: `<div class="field"><label>Name</label><input class="input" name="name" required /></div><div class="field"><label>Description</label><input class="input" name="description" /></div><div class="field"><label>Color</label><input class="input" name="color" type="color" value="#1f8f86" /></div>`,
        onSubmit: async (form) => { await API.post('/api/categories', form); UI.toast('Category added', 'good'); render(); },
      });
    }
    await render();
  }

  async function brands(el) {
    let q = '', sort = 'sales';
    async function render() {
      const data = await API.get(`/api/brands?q=${encodeURIComponent(q)}&sort=${sort}`);
      const totalSales = data.rows.reduce((s, r) => s + r.sales_30d, 0) || 1;
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Brands</h1><p class="page-subtitle">Brand performance and gross margin</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="br-new">New brand</button></div>
        </div>
        <div class="grid grid-val anim-in">
          <div class="card">
            <div class="toolbar">
              <input class="input" id="br-q" placeholder="Search brands" value="${UI.esc(q)}" />
              <div class="chips">${['sales', 'units', 'name'].map((s) => `<button type="button" class="chip ${sort === s ? 'active' : ''}" data-br-sort="${s}">${s === 'sales' ? 'Sales' : s === 'units' ? 'Units' : 'A–Z'}</button>`).join('')}</div>
            </div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>Brand</th><th class="num">Products</th><th class="num">On hand</th><th class="num">Sales · 30 d</th><th class="num">Margin</th></tr></thead>
              <tbody>${data.rows.map((b) => `<tr>
                <td><div class="cell-flex"><span class="avatar avatar-sm" style="background:${UI.esc(b.color)}">${UI.esc(b.monogram)}</span><div><div class="row-title">${UI.esc(b.name)}</div><div class="row-sub">${UI.esc(b.country)} · since ${b.since_year}</div></div></div></td>
                <td class="num">${b.product_count}</td><td class="num">${UI.num(b.on_hand)}</td>
                <td class="num fw-600">${UI.money(b.sales_30d)}</td><td class="num">${Number(b.margin_pct).toFixed(1)}%</td>
              </tr>`).join('')}</tbody>
            </table></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Share of sales</span><span class="card-meta">30 days</span></div>
            <div class="legend-list">${data.rows.map((b) => {
              const pct = Math.round((b.sales_30d / totalSales) * 100);
              return `<div><div class="flex-between" style="font-size:0.84rem;margin-bottom:4px;"><span>${UI.esc(b.name)}</span><span class="fw-600">${pct}%</span></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${UI.esc(b.color)}"></div></div></div>`;
            }).join('')}</div>
          </div>
        </div>`;
      el.querySelector('#br-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-br-sort]').forEach((b) => b.onclick = () => { sort = b.dataset.brSort; render(); });
      el.querySelector('#br-new').onclick = () => UI.openModal({
        title: 'New brand',
        bodyHtml: `<div class="field"><label>Name</label><input class="input" name="name" required /></div><div class="form-row-2"><div class="field"><label>Country</label><input class="input" name="country" value="USA" /></div><div class="field"><label>Since year</label><input class="input" name="since_year" type="number" value="2025" /></div></div>`,
        onSubmit: async (form) => { await API.post('/api/brands', form); UI.toast('Brand created', 'good'); render(); },
      });
    }
    await render();
  }

  async function variants(el) {
    let selectedFamily = null;
    async function render() {
      const data = await API.get('/api/variants');
      if (!selectedFamily && data.families[0]) selectedFamily = data.families[0].family_name;
      const fam = data.families.find((f) => f.family_name === selectedFamily) || data.families[0];
      const sizes = fam ? [...new Set(fam.variants.map((v) => v.size))] : [];
      const colors = fam ? [...new Set(fam.variants.map((v) => v.color_name))] : [];
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Variants</h1><p class="page-subtitle">Size × colour stock matrix</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="var-new">New variant</button></div>
        </div>
        <div class="grid grid-split anim-in">
          <div class="card" style="padding:10px;">
            ${data.families.map((f) => `
              <button type="button" class="btn btn-ghost" style="width:100%;justify-content:space-between;height:auto;padding:10px 12px;margin-bottom:4px;${f.family_name === selectedFamily ? 'background:var(--accent-soft);color:var(--accent);' : ''}" data-fam="${UI.esc(f.family_name)}">
                <div style="text-align:left;"><div class="fw-600">${UI.esc(f.family_name)}</div><div class="row-sub">${f.variants.length} variants · ${f.total_units} units</div></div>
                ${f.low_count ? `<span class="badge badge-warn">${f.low_count} low</span>` : ''}
              </button>`).join('')}
          </div>
          <div class="card">
            ${fam ? `
              <div class="card-header"><span class="card-title">${UI.esc(fam.family_name)}</span><div class="flex-wrap" style="font-size:0.74rem;"><span class="badge badge-good">Healthy</span><span class="badge badge-warn">Low</span><span class="badge badge-bad">Out</span></div></div>
              <div class="table-wrap"><table class="data-table matrix-table">
                <thead><tr><th>Size \\ Colour</th>${colors.map((c) => `<th>${UI.esc(c)}</th>`).join('')}</tr></thead>
                <tbody>${sizes.map((sz) => `<tr><td class="fw-700">${UI.esc(sz)}</td>${colors.map((cl) => {
                  const v = fam.variants.find((x) => x.size === sz && x.color_name === cl);
                  if (!v) return '<td>—</td>';
                  const cls = v.qty === 0 ? 'out' : (v.qty < v.reorder_point ? 'low' : '');
                  return `<td><button type="button" class="matrix-cell ${cls}" data-var-id="${v.id}" data-var-qty="${v.qty}" data-var-sku="${UI.esc(v.sku)}"><span>${v.qty}</span><small style="font-size:0.65rem;opacity:0.8;">${UI.esc(v.sku)}</small></button></td>`;
                }).join('')}</tr>`).join('')}</tbody>
              </table></div>
            ` : '<div class="empty-state">No variant families yet.</div>'}
          </div>
        </div>`;
      el.querySelectorAll('[data-fam]').forEach((b) => b.onclick = () => { selectedFamily = b.dataset.fam; render(); });
      el.querySelectorAll('[data-var-id]').forEach((b) => b.onclick = () => UI.openModal({
        title: `Update ${b.dataset.varSku}`,
        bodyHtml: `<div class="field"><label>On-hand quantity</label><input class="input" name="qty" type="number" min="0" value="${b.dataset.varQty}" required /></div>`,
        onSubmit: async (form) => { await API.patch(`/api/variants/${b.dataset.varId}`, { qty: Number(form.qty) }); UI.toast('Variant stock updated', 'good'); render(); },
      }));
      el.querySelector('#var-new').onclick = () => UI.openModal({
        title: 'New variant',
        bodyHtml: `<div class="field"><label>Family name</label><input class="input" name="family_name" value="${UI.esc(selectedFamily || 'Kestrel Down Jacket')}" required /></div>
          <div class="field"><label>SKU</label><input class="input" name="sku" required /></div>
          <div class="form-row-2"><div class="field"><label>Size</label><input class="input" name="size" required /></div><div class="field"><label>Colour</label><input class="input" name="color_name" required /></div></div>
          <div class="field"><label>Initial qty</label><input class="input" name="qty" type="number" min="0" value="5" /></div>`,
        onSubmit: async (form) => { await API.post('/api/variants', form); UI.toast('Variant added', 'good'); render(); },
      });
    }
    await render();
  }

  async function movements(el) {
    let tab = 'log', type = 'all', q = '', wh = 'all', limit = 40;
    const [prods, whs] = await Promise.all([API.get('/api/products'), API.get('/api/warehouses')]);
    async function render() {
      const data = await API.get(`/api/movements?type=${type}&q=${encodeURIComponent(q)}&warehouse=${wh}&limit=${limit}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Stock movements</h1><p class="page-subtitle">Full audit trail of sales, receipts, transfers, and adjustments</p></div>
          <div class="page-actions">
            <button type="button" class="btn btn-sm" id="mv-export">Export CSV</button>
            <button type="button" class="btn btn-primary btn-sm" id="mv-transfer">New transfer</button>
          </div>
        </div>
        <div class="mb-3"><div class="tabs">
          <button type="button" class="tab-btn ${tab === 'log' ? 'active' : ''}" data-mt="log">Activity log</button>
          <button type="button" class="tab-btn ${tab === 'transfer' ? 'active' : ''}" data-mt="transfer">Transfer</button>
          <button type="button" class="tab-btn ${tab === 'adjust' ? 'active' : ''}" data-mt="adjust">Count & adjust</button>
        </div></div>
        <div class="card anim-in">
          ${tab === 'log' ? `
            <div class="toolbar">
              <div class="toolbar-group">
                <input class="input" id="mv-q" placeholder="Search product, SKU or reference" value="${UI.esc(q)}" />
                <select class="select" id="mv-wh"><option value="all">All warehouses</option>${whs.rows.map((w) => `<option value="${w.code}" ${wh === w.code ? 'selected' : ''}>${UI.esc(w.name)}</option>`).join('')}</select>
              </div>
              <div class="chips">${['all', 'sale', 'received', 'transfer', 'count', 'return', 'writeoff'].map((t) => `<button type="button" class="chip ${type === t ? 'active' : ''}" data-mv-type="${t}">${t === 'all' ? 'All' : t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
            </div>
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>When</th><th>Type</th><th>Product</th><th class="num">Qty</th><th>Where</th><th>Reference</th><th>By</th></tr></thead>
              <tbody>${data.rows.map((m) => `<tr>
                <td>${UI.shortDate(m.created_at)}</td>
                <td><span class="badge badge-neutral">${UI.esc(m.movement_type)}</span></td>
                <td><div class="row-title">${UI.esc(m.product_name)}</div><div class="row-sub">${UI.esc(m.sku)}</div></td>
                <td class="num fw-700" style="color:${m.qty_delta < 0 ? 'var(--bad)' : 'var(--good)'}">${m.qty_delta > 0 ? '+' : ''}${m.qty_delta}</td>
                <td>${UI.esc(m.warehouse_code)}${m.target_code ? ` → ${UI.esc(m.target_code)}` : ''}</td>
                <td>${UI.esc(m.reference)}</td><td>${UI.esc(m.actor)}</td>
              </tr>`).join('')}</tbody>
            </table></div>
            ${data.hasMore ? `<div class="mt-3" style="text-align:center;"><button type="button" class="btn btn-sm" id="mv-more">Show more (${data.total - data.rows.length} left)</button></div>` : ''}
          ` : tab === 'transfer' ? `
            <form id="mv-tr-form" class="form-grid" style="max-width:480px;">
              <div class="field"><label>Product</label><select class="select" name="product_id">${prods.rows.map((p) => `<option value="${p.id}">${UI.esc(p.name)} (${p.on_hand} total)</option>`).join('')}</select></div>
              <div class="form-row-2">
                <div class="field"><label>From warehouse</label><select class="select" name="from_warehouse_id">${whs.rows.map((w) => `<option value="${w.id}">${UI.esc(w.name)}</option>`).join('')}</select></div>
                <div class="field"><label>To warehouse</label><select class="select" name="to_warehouse_id">${whs.rows.map((w, i) => `<option value="${w.id}" ${i === 1 ? 'selected' : ''}>${UI.esc(w.name)}</option>`).join('')}</select></div>
              </div>
              <div class="field"><label>Quantity</label><input class="input" name="qty" type="number" min="1" value="2" required /></div>
              <div><button type="submit" class="btn btn-primary btn-sm">Execute transfer</button></div>
            </form>
          ` : `
            <form id="mv-adj-form" class="form-grid" style="max-width:480px;">
              <div class="field"><label>Product</label><select class="select" name="product_id">${prods.rows.map((p) => `<option value="${p.id}">${UI.esc(p.name)}</option>`).join('')}</select></div>
              <div class="form-row-2">
                <div class="field"><label>Warehouse</label><select class="select" name="warehouse_id">${whs.rows.map((w) => `<option value="${w.id}">${UI.esc(w.name)}</option>`).join('')}</select></div>
                <div class="field"><label>New counted qty</label><input class="input" name="new_qty" type="number" min="0" value="15" required /></div>
              </div>
              <div class="field"><label>Note</label><input class="input" name="note" value="Physical cycle count" /></div>
              <div><button type="submit" class="btn btn-primary btn-sm">Save count</button></div>
            </form>
          `}
        </div>`;
      el.querySelector('#mv-export').onclick = () => API.exportCsv('movements');
      el.querySelector('#mv-transfer').onclick = () => { tab = 'transfer'; render(); };
      el.querySelectorAll('[data-mt]').forEach((b) => b.onclick = () => { tab = b.dataset.mt; render(); });
      if (tab === 'log') {
        el.querySelector('#mv-q').onchange = (e) => { q = e.target.value; render(); };
        el.querySelector('#mv-wh').onchange = (e) => { wh = e.target.value; render(); };
        el.querySelectorAll('[data-mv-type]').forEach((b) => b.onclick = () => { type = b.dataset.mvType; render(); });
        const more = el.querySelector('#mv-more');
        if (more) more.onclick = () => { limit += 40; render(); };
      } else if (tab === 'transfer') {
        el.querySelector('#mv-tr-form').onsubmit = async (e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.target).entries());
          try { const res = await API.post('/api/movements/transfer', d); UI.toast(`Transfer ${res.reference} complete`, 'good'); tab = 'log'; render(); }
          catch (err) { UI.toast(err.message, 'bad'); }
        };
      } else {
        el.querySelector('#mv-adj-form').onsubmit = async (e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.target).entries());
          try { const res = await API.post('/api/movements/adjust', d); UI.toast(`Count saved (${res.reference})`, 'good'); tab = 'log'; render(); }
          catch (err) { UI.toast(err.message, 'bad'); }
        };
      }
    }
    await render();
  }

  async function warehouses(el) {
    const data = await API.get('/api/warehouses');
    el.innerHTML = `
      <div class="page-header anim-in">
        <div><h1>Warehouses</h1><p class="page-subtitle">Capacity, cost value, and low-stock items per site</p></div>
        <div class="page-actions">
          <a href="/bins" data-route="/bins" class="btn btn-sm">Bin map</a>
          <button type="button" class="btn btn-primary btn-sm" id="wh-move">Move stock</button>
        </div>
      </div>
      <div class="grid grid-3 anim-in">
        ${data.rows.map((w) => `
          <div class="card">
            <div class="flex-between mb-3">
              <div><div class="card-title">${UI.esc(w.name)}</div><div class="row-sub">${UI.esc(w.city)} · ${UI.esc(w.code)}</div></div>
              ${Charts.ring(w.utilization_pct)}
            </div>
            <div class="kpi-subgrid mb-3">
              <div class="kpi-mini"><div class="kpi-label">Units</div><div class="fw-700">${UI.num(w.units)}</div></div>
              <div class="kpi-mini"><div class="kpi-label">At cost</div><div class="fw-700">${UI.money(w.at_cost)}</div></div>
              <div class="kpi-mini"><div class="kpi-label">Bins used</div><div class="fw-700">${w.bins_used} / 48</div></div>
              <div class="kpi-mini"><div class="kpi-label">Inbound POs</div><div class="fw-700">${w.inbound_pos}</div></div>
            </div>
            <div class="row-sub mb-2">Site manager: <strong>${UI.esc(w.manager_name)}</strong></div>
            <div class="divider"></div>
            <div class="row-sub fw-600 mb-2">Running thin here</div>
            ${w.low_items.length ? w.low_items.map((i) => `<div class="flex-between" style="font-size:0.82rem;margin-bottom:4px;"><span>${UI.esc(i.name)} <span class="muted">${UI.esc(i.bin_code)}</span></span><span class="badge ${i.qty === 0 ? 'badge-bad' : 'badge-warn'}">${i.qty}</span></div>`).join('') : '<div class="row-sub">No critical items.</div>'}
            <div class="flex-wrap mt-3">
              <a href="/bins" data-route="/bins" class="btn btn-sm">Bins</a>
              <button type="button" class="btn btn-sm" data-wh-move>Move from here</button>
            </div>
          </div>`).join('')}
      </div>`;
    el.querySelector('#wh-move').onclick = () => App.openQuickAdd('transfer');
    el.querySelectorAll('[data-wh-move]').forEach((b) => b.onclick = () => App.openQuickAdd('transfer'));
  }

  async function bins(el) {
    let wh = 'TAC', q = '';
    async function render() {
      const data = await API.get(`/api/bins?warehouse=${wh}`);
      const lq = q.toLowerCase();
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Bin locations</h1><p class="page-subtitle">Interactive 6 aisles × 8 slots (A-01 to F-08) heatmap</p></div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <div class="tabs">${[['TAC', 'Tacoma DC'], ['BOI', 'Boise Depot'], ['FLG', 'Flagstaff Store']].map(([c, n]) => `<button type="button" class="tab-btn ${wh === c ? 'active' : ''}" data-bin-wh="${c}">${n}</button>`).join('')}</div>
            <input class="input" id="bin-q" placeholder="Find a product’s bin" value="${UI.esc(q)}" />
          </div>
          <div class="bin-grid">
            ${data.grid.map((cell) => {
              const match = lq && cell.items.some((i) => i.name.toLowerCase().includes(lq) || i.sku.toLowerCase().includes(lq));
              const cls = cell.units === 0 ? '' : (cell.units >= 25 ? 'full' : (cell.units >= 12 ? 'half' : 'light'));
              return `<button type="button" class="bin-cell ${cls}" style="${match ? 'outline:2px solid var(--accent);' : ''}" data-bin="${cell.bin_code}">
                <span class="bin-code">${cell.bin_code}</span>
                <span class="bin-qty">${cell.units || '—'}</span>
              </button>`;
            }).join('')}
          </div>
        </div>`;
      el.querySelectorAll('[data-bin-wh]').forEach((b) => b.onclick = () => { wh = b.dataset.binWh; render(); });
      el.querySelector('#bin-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-bin]').forEach((b) => b.onclick = () => {
        const cell = data.grid.find((g) => g.bin_code === b.dataset.bin);
        UI.openModal({
          title: `Bin ${cell.bin_code} (${wh})`,
          hideSubmit: true, cancelLabel: 'Close',
          bodyHtml: cell.items.length
            ? cell.items.map((i) => `<div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--line);"><div><div class="fw-600">${UI.esc(i.name)}</div><div class="row-sub">${UI.esc(i.sku)}</div></div><strong>${i.qty} units</strong></div>`).join('')
            : '<div class="empty-state">This bin is currently empty.</div>',
        });
      });
    }
    await render();
  }

  return { products, categories, brands, variants, movements, warehouses, bins };
})();
