import { api } from '../api.js';
import { confirmModal, toast } from '../ui.js';

export function init() {
  document.querySelectorAll('.card-toggle').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.dataset.card;
      const frozen = button.dataset.status !== 'active';
      const ok = await confirmModal({
        title: frozen ? 'Unfreeze this card?' : 'Freeze this card?',
        body: frozen
          ? '<p>Payments and cash withdrawals will work again immediately.</p>'
          : '<p>Payments and cash withdrawals will be declined until you unfreeze it. You can unfreeze it here at any time.</p>',
        confirmLabel: frozen ? 'Unfreeze card' : 'Freeze card',
        danger: !frozen,
      });
      if (!ok) return;
      button.disabled = true;
      try {
        const data = await api.post(`/cards/${id}/toggle`, {});
        const card = button.closest('.card');
        const badge = card.querySelector('.badge');
        const panel = card.querySelector('.bank-card');
        if (data.status === 'active') {
          badge.className = 'badge badge-ok';
          badge.innerHTML = '<span class="dot"></span> Active';
          button.className = 'btn btn-sm btn-outline card-toggle';
          button.textContent = 'Freeze card';
          panel.classList.remove('is-frozen');
        } else {
          badge.className = 'badge badge-danger';
          badge.innerHTML = '<span class="dot"></span> Frozen';
          button.className = 'btn btn-sm btn-primary card-toggle';
          button.textContent = 'Unfreeze card';
          panel.classList.add('is-frozen');
        }
        button.dataset.status = data.status;
        toast(data.status === 'active' ? 'Card unfrozen' : 'Card frozen',
          data.status === 'active' ? 'The card works again.' : 'Payments will be declined until you unfreeze it.');
      } catch (err) {
        toast('That did not work', err.message, 'error');
      } finally {
        button.disabled = false;
      }
    });
  });
}
