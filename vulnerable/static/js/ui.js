/* Formatting, escaping and the shared UI pieces: toasts, modals, drawers, tables. */
const BUILD = document.body.dataset.build || 'vulnerable';

export const isSecure = BUILD === 'secure';

export function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* The vulnerable build renders stored notes as markup; the secure build escapes them. */
export function raw(value) {
  if (value === null || value === undefined) return '';
  return isSecure ? esc(value) : String(value);
}

export function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  return n.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function shortDate(ts) {
  if (!ts) return '';
  const d = new Date(ts.length <= 10 ? ts + 'T00:00:00' : ts);
  if (Number.isNaN(d.getTime())) return ts.slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeOf(ts) {
  return ts && ts.length > 11 ? ts.slice(11, 16) : '';
}

export function relative(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return shortDate(ts);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)} d ago`;
  return shortDate(ts);
}

export function initials(name) {
  return String(name || '').trim().split(/\s+/).slice(0, 2).map((p) => p[0] || '').join('').toUpperCase();
}

export function debounce(fn, wait = 260) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* ------------------------------------------------------------------ toasts */
export function toast(title, body = '', type = 'ok', ms = 4200) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'ok' ? '' : type}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="grow">
      <div class="toast-title">${esc(title)}</div>
      ${body ? `<div class="toast-body">${esc(body)}</div>` : ''}
    </div>
    <button type="button" aria-label="Dismiss">&times;</button>`;
  const close = () => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 200);
  };
  el.querySelector('button').addEventListener('click', close);
  host.appendChild(el);
  if (ms) setTimeout(close, ms);
}

/* ------------------------------------------------------------------- modal */
export function confirmModal({ title, body = '', confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'backdrop';
    wrap.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head"><h2 id="modal-title">${esc(title)}</h2></div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">
          <button class="btn btn-ghost" type="button" data-act="cancel">${esc(cancelLabel)}</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-act="ok">${esc(confirmLabel)}</button>
        </div>
      </div>`;
    const done = (value) => { wrap.remove(); document.removeEventListener('keydown', onKey); resolve(value); };
    const onKey = (e) => {
      if (e.key === 'Escape') done(false);
      if (e.key === 'Enter') done(true);
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) done(false);
      const act = e.target.closest('[data-act]');
      if (act) done(act.dataset.act === 'ok');
    });
    document.addEventListener('keydown', onKey);
    root.appendChild(wrap);
    const ok = wrap.querySelector('[data-act="ok"]');
    if (ok) ok.focus();
  });
}

/* ------------------------------------------------------------------ drawer */
let openDrawerEl = null;

export function closeDrawer() {
  if (!openDrawerEl) return;
  openDrawerEl.backdrop.remove();
  openDrawerEl.panel.remove();
  document.removeEventListener('keydown', onDrawerKey);
  openDrawerEl = null;
}

function onDrawerKey(e) {
  if (e.key === 'Escape') closeDrawer();
}

export function openDrawer(title, bodyHtml) {
  closeDrawer();
  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const panel = document.createElement('aside');
  panel.className = 'drawer';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.innerHTML = `
    <div class="drawer-head">
      <div><h2>${title}</h2></div>
      <button class="icon-btn" type="button" data-close aria-label="Close">&times;</button>
    </div>
    <div class="drawer-body">${bodyHtml}</div>`;
  backdrop.addEventListener('click', closeDrawer);
  panel.querySelector('[data-close]').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', onDrawerKey);
  document.body.appendChild(backdrop);
  document.body.appendChild(panel);
  openDrawerEl = { backdrop, panel };
}

/* ------------------------------------------------------------------ tables */
export function skeletonRows(colspan, rows = 6) {
  return Array.from({ length: rows }, () => `
    <tr><td colspan="${colspan}"><div class="skeleton skeleton-line"></div></td></tr>`).join('');
}

export function emptyRow(colspan, title, text) {
  return `<tr><td colspan="${colspan}"><div class="empty">
    <div class="empty-title">${esc(title)}</div><div>${esc(text)}</div></div></td></tr>`;
}

export function errorRow(colspan, message) {
  return `<tr><td colspan="${colspan}"><div class="empty">
    <div class="empty-title">Could not load this list</div><div>${esc(message)}</div></div></td></tr>`;
}

export function pagination(host, { page, pages, onChange }) {
  if (!host) return;
  if (!pages || pages <= 1) { host.innerHTML = ''; return; }
  const buttons = [];
  const push = (label, target, opts = {}) => {
    buttons.push(`<button class="page-btn" type="button" data-page="${target}" ${opts.disabled ? 'disabled' : ''} ${opts.current ? 'aria-current="page"' : ''}>${label}</button>`);
  };
  push('&larr;', page - 1, { disabled: page <= 1 });
  const windowStart = Math.max(1, Math.min(page - 2, pages - 4));
  const windowEnd = Math.min(pages, windowStart + 4);
  if (windowStart > 1) push('1', 1);
  if (windowStart > 2) buttons.push('<span class="muted tiny">…</span>');
  for (let p = windowStart; p <= windowEnd; p += 1) push(String(p), p, { current: p === page });
  if (windowEnd < pages - 1) buttons.push('<span class="muted tiny">…</span>');
  if (windowEnd < pages) push(String(pages), pages);
  push('&rarr;', page + 1, { disabled: page >= pages });
  host.innerHTML = buttons.join('');
  host.querySelectorAll('button[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.page);
      if (target >= 1 && target <= pages && target !== page) onChange(target);
    });
  });
}

/* Transaction row markup, shared by every table that renders transactions. */
export function txRow(t, showAccount = false) {
  const sign = t.direction === 'credit' ? '+' : '-';
  const cls = t.direction === 'credit' ? 'pos' : 'neg';
  return `<tr>
    <td class="nowrap"><div>${esc(shortDate(t.ts))}</div><div class="tiny muted">${esc(timeOf(t.ts))}</div></td>
    <td><div class="strong">${esc(t.counterparty)}</div>${t.note ? `<div class="tiny muted">${raw(t.note)}</div>` : ''}</td>
    ${showAccount ? `<td class="mono tiny muted nowrap">${esc(t.account_number || '')}</td>` : ''}
    <td><span class="badge">${esc(t.category || 'Other')}</span></td>
    <td class="tiny muted nowrap">${esc(t.channel || '')}</td>
    <td class="num ${cls} nowrap">${sign}${money(t.amount)}</td>
    <td class="num muted nowrap">${money(t.balance_after)}</td>
  </tr>`;
}

export function setProgressBars(root = document) {
  root.querySelectorAll('.progress > span[data-width]').forEach((el) => {
    const pct = Math.max(0, Math.min(100, Number(el.dataset.width) || 0));
    el.style.width = `${pct}%`;
  });
}
