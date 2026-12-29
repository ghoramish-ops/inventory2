window.PagesSales = (() => {
  async function pos(el) {
    let whId = 1, q = '', cat = 'all', discountPct = 0, customerId = '', cart = [];
    const [whs, cats, custs, prods] = await Promise.all([
      API.get('/api/warehouses'), API.get('/api/categories'),
      API.get('/api/customers'), API.get('/api/products'),
    ]);

    function render() {
      const lq = q.toLowerCase();
      const filtered = prods.rows.filter((p) => {
        if (cat !== 'all' && p.category_name !== cat) return false;
        if (lq && !p.name.toLowerCase().includes(lq) && !p.sku.toLowerCase().includes(lq)) return false;
        return true;
      });
      const subtotal = cart.reduce((s, i) => s + i.retail_price * i.qty, 0);
      const discounted = subtotal * (1 - discountPct / 100);
      const tax = discounted * 0.082;
      const total = discounted + tax;

      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Point of sale</h1><p class="page-subtitle">Direct till checkout persisted to SQLite</p></div>
          <div class="page-actions">
            <select class="select" id="pos-wh">${whs.rows.map((w) => `<option value="${w.id}" ${Number(whId) === w.id ? 'selected' : ''}>${UI.esc(w.name)}</option>`).join('')}</select>
            <a href="/sales" data-route="/sales" class="btn btn-sm">Sales history</a>
          </div>
        </div>
        <div class="grid grid-pos anim-in">
          <div>
            <div class="toolbar">
              <input class="input" id="pos-q" placeholder="Scan or search a product" value="${UI.esc(q)}" style="min-width:220px;" />
              <div class="chips">
                <button type="button" class="chip ${cat === 'all' ? 'active' : ''}" data-pos-cat="all">All</button>
                ${cats.rows.map((c) => `<button type="button" class="chip ${cat === c.name ? 'active' : ''}" data-pos-cat="${UI.esc(c.name)}">${UI.esc(c.name)}</button>`).join('')}
              </div>
            </div>
            <div class="pos-grid">
              ${filtered.map((p) => `
                <button type="button" class="pos-tile" data-add="${p.id}" ${p.on_hand <= 0 ? 'disabled' : ''}>
                  <div class="flex-between"><span class="badge badge-neutral">${UI.esc(p.sku)}</span><span class="row-sub">${p.on_hand} left</span></div>
                  <div class="fw-600" style="font-size:0.88rem;">${UI.esc(p.name)}</div>
                  <div class="fw-700" style="color:var(--accent);">${UI.money(p.retail_price, 2)}</div>
                </button>`).join('')}
            </div>
          </div>

          <aside class="card ticket-panel">
            <div class="card-header"><span class="card-title">Ticket</span><button type="button" class="btn btn-ghost btn-sm" id="pos-clear" ${cart.length ? '' : 'disabled'}>Clear</button></div>
            <div class="field mb-3">
              <label>Customer</label>
              <select class="select" id="pos-cust"><option value="">Walk-in customer</option>${custs.rows.map((c) => `<option value="${c.id}" ${String(customerId) === String(c.id) ? 'selected' : ''}>${UI.esc(c.name)}</option>`).join('')}</select>
            </div>
            ${cart.length ? cart.map((it) => `
              <div class="ticket-line">
                <div style="min-width:0;"><div class="fw-600" style="font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${UI.esc(it.name)}</div><div class="row-sub">${UI.money(it.retail_price, 2)}</div></div>
                <div class="qty-stepper">
                  <button type="button" data-dec="${it.id}">−</button>
                  <span style="min-width:18px;text-align:center;">${it.qty}</span>
                  <button type="button" data-inc="${it.id}">+</button>
                </div>
              </div>`).join('') : '<div class="ticket-empty">The ticket is empty — Tap products on the left, or search by SKU.</div>'}
            <div class="mt-3">
              <div class="row-sub mb-2">Discount</div>
              <div class="tabs">${[0, 5, 10].map((d) => `<button type="button" class="tab-btn ${discountPct === d ? 'active' : ''}" data-disc="${d}">${d === 0 ? 'None' : d + '%'}</button>`).join('')}</div>
            </div>
            <div class="divider"></div>
            <div class="flex-between row-sub mb-2"><span>Subtotal</span><span>${UI.money(discounted, 2)}</span></div>
            <div class="flex-between row-sub mb-2"><span>Tax included (8.2%)</span><span>${UI.money(tax, 2)}</span></div>
            <div class="flex-between fw-700" style="font-size:1.1rem;"><span>Total</span><span>${UI.money(total, 2)}</span></div>
            <button type="button" class="btn btn-primary mt-3" id="pos-charge" style="width:100%;" ${cart.length ? '' : 'disabled'}>Charge ${UI.money(total, 2)}</button>
          </aside>
        </div>`;

      el.querySelector('#pos-wh').onchange = (e) => { whId = Number(e.target.value); };
      el.querySelector('#pos-cust').onchange = (e) => { customerId = e.target.value; };
      el.querySelector('#pos-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-pos-cat]').forEach((b) => b.onclick = () => { cat = b.dataset.posCat; render(); });
      el.querySelectorAll('[data-disc]').forEach((b) => b.onclick = () => { discountPct = Number(b.dataset.disc); render(); });
      el.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => {
        const p = prods.rows.find((x) => String(x.id) === b.dataset.add);
        if (!p) return;
        const ex = cart.find((c) => c.id === p.id);
        if (ex) ex.qty += 1; else cart.push({ id: p.id, name: p.name, retail_price: p.retail_price, qty: 1 });
        render();
      });
      el.querySelectorAll('[data-inc]').forEach((b) => b.onclick = () => { const ex = cart.find((c) => String(c.id) === b.dataset.inc); if (ex) ex.qty += 1; render(); });
      el.querySelectorAll('[data-dec]').forEach((b) => b.onclick = () => {
        const idx = cart.findIndex((c) => String(c.id) === b.dataset.dec);
        if (idx >= 0) { if (cart[idx].qty > 1) cart[idx].qty -= 1; else cart.splice(idx, 1); }
        render();
      });
      el.querySelector('#pos-clear').onclick = () => { cart = []; render(); };
      el.querySelector('#pos-charge').onclick = async () => {
        try {
          const res = await API.post('/api/sales', {
            warehouse_id: whId, customer_id: customerId || null,
            discount_pct: discountPct, payment_method: 'Card',
            items: cart.map((i) => ({ product_id: i.id, qty: i.qty })),
          });
          UI.toast(`Sale ${res.sale_number} charged (${UI.money(res.total, 2)})`, 'good');
          cart = []; discountPct = 0;
          const refreshed = await API.get('/api/products');
          prods.rows = refreshed.rows;
          App.refreshBadges();
          render();
        } catch (err) { UI.toast(err.message, 'bad'); }
      };
    }
    render();
  }

  async function sales(el) {
    let q = '', channel = 'all', period = 'all';
    async function render() {
      const data = await API.get(`/api/sales?q=${encodeURIComponent(q)}&channel=${channel}&period=${period}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Sales history</h1><p class="page-subtitle">Completed till, online, and trade transactions</p></div>
          <div class="page-actions">
            <button type="button" class="btn btn-sm" id="sl-export">Export</button>
            <a href="/pos" data-route="/pos" class="btn btn-primary btn-sm">New sale</a>
          </div>
        </div>
        <div class="grid grid-4 mb-4 anim-in">
          <div class="card"><div class="kpi-label">Revenue</div><div class="kpi-value-sm mt-2">${UI.money(data.kpis.revenue)}</div></div>
          <div class="card"><div class="kpi-label">Sales</div><div class="kpi-value-sm mt-2">${data.kpis.count}</div></div>
          <div class="card"><div class="kpi-label">Average ticket</div><div class="kpi-value-sm mt-2">${UI.money(data.kpis.avg_ticket, 2)}</div></div>
          <div class="card"><div class="kpi-label">Gross margin</div><div class="kpi-value-sm mt-2">${data.kpis.gross_margin_pct}%</div></div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <div class="toolbar-group">
              <input class="input" id="sl-q" placeholder="Search sale number or customer" value="${UI.esc(q)}" />
              <select class="select" id="sl-ch">${['all', 'Online', 'Till', 'Trade'].map((c) => `<option value="${c}" ${channel === c ? 'selected' : ''}>${c === 'all' ? 'All channels' : c}</option>`).join('')}</select>
            </div>
            <div class="chips">${[['today', 'Today'], ['7d', '7 days'], ['all', 'All']].map(([k, l]) => `<button type="button" class="chip ${period === k ? 'active' : ''}" data-sl-p="${k}">${l}</button>`).join('')}</div>
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Sale</th><th>Customer</th><th>Channel</th><th>Where</th><th class="num">Items</th><th class="num">Total</th><th>Paid</th></tr></thead>
            <tbody>${data.rows.map((r) => `<tr>
              <td><div class="row-title">${UI.esc(r.sale_number)}</div><div class="row-sub">${UI.shortDate(r.created_at)}</div></td>
              <td>${UI.esc(r.customer_name)}</td><td><span class="badge badge-neutral">${UI.esc(r.channel)}</span></td>
              <td>${UI.esc(r.warehouse_code)}</td><td class="num">${r.items_count}</td>
              <td class="num fw-700">${UI.money(r.total, 2)}</td><td><span class="badge badge-good">${UI.esc(r.payment_method)}</span></td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
      el.querySelector('#sl-export').onclick = () => API.exportCsv('sales');
      el.querySelector('#sl-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelector('#sl-ch').onchange = (e) => { channel = e.target.value; render(); };
      el.querySelectorAll('[data-sl-p]').forEach((b) => b.onclick = () => { period = b.dataset.slP; render(); });
    }
    await render();
  }

  async function customers(el) {
    let q = '', type = 'all';
    async function render() {
      const data = await API.get(`/api/customers?q=${encodeURIComponent(q)}&type=${type}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Customers</h1><p class="page-subtitle">${data.rows.length} retail and trade accounts</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="cu-new">New customer</button></div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <input class="input" id="cu-q" placeholder="Search name, email or city" value="${UI.esc(q)}" />
            <div class="chips">${['all', 'Retail', 'Trade'].map((t) => `<button type="button" class="chip ${type === t ? 'active' : ''}" data-cu-t="${t}">${t === 'all' ? 'All' : t}</button>`).join('')}</div>
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Customer</th><th>Account</th><th>City</th><th class="num">Spend</th><th>Last sale</th></tr></thead>
            <tbody>${data.rows.map((c) => `<tr>
              <td><div class="cell-flex"><span class="avatar avatar-sm">${UI.esc(c.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span><div><div class="row-title">${UI.esc(c.name)}</div><div class="row-sub">${UI.esc(c.email)}</div></div></div></td>
              <td><span class="badge ${c.account_type === 'Trade' ? 'badge-info' : 'badge-neutral'}">${UI.esc(c.account_type)}</span></td>
              <td>${UI.esc(c.city)}</td><td class="num fw-700">${UI.money(c.total_spend)}</td><td>${UI.shortDate(c.last_sale_at)}</td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
      el.querySelector('#cu-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-cu-t]').forEach((b) => b.onclick = () => { type = b.dataset.cuT; render(); });
      el.querySelector('#cu-new').onclick = () => App.openQuickAdd('customer', render);
    }
    await render();
  }

  async function quotes(el) {
    let tab = 'open', q = '';
    async function render() {
      const data = await API.get(`/api/quotes?status=${tab}&q=${encodeURIComponent(q)}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Quotes</h1><p class="page-subtitle">Proposals ready to convert into invoices</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="qt-new">New quote</button></div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <div class="tabs">${['open', 'won', 'lost'].map((t) => `<button type="button" class="tab-btn ${tab === t ? 'active' : ''}" data-qt-tab="${t}">${t[0].toUpperCase() + t.slice(1)} ${data.counts[t]}</button>`).join('')}</div>
            <input class="input" id="qt-q" placeholder="Search quote, customer or note" value="${UI.esc(q)}" />
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Quote</th><th>Customer</th><th>For</th><th class="num">Total</th><th>Valid until</th><th>Status</th><th></th></tr></thead>
            <tbody>${data.rows.map((r) => `<tr>
              <td><div class="row-title">${UI.esc(r.quote_number)}</div><div class="row-sub">${UI.shortDate(r.created_at)}</div></td>
              <td>${UI.esc(r.customer_name)}</td><td>${UI.esc(r.note)}</td><td class="num fw-700">${UI.money(r.total)}</td>
              <td>${UI.esc(r.valid_until)}</td><td><span class="badge ${r.status === 'Won' ? 'badge-good' : (r.status === 'Lost' ? 'badge-bad' : 'badge-info')}">${UI.esc(r.status)}</span></td>
              <td class="num">${(r.status === 'Sent' || r.status === 'Draft') ? `<button type="button" class="btn btn-sm" data-convert="${r.id}">Convert</button>` : ''}</td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
      el.querySelector('#qt-new').onclick = () => App.openQuickAdd('quote', render);
      el.querySelector('#qt-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-qt-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.qtTab; render(); });
      el.querySelectorAll('[data-convert]').forEach((b) => b.onclick = async () => {
        const res = await API.post(`/api/quotes/${b.dataset.convert}/convert`, {});
        UI.toast(`Created invoice ${res.invoice_number}`, 'good');
        render();
      });
    }
    await render();
  }

  async function invoices(el) {
    let tab = 'all', q = '';
    async function render() {
      const data = await API.get(`/api/invoices?status=${tab}&q=${encodeURIComponent(q)}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Invoices</h1><p class="page-subtitle">Trade receivables and payment status</p></div>
          <div class="page-actions">
            <button type="button" class="btn btn-sm" id="inv-export">Export</button>
            <a href="/quotes" data-route="/quotes" class="btn btn-primary btn-sm">From a quote</a>
          </div>
        </div>
        <div class="grid grid-3 mb-4 anim-in">
          <div class="card"><div class="kpi-label">Owed to us</div><div class="kpi-value-sm mt-2">${UI.money(data.kpis.owed)}</div></div>
          <div class="card"><div class="kpi-label">Overdue</div><div class="kpi-value-sm mt-2" style="color:var(--bad);">${UI.money(data.kpis.overdue)}</div></div>
          <div class="card"><div class="kpi-label">Paid this month</div><div class="kpi-value-sm mt-2" style="color:var(--good);">${UI.money(data.kpis.paid)}</div></div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <div class="tabs">${[['all', 'All'], ['unpaid', `Unpaid ${data.counts.unpaid}`], ['paid', 'Paid']].map(([k, l]) => `<button type="button" class="tab-btn ${tab === k ? 'active' : ''}" data-inv-tab="${k}">${l}</button>`).join('')}</div>
            <input class="input" id="inv-q" placeholder="Search invoice or customer" value="${UI.esc(q)}" />
          </div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th>Due</th><th class="num">Total</th><th>Status</th><th></th></tr></thead>
            <tbody>${data.rows.map((r) => `<tr>
              <td class="fw-600">${UI.esc(r.invoice_number)}</td><td>${UI.esc(r.customer_name)}</td>
              <td>${UI.esc(r.issued_at)}</td><td>${UI.esc(r.due_at)}</td><td class="num fw-700">${UI.money(r.total)}</td>
              <td><span class="badge ${r.status === 'Paid' ? 'badge-good' : (r.status === 'Overdue' ? 'badge-bad' : 'badge-warn')}">${UI.esc(r.status)}</span></td>
              <td class="num">${r.status !== 'Paid' ? `<button type="button" class="btn btn-sm" data-mark-paid="${r.id}">Mark paid</button>` : ''}</td>
            </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
      el.querySelector('#inv-export').onclick = () => API.exportCsv('invoices');
      el.querySelector('#inv-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-inv-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.invTab; render(); });
      el.querySelectorAll('[data-mark-paid]').forEach((b) => b.onclick = async () => {
        await API.patch(`/api/invoices/${b.dataset.markPaid}`, { status: 'Paid' });
        UI.toast('Invoice marked paid', 'good');
        render();
      });
    }
    await render();
  }

  async function returnsPage(el) {
    let tab = 'open';
    const [prods, whs] = await Promise.all([API.get('/api/products'), API.get('/api/warehouses')]);
    async function render() {
      const data = await API.get(`/api/returns?tab=${tab}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Returns</h1><p class="page-subtitle">Track intake, inspection, restock, and write-offs</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="rt-new">New return</button></div>
        </div>
        <div class="mb-3"><div class="tabs">
          <button type="button" class="tab-btn ${tab === 'open' ? 'active' : ''}" data-rt-tab="open">To process ${data.counts.open}</button>
          <button type="button" class="tab-btn ${tab === 'processed' ? 'active' : ''}" data-rt-tab="processed">Processed ${data.counts.processed}</button>
        </div></div>
        <div class="grid grid-2 anim-in">
          ${data.rows.map((r) => {
            const step = r.status === 'Requested' ? 0 : (r.status === 'Received' ? 1 : 2);
            return `<div class="card">
              <div class="flex-between"><div><div class="row-title">${UI.esc(r.product_name)} × ${r.qty}</div><div class="row-sub">${UI.esc(r.return_number)} · ${UI.esc(r.customer_name)}</div></div><span class="badge ${r.status === 'Restocked' ? 'badge-good' : (r.status === 'Written off' ? 'badge-bad' : 'badge-warn')}">${UI.esc(r.status)}</span></div>
              <div class="stepper">
                <span class="step ${step > 0 ? 'done' : 'active'}"><span class="step-dot"></span>Requested</span>
                <span class="step-line ${step > 0 ? 'done' : ''}"></span>
                <span class="step ${step > 1 ? 'done' : (step === 1 ? 'active' : '')}"><span class="step-dot"></span>Received</span>
                <span class="step-line ${step > 1 ? 'done' : ''}"></span>
                <span class="step ${step === 2 ? 'done' : ''}"><span class="step-dot"></span>${r.status === 'Written off' ? 'Written off' : 'Restocked'}</span>
              </div>
              <p class="row-sub mb-3">${UI.esc(r.reason)} · ${UI.esc(r.warehouse_code)} · ${UI.money(r.retail_value)}</p>
              <div class="flex-wrap">
                ${r.status === 'Requested' ? `<button type="button" class="btn btn-sm" data-rt-st="${r.id}:Received">Mark received</button>` : ''}
                ${(r.status === 'Requested' || r.status === 'Received') ? `<button type="button" class="btn btn-primary btn-sm" data-rt-st="${r.id}:Restocked">Restock</button><button type="button" class="btn btn-danger btn-sm" data-rt-st="${r.id}:Written off">Write off</button>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>`;
      el.querySelectorAll('[data-rt-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.rtTab; render(); });
      el.querySelectorAll('[data-rt-st]').forEach((b) => b.onclick = async () => {
        const [id, status] = b.dataset.rtSt.split(':');
        await API.patch(`/api/returns/${id}`, { status });
        UI.toast(`Return marked ${status}`, 'good');
        render();
      });
      el.querySelector('#rt-new').onclick = () => UI.openModal({
        title: 'New return',
        bodyHtml: `
          <div class="field"><label>Customer</label><input class="input" name="customer_name" required /></div>
          <div class="field"><label>Product</label><select class="select" name="product_id">${prods.rows.map((p) => `<option value="${p.id}">${UI.esc(p.name)}</option>`).join('')}</select></div>
          <div class="form-row-2">
            <div class="field"><label>Warehouse</label><select class="select" name="warehouse_id">${whs.rows.map((w) => `<option value="${w.id}">${UI.esc(w.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Qty</label><input class="input" name="qty" type="number" min="1" value="1" required /></div>
          </div>
          <div class="field"><label>Reason</label><input class="input" name="reason" required /></div>`,
        onSubmit: async (form) => { await API.post('/api/returns', form); UI.toast('Return logged', 'good'); render(); },
      });
    }
    await render();
  }

  return { pos, sales, customers, quotes, invoices, returnsPage };
})();
