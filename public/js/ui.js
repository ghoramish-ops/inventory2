window.UI = (() => {
  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function money(n, decimals = 0) {
    const num = Number(n || 0);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(num);
  }

  function num(n) {
    return new Intl.NumberFormat('en-US').format(Number(n || 0));
  }

  function shortDate(ts) {
    if (!ts) return '—';
    const d = new Date(String(ts).replace(' ', 'T') + (String(ts).includes('T') || String(ts).length <= 10 ? '' : 'Z'));
    if (Number.isNaN(d.getTime())) return String(ts).slice(0, 10);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function toast(message, type = 'default') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 180ms ease';
      setTimeout(() => el.remove(), 200);
    }, 3000);
  }

  function openModal({ title, bodyHtml, submitLabel = 'Save', cancelLabel = 'Cancel', onSubmit, hideSubmit = false }) {
    const root = document.getElementById('modal-root');
    root.hidden = false;
    root.innerHTML = `
      <div class="modal-card" role="document">
        <div class="card-header" style="margin-bottom:8px;">
          <h2 class="card-title" style="font-size:1.1rem;">${esc(title)}</h2>
          <button type="button" class="icon-btn" data-modal-close aria-label="Close modal">✕</button>
        </div>
        <form id="active-modal-form">
          <div class="form-grid">${bodyHtml}</div>
          <div id="modal-error" class="field-error mt-2" hidden></div>
          <div class="modal-footer">
            <button type="button" class="btn btn-sm" data-modal-close>${esc(cancelLabel)}</button>
            ${hideSubmit ? '' : `<button type="submit" class="btn btn-primary btn-sm">${esc(submitLabel)}</button>`}
          </div>
        </form>
      </div>
    `;
    const close = () => {
      root.hidden = true;
      root.innerHTML = '';
    };
    root.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
    root.onclick = (e) => { if (e.target === root) close(); };
    const form = root.querySelector('#active-modal-form');
    const firstInput = form.querySelector('input, select, textarea');
    if (firstInput) setTimeout(() => firstInput.focus(), 20);
    if (onSubmit && !hideSubmit) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = root.querySelector('#modal-error');
        errEl.hidden = true;
        const btn = form.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const data = Object.fromEntries(new FormData(form).entries());
          await onSubmit(data, form);
          close();
        } catch (err) {
          errEl.textContent = err.message || 'Could not save changes.';
          errEl.hidden = false;
        } finally {
          if (btn) btn.disabled = false;
        }
      });
    }
    return { close, root };
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) {
      root.hidden = true;
      root.innerHTML = '';
    }
  }

  return { esc, money, num, shortDate, toast, openModal, closeModal };
})();
