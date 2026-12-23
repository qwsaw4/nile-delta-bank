/* Staff customer search page: rows open the drawer without leaving the page. */
import { api } from '../api.js';
import { toast, openDrawer, closeDrawer, esc, money, initials, shortDate } from '../ui.js';

export function init() {
  document.querySelectorAll('tbody tr').forEach((row) => {
    const link = row.querySelector('a[href^="/staff/customer/"]');
    if (!link) return;
    const id = link.getAttribute('href').split('/').pop();
    row.classList.add('link-row');
    row.addEventListener('click', async (event) => {
      if (event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      openDrawer('Customer', '<div class="skeleton skeleton-line"></div>');
      try {
        const data = await api.get(`/api/staff/customer/${id}`);
        const c = data.customer;
        const accounts = data.accounts.map((a) => `
          <div class="row-between mini-tx-row">
            <div><div class="strong">${esc(a.label)}</div><div class="tiny mono muted">${esc(a.number)}</div></div>
            <div class="right"><div class="strong">${money(a.balance)}</div>
            <span class="badge ${a.status === 'active' ? 'badge-ok' : 'badge-danger'}">${esc(a.status)}</span></div>
          </div>`).join('');
        const txs = data.transactions.map((t) => `
          <div class="row-tx">
            <div><div class="strong">${esc(t.counterparty)}</div><div class="tiny muted">${esc(shortDate(t.ts))}</div></div>
            <div class="${t.direction === 'credit' ? 'pos' : 'neg'}">${t.direction === 'credit' ? '+' : '-'}${money(t.amount)}</div>
          </div>`).join('');
        openDrawer(esc(c.name), `
          <div class="row"><div class="avatar lg">${esc(initials(c.name))}</div>
            <div><div class="strong">${esc(c.email)}</div><div class="tiny muted">${esc(c.city)}</div></div></div>
          <div class="drawer-section"><h3>Accounts</h3>${accounts}</div>
          <div class="drawer-section"><h3>Recent transactions</h3><div class="mini-tx">${txs}</div></div>
          <div class="drawer-section"><a class="btn btn-outline btn-sm" href="/staff/customer/${c.id}">Open full page</a></div>`);
      } catch (err) {
        closeDrawer();
        toast('Could not open this customer', err.status === 403 ? 'This area is for branch staff only.' : err.message, 'error');
      }
    });
  });
}
