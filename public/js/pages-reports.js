window.PagesReports = (() => {
  async function pnl(el) {
    let months = 6;
    async function render() {
      const data = await API.get(`/api/reports/pnl?months=${months}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Profit & loss</h1><p class="page-subtitle">Monthly revenue, gross profit, operating costs, and net income</p></div>
          <div class="page-actions">
            <div class="tabs">${[3, 6, 12].map((m) => `<button type="button" class="tab-btn ${months === m ? 'active' : ''}" data-pnl-m="${m}">${m} months</button>`).join('')}</div>
          </div>
        </div>
        <div class="grid grid-4 mb-4 anim-in">
          <div class="card"><div class="kpi-label">Revenue</div><div class="kpi-value-sm mt-2">${UI.money(data.kpis.revenue)}</div><div class="kpi-delta up">↑ 18%</div></div>
          <div class="card"><div class="kpi-label">Gross profit</div><div class="kpi-value-sm mt-2">${UI.money(data.kpis.gross_profit)}</div><div class="row-sub">${data.kpis.gross_margin_pct}% gross margin</div></div>
          <div class="card"><div class="kpi-label">Running costs</div><div class="kpi-value-sm mt-2">${UI.money(data.kpis.opex)}</div></div>
          <div class="card"><div class="kpi-label">Net profit</div><div class="kpi-value-sm mt-2" style="color:var(--good);">${UI.money(data.kpis.net_profit)}</div><div class="kpi-delta up">${data.kpis.net_margin_pct}% net margin</div></div>
        </div>
        <div class="grid grid-2 mb-4 anim-in">
          <div class="card"><div class="card-header"><span class="card-title">Net profit by month</span></div>${Charts.barChart(data.rows.map((r) => ({ label: r.month_label, value: Math.max(0, r.net_profit), title: UI.money(r.net_profit) })), { color: 'var(--accent-2)' })}</div>
          <div class="card"><div class="card-header"><span class="card-title">Revenue and costs</span><div class="flex-wrap" style="font-size:0.76rem;"><span><span class="legend-swatch" style="background:var(--accent)"></span>Revenue</span><span><span class="legend-swatch" style="background:var(--accent-2)"></span>COGS + OpEx</span></div></div>${Charts.dualLineChart(data.rows.map((r) => r.month_label), data.rows.map((r) => r.revenue), data.rows.map((r) => r.cogs + r.opex), { dashB: true })}</div>
        </div>
        <div class="card anim-in">
          <div class="card-header"><span class="card-title">Statement</span></div>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Line</th>${data.rows.map((r) => `<th class="num">${r.month_label}</th>`).join('')}<th class="num">Total</th></tr></thead>
            <tbody>
              ${[
                ['Revenue', 'revenue'], ['COGS', 'cogs'], ['Gross profit', 'gross_profit'],
                ['Payroll', 'payroll'], ['Rent', 'rent'], ['Marketing', 'marketing'],
                ['Logistics', 'logistics'], ['Net profit', 'net_profit'],
              ].map(([lbl, key]) => {
                const tot = data.rows.reduce((s, r) => s + r[key], 0);
                const strong = lbl === 'Gross profit' || lbl === 'Net profit';
                return `<tr style="${strong ? 'font-weight:700;background:var(--card-2);' : ''}"><td>${lbl}</td>${data.rows.map((r) => `<td class="num">${UI.money(r[key])}</td>`).join('')}<td class="num">${UI.money(tot)}</td></tr>`;
              }).join('')}
            </tbody>
          </table></div>
        </div>`;
      el.querySelectorAll('[data-pnl-m]').forEach((b) => b.onclick = () => { months = Number(b.dataset.pnlM); render(); });
    }
    await render();
  }

  async function valuation(el) {
    let tab = 'warehouse';
    const data = await API.get('/api/reports/valuation');
    function render() {
      const rows = tab === 'warehouse' ? data.byWarehouse : data.byCategory;
      const totCost = data.totals.at_cost || 1;
      const colors = ['#c8501f', '#1f8f86', '#3f62c8', '#a14a06', '#7c3aed', '#126e35', '#0284c7'];
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Valuation</h1><p class="page-subtitle">Inventory value at cost, retail, and shelf margin</p></div>
          <div class="page-actions"><button type="button" class="btn btn-sm" id="val-export">Export CSV</button></div>
        </div>
        <div class="grid grid-3 mb-4 anim-in">
          <div class="card"><div class="kpi-label">At cost</div><div class="kpi-value-sm mt-2">${UI.money(data.totals.at_cost)}</div></div>
          <div class="card"><div class="kpi-label">At retail</div><div class="kpi-value-sm mt-2">${UI.money(data.totals.at_retail)}</div></div>
          <div class="card"><div class="kpi-label">Margin on the shelf</div><div class="kpi-value-sm mt-2" style="color:var(--good);">${UI.money(data.totals.margin_value)}</div><div class="row-sub">${data.totals.margin_pct}% of retail</div></div>
        </div>
        <div class="mb-3"><div class="tabs">
          <button type="button" class="tab-btn ${tab === 'warehouse' ? 'active' : ''}" data-vt="warehouse">By warehouse</button>
          <button type="button" class="tab-btn ${tab === 'category' ? 'active' : ''}" data-vt="category">By category</button>
        </div></div>
        <div class="grid grid-val anim-in">
          <div class="card">
            <div class="table-wrap"><table class="data-table">
              <thead><tr><th>${tab === 'warehouse' ? 'Warehouse' : 'Category'}</th><th class="num">Units</th><th class="num">At cost</th><th class="num">At retail</th><th class="num">Margin</th></tr></thead>
              <tbody>
                ${rows.map((r) => `<tr><td class="fw-600">${UI.esc(r.label)}</td><td class="num">${UI.num(r.units)}</td><td class="num">${UI.money(r.at_cost)}</td><td class="num">${UI.money(r.at_retail)}</td><td class="num">${r.at_retail > 0 ? (((r.at_retail - r.at_cost) / r.at_retail) * 100).toFixed(1) : '0.0'}%</td></tr>`).join('')}
                <tr style="font-weight:700;background:var(--card-2);"><td>Total</td><td class="num">${UI.num(data.totals.units)}</td><td class="num">${UI.money(data.totals.at_cost)}</td><td class="num">${UI.money(data.totals.at_retail)}</td><td class="num">${data.totals.margin_pct}%</td></tr>
              </tbody>
            </table></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Share of value</span></div>
            <div class="seg-bar">${rows.map((r, i) => `<div style="width:${(r.at_cost / totCost) * 100}%;background:${UI.esc(r.color || colors[i % colors.length])}"></div>`).join('')}</div>
            <div class="legend-list">${rows.map((r, i) => `<div class="legend-item"><span><span class="legend-swatch" style="background:${UI.esc(r.color || colors[i % colors.length])}"></span>${UI.esc(r.label)}</span><strong>${Math.round((r.at_cost / totCost) * 100)}%</strong></div>`).join('')}</div>
          </div>
        </div>`;
      el.querySelector('#val-export').onclick = () => API.exportCsv('valuation');
      el.querySelectorAll('[data-vt]').forEach((b) => b.onclick = () => { tab = b.dataset.vt; render(); });
    }
    render();
  }

  return { pnl, valuation };
})();
