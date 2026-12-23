import { api } from '../api.js';
import { txRow, pagination, skeletonRows, emptyRow, errorRow, money, esc, toast } from '../ui.js';

export async function init() {
  const root = document.getElementById('statement');
  if (!root) return;

  const accountId = Number(root.dataset.account);
  const form = document.getElementById('statement-filters');
  const rowsEl = document.getElementById('statement-rows');
  const pag = document.getElementById('statement-pagination');
  const stateEl = document.getElementById('statement-state');
  const summary = document.getElementById('statement-summary');
  const per = 10;
  let page = 1;
  let busy = false;

  const accountSelect = document.getElementById('account-select');
  if (accountSelect) {
    accountSelect.addEventListener('change', () => {
      window.location.href = `/statements?account=${encodeURIComponent(accountSelect.value)}`;
    });
  }

  const printBtn = document.getElementById('statement-print');
  if (printBtn) printBtn.addEventListener('click', () => window.print());

  async function load() {
    if (busy) return;
    busy = true;
    rowsEl.innerHTML = skeletonRows(6, 6);
    stateEl.innerHTML = '';
    try {
      const params = {
        from: form.from.value, to: form.to.value, min: form.min.value,
        max: form.max.value, q: form.q.value, page, per,
      };
      const data = await api.get(`/api/accounts/${accountId}/transactions`, params);
      rowsEl.innerHTML = data.rows.length
        ? data.rows.map((t) => txRow(t, false)).join('')
        : emptyRow(6, 'No transactions in this range', 'Widen the dates or clear the amount filters.');
      pagination(pag, { page: data.page, pages: data.pages, onChange: (p) => { page = p; load(); } });
      summary.innerHTML = `
        <span>Period <b>${esc(form.from.value || 'any')}</b> to <b>${esc(form.to.value || 'any')}</b></span>
        <span>Transactions <b>${data.total}</b></span>
        <span>Money in <b class="pos">${money(data.sum_in)}</b></span>
        <span>Money out <b class="neg">${money(data.sum_out)}</b></span>`;
    } catch (err) {
      rowsEl.innerHTML = errorRow(6, err.message);
      pag.innerHTML = '';
      toast('Could not load the statement', err.message, 'error');
    } finally {
      busy = false;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    page = 1;
    load();
  });

  load();
}
