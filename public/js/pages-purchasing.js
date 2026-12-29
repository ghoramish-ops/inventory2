window.PagesPurchasing = (() => {
  async function purchases(el) {
    let tab = 'open', q = '';
    async function render() {
      const data = await API.get(`/api/purchases?tab=${tab}&q=${encodeURIComponent(q)}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Purchase orders</h1><p class="page-subtitle">Supplier replenishment and inbound receiving</p></div>
          <div class="page-actions">
            <a href="/alerts" data-route="/alerts" class="btn btn-sm">Stock alerts</a>
            <button type="button" class="btn btn-primary btn-sm" id="po-new">New order</button>
          </div>
        </div>
        <div class="toolbar">
          <div class="tabs">
            <button type="button" class="tab-btn ${tab === 'open' ? 'active' : ''}" data-po-tab="open">Open orders ${data.counts.open}</button>
            <button type="button" class="tab-btn ${tab === 'received' ? 'active' : ''}" data-po-tab="received">Received ${data.counts.received}</button>
          </div>
          <input class="input" id="po-q" placeholder="Search order or supplier" value="${UI.esc(q)}" />
        </div>
        <div class="grid grid-2 anim-in">
          ${data.rows.length ? data.rows.map((po) => {
            const step = po.status === 'Draft' ? 0 : (po.status === 'Ordered' ? 1 : 2);
            return `<div class="card">
              <div class="flex-between">
                <div class="cell-flex">
                  <span class="avatar avatar-sm" style="background:${UI.esc(po.supplier_color)}">${UI.esc(po.initials)}</span>
                  <div><div class="row-title">${UI.esc(po.po_number)} · ${UI.esc(po.supplier_name)}</div><div class="row-sub">To ${UI.esc(po.warehouse_name)} · Due ${UI.esc(po.due_date)}</div></div>
                </div>
                <span class="badge ${po.status === 'Received' ? 'badge-good' : (po.status === 'Ordered' ? 'badge-info' : 'badge-neutral')}">${UI.esc(po.status)}</span>
              </div>
              <div class="stepper">
                <span class="step ${step > 0 ? 'done' : 'active'}"><span class="step-dot"></span>Draft</span>
                <span class="step-line ${step > 0 ? 'done' : ''}"></span>
                <span class="step ${step > 1 ? 'done' : (step === 1 ? 'active' : '')}"><span class="step-dot"></span>Ordered</span>
                <span class="step-line ${step > 1 ? 'done' : ''}"></span>
                <span class="step ${step === 2 ? 'done' : ''}"><span class="step-dot"></span>Received</span>
              </div>
              <p class="row-sub mb-3">${UI.esc(po.items_summary)}</p>
              <div class="flex-between">
                <strong>${UI.money(po.total_cost)} <span class="muted" style="font-weight:500;">(${po.units_total} units)</span></strong>
                <div class="flex-wrap">
                  ${po.status === 'Draft' ? `<button type="button" class="btn btn-sm" data-po-st="${po.id}:Ordered">Mark ordered</button>` : ''}
                  ${po.status !== 'Received' && po.item_count > 0 ? `<button type="button" class="btn btn-primary btn-sm" data-po-st="${po.id}:Received">Receive stock</button>` : ''}
                  ${po.status !== 'Received' && po.item_count === 0 ? '<span class="row-sub">No itemized product lines; receiving is disabled.</span>' : ''}
                </div>
              </div>
            </div>`;
          }).join('') : '<div class="empty-state" style="grid-column:1/-1;">No purchase orders here.</div>'}
        </div>`;
      el.querySelector('#po-new').onclick = () => App.openQuickAdd('po', render);
      el.querySelector('#po-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelectorAll('[data-po-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.poTab; render(); });
      el.querySelectorAll('[data-po-st]').forEach((b) => b.onclick = async () => {
        const [id, status] = b.dataset.poSt.split(':');
        try {
          await API.patch(`/api/purchases/${id}`, { status });
          UI.toast(`Order updated to ${status}`, 'good');
          App.refreshBadges();
          render();
        } catch (error) {
          UI.toast(error.message, 'bad');
        }
      });
    }
    await render();
  }

  async function suppliers(el) {
    let q = '';
    async function render() {
      const data = await API.get(`/api/suppliers?q=${encodeURIComponent(q)}`);
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Suppliers</h1><p class="page-subtitle">Lead times, payment terms, and on-time reliability</p></div>
          <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="sup-new">New supplier</button></div>
        </div>
        <div class="mb-3"><input class="input" id="sup-q" placeholder="Search supplier, contact or city" value="${UI.esc(q)}" /></div>
        <div class="grid grid-2 anim-in">
          ${data.rows.map((s) => `
            <div class="card">
              <div class="flex-between mb-3">
                <div class="cell-flex">
                  <span class="avatar avatar-md" style="background:${UI.esc(s.color)}">${UI.esc(s.initials)}</span>
                  <div><div class="row-title">${UI.esc(s.name)}</div><div class="row-sub">${UI.esc(s.contact_name)} · ${UI.esc(s.city)}</div></div>
                </div>
                <span class="badge badge-neutral">${UI.esc(s.payment_terms)}</span>
              </div>
              <div class="mini-boxes" style="grid-template-columns:repeat(3,1fr);">
                <div class="mini-box"><strong>${s.lead_time_days} d</strong><span>Lead time</span></div>
                <div class="mini-box"><strong>${s.product_count}</strong><span>Products</span></div>
                <div class="mini-box"><strong>${UI.money(s.on_order_value)}</strong><span>On order</span></div>
              </div>
              <div class="flex-between" style="font-size:0.82rem;margin-bottom:4px;"><span>On time delivery</span><strong>${Number(s.on_time_pct).toFixed(1)}%</strong></div>
              <div class="progress-track"><div class="progress-fill good" style="width:${s.on_time_pct}%"></div></div>
              ${s.alert_count ? `<div class="mt-3"><span class="badge badge-warn">${s.alert_count} restock alert(s)</span></div>` : ''}
            </div>`).join('')}
        </div>`;
      el.querySelector('#sup-q').onchange = (e) => { q = e.target.value; render(); };
      el.querySelector('#sup-new').onclick = () => App.openQuickAdd('supplier', render);
    }
    await render();
  }

  return { purchases, suppliers };
})();
