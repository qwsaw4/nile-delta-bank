/* ==========================================================================
   Bank portal — staff administration area
   Vanilla ES module. No dependencies, no build step.

   Mounts itself on any element carrying
     [data-admin-view="customers"]   or   [data-admin-view="accounts"]
   and reads its options from that element's data-* attributes.
   The contract is written up in README.md.
   ========================================================================== */

const DEFAULTS = {
  endpoints: {
    customers: '/api/customers',
    accounts: '/api/staff/accounts',
    customer: '/api/staff/customer/{id}',
    freeze: '/api/staff/freeze/{id}',
    cardToggle: '/api/cards/{id}/toggle',
  },
  currency: 'EGP',
  pageSize: 8,
  pageSizes: [8, 16, 24, 48],
  searchDelay: 250,
};

/* The customer endpoint sorts on these keys; anything else is sorted in the
   browser, over the rows on screen, and the table says so. */
const SERVER_SORT = new Set(['name', 'city', 'accounts', 'balance', 'total']);

/* ---------------------------------------------------------------- utilities */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

const num = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'string' ? Number(value.replace(/[^0-9.-]/g, '')) : Number(value);
  return Number.isFinite(n) ? n : null;
};

function money(value, currency) {
  const n = num(value);
  if (n === null) return '—';
  const cur = currency || DEFAULTS.currency;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: cur,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${n.toFixed(2)} ${cur}`;
  }
}

const count = (value) => {
  const n = num(value);
  return n === null ? '—' : new Intl.NumberFormat().format(n);
};

function initials(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function debounce(fn, wait) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function titleCase(value) {
  return String(value ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

const TONES = [
  [/^(active|open|current|verified|ok|enabled)$/i, 'positive'],
  [/^(frozen|blocked|hold|on hold|suspended|review|pending|dormant)$/i, 'warn'],
  [/^(closed|inactive|rejected|terminated|declined|expired)$/i, 'negative'],
];

const plural = (n, word) => `${word}${Number(n) === 1 ? '' : 's'}`;

function statusMeta(status) {
  const raw = String(status ?? '').trim();
  const label = raw ? raw.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Unknown';
  const tone = (TONES.find(([re]) => re.test(raw)) || [null, 'neutral'])[1];
  return { label, tone, key: raw.toLowerCase() };
}

function statusPill(status) {
  const meta = statusMeta(status);
  return `<span class="admin-pill admin-pill-${meta.tone}"><span class="admin-pill-dot" aria-hidden="true"></span>${esc(meta.label)}</span>`;
}

const isFrozen = (status) => statusMeta(status).key === 'frozen';

/* ------------------------------------------------------------------- config */

function readConfig(root) {
  const data = root.dataset;
  const global = (typeof window !== 'undefined' && window.BANK_ADMIN_CONFIG) || {};
  const gEnd = global.endpoints || {};
  const pick = (attr, fallback) => (data[attr] ? data[attr] : fallback);

  const pageSize = Number(data.pageSize || global.pageSize || DEFAULTS.pageSize);

  return {
    endpoints: {
      customers: pick('endpointCustomers', gEnd.customers || DEFAULTS.endpoints.customers),
      accounts: pick('endpointAccounts', gEnd.accounts || DEFAULTS.endpoints.accounts),
      customer: pick('endpointCustomer', gEnd.customer || DEFAULTS.endpoints.customer),
      freeze: pick('endpointFreeze', gEnd.freeze || DEFAULTS.endpoints.freeze),
      cardToggle: pick('endpointCardToggle', gEnd.cardToggle || DEFAULTS.endpoints.cardToggle),
    },
    currency: data.currency || global.currency || DEFAULTS.currency,
    pageSize: DEFAULTS.pageSizes.includes(pageSize) ? pageSize : DEFAULTS.pageSize,
    pageSizes: DEFAULTS.pageSizes,
    searchDelay: Number(data.searchDelay || global.searchDelay || DEFAULTS.searchDelay),
  };
}

/* ---------------------------------------------------------------- transport */

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status || 0;
  }
}

/* The secured build ships a token in <meta name="csrf-token">; the vulnerable
   build ships an empty one and accepts the call without the header. Sending
   only a non-empty token keeps one file working on both. */
function csrfToken() {
  const meta = document.querySelector('meta[name="csrf-token"]');
  return meta ? String(meta.getAttribute('content') || '').trim() : '';
}

async function requestJSON(url, { signal, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const token = csrfToken();
    if (token) headers['X-CSRF-Token'] = token;
  }

  let response;
  try {
    response = await fetch(url, {
      signal,
      method,
      credentials: 'same-origin',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  if (!response.ok) {
    let detail = '';
    try {
      if ((response.headers.get('content-type') || '').includes('json')) {
        const payload = await response.json();
        detail = payload.error || payload.message || payload.detail || '';
      }
    } catch { /* the body was not readable — the status alone has to do */ }
    throw new ApiError(detail || `The server rejected the request (${response.status}).`, response.status);
  }

  try {
    return await response.json();
  } catch {
    throw new ApiError('The server sent a response that could not be read.', response.status);
  }
}

const fill = (template, id) => String(template).replace('{id}', encodeURIComponent(String(id)));

/* A 403 here means the session is a customer session, not a broken page. */
function errorCopy(error, subject) {
  if (error && error.status === 403) {
    return {
      title: 'Staff access required',
      text: 'This session is signed in as a customer, so staff records are closed to it. Sign in with a staff account to see this page.',
      retry: false,
    };
  }
  if (error && error.status === 401) {
    return {
      title: 'Session expired',
      text: 'Sign in again to carry on where you left off.',
      retry: false,
    };
  }
  if (error && error.status >= 500) {
    return {
      title: 'The service is not answering',
      text: 'The server could not complete the request. Try again in a moment.',
      retry: true,
    };
  }
  return {
    title: `Could not load ${subject}`,
    text: (error && error.message) || 'The request failed.',
    retry: true,
  };
}

/* -------------------------------------------------------------- focus trap */

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const focusable = (container) =>
  Array.from(container.querySelectorAll(FOCUSABLE)).filter((node) => node.getClientRects().length > 0 && !node.hidden);

function trapFocus(container, { onEscape } = {}) {
  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (onEscape) onEscape();
      return;
    }
    if (event.key !== 'Tab') return;

    const items = focusable(container);
    if (!items.length) {
      event.preventDefault();
      container.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const inside = container.contains(active);

    if (event.shiftKey && (active === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
  };

  document.addEventListener('keydown', onKeyDown, true);
  return () => document.removeEventListener('keydown', onKeyDown, true);
}

const lockScroll = (locked) => document.body.classList.toggle('admin-scroll-lock', locked);

/* -------------------------------------------------------------------- toast */

function toast(message, tone = 'info') {
  let host = document.querySelector('.admin-toasts');
  if (!host) {
    host = document.createElement('div');
    host.className = 'admin-toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const node = document.createElement('div');
  node.className = `admin-toast admin-toast-${tone}`;
  node.textContent = message;
  host.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 320);
  }, 4200);
}

/* ------------------------------------------------------------------- dialog */

function createDialog() {
  const root = document.createElement('div');
  root.className = 'admin-modal';
  root.hidden = true;
  root.innerHTML = `
    <div class="admin-modal-backdrop" data-role="backdrop"></div>
    <div class="admin-modal-card" role="dialog" aria-modal="true"
         aria-labelledby="admin-dialog-title" aria-describedby="admin-dialog-text" tabindex="-1">
      <span class="admin-modal-icon" data-role="icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"
             stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/>
          <path d="M10.3 3.9 2.4 17.4a1.9 1.9 0 0 0 1.6 2.9h16a1.9 1.9 0 0 0 1.6-2.9L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z"/></svg>
      </span>
      <h2 class="admin-modal-title" id="admin-dialog-title" data-role="title"></h2>
      <p class="admin-modal-text" id="admin-dialog-text" data-role="text"></p>
      <p class="admin-modal-note" data-role="note" hidden></p>
      <p class="admin-modal-error" data-role="error" role="alert" hidden></p>
      <div class="admin-modal-foot">
        <button type="button" class="admin-btn admin-btn-quiet" data-role="cancel">Cancel</button>
        <button type="button" class="admin-btn admin-btn-primary" data-role="confirm">Confirm</button>
      </div>
    </div>`;
  document.body.appendChild(root);

  const card = root.querySelector('.admin-modal-card');
  const title = root.querySelector('[data-role="title"]');
  const text = root.querySelector('[data-role="text"]');
  const note = root.querySelector('[data-role="note"]');
  const errorBox = root.querySelector('[data-role="error"]');
  const confirmBtn = root.querySelector('[data-role="confirm"]');
  const cancelBtn = root.querySelector('[data-role="cancel"]');
  const backdrop = root.querySelector('[data-role="backdrop"]');

  let release = null;
  let lastFocus = null;
  let settle = null;

  function close(result) {
    if (!settle) return;
    const done = settle;
    settle = null;
    if (release) release();
    release = null;
    root.classList.remove('is-open');
    const hide = () => { root.hidden = true; };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) hide();
    else setTimeout(hide, 180);
    lockScroll(false);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
    done(result);
  }

  cancelBtn.addEventListener('click', () => close(false));
  backdrop.addEventListener('click', () => close(false));
  root.addEventListener('click', (event) => {
    if (event.target === root) close(false);
  });

  function ask({ title: heading, text: body, note: noteText, confirmLabel, tone = 'danger', onConfirm }) {
    title.textContent = heading || 'Are you sure?';
    text.textContent = body || '';
    note.hidden = !noteText;
    note.textContent = noteText || '';
    errorBox.hidden = true;
    errorBox.textContent = '';
    confirmBtn.textContent = confirmLabel || 'Confirm';
    confirmBtn.disabled = false;
    confirmBtn.className = `admin-btn ${tone === 'danger' ? 'admin-btn-danger' : 'admin-btn-primary'}`;
    cancelBtn.disabled = false;
    card.classList.toggle('is-danger', tone === 'danger');

    lastFocus = document.activeElement;
    root.hidden = false;
    requestAnimationFrame(() => root.classList.add('is-open'));
    lockScroll(true);
    release = trapFocus(card, { onEscape: () => close(false) });
    card.focus({ preventScroll: true });

    return new Promise((resolve) => {
      settle = resolve;
      confirmBtn.onclick = async () => {
        if (confirmBtn.disabled) return;
        const label = confirmBtn.textContent;
        errorBox.hidden = true;
        confirmBtn.disabled = true;
        cancelBtn.disabled = true;
        confirmBtn.classList.add('is-busy');
        confirmBtn.textContent = 'Working…';
        try {
          if (onConfirm) await onConfirm();
          confirmBtn.classList.remove('is-busy');
          confirmBtn.textContent = label;
          cancelBtn.disabled = false;
          close(true);
        } catch (error) {
          confirmBtn.classList.remove('is-busy');
          confirmBtn.textContent = label;
          confirmBtn.disabled = false;
          cancelBtn.disabled = false;
          errorBox.hidden = false;
          errorBox.textContent = error && error.message ? error.message : 'That did not work. Try again.';
        }
      };
    });
  }

  return { ask };
}

/* ------------------------------------------------------------------- drawer */

function createDrawer(root, config) {
  const node = root.querySelector('[data-role="drawer"]');
  if (!node) return { open() {} };

  const panel = node.querySelector('[data-role="drawer-panel"]');
  const backdrop = node.querySelector('[data-role="drawer-backdrop"]');
  const closeBtn = node.querySelector('[data-role="drawer-close"]');
  const retryBtn = node.querySelector('[data-role="detail-retry"]');
  const field = (role) => node.querySelector(`[data-role="${role}"]`);

  let release = null;
  let lastFocus = null;
  let current = null;
  let detailRequest = null;

  function open(customer, trigger) {
    current = customer;
    const focusTarget = trigger && (trigger.matches && trigger.matches('a, button, input, select, textarea, [tabindex]')
      ? trigger
      : (trigger && trigger.querySelector ? trigger.querySelector('[data-open]') : null));
    lastFocus = focusTarget || document.activeElement;

    fillProfile(customer);
    field('stat-balance').textContent = money(customer.balance, config.currency);
    field('stat-accounts').textContent = count(customer.accounts);

    showDetailError(null);
    field('accounts-list').innerHTML = skeletonList(2);
    field('cards-list').innerHTML = skeletonList(2);
    field('movements-list').innerHTML = skeletonList(3);

    node.hidden = false;
    requestAnimationFrame(() => node.classList.add('is-open'));
    lockScroll(true);
    release = trapFocus(panel, { onEscape: close });
    panel.setAttribute('tabindex', '-1');
    panel.focus({ preventScroll: true });

    loadDetail(customer);
  }

  function close() {
    if (node.hidden) return;
    if (detailRequest) {
      detailRequest.abort();
      detailRequest = null;
    }
    if (release) release();
    release = null;
    node.classList.remove('is-open');
    const hide = () => { node.hidden = true; };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) hide();
    else setTimeout(hide, 280);
    lockScroll(false);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
    current = null;
  }

  function fillProfile(customer) {
    field('drawer-avatar').textContent = initials(customer.name);
    field('drawer-name').textContent = customer.name || 'Customer';
    field('drawer-meta').innerHTML =
      `${statusPill(customer.status)}<span class="admin-drawer-id">#${esc(customer.id)}</span>`;
    field('profile-email').textContent = customer.email || '—';
    field('profile-national-id').textContent = customer.national_id || '—';
    field('profile-city').textContent = customer.city || '—';
    field('profile-id').textContent = customer.id ?? '—';
    field('profile-status').textContent = statusMeta(customer.status).label;
  }

  function showDetailError(message) {
    const box = field('detail-error');
    const text = field('detail-error-text');
    if (!box) return;
    box.hidden = !message;
    if (text) text.textContent = message || '';
  }

  function loadDetail(customer) {
    if (detailRequest) detailRequest.abort();
    detailRequest = new AbortController();
    const signal = detailRequest.signal;

    requestJSON(fill(config.endpoints.customer, customer.id), { signal })
      .then((payload) => {
        const data = payload || {};
        const profile = data.customer && typeof data.customer === 'object' ? data.customer : customer;

        fillProfile(profile);
        field('stat-balance').textContent = money(num(data.total) !== null ? data.total : profile.balance, config.currency);
        field('stat-accounts').textContent = count(
          Array.isArray(data.accounts) ? data.accounts.length : profile.accounts,
        );

        renderAccounts(data.accounts);
        renderCards(data.cards);
        renderMovements(data.transactions);
      })
      .catch((error) => {
        if (error.name === 'AbortError') return;
        field('accounts-list').innerHTML = '';
        field('cards-list').innerHTML = '';
        field('movements-list').innerHTML = '';
        showDetailError(
          error.status === 403
            ? 'This session is not allowed to read this customer’s records.'
            : `Could not load this customer’s records. ${error.message || ''}`.trim(),
        );
      });
  }

  function renderAccounts(accounts) {
    const list = field('accounts-list');
    if (!Array.isArray(accounts)) {
      list.innerHTML = '<li class="admin-mini-empty">No accounts on this customer.</li>';
      return;
    }
    list.innerHTML = accounts.length
      ? accounts.map((account) => `
          <li class="admin-mini">
            <div class="admin-mini-main">
              <span class="admin-mono">${esc(account.number ?? account.id ?? '—')}</span>
              <span class="admin-mini-sub">${esc(account.label || titleCase(account.type) || 'Account')}</span>
            </div>
            <div class="admin-mini-end">
              <span class="admin-mini-amount">${money(account.balance, account.currency || config.currency)}</span>
              ${statusPill(account.status)}
            </div>
          </li>`).join('')
      : '<li class="admin-mini-empty">No accounts on this customer.</li>';
  }

  function renderCards(cards) {
    const list = field('cards-list');
    if (!Array.isArray(cards) || !cards.length) {
      list.innerHTML = '<li class="admin-mini-empty">No cards issued to this customer.</li>';
      return;
    }
    list.innerHTML = cards.map((card) => {
      const masked = card.masked || card.number || (card.last4 ? `•••• ${card.last4}` : `Card #${card.id}`);
      return `
        <li class="admin-mini">
          <div class="admin-mini-main">
            <span class="admin-mini-title">${esc(card.label || titleCase(card.type || card.brand) || 'Card')}</span>
            <span class="admin-mini-sub admin-mono">${esc(masked)}</span>
          </div>
          ${statusPill(card.status)}
        </li>`;
    }).join('');
  }

  function renderMovements(transactions) {
    const list = field('movements-list');
    if (!Array.isArray(transactions) || !transactions.length) {
      list.innerHTML = '<li class="admin-mini-empty">No movements on this customer yet.</li>';
      return;
    }
    list.innerHTML = transactions.slice(0, 8).map((entry) => {
      const amount = num(entry.amount);
      const outgoing = String(entry.direction || '').toLowerCase() === 'debit' || (amount !== null && amount < 0);
      const when = formatDate(entry.date || entry.created_at || entry.timestamp);
      const meta = [when, entry.channel, entry.account_number].filter(Boolean).join(' · ');
      return `
        <li class="admin-mini">
          <div class="admin-mini-main">
            <span class="admin-mini-title">${esc(entry.description || entry.category || 'Movement')}</span>
            <span class="admin-mini-sub">${esc(meta)}</span>
          </div>
          <div class="admin-mini-end">
            <span class="admin-mini-amount ${outgoing ? 'is-negative' : 'is-positive'}">
              ${amount !== null ? `${outgoing ? '−' : '+'}${money(Math.abs(amount), entry.currency || config.currency)}` : esc(entry.reference || '')}
            </span>
          </div>
        </li>`;
    }).join('');
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  node.addEventListener('click', (event) => {
    if (event.target === node) close();
  });
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      if (!current) return;
      showDetailError(null);
      field('accounts-list').innerHTML = skeletonList(2);
      field('cards-list').innerHTML = skeletonList(2);
      field('movements-list').innerHTML = skeletonList(3);
      loadDetail(current);
    });
  }

  return { open, close };
}

function skeletonList(rows) {
  return Array.from({ length: rows }, () => `
    <li class="admin-mini admin-mini-skeleton" aria-hidden="true">
      <div class="admin-mini-main">
        <span class="admin-skel admin-skel-line w-50"></span>
        <span class="admin-skel admin-skel-line w-30"></span>
      </div>
      <span class="admin-skel admin-skel-line w-25"></span>
    </li>`).join('');
}

/* ---------------------------------------------------------------- customers */

function initCustomers(root) {
  const config = readConfig(root);
  const q = (role) => root.querySelector(`[data-role="${role}"]`);

  const els = {
    search: q('search'),
    clear: q('search-clear'),
    pageSize: q('page-size'),
    status: q('status'),
    wrap: q('table-wrap'),
    rows: q('rows'),
    skeleton: q('skeleton-row'),
    empty: q('empty'),
    emptyTitle: q('empty-title'),
    emptyText: q('empty-text'),
    emptyAction: q('empty-action'),
    error: q('error'),
    errorTitle: q('error-title'),
    errorMessage: q('error-message'),
    retry: q('retry'),
    pager: q('pager'),
  };

  const state = {
    q: '',
    page: 1,
    perPage: config.pageSize,
    sort: 'name',
    dir: 'asc',
    rows: [],
    total: 0,
    pages: 1,
    loading: false,
    error: null,
    requestId: 0,
  };

  let controller = null;
  const drawer = createDrawer(root, config);

  const DEFAULT_DIR = {
    name: 'asc',
    city: 'asc',
    email: 'asc',
    national_id: 'asc',
    accounts: 'desc',
    balance: 'desc',
    status: 'asc',
  };

  async function load() {
    if (controller) controller.abort();
    controller = new AbortController();
    const requestId = ++state.requestId;

    state.loading = true;
    state.error = null;
    render();

    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    params.set('page', String(state.page));
    if (SERVER_SORT.has(state.sort)) {
      params.set('sort', state.sort);
      params.set('dir', state.dir);
    }
    params.set('per', String(state.perPage));

    try {
      const payload = await requestJSON(`${config.endpoints.customers}?${params}`, { signal: controller.signal });
      if (requestId !== state.requestId) return;
      const rows = payload && Array.isArray(payload.rows) ? payload.rows : [];
      state.rows = SERVER_SORT.has(state.sort) ? rows : sortRows(rows, state.sort, state.dir);
      state.total = num(payload && payload.total) ?? rows.length;
      state.pages = Math.max(1, num(payload && payload.pages) ?? 1);
      state.page = Math.min(Math.max(1, num(payload && payload.page) ?? state.page), state.pages);
      state.loading = false;
    } catch (error) {
      if (error.name === 'AbortError' || requestId !== state.requestId) return;
      state.loading = false;
      state.error = error;
      state.rows = [];
      state.total = 0;
    }
    render();
  }

  function sortRows(rows, key, dir) {
    const factor = dir === 'asc' ? 1 : -1;
    return rows.slice().sort((a, b) => {
      if (key === 'balance' || key === 'accounts') return ((num(a[key]) ?? 0) - (num(b[key]) ?? 0)) * factor;
      return String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      }) * factor;
    });
  }

  function render() {
    const showError = Boolean(state.error) && !state.loading;
    const showEmpty = !state.loading && !showError && state.rows.length === 0;
    const showTable = !showEmpty && !showError;

    els.wrap.hidden = !showTable;
    els.empty.hidden = !showEmpty;
    els.error.hidden = !showError;
    els.pager.hidden = state.loading || showEmpty || showError;
    els.wrap.setAttribute('aria-busy', state.loading ? 'true' : 'false');

    if (state.loading) {
      els.rows.innerHTML = '';
      const n = Math.min(state.perPage, 12);
      for (let i = 0; i < n; i += 1) els.rows.appendChild(els.skeleton.content.cloneNode(true));
    } else if (showTable) {
      els.rows.innerHTML = state.rows.map(customerRow).join('');
    } else {
      els.rows.innerHTML = '';
    }

    if (showEmpty) {
      if (state.q) {
        els.emptyTitle.textContent = `No customers match “${state.q}”`;
        els.emptyText.textContent = 'Try a different name, email or national ID, or clear the search to see everyone.';
        els.emptyAction.hidden = false;
      } else {
        els.emptyTitle.textContent = 'No customers yet';
        els.emptyText.textContent = 'Nothing has been added to this branch yet.';
        els.emptyAction.hidden = true;
      }
    }

    if (showError) {
      const copy = errorCopy(state.error, 'customers');
      els.errorTitle.textContent = copy.title;
      els.errorMessage.textContent = copy.text;
      els.retry.hidden = !copy.retry;
    }

    renderStatus();
    renderPager();
    renderSortHeaders();
  }

  function renderStatus() {
    if (state.loading) {
      els.status.textContent = 'Loading customers…';
      return;
    }
    if (state.error) {
      els.status.textContent = 'Customer list unavailable.';
      return;
    }
    if (!state.total) {
      els.status.textContent = state.q ? `No results for “${state.q}”` : 'No customers';
      return;
    }
    const start = (state.page - 1) * state.perPage + 1;
    const end = start + state.rows.length - 1;
    const scope = SERVER_SORT.has(state.sort) ? '' : ' · sorted within this page';
    els.status.textContent = `Showing ${count(start)}–${count(end)} of ${count(state.total)} ${plural(state.total, 'customer')}${scope}`;
  }

  function renderPager() {
    if (els.pager.hidden) {
      els.pager.innerHTML = '';
      return;
    }
    const pages = Math.max(1, state.pages);
    const page = state.page;

    els.pager.innerHTML = `
      <button type="button" class="admin-page-btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>
      </button>
      <div class="admin-page-nums">
        ${pageList(page, pages).map((item) => (item === '…'
          ? '<span class="admin-page-gap" aria-hidden="true">…</span>'
          : `<button type="button" class="admin-page-btn ${item === page ? 'is-current' : ''}" data-page="${item}"
               ${item === page ? 'aria-current="page"' : ''} aria-label="Page ${item}">${item}</button>`)).join('')}
      </div>
      <button type="button" class="admin-page-btn" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3l5 5-5 5"/></svg>
      </button>`;
  }

  function renderSortHeaders() {
    root.querySelectorAll('th[aria-sort]').forEach((th) => {
      const button = th.querySelector('[data-sort]');
      th.setAttribute('aria-sort', button && button.dataset.sort === state.sort
        ? (state.dir === 'asc' ? 'ascending' : 'descending')
        : 'none');
    });
  }

  function customerRow(row) {
    const id = esc(row.id);
    return `
      <tr class="admin-row" data-id="${id}">
        <td class="admin-cell-primary">
          <button type="button" class="admin-rowbtn" data-open="${id}"
                  aria-label="Open details for ${esc(row.name || 'this customer')}">
            <span class="admin-avatar" aria-hidden="true">${esc(initials(row.name))}</span>
            <span class="admin-stack">
              <span class="admin-strong">${esc(row.name || '—')}</span>
              <span class="admin-sub admin-ellipsis">${esc(row.email || `Customer #${id}`)}</span>
            </span>
          </button>
        </td>
        <td><span class="admin-muted">${esc(row.city || '—')}</span></td>
        <td><span class="admin-mono">${esc(row.national_id || '—')}</span></td>
        <td class="admin-num">${count(row.accounts)}</td>
        <td class="admin-num admin-strong">${money(row.balance, config.currency)}</td>
        <td>${statusPill(row.status)}</td>
      </tr>`;
  }

  /* ---- events ---- */

  const onSearch = debounce(() => {
    const value = els.search.value.trim();
    if (value === state.q) return;
    state.q = value;
    state.page = 1;
    els.clear.hidden = !value;
    load();
  }, config.searchDelay);

  els.search.addEventListener('input', onSearch);

  els.search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && els.search.value) {
      event.stopPropagation();
      els.search.value = '';
      els.clear.hidden = true;
      state.q = '';
      state.page = 1;
      load();
    }
  });

  els.clear.addEventListener('click', () => {
    els.search.value = '';
    els.clear.hidden = true;
    state.q = '';
    state.page = 1;
    els.search.focus();
    load();
  });

  els.pageSize.addEventListener('change', () => {
    state.perPage = Number(els.pageSize.value) || config.pageSize;
    state.page = 1;
    load();
  });

  root.querySelectorAll('th [data-sort]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.sort;
      if (state.sort === key) {
        state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sort = key;
        state.dir = DEFAULT_DIR[key] || 'asc';
      }
      state.page = 1;
      load();
    });
  });

  els.pager.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button || button.disabled) return;
    const next = Number(button.dataset.page);
    if (!Number.isFinite(next) || next === state.page || next < 1 || next > state.pages) return;
    state.page = next;
    load();
  });

  els.retry.addEventListener('click', () => load());

  els.emptyAction.addEventListener('click', () => {
    els.search.value = '';
    els.clear.hidden = true;
    state.q = '';
    state.page = 1;
    els.search.focus();
    load();
  });

  els.rows.addEventListener('click', (event) => {
    const rowEl = event.target.closest('tr[data-id]');
    if (!rowEl) return;
    const row = state.rows.find((item) => String(item.id) === rowEl.dataset.id);
    if (!row) return;
    drawer.open(row, event.target.closest('[data-open]') || rowEl);
  });

  load();
}

function pageList(page, pages) {
  const out = [];
  if (pages <= 7) {
    for (let i = 1; i <= pages; i += 1) out.push(i);
    return out;
  }
  out.push(1);
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) out.push('…');
  for (let i = start; i <= end; i += 1) out.push(i);
  if (end < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

/* ----------------------------------------------------------------- accounts */

function initAccounts(root, dialog) {
  const config = readConfig(root);
  const q = (role) => root.querySelector(`[data-role="${role}"]`);

  const els = {
    search: q('search'),
    clear: q('search-clear'),
    filters: q('filters'),
    status: q('status'),
    wrap: q('table-wrap'),
    rows: q('rows'),
    skeleton: q('skeleton-row'),
    empty: q('empty'),
    emptyTitle: q('empty-title'),
    emptyText: q('empty-text'),
    emptyAction: q('empty-action'),
    error: q('error'),
    errorTitle: q('error-title'),
    errorMessage: q('error-message'),
    retry: q('retry'),
  };

  const state = {
    q: '',
    filter: 'all',
    sort: 'number',
    dir: 'asc',
    all: [],
    loading: true,
    error: null,
  };

  const DEFAULT_DIR = { number: 'asc', type: 'asc', balance: 'desc', status: 'asc' };

  async function load() {
    state.loading = true;
    state.error = null;
    render();

    try {
      const payload = await requestJSON(config.endpoints.accounts);
      state.all = Array.isArray(payload) ? payload : payload && Array.isArray(payload.rows) ? payload.rows : [];
      state.loading = false;
    } catch (error) {
      state.loading = false;
      state.error = error;
      state.all = [];
    }
    render();
  }

  function visibleRows() {
    const term = state.q.trim().toLowerCase();
    const rows = state.all.filter((row) => {
      const status = statusMeta(row.status).key;
      if (state.filter === 'active' && status !== 'active') return false;
      if (state.filter === 'frozen' && status !== 'frozen') return false;
      if (state.filter === 'closed' && status !== 'closed') return false;
      if (!term) return true;
      return [row.number, row.type, row.label, row.status, row.currency, row.id]
        .filter((value) => value !== null && value !== undefined)
        .some((value) => String(value).toLowerCase().includes(term));
    });

    const factor = state.dir === 'asc' ? 1 : -1;
    return rows.sort((a, b) => {
      if (state.sort === 'balance') return ((num(a.balance) ?? 0) - (num(b.balance) ?? 0)) * factor;
      return String(a[state.sort] ?? '').localeCompare(String(b[state.sort] ?? ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      }) * factor;
    });
  }

  function render() {
    const rows = state.loading || state.error ? [] : visibleRows();
    const showError = Boolean(state.error) && !state.loading;
    const showEmpty = !state.loading && !showError && rows.length === 0;
    const showTable = !showEmpty && !showError;

    els.wrap.hidden = !showTable;
    els.empty.hidden = !showEmpty;
    els.error.hidden = !showError;
    els.wrap.setAttribute('aria-busy', state.loading ? 'true' : 'false');

    if (state.loading) {
      els.rows.innerHTML = '';
      for (let i = 0; i < 8; i += 1) els.rows.appendChild(els.skeleton.content.cloneNode(true));
    } else {
      els.rows.innerHTML = rows.map(accountRow).join('');
    }

    if (showEmpty) {
      const searching = Boolean(state.q.trim()) || state.filter !== 'all';
      els.emptyTitle.textContent = searching ? 'No accounts match these filters' : 'No accounts yet';
      els.emptyText.textContent = searching
        ? 'Try a different account number or type, or reset the filters.'
        : 'Accounts will appear here once they are opened.';
      els.emptyAction.hidden = !searching;
    }

    if (showError) {
      const copy = errorCopy(state.error, 'accounts');
      els.errorTitle.textContent = copy.title;
      els.errorMessage.textContent = copy.text;
      els.retry.hidden = !copy.retry;
    }

    if (state.loading) {
      els.status.textContent = 'Loading accounts…';
    } else if (state.error) {
      els.status.textContent = 'Account list unavailable.';
    } else {
      const total = state.all.length;
      els.status.textContent = rows.length === total
        ? `${count(total)} ${total === 1 ? 'account' : 'accounts'}`
        : `${count(rows.length)} of ${count(total)} ${plural(total, 'account')}`;
    }

    renderFilterCounts();
    renderSortHeaders();
  }

  function renderFilterCounts() {
    if (!els.filters) return;
    const totals = { all: state.all.length, active: 0, frozen: 0, closed: 0 };
    state.all.forEach((row) => {
      const key = statusMeta(row.status).key;
      if (key in totals) totals[key] += 1;
    });
    els.filters.querySelectorAll('[data-filter]').forEach((button) => {
      const key = button.dataset.filter;
      const badge = button.querySelector('[data-role="filter-count"]');
      if (badge) badge.textContent = count(totals[key] ?? 0);
      button.setAttribute('aria-pressed', key === state.filter ? 'true' : 'false');
    });
  }

  function renderSortHeaders() {
    root.querySelectorAll('th[aria-sort]').forEach((th) => {
      const button = th.querySelector('[data-sort]');
      th.setAttribute('aria-sort', button && button.dataset.sort === state.sort
        ? (state.dir === 'asc' ? 'ascending' : 'descending')
        : 'none');
    });
  }

  function accountRow(row) {
    const frozen = isFrozen(row.status);
    const closed = statusMeta(row.status).key === 'closed';
    const label = frozen ? 'Unfreeze' : 'Freeze';
    return `
      <tr class="admin-row" data-id="${esc(row.id)}">
        <td>
          <span class="admin-stack">
            <span class="admin-mono admin-strong">${esc(row.number || '—')}</span>
            <span class="admin-sub">${esc(row.label || titleCase(row.type) || 'Account')}${row.owner ? ` · ${esc(row.owner)}` : ''}</span>
          </span>
        </td>
        <td>${esc(titleCase(row.type) || '—')}</td>
        <td class="admin-num admin-strong">${money(row.balance, row.currency || config.currency)}</td>
        <td>${statusPill(row.status)}</td>
        <td class="admin-cell-action">
          <button type="button" class="admin-btn admin-btn-ghost ${frozen ? '' : 'is-warn'}"
                  data-status-toggle="${esc(row.id)}" ${closed ? 'disabled' : ''}
                  aria-label="${label} account ${esc(row.number || row.id)}">
            ${label}
          </button>
        </td>
      </tr>`;
  }

  /* ---- events ---- */

  const onSearch = debounce(() => {
    state.q = els.search.value;
    els.clear.hidden = !state.q;
    render();
  }, config.searchDelay);

  els.search.addEventListener('input', onSearch);

  els.search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && els.search.value) {
      event.stopPropagation();
      els.search.value = '';
      els.clear.hidden = true;
      state.q = '';
      render();
    }
  });

  els.clear.addEventListener('click', () => {
    els.search.value = '';
    els.clear.hidden = true;
    state.q = '';
    els.search.focus();
    render();
  });

  if (els.filters) {
    els.filters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-filter]');
      if (!button) return;
      state.filter = button.dataset.filter;
      render();
    });
  }

  root.querySelectorAll('th [data-sort]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.sort;
      if (state.sort === key) {
        state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sort = key;
        state.dir = DEFAULT_DIR[key] || 'asc';
      }
      render();
    });
  });

  els.rows.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-status-toggle]');
    if (!button || button.disabled) return;
    const account = state.all.find((item) => String(item.id) === button.dataset.statusToggle);
    if (!account) return;

    const frozen = isFrozen(account.status);
    const number = account.number || account.id;

    await dialog.ask({
      title: frozen ? `Unfreeze account ${number}?` : `Freeze account ${number}?`,
      text: frozen
        ? 'The customer will be able to move money on this account again as soon as it is unfrozen.'
        : 'All debits and credits stop immediately. The balance and account number stay the same, and the customer can be unfrozen at any time.',
      confirmLabel: frozen ? 'Unfreeze account' : 'Freeze account',
      tone: frozen ? 'primary' : 'danger',
      onConfirm: async () => {
        const result = await requestJSON(fill(config.endpoints.freeze, account.id), { method: 'POST' });
        const next = result && result.status ? result.status : (frozen ? 'active' : 'frozen');
        account.status = next;
        render();
        toast(`Account ${number} ${isFrozen(next) ? 'frozen' : 'unfrozen'}.`, 'success');
        const again = root.querySelector(`[data-status-toggle="${CSS.escape(String(account.id))}"]`);
        if (again) again.focus({ preventScroll: true });
      },
    });
  });

  els.retry.addEventListener('click', () => load());

  els.emptyAction.addEventListener('click', () => {
    els.search.value = '';
    els.clear.hidden = true;
    state.q = '';
    state.filter = 'all';
    render();
  });

  load();
}

/* --------------------------------------------------------------------- boot */

function boot() {
  const nodes = document.querySelectorAll('[data-admin-view]');
  if (!nodes.length) return;
  const dialog = createDialog();
  nodes.forEach((node) => {
    if (node.dataset.adminReady === 'true') return;
    node.dataset.adminReady = 'true';
    const view = node.dataset.adminView;
    if (view === 'customers') initCustomers(node);
    else if (view === 'accounts') initAccounts(node, dialog);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

export { boot };
