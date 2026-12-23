import { api } from '../api.js';
import { renderBalanceLine, renderCategoryDoughnut, renderIncomeSpending, fullMoney } from '../charts.js';
import { esc, toast, setProgressBars } from '../ui.js';

export async function init() {
  const balanceCanvas = document.getElementById('chart-balance');
  if (!balanceCanvas) return;

  try {
    const data = await api.get('/api/summary');

    renderBalanceLine(balanceCanvas, data.balance_series, document.getElementById('tip-balance'));
    renderCategoryDoughnut(document.getElementById('chart-category'), data.by_category,
      document.getElementById('spend-list'), document.getElementById('tip-category'));
    renderIncomeSpending(document.getElementById('chart-flow'), data.income_spending,
      document.getElementById('tip-flow'));

    const tile = document.querySelector('[data-live="total"]');
    if (tile && typeof data.total_balance === 'number') tile.textContent = `EGP ${fullMoney(data.total_balance)}`;
    setProgressBars();
  } catch (err) {
    console.error(err);
    toast('Charts could not load', err.message || 'The summary endpoint did not answer.', 'error');
  }
}
