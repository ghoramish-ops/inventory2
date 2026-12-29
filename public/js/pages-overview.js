window.PagesOverview = (() => {
  async function dashboard(el, state) {
    const data = await API.get(`/api/dashboard?warehouse=${encodeURIComponent(state.warehouse)}`);
    const topRestock = data.nextToRestock[0];
    const totalCatCost = data.byCategory.reduce((s, c) => s + c.at_cost, 0);
    const maxSeller = Math.max(0, ...data.bestSellers.map((p) => p.sold_30d));

    el.innerHTML = `
      <div class="page-header anim-in">
        <div>
          <h1>Dashboard</h1>
          <p class="page-subtitle">Harbourline Outdoor Co. · Live inventory and sales overview</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-sm" id="dash-export-btn">${Icons.svg('download', 15)} Export stock</button>
          <button type="button" class="btn btn-primary btn-sm" id="dash-new-po-btn">+ New purchase order</button>
        </div>
      </div>

      <div class="grid grid-dash-top anim-in anim-stagger">
        <section class="card">
          <div class="card-header">
            <span class="card-title">Stock on hand</span>
            <span class="badge badge-neutral">Current total</span>
          </div>
          <div class="kpi-value">${UI.num(data.totalUnits)} <span class="muted" style="font-size:1rem;font-weight:500;">units</span></div>
          <div class="divider"></div>
          <div style="display:grid;gap:9px;">
            ${data.warehouses.length ? data.warehouses.map((w) => `
              <div>
                <div class="flex-between" style="font-size:0.82rem;margin-bottom:4px;">
                  <span>${UI.esc(w.name)}</span>
                  <span class="fw-600">${w.sharePct}% · ${UI.num(w.units)}</span>
                </div>
                <div class="progress-track"><div class="progress-fill teal" style="width:${w.sharePct}%"></div></div>
              </div>
            `).join('') : '<div class="empty-state">No warehouses configured.</div>'}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <span class="card-title">Money in stock</span>
            <span class="badge badge-neutral">Live SQLite</span>
          </div>
          <div class="kpi-subgrid">
            <div class="kpi-mini">
              <div class="kpi-label">Value at cost</div>
              <div class="kpi-value-sm mt-2">${UI.money(data.valueAtCost)}</div>
            </div>
            <div class="kpi-mini">
              <div class="kpi-label">Retail value</div>
              <div class="kpi-value-sm mt-2">${UI.money(data.retailValue)}</div>
            </div>
            <div class="kpi-mini">
              <div class="kpi-label">Sales today</div>
              <div class="kpi-value-sm mt-2">${UI.money(data.salesToday)}</div>
              <div class="kpi-delta muted">${data.salesTodayOrders} order(s)</div>
            </div>
            <div class="kpi-mini">
              <div class="kpi-label">Margin this month</div>
              <div class="kpi-value-sm mt-2">${data.marginPct}%</div>
              <div class="kpi-delta muted">Gross margin</div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <span class="card-title">Next to restock</span>
            <a href="/alerts" data-route="/alerts" class="badge badge-warn">${data.openAlertsCount} open</a>
          </div>
          ${topRestock ? `
            <div style="background:var(--bad-soft);border-radius:11px;padding:12px;">
              <div class="flex-between">
                <strong style="font-size:0.9rem;">${UI.esc(topRestock.name)}</strong>
                <span class="badge badge-bad">${topRestock.on_hand === 0 ? 'Out' : 'Low'}</span>
              </div>
              <div class="row-sub mt-2">On hand: <strong>${topRestock.on_hand}</strong> · Reorder at ${topRestock.reorder_point} · ${UI.esc(topRestock.supplier_name)}</div>
              <button type="button" class="btn btn-primary btn-sm mt-3" id="dash-reorder-btn">Reorder from ${UI.esc(topRestock.supplier_name.split(' ')[0])}</button>
            </div>
          ` : '<div class="empty-state">All items are well stocked.</div>'}
          <div class="mt-3" style="display:grid;gap:7px;">
            ${data.nextToRestock.slice(1, 4).map((r) => `
              <div class="flex-between" style="font-size:0.83rem;">
                <span class="row-title">${UI.esc(r.name)}</span>
                <span class="badge badge-warn">${r.on_hand} left</span>
              </div>
            `).join('')}
          </div>
        </section>
      </div>

      <div class="grid grid-dash-mid mt-4 anim-in">
        <section class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Sales intake, last 7 days</div>
              <div class="kpi-value-sm">${UI.money(data.sales7dTotal)}</div>
            </div>
            <span class="badge badge-good">Live</span>
          </div>
          ${data.sales7d.length ? Charts.barChart(data.sales7d.map((d) => ({ label: UI.shortDate(d.day), value: d.revenue, title: UI.money(d.revenue) }))) : '<div class="empty-state">No sales recorded in this period.</div>'}
        </section>

        <section class="card">
          <div class="card-header">
            <span class="card-title">Units in and out</span>
            <div class="flex-wrap" style="font-size:0.76rem;">
              <span><span class="legend-swatch" style="background:var(--accent)"></span>Out</span>
              <span><span class="legend-swatch" style="background:var(--accent-2)"></span>In</span>
            </div>
          </div>
          ${data.inOutTrend.length ? Charts.dualLineChart(
            data.inOutTrend.map((d) => UI.shortDate(d.day)),
            data.inOutTrend.map((d) => d.units_out),
            data.inOutTrend.map((d) => d.units_in)
          ) : '<div class="empty-state">No stock movement history yet.</div>'}
        </section>
      </div>

      <div class="grid grid-3 mt-4 anim-in">
        <section class="card">
          <div class="card-header"><span class="card-title">Best sellers</span><span class="card-meta">30 days</span></div>
          <div style="display:grid;gap:10px;">
            ${data.bestSellers.length ? data.bestSellers.map((p) => `
              <div class="bar-row">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${UI.esc(p.name)}</span>
                <div class="progress-track"><div class="progress-fill" style="width:${maxSeller > 0 ? Math.round((p.sold_30d / maxSeller) * 100) : 0}%"></div></div>
                <span class="num fw-600">${p.sold_30d}</span>
              </div>
            `).join('') : '<div class="empty-state">No sales data available yet.</div>'}
          </div>
        </section>

        <section class="card">
          <div class="card-header"><span class="card-title">Latest movements</span><a href="/movements" data-route="/movements" class="card-meta">View all</a></div>
          <div class="activity-list">
            ${data.latestMovements.length ? data.latestMovements.map((m) => `
              <div class="activity-item">
                <div>
                  <div class="fw-600" style="font-size:0.84rem;">${UI.esc(m.product_name)}</div>
                  <div class="row-sub">${UI.esc(m.reference)} · ${UI.esc(m.warehouse_code)} · ${UI.shortDate(m.created_at)}</div>
                </div>
                <span class="badge ${m.qty_delta < 0 ? 'badge-bad' : 'badge-good'}">${m.qty_delta > 0 ? '+' : ''}${m.qty_delta}</span>
              </div>
            `).join('') : '<div class="empty-state">No stock movements yet.</div>'}
          </div>
        </section>

        <section class="card">
          <div class="card-header"><span class="card-title">Value by category</span><span class="card-meta">At cost</span></div>
          <div class="seg-bar">
            ${totalCatCost > 0 ? data.byCategory.map((c) => `<div style="width:${(c.at_cost / totalCatCost) * 100}%;background:${UI.esc(c.color)}" title="${UI.esc(c.name)}: ${UI.money(c.at_cost)}"></div>`).join('') : ''}
          </div>
          <div class="legend-list">
            ${data.byCategory.length && totalCatCost > 0 ? data.byCategory.map((c) => `
              <div class="legend-item">
                <span><span class="legend-swatch" style="background:${UI.esc(c.color)}"></span>${UI.esc(c.name)}</span>
                <span class="fw-600">${UI.money(c.at_cost)} <span class="muted">${Math.round((c.at_cost / totalCatCost) * 100)}%</span></span>
              </div>
            `).join('') : '<div class="empty-state">No stock valuation data available yet.</div>'}
          </div>
        </section>
      </div>
    `;

    el.querySelector('#dash-export-btn').onclick = () => API.exportCsv('stock');
    el.querySelector('#dash-new-po-btn').onclick = () => App.openQuickAdd('po');
    const rBtn = el.querySelector('#dash-reorder-btn');
    if (rBtn) rBtn.onclick = () => App.navigate('/alerts');
  }

  async function levels(el) {
    let filter = { q: '', category: 'all', sort: 'soonest', status: 'all' };
    const cats = (await API.get('/api/categories')).rows;

    async function render() {
      const params = new URLSearchParams(filter).toString();
      const data = await API.get(`/api/levels?${params}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Stock levels</h1><p class="page-subtitle">Real-time unit counts across Tacoma DC, Boise Depot, and Flagstaff Store</p></div>
          <div class="page-actions">
            <button type="button" class="btn btn-sm" id="lv-export">Export</button>
            <button type="button" class="btn btn-primary btn-sm" id="lv-move">Move stock</button>
          </div>
        </div>
        <div class="card anim-in">
          <div class="toolbar">
            <div class="toolbar-group">
              <input class="input" id="lv-q" placeholder="Search by product or SKU" value="${UI.esc(filter.q)}" />
              <select class="select" id="lv-cat">
                <option value="all">All categories</option>
                ${cats.map((c) => `<option value="${UI.esc(c.name)}" ${filter.category === c.name ? 'selected' : ''}>${UI.esc(c.name)}</option>`).join('')}
              </select>
              <select class="select" id="lv-sort">
                <option value="soonest" ${filter.sort === 'soonest' ? 'selected' : ''}>Runs out soonest</option>
                <option value="name" ${filter.sort === 'name' ? 'selected' : ''}>Name A–Z</option>
                <option value="low_qty" ${filter.sort === 'low_qty' ? 'selected' : ''}>Lowest stock</option>
                <option value="high_qty" ${filter.sort === 'high_qty' ? 'selected' : ''}>Highest stock</option>
              </select>
            </div>
            <div class="chips">
              ${['all', 'low', 'out', 'healthy'].map((s) => `
                <button type="button" class="chip ${filter.status === s ? 'active' : ''}" data-lv-status="${s}">
                  ${s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)} ${data.counts[s]}
                </button>`).join('')}
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Product</th><th class="num">TAC</th><th class="num">BOI</th><th class="num">FLG</th><th class="num">On hand</th><th>Level</th><th class="num">Lasts</th><th>Status</th></tr></thead>
              <tbody>
                ${data.rows.length ? data.rows.map((r) => {
                  const pct = Math.min(100, Math.round((r.on_hand / Math.max(r.reorder_point * 3, 1)) * 100));
                  const bClass = r.status === 'out' ? 'badge-bad' : (r.status === 'low' ? 'badge-warn' : 'badge-good');
                  const fClass = r.status === 'out' ? 'bad' : (r.status === 'low' ? 'warn' : 'good');
                  return `<tr>
                    <td><div class="cell-flex"><span class="icon-tile" style="background:${UI.esc(r.color)}">${Icons.svg(r.icon, 16)}</span><div><div class="row-title">${UI.esc(r.name)}</div><div class="row-sub">${UI.esc(r.sku)} · Reorder ${r.reorder_point}</div></div></div></td>
                    <td class="num">${r.tac}</td><td class="num">${r.boi}</td><td class="num">${r.flg}</td>
                    <td class="num fw-700">${r.on_hand}</td>
                    <td style="min-width:110px;"><div class="progress-track"><div class="progress-fill ${fClass}" style="width:${pct}%"></div></div></td>
                    <td class="num">${r.days_left >= 999 ? '—' : r.days_left + ' d'}</td>
                    <td><span class="badge ${bClass}">${r.status === 'out' ? 'Out' : (r.status === 'low' ? 'Low' : 'Healthy')}</span></td>
                  </tr>`;
                }).join('') : '<tr><td colspan="8" class="empty-state">No products match your filter.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`;

      el.querySelector('#lv-export').onclick = () => API.exportCsv('levels');
      el.querySelector('#lv-move').onclick = () => App.openQuickAdd('transfer');
      el.querySelector('#lv-q').onchange = (e) => { filter.q = e.target.value; render(); };
      el.querySelector('#lv-cat').onchange = (e) => { filter.category = e.target.value; render(); };
      el.querySelector('#lv-sort').onchange = (e) => { filter.sort = e.target.value; render(); };
      el.querySelectorAll('[data-lv-status]').forEach((b) => b.onclick = () => { filter.status = b.dataset.lvStatus; render(); });
    }
    await render();
  }

  async function alerts(el) {
    let tab = 'open';
    async function render() {
      const data = await API.get(`/api/alerts?status=${tab}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Stock alerts</h1><p class="page-subtitle">Items at or below reorder thresholds</p></div>
          <div class="page-actions">
            <a href="/levels" data-route="/levels" class="btn btn-sm">Stock levels</a>
            <button type="button" class="btn btn-primary btn-sm" id="al-reorder-all" ${data.counts.open ? '' : 'disabled'}>Reorder all</button>
          </div>
        </div>
        <div class="mb-3">
          <div class="tabs">
            <button type="button" class="tab-btn ${tab === 'open' ? 'active' : ''}" data-al-tab="open">Open ${data.counts.open}</button>
            <button type="button" class="tab-btn ${tab === 'snoozed' ? 'active' : ''}" data-al-tab="snoozed">Snoozed ${data.counts.snoozed}</button>
            <button type="button" class="tab-btn ${tab === 'resolved' ? 'active' : ''}" data-al-tab="resolved">Resolved ${data.counts.resolved}</button>
          </div>
        </div>
        <div class="grid grid-2 anim-in">
          ${data.rows.length ? data.rows.map((a) => `
            <div class="card alert-card ${a.severity}">
              <div class="flex-between">
                <div>
                  <div class="row-title">${UI.esc(a.name)}</div>
                  <div class="row-sub">${UI.esc(a.sku)} · ${UI.esc(a.supplier_name)}</div>
                </div>
                <span class="badge ${a.severity === 'out' ? 'badge-bad' : 'badge-warn'}">${a.severity === 'out' ? 'Out of stock' : 'Low stock'}</span>
              </div>
              <div class="mini-boxes">
                <div class="mini-box"><strong>${a.tac}</strong><span>TAC</span></div>
                <div class="mini-box"><strong>${a.boi}</strong><span>BOI</span></div>
                <div class="mini-box"><strong>${a.flg}</strong><span>FLG</span></div>
                <div class="mini-box"><strong>${a.on_hand}/${a.reorder_point}</strong><span>Total</span></div>
              </div>
              <p class="row-sub mb-3">${UI.esc(a.note)}</p>
              <div class="flex-wrap">
                ${tab !== 'resolved' ? `<button type="button" class="btn btn-primary btn-sm" data-reorder="${a.id}">Reorder</button>` : ''}
                ${tab === 'open' ? `<button type="button" class="btn btn-sm" data-snooze="${a.id}">Snooze</button>` : ''}
                ${tab === 'snoozed' ? `<button type="button" class="btn btn-sm" data-reopen="${a.id}">Reopen</button>` : ''}
              </div>
            </div>
          `).join('') : '<div class="empty-state" style="grid-column:1/-1;">No alerts in this tab.</div>'}
        </div>`;

      el.querySelectorAll('[data-al-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.alTab; render(); });
      el.querySelectorAll('[data-reorder]').forEach((b) => b.onclick = async () => {
        const res = await API.post(`/api/alerts/${b.dataset.reorder}/reorder`, {});
        UI.toast(`Created ${res.po_number} (${res.qty} units)`, 'good');
        App.refreshBadges();
        render();
      });
      el.querySelectorAll('[data-snooze]').forEach((b) => b.onclick = async () => {
        await API.patch(`/api/alerts/${b.dataset.snooze}`, { status: 'snoozed' });
        UI.toast('Alert snoozed for 7 days');
        App.refreshBadges();
        render();
      });
      el.querySelectorAll('[data-reopen]').forEach((b) => b.onclick = async () => {
        await API.patch(`/api/alerts/${b.dataset.reopen}`, { status: 'open' });
        UI.toast('Alert reopened');
        App.refreshBadges();
        render();
      });
      el.querySelector('#al-reorder-all').onclick = async () => {
        const res = await API.post('/api/alerts/reorder-all', {});
        UI.toast(`Created ${res.created} purchase orders`, 'good');
        App.refreshBadges();
        render();
      };
    }
    await render();
  }

  return { dashboard, levels, alerts };
})();
