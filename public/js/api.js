window.API = (() => {
  let csrfToken = '';

  async function ensureCsrf() {
    if (csrfToken) return csrfToken;
    const res = await fetch('/api/csrf-token', { credentials: 'same-origin' });
    const data = await res.json();
    csrfToken = data.csrfToken || '';
    return csrfToken;
  }

  async function request(method, url, body) {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') {
      headers['X-CSRF-Token'] = await ensureCsrf();
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let payload = null;
    try {
      payload = await res.json();
    } catch (_) {
      payload = null;
    }
    if (!res.ok) {
      throw new Error((payload && payload.error) || `Request failed (${res.status})`);
    }
    return payload;
  }

  function exportCsv(entity) {
    window.location.href = `/api/export/${encodeURIComponent(entity)}`;
    UI.toast(`Exporting ${entity} CSV…`, 'good');
  }

  return {
    ensureCsrf,
    get: (url) => request('GET', url),
    post: (url, body) => request('POST', url, body),
    patch: (url, body) => request('PATCH', url, body),
    del: (url, body) => request('DELETE', url, body),
    exportCsv,
  };
})();
