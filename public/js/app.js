window.App = (() => {
  const NAV_GROUPS = [
    {
      title: 'Overview',
      items: [
        { route: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
        { route: '/levels', label: 'Stock levels', icon: 'layers' },
        { route: '/alerts', label: 'Stock alerts', icon: 'alert', badgeKey: 'alerts' },
      ],
    },
    {
      title: 'Inventory',
      items: [
        { route: '/products', label: 'Products', icon: 'box' },
        { route: '/categories', label: 'Categories', icon: 'tag' },
        { route: '/brands', label: 'Brands', icon: 'award' },
        { route: '/variants', label: 'Variants', icon: 'grid' },
        { route: '/movements', label: 'Stock movements', icon: 'swap' },
        { route: '/warehouses', label: 'Warehouses', icon: 'warehouse' },
        { route: '/bins', label: 'Bin locations', icon: 'map' },
      ],
    },
    {
      title: 'Sales',
      items: [
        { route: '/pos', label: 'Point of sale', icon: 'pos' },
        { route: '/sales', label: 'Sales history', icon: 'receipt' },
        { route: '/customers', label: 'Customers', icon: 'users' },
        { route: '/quotes', label: 'Quotes', icon: 'file' },
        { route: '/invoices', label: 'Invoices', icon: 'invoice' },
        { route: '/returns', label: 'Returns', icon: 'undo' },
      ],
    },
    {
      title: 'Purchasing',
      items: [
        { route: '/purchases', label: 'Purchase orders', icon: 'truck' },
        { route: '/suppliers', label: 'Suppliers', icon: 'building' },
      ],
    },
    {
      title: 'Reports',
      items: [
        { route: '/pnl', label: 'Profit & loss', icon: 'chart' },
        { route: '/valuation', label: 'Valuation', icon: 'pie' },
      ],
    },
    {
      title: 'Workspace',
      items: [
        { route: '/settings', label: 'Settings', icon: 'settings' },
      ],
    },
  ];

  const ROUTES = {
    '/': PagesOverview.dashboard,
    '/dashboard': PagesOverview.dashboard,
    '/levels': PagesOverview.levels,
    '/alerts': PagesOverview.alerts,
    '/products': PagesInventory.products,
    '/categories': PagesInventory.categories,
    '/brands': PagesInventory.brands,
    '/variants': PagesInventory.variants,
    '/movements': PagesInventory.movements,
    '/warehouses': PagesInventory.warehouses,
    '/bins': PagesInventory.bins,
    '/pos': PagesSales.pos,
    '/sales': PagesSales.sales,
    '/customers': PagesSales.customers,
    '/quotes': PagesSales.quotes,
    '/invoices': PagesSales.invoices,
    '/returns': PagesSales.returnsPage,
    '/purchases': PagesPurchasing.purchases,
    '/suppliers': PagesPurchasing.suppliers,
    '/pnl': PagesReports.pnl,
    '/valuation': PagesReports.valuation,
    '/settings': PagesWorkspace.settings,
  };

  const state = {
    route: '/dashboard',
    warehouse: 'all',
    theme: 'light',
    palette: 'ember',
    alertsCount: 0,
    bookmarks: [],
  };

  function buildSidebar() {
    const nav = document.getElementById('sidebar-nav');
    nav.innerHTML = NAV_GROUPS.map((g) => `
      <div class="nav-group">
        <div class="nav-group-title">${UI.esc(g.title)}</div>
        ${g.items.map((it) => `
          <a href="${it.route}" data-route="${it.route}" class="nav-item ${state.route === it.route ? 'active' : ''}">
            ${Icons.svg(it.icon, 17)}
            <span class="nav-label">${UI.esc(it.label)}</span>
            ${it.badgeKey === 'alerts' && state.alertsCount > 0 ? `<span class="nav-badge" id="alerts-nav-badge">${state.alertsCount}</span>` : ''}
          </a>
        `).join('')}
      </div>
    `).join('');
  }

  function applyTheme(theme, palette) {
    state.theme = theme;
    state.palette = palette;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-palette', palette);
    const palSel = document.getElementById('palette-select');
    if (palSel) palSel.value = palette;
    const tBtn = document.getElementById('theme-toggle-btn');
    if (tBtn) tBtn.innerHTML = Icons.svg(theme === 'dark' ? 'sun' : 'moon', 18);
  }

  function applyProfile(s) {
    const initials = (s.profile_name || 'NC').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    document.getElementById('sidebar-avatar').textContent = initials;
    document.getElementById('header-avatar').textContent = initials;
    document.getElementById('sidebar-profile-name').textContent = s.profile_name;
    document.getElementById('sidebar-profile-role').textContent = s.profile_role;
    document.getElementById('header-profile-name').textContent = s.profile_name.split(' ')[0];
  }

  async function refreshBadges() {
    try {
      const [al, notif, bm] = await Promise.all([
        API.get('/api/alerts?status=open'),
        API.get('/api/notifications'),
        API.get('/api/bookmarks'),
      ]);
      state.alertsCount = al.counts.open || 0;
      state.bookmarks = bm.rows || [];
      buildSidebar();
      const dot = document.getElementById('notif-dot');
      if (dot) dot.hidden = !(notif.unread > 0);
    } catch (_) {
      // ignore transient badge refresh error
    }
  }

  async function navigate(route, push = true) {
    const normalized = route === '/' ? '/dashboard' : (ROUTES[route] ? route : '/dashboard');
    state.route = normalized;
    if (push && window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    buildSidebar();
    closeMobileSidebar();
    const main = document.getElementById('main-content');
    main.innerHTML = '<div class="page-loading">Loading…</div>';
    try {
      await ROUTES[normalized](main, state);
    } catch (err) {
      main.innerHTML = `<div class="card"><div class="row-title" style="color:var(--bad);">Could not load page</div><p class="row-sub mt-2">${UI.esc(err.message)}</p></div>`;
    }
    const isBm = state.bookmarks.some((b) => b.route === normalized);
    const bmBtn = document.getElementById('bookmark-btn');
    if (bmBtn) bmBtn.style.color = isBm ? 'var(--accent)' : '';
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('mobile-open');
    document.getElementById('sidebar-backdrop').classList.remove('open');
  }

  async function openQuickAdd(kind, onDone) {
    if (kind === 'sale') return navigate('/pos');
    const [cats, brands, sups, whs, prods] = await Promise.all([
      API.get('/api/categories'), API.get('/api/brands'),
      API.get('/api/suppliers'), API.get('/api/warehouses'),
      API.get('/api/products'),
    ]);
    if (kind === 'product') {
      UI.openModal({
        title: 'New product',
        bodyHtml: `
          <div class="form-row-2">
            <div class="field"><label>SKU</label><input class="input" name="sku" placeholder="HLO-099" required /></div>
            <div class="field"><label>Initial qty</label><input class="input" name="initial_qty" type="number" min="0" value="10" /></div>
          </div>
          <div class="field"><label>Product name</label><input class="input" name="name" required /></div>
          <div class="form-row-2">
            <div class="field"><label>Category</label><select class="select" name="category_id">${cats.rows.map((c) => `<option value="${c.id}">${UI.esc(c.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Brand</label><select class="select" name="brand_id">${brands.rows.map((b) => `<option value="${b.id}">${UI.esc(b.name)}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Supplier</label><select class="select" name="supplier_id">${sups.rows.map((s) => `<option value="${s.id}">${UI.esc(s.name)}</option>`).join('')}</select></div>
          <div class="form-row-2">
            <div class="field"><label>Cost ($)</label><input class="input" name="cost_price" type="number" step="0.01" min="0" value="40" required /></div>
            <div class="field"><label>Retail ($)</label><input class="input" name="retail_price" type="number" step="0.01" min="0" value="95" required /></div>
          </div>`,
        onSubmit: async (form) => {
          await API.post('/api/products', form);
          UI.toast('Product created', 'good');
          if (onDone) onDone(); else navigate('/products');
        },
      });
    } else if (kind === 'po') {
      UI.openModal({
        title: 'New purchase order',
        bodyHtml: `
          <div class="field"><label>Supplier</label><select class="select" name="supplier_id">${sups.rows.map((s) => `<option value="${s.id}">${UI.esc(s.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Destination warehouse</label><select class="select" name="warehouse_id">${whs.rows.map((w) => `<option value="${w.id}">${UI.esc(w.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Product</label><select class="select" name="product_id" required>${prods.rows.map((p) => `<option value="${p.id}">${UI.esc(p.name)} · ${UI.esc(p.sku)}</option>`).join('')}</select></div>
          <div class="form-row-2">
            <div class="field"><label>Quantity</label><input class="input" name="qty" type="number" min="1" step="1" value="10" required /></div>
            <div class="field"><label>Unit cost ($)</label><input class="input" name="unit_cost" type="number" step="0.01" min="0" value="${prods.rows[0] ? prods.rows[0].cost_price : 0}" required /></div>
          </div>`,
        onSubmit: async (form) => {
          const res = await API.post('/api/purchases', form);
          UI.toast(`Created ${res.po_number}`, 'good');
          if (onDone) onDone(); else navigate('/purchases');
        },
      });
    } else if (kind === 'quote') {
      UI.openModal({
        title: 'New quote',
        bodyHtml: `
          <div class="field"><label>Customer name</label><input class="input" name="customer_name" required /></div>
          <div class="field"><label>Quote description</label><input class="input" name="note" required /></div>
          <div class="field"><label>Total ($)</label><input class="input" name="total" type="number" step="0.01" min="0" value="1500" required /></div>`,
        onSubmit: async (form) => {
          const res = await API.post('/api/quotes', form);
          UI.toast(`Created ${res.quote_number}`, 'good');
          if (onDone) onDone(); else navigate('/quotes');
        },
      });
    } else if (kind === 'transfer') {
      UI.openModal({
        title: 'Stock transfer',
        bodyHtml: `
          <div class="field"><label>Product</label><select class="select" name="product_id">${prods.rows.map((p) => `<option value="${p.id}">${UI.esc(p.name)}</option>`).join('')}</select></div>
          <div class="form-row-2">
            <div class="field"><label>From</label><select class="select" name="from_warehouse_id">${whs.rows.map((w) => `<option value="${w.id}">${UI.esc(w.name)}</option>`).join('')}</select></div>
            <div class="field"><label>To</label><select class="select" name="to_warehouse_id">${whs.rows.map((w, i) => `<option value="${w.id}" ${i === 1 ? 'selected' : ''}>${UI.esc(w.name)}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Quantity</label><input class="input" name="qty" type="number" min="1" value="2" required /></div>`,
        onSubmit: async (form) => {
          const res = await API.post('/api/movements/transfer', form);
          UI.toast(`Transfer ${res.reference} complete`, 'good');
          if (onDone) onDone(); else navigate('/movements');
        },
      });
    } else if (kind === 'customer') {
      UI.openModal({
        title: 'New customer',
        bodyHtml: `
          <div class="field"><label>Name</label><input class="input" name="name" required /></div>
          <div class="field"><label>Email</label><input class="input" name="email" type="email" required /></div>
          <div class="form-row-2">
            <div class="field"><label>Account type</label><select class="select" name="account_type"><option value="Retail">Retail</option><option value="Trade">Trade</option></select></div>
            <div class="field"><label>City</label><input class="input" name="city" value="Seattle, WA" /></div>
          </div>`,
        onSubmit: async (form) => {
          await API.post('/api/customers', form);
          UI.toast('Customer added', 'good');
          if (onDone) onDone(); else navigate('/customers');
        },
      });
    } else if (kind === 'supplier') {
      UI.openModal({
        title: 'New supplier',
        bodyHtml: `
          <div class="field"><label>Supplier name</label><input class="input" name="name" required /></div>
          <div class="field"><label>Contact name</label><input class="input" name="contact_name" required /></div>
          <div class="field"><label>Email</label><input class="input" name="email" type="email" required /></div>
          <div class="form-row-2">
            <div class="field"><label>City</label><input class="input" name="city" value="Portland, OR" /></div>
            <div class="field"><label>Lead time (days)</label><input class="input" name="lead_time_days" type="number" min="1" value="7" /></div>
          </div>`,
        onSubmit: async (form) => {
          await API.post('/api/suppliers', form);
          UI.toast('Supplier added', 'good');
          if (onDone) onDone(); else navigate('/suppliers');
        },
      });
    }
  }

  function openCmdPalette() {
    const root = document.getElementById('cmd-root');
    const input = document.getElementById('cmd-input');
    const resEl = document.getElementById('cmd-results');
    root.hidden = false;
    input.value = '';
    setTimeout(() => input.focus(), 20);

    const renderResults = async (q) => {
      if (!q.trim()) {
        resEl.innerHTML = `<div class="cmd-group-title">Pages</div>` +
          NAV_GROUPS.flatMap((g) => g.items).slice(0, 10).map((it) => `<button type="button" class="cmd-item" data-cmd-route="${it.route}"><span>${UI.esc(it.label)}</span><span class="muted">${it.route}</span></button>`).join('');
      } else {
        const data = await API.get(`/api/search?q=${encodeURIComponent(q)}`);
        let html = '';
        if (data.products.length) {
          html += `<div class="cmd-group-title">Products</div>` + data.products.map((p) => `<button type="button" class="cmd-item" data-cmd-route="/products"><span>${UI.esc(p.name)} <span class="muted">${UI.esc(p.sku)}</span></span><strong>${UI.money(p.retail_price)}</strong></button>`).join('');
        }
        if (data.customers.length) {
          html += `<div class="cmd-group-title">Customers</div>` + data.customers.map((c) => `<button type="button" class="cmd-item" data-cmd-route="/customers"><span>${UI.esc(c.name)}</span><span class="muted">${UI.esc(c.city)}</span></button>`).join('');
        }
        if (data.orders.length) {
          html += `<div class="cmd-group-title">Purchase orders</div>` + data.orders.map((o) => `<button type="button" class="cmd-item" data-cmd-route="/purchases"><span>${UI.esc(o.po_number)}</span><span class="badge badge-neutral">${UI.esc(o.status)}</span></button>`).join('');
        }
        resEl.innerHTML = html || '<div class="empty-state" style="border:0;">No matches found.</div>';
      }
      resEl.querySelectorAll('[data-cmd-route]').forEach((b) => b.onclick = () => { root.hidden = true; navigate(b.dataset.cmdRoute); });
    };
    renderResults('');
    input.oninput = () => renderResults(input.value);
  }

  async function init() {
    // Hydrate header icons
    document.getElementById('sidebar-collapse-btn').innerHTML = Icons.svg('collapse', 18);
    document.getElementById('mobile-menu-btn').innerHTML = Icons.svg('menu', 20);
    document.getElementById('search-trigger-icon').innerHTML = Icons.svg('search', 16);
    document.getElementById('bookmark-btn').innerHTML = Icons.svg('bookmark', 18);
    document.getElementById('notif-btn').insertAdjacentHTML('afterbegin', Icons.svg('bell', 18));
    document.getElementById('header-settings-btn').innerHTML = Icons.svg('settings', 18);

    // Load settings & CSRF
    await API.ensureCsrf();
    const s = await API.get('/api/settings');
    applyTheme(s.theme, s.palette);
    applyProfile(s);

    // Event delegation for internal route links
    document.body.addEventListener('click', (e) => {
      const link = e.target.closest('[data-route]');
      if (link && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        navigate(link.dataset.route);
      }
    });

    window.addEventListener('popstate', () => navigate(window.location.pathname, false));

    // Sidebar collapse & mobile drawer
    document.getElementById('sidebar-collapse-btn').onclick = () => document.getElementById('sidebar').classList.toggle('collapsed');
    document.getElementById('mobile-menu-btn').onclick = () => {
      document.getElementById('sidebar').classList.add('mobile-open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    };
    document.getElementById('sidebar-backdrop').onclick = closeMobileSidebar;

    // Header filters & toggles
    document.getElementById('global-wh-filter').onchange = (e) => { state.warehouse = e.target.value; navigate(state.route, false); };
    document.getElementById('palette-select').onchange = async (e) => {
      const pal = e.target.value;
      applyTheme(state.theme, pal);
      await API.patch('/api/settings', { palette: pal });
    };
    document.getElementById('theme-toggle-btn').onclick = async () => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next, state.palette);
      await API.patch('/api/settings', { theme: next });
    };

    // Quick add dropdown
    const qaBtn = document.getElementById('quick-add-btn');
    const qaMenu = document.getElementById('quick-add-menu');
    qaBtn.onclick = (e) => { e.stopPropagation(); qaMenu.hidden = !qaMenu.hidden; document.getElementById('notif-panel').hidden = true; };
    qaMenu.querySelectorAll('[data-quick]').forEach((b) => b.onclick = () => { qaMenu.hidden = true; openQuickAdd(b.dataset.quick); });

    // Notifications panel
    const nBtn = document.getElementById('notif-btn');
    const nPanel = document.getElementById('notif-panel');
    nBtn.onclick = async (e) => {
      e.stopPropagation();
      qaMenu.hidden = true;
      nPanel.hidden = !nPanel.hidden;
      if (!nPanel.hidden) {
        const data = await API.get('/api/notifications');
        nPanel.innerHTML = `<div class="flex-between" style="padding:4px 8px 8px;"><strong>Notifications</strong><button type="button" class="btn btn-ghost btn-sm" id="mark-all-read">Mark read</button></div>` +
          data.rows.map((n) => `<div class="notif-item ${n.is_read ? '' : 'unread'}"><div class="fw-600" style="font-size:0.84rem;">${UI.esc(n.title)}</div><div class="row-sub">${UI.esc(n.body)}</div></div>`).join('');
        nPanel.querySelector('#mark-all-read').onclick = async () => {
          await API.patch('/api/notifications/read-all', {});
          nPanel.hidden = true;
          refreshBadges();
        };
      }
    };
    document.addEventListener('click', () => { qaMenu.hidden = true; nPanel.hidden = true; });

    // Bookmark toggle
    document.getElementById('bookmark-btn').onclick = async () => {
      const exists = state.bookmarks.some((b) => b.route === state.route);
      if (exists) {
        await API.del(`/api/bookmarks?route=${encodeURIComponent(state.route)}`);
        UI.toast('Bookmark removed');
      } else {
        await API.post('/api/bookmarks', { route: state.route, label: state.route.slice(1) });
        UI.toast('Page bookmarked', 'good');
      }
      refreshBadges();
    };

    // Command palette
    document.getElementById('cmd-search-btn').onclick = openCmdPalette;
    document.getElementById('cmd-close').onclick = () => { document.getElementById('cmd-root').hidden = true; };
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdPalette(); }
      if (e.key === 'Escape') {
        document.getElementById('cmd-root').hidden = true;
        UI.closeModal();
        closeMobileSidebar();
      }
    });

    await refreshBadges();
    await navigate(window.location.pathname, false);
  }

  document.addEventListener('DOMContentLoaded', init);
  return { navigate, openQuickAdd, refreshBadges, applyTheme, applyProfile };
})();
