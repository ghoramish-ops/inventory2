window.PagesWorkspace = (() => {
  async function settings(el) {
    let tab = 'profile';
    let s = await API.get('/api/settings');

    function render() {
      el.innerHTML = `
        <div class="page-header anim-in">
          <div><h1>Settings</h1><p class="page-subtitle">Workspace preferences persisted directly to SQLite (no account login required)</p></div>
        </div>
        <div class="mb-3"><div class="tabs">
          ${[['profile', 'Profile'], ['company', 'Company'], ['notifications', 'Notifications'], ['appearance', 'Appearance'], ['backup', 'Data & backup']].map(([k, l]) => `<button type="button" class="tab-btn ${tab === k ? 'active' : ''}" data-st-tab="${k}">${l}</button>`).join('')}
        </div></div>
        <div class="card anim-in" style="max-width:620px;">
          ${tab === 'profile' ? `
            <form id="st-form" class="form-grid">
              <div class="field"><label>Full name</label><input class="input" name="profile_name" value="${UI.esc(s.profile_name)}" required /></div>
              <div class="field"><label>Role</label><input class="input" name="profile_role" value="${UI.esc(s.profile_role)}" required /></div>
              <div class="field"><label>Work email</label><input class="input" type="email" name="profile_email" value="${UI.esc(s.profile_email)}" required /></div>
              <div><button type="submit" class="btn btn-primary btn-sm">Save profile</button></div>
            </form>`
          : tab === 'company' ? `
            <form id="st-form" class="form-grid">
              <div class="field"><label>Company name</label><input class="input" name="company_name" value="${UI.esc(s.company_name)}" required /></div>
              <div class="form-row-2">
                <div class="field"><label>Default tax rate (%)</label><input class="input" name="tax_rate" type="number" step="0.1" min="0" max="50" value="${s.tax_rate}" /></div>
                <div class="field"><label>Low-stock threshold (days)</label><input class="input" name="low_stock_threshold_days" type="number" min="1" value="${s.low_stock_threshold_days}" /></div>
              </div>
              <div><button type="submit" class="btn btn-primary btn-sm">Save company</button></div>
            </form>`
          : tab === 'notifications' ? `
            <form id="st-form" class="form-grid">
              <label class="flex-between" style="cursor:pointer;"><span>Low stock & out-of-stock alerts</span><input type="checkbox" name="notify_low_stock" ${s.notify_low_stock ? 'checked' : ''} /></label>
              <label class="flex-between" style="cursor:pointer;"><span>Overdue invoice reminders</span><input type="checkbox" name="notify_overdue_invoices" ${s.notify_overdue_invoices ? 'checked' : ''} /></label>
              <label class="flex-between" style="cursor:pointer;"><span>Purchase order delivery updates</span><input type="checkbox" name="notify_po_updates" ${s.notify_po_updates ? 'checked' : ''} /></label>
              <div><button type="submit" class="btn btn-primary btn-sm">Save notifications</button></div>
            </form>`
          : tab === 'appearance' ? `
            <div class="form-grid">
              <div class="field"><label>Theme mode</label><div class="chips"><button type="button" class="chip ${s.theme === 'light' ? 'active' : ''}" data-set-theme="light">Light</button><button type="button" class="chip ${s.theme === 'dark' ? 'active' : ''}" data-set-theme="dark">Dark</button></div></div>
              <div class="field"><label>Accent palette</label><div class="chips">${['ember', 'indigo', 'pine', 'glacier', 'graphite'].map((p) => `<button type="button" class="chip ${s.palette === p ? 'active' : ''}" data-set-pal="${p}">${p[0].toUpperCase() + p.slice(1)}</button>`).join('')}</div></div>
            </div>`
          : `
            <div class="form-grid">
              <p class="row-sub">Export your live SQLite database records as JSON or CSV backups.</p>
              <div class="flex-wrap">
                <a href="/api/backup/export" class="btn btn-primary btn-sm">Download JSON backup</a>
                <button type="button" class="btn btn-sm" id="bk-csv">Export stock CSV</button>
              </div>
              <div class="divider"></div>
              <div class="row-sub">Authentication status: <strong>Disabled by design (direct access, zero login gate)</strong>.</div>
            </div>`}
        </div>`;

      el.querySelectorAll('[data-st-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.stTab; render(); });
      const form = el.querySelector('#st-form');
      if (form) {
        form.onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const payload = {};
          if (tab === 'notifications') {
            payload.notify_low_stock = fd.has('notify_low_stock');
            payload.notify_overdue_invoices = fd.has('notify_overdue_invoices');
            payload.notify_po_updates = fd.has('notify_po_updates');
          } else {
            for (const [k, v] of fd.entries()) payload[k] = v;
          }
          s = await API.patch('/api/settings', payload);
          App.applyProfile(s);
          UI.toast('Settings saved to SQLite', 'good');
        };
      }
      el.querySelectorAll('[data-set-theme]').forEach((b) => b.onclick = async () => {
        s = await API.patch('/api/settings', { theme: b.dataset.setTheme });
        App.applyTheme(s.theme, s.palette);
        render();
      });
      el.querySelectorAll('[data-set-pal]').forEach((b) => b.onclick = async () => {
        s = await API.patch('/api/settings', { palette: b.dataset.setPal });
        App.applyTheme(s.theme, s.palette);
        render();
      });
      const csv = el.querySelector('#bk-csv');
      if (csv) csv.onclick = () => API.exportCsv('stock');
    }
    render();
  }

  return { settings };
})();
