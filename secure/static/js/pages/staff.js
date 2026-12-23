import { api } from '../api.js';
import {
  esc, money, toast, openDrawer, closeDrawer, confirmModal, debounce,
  pagination, skeletonRows, emptyRow, errorRow, shortDate, initials,
} from '../ui.js';

const PER = 8;
const TX_PER = 10;

export function init() {
  const customersBody = document.getElementById('customers-rows');
  if (!customersBody) return;

  const state = {
    q: '', city: '', sort: 'name', dir: 'asc', page: 1,
    txQ: '', txSort: 'ts', txDir: 'desc', txPage: 1,
  };

  const search = document.getElementById('customer-search');
  const cityFilter = document.getElementById('city-filter');
  const customersPagination = document.getElementById('customers-pagination');
  const customersState = document.getElementById('customers-state');
  const txBody = document.getElementById('transactions-rows');
  const txSearch = document.getElementById('tx-search');
  const txPagination = document.getElementById('transactions-pagination');
  const txState = document.getElementById('transactions-state');

  /* ------------------------------------------------------------- tabs */
  const tabs = document.querySelectorAll('#staff-tabs .tab');
  const panels = {
    customers: document.getElementById('panel-customers'),
    transactions: document.getElementById('panel-transactions'),
    audit: document.getElementById('panel-audit'),
  };
  const tools = {
    customers: document.getElementById('customer-tools'),
    transactions: document.getElementById('tx-tools'),
  };
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const name = tab.dataset.tab;
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      Object.entries(panels).forEach(([key, panel]) => { if (panel) panel.hidden = key !== name; });
      Object.entries(tools).forEach(([key, el]) => { if (el) el.hidden = key !== name; });
      if (name === 'transactions' && !txBody.dataset.loaded) loadTransactions();
    });
  });

  /* -------------------------------------------------------- customers */
  const sortButtons = document.querySelectorAll('#customers-table th.sortable');
  const markSort = () => {
    sortButtons.forEach((th) => {
      if (th.dataset.sort === state.sort) th.setAttribute('aria-sort', state.dir === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
  };
  sortButtons.forEach((th) => {
    th.addEventListener('click', () => {
      if (state.sort === th.dataset.sort) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      else { state.sort = th.dataset.sort; state.dir = th.dataset.sort === 'name' || th.dataset.sort === 'city' ? 'asc' : 'desc'; }
      state.page = 1;
      markSort();
      loadCustomers();
    });
  });

  async function loadCustomers() {
    customersBody.innerHTML = skeletonRows(6, PER);
    customersState.innerHTML = '';
    try {
      const data = await api.get('/api/customers', {
        q: state.q, city: state.city, sort: state.sort, dir: state.dir, page: state.page, per: PER,
      });
      customersBody.innerHTML = data.rows.length ? data.rows.map((row) => `
        <tr class="link-row" data-customer="${row.id}">
          <td><div class="who"><div class="avatar">${esc(initials(row.name))}</div>
            <div><div class="strong">${esc(row.name)}</div><div class="tiny muted">${esc(row.email)}</div></div></div></td>
          <td class="tiny">${esc(row.city)}</td>
          <td class="num">${row.accounts}</td>
          <td class="num strong">${money(row.balance)}</td>
          <td>${row.status === 'active'
            ? '<span class="badge badge-ok"><span class="dot"></span> Active</span>'
            : '<span class="badge badge-danger"><span class="dot"></span> Frozen</span>'}</td>
          <td class="right"><button class="btn btn-sm btn-ghost" type="button" data-open="${row.id}">Open</button></td>
        </tr>`).join('')
        : emptyRow(6, 'No customers matched', 'Clear the search or pick a different city.');
      pagination(customersPagination, {
        page: data.page, pages: data.pages, onChange: (p) => { state.page = p; loadCustomers(); },
      });
      customersState.innerHTML = `<div class="card-foot tiny muted">${data.total} customers · page ${data.page} of ${data.pages}</div>`;
      customersBody.querySelectorAll('tr[data-customer]').forEach((tr) => {
        tr.addEventListener('click', () => showCustomer(tr.dataset.customer));
      });
    } catch (err) {
      customersBody.innerHTML = errorRow(6, err.status === 403 ? 'This area is for branch staff only.' : err.message);
      pagination(customersPagination, { page: 1, pages: 1, onChange: () => {} });
      if (err.status !== 403) toast('Could not load customers', err.message, 'error');
    }
  }

  /* ----------------------------------------------------------- drawer */
  async function showCustomer(id) {
    openDrawer('Customer', '<div class="stack"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div></div>');
    try {
      const data = await api.get(`/api/staff/customer/${id}`);
      const c = data.customer;
      const accounts = data.accounts.map((a) => `
        <div class="row-between mini-tx-row">
          <div><div class="strong">${esc(a.label)}</div><div class="tiny mono muted">${esc(a.number)}</div></div>
          <div class="right"><div class="strong">${money(a.balance)}</div>
            <span class="badge ${a.status === 'active' ? 'badge-ok' : 'badge-danger'}">${esc(a.status)}</span></div>
        </div>`).join('');
      const cards = data.cards.length ? data.cards.map((card) => `
        <div class="row-between mini-tx-row">
          <div><div class="strong">${esc(card.brand)} ${esc(card.kind)}</div><div class="tiny mono muted">•••• ${esc(card.last4)}</div></div>
          <span class="badge ${card.status === 'active' ? 'badge-ok' : 'badge-danger'}">${esc(card.status)}</span>
        </div>`).join('') : '<div class="muted small">No cards.</div>';
      const txs = data.transactions.length ? data.transactions.map((t) => `
        <div class="row-tx">
          <div><div class="strong">${esc(t.counterparty)}</div><div class="tiny muted">${esc(shortDate(t.ts))} · ${esc(t.category || '')}</div></div>
          <div class="${t.direction === 'credit' ? 'pos' : 'neg'} nowrap">${t.direction === 'credit' ? '+' : '-'}${money(t.amount)}</div>
        </div>`).join('') : '<div class="muted small">No transactions.</div>';

      openDrawer(esc(c.name), `
        <div class="row">
          <div class="avatar lg">${esc(initials(c.name))}</div>
          <div><div class="strong">${esc(c.email)}</div>
            <div class="tiny muted">${esc(c.city)} · customer since ${esc(String(c.created_at).slice(0, 10))}</div></div>
        </div>
        <div class="grid grid-2 mt-2">
          <div class="stat"><div class="stat-label">Total balance</div><div class="stat-value">${money(data.total)}</div></div>
          <div class="stat"><div class="stat-label">Accounts</div><div class="stat-value">${data.accounts.length}</div></div>
        </div>
        <div class="drawer-section"><h3>Contact</h3>
          <dl class="kv">
            <dt>Phone</dt><dd>${esc(c.phone || '-')}</dd>
            <dt>National ID</dt><dd class="mono">${esc(c.national_id || '-')}</dd>
            <dt>Address</dt><dd>${esc(c.address || '-')}</dd>
            <dt>Employer</dt><dd>${esc(c.employer || '-')}</dd>
            <dt>Branch</dt><dd>${esc(c.branch || '-')}</dd>
          </dl>
        </div>
        <div class="drawer-section"><h3>Accounts</h3>${accounts}</div>
        <div class="drawer-section"><h3>Cards</h3>${cards}</div>
        <div class="drawer-section"><h3>Recent transactions</h3><div class="mini-tx">${txs}</div></div>
        <div class="drawer-section">
          <a class="btn btn-outline btn-sm" href="/staff/customer/${c.id}">Open full page</a>
        </div>`);
    } catch (err) {
      closeDrawer();
      toast('Could not open this customer', err.status === 403 ? 'This area is for branch staff only.' : err.message, 'error');
    }
  }

  /* ------------------------------------------------------ transactions */
  const txSorts = document.querySelectorAll('#transactions-table th.sortable');
  const markTxSort = () => {
    txSorts.forEach((th) => {
      if (th.dataset.sort === state.txSort) th.setAttribute('aria-sort', state.txDir === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
  };
  txSorts.forEach((th) => {
    th.addEventListener('click', () => {
      if (state.txSort === th.dataset.sort) state.txDir = state.txDir === 'asc' ? 'desc' : 'asc';
      else { state.txSort = th.dataset.sort; state.txDir = th.dataset.sort === 'ts' ? 'desc' : 'desc'; }
      state.txPage = 1;
      markTxSort();
      loadTransactions();
    });
  });

  async function loadTransactions() {
    txBody.dataset.loaded = '1';
    txBody.innerHTML = skeletonRows(6, TX_PER);
    txState.innerHTML = '';
    try {
      const data = await api.get('/api/staff/transactions', {
        q: state.txQ, sort: state.txSort, dir: state.txDir, page: state.txPage, per: TX_PER,
      });
      txBody.innerHTML = data.rows.length ? data.rows.map((t) => `
        <tr>
          <td class="nowrap"><div>${esc(shortDate(t.ts))}</div><div class="tiny muted">${esc(String(t.ts).slice(11, 16))}</div></td>
          <td class="tiny mono muted">${esc(t.account_number)}</td>
          <td><div class="strong">${esc(t.counterparty)}</div><div class="tiny muted">${esc(t.customer)}</div></td>
          <td><span class="badge">${esc(t.category || 'Other')}</span></td>
          <td class="num ${t.direction === 'credit' ? 'pos' : 'neg'} nowrap">${t.direction === 'credit' ? '+' : '-'}${money(t.amount)}</td>
          <td class="num muted nowrap">${money(t.balance_after)}</td>
        </tr>`).join('')
        : emptyRow(6, 'No transactions matched', 'Try another description or account number.');
      pagination(txPagination, {
        page: data.page, pages: data.pages, onChange: (p) => { state.txPage = p; loadTransactions(); },
      });
      txState.innerHTML = `<div class="card-foot tiny muted">${data.total} transactions · page ${data.page} of ${data.pages}</div>`;
    } catch (err) {
      txBody.innerHTML = errorRow(6, err.status === 403 ? 'This area is for branch staff only.' : err.message);
      if (err.status !== 403) toast('Could not load transactions', err.message, 'error');
    }
  }

  /* ------------------------------------------------------------ wiring */
  if (search) {
    search.addEventListener('input', debounce(() => {
      state.q = search.value;
      state.page = 1;
      loadCustomers();
    }, 280));
  }
  if (cityFilter) {
    cityFilter.addEventListener('change', () => {
      state.city = cityFilter.value;
      state.page = 1;
      loadCustomers();
    });
  }
  if (txSearch) {
    txSearch.addEventListener('input', debounce(() => {
      state.txQ = txSearch.value;
      state.txPage = 1;
      loadTransactions();
    }, 280));
  }

  markSort();
  markTxSort();
  loadCustomers();
}
