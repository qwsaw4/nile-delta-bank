/* Thin JSON client. Same-origin cookies, CSRF header when the page carries one. */
const meta = document.querySelector('meta[name="csrf-token"]');
const CSRF = meta ? meta.getAttribute('content') : '';

function query(params) {
  if (!params) return '';
  const usable = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!usable.length) return '';
  return '?' + new URLSearchParams(usable).toString();
}

async function request(path, options = {}) {
  const { method = 'GET', body = null, signal = null } = options;
  const headers = { Accept: 'application/json' };
  const init = { method, headers, credentials: 'same-origin', signal };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (CSRF) headers['X-CSRF-Token'] = CSRF;

  const res = await fetch(path, init);
  const type = res.headers.get('content-type') || '';
  let data = null;
  if (type.includes('application/json')) {
    try { data = await res.json(); } catch (err) { data = null; }
  }
  if (!res.ok) {
    const message = (data && (data.error || data.message)) || `Request failed (${res.status})`;
    const error = new Error(message);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  get: (path, params, signal) => request(path + query(params), { signal }),
  post: (path, body) => request(path, { method: 'POST', body: body || {} }),
  put: (path, body) => request(path, { method: 'PUT', body: body || {} }),
  del: (path) => request(path, { method: 'DELETE' }),
};
