import { api } from '../api.js';
import { confirmModal, toast, esc, skeletonRows, emptyRow, errorRow } from '../ui.js';
import { validate } from '../validate.js';

export function init() {
  const rows = document.getElementById('beneficiary-rows');
  if (!rows) return;

  const form = document.getElementById('beneficiary-form');
  const state = document.getElementById('beneficiary-state');
  const count = document.getElementById('beneficiary-count');
  const search = document.getElementById('beneficiary-search');
  const addBtn = document.getElementById('add-beneficiary-btn');
  let items = [];

  const paint = () => {
    const term = (search.value || '').toLowerCase();
    const shown = items.filter((b) => !term || `${b.name} ${b.bank} ${b.account_number}`.toLowerCase().includes(term));
    count.textContent = `${items.length} saved · showing ${shown.length}`;
    rows.innerHTML = shown.length ? shown.map((b) => `
      <tr>
        <td><div class="who"><div class="avatar">${esc(b.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase())}</div>
          <div><div class="strong">${esc(b.name)}</div>${b.nickname ? `<div class="tiny muted">${esc(b.nickname)}</div>` : ''}</div></div></td>
        <td class="tiny">${esc(b.bank)}</td>
        <td class="tiny mono">${esc(b.account_number)}</td>
        <td class="tiny muted">${esc(String(b.created_at || '').slice(0, 10))}</td>
        <td class="right"><button class="btn btn-sm btn-ghost" type="button" data-delete="${b.id}" data-name="${esc(b.name)}">Remove</button></td>
      </tr>`).join('') : emptyRow(5, 'No beneficiaries yet', 'Add someone you pay often and their details appear here.');
    state.innerHTML = '';
    rows.querySelectorAll('[data-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const ok = await confirmModal({
          title: 'Remove beneficiary?',
          body: `<p>${esc(button.dataset.name)} will be removed from your saved list. You can add them again later.</p>`,
          confirmLabel: 'Remove',
          danger: true,
        });
        if (!ok) return;
        try {
          await api.post(`/api/beneficiaries/${button.dataset.delete}/delete`, {});
          items = items.filter((b) => String(b.id) !== button.dataset.delete);
          paint();
          toast('Beneficiary removed', 'They are no longer in your list.');
        } catch (err) {
          toast('Could not remove', err.message, 'error');
        }
      });
    });
  };

  async function load() {
    rows.innerHTML = skeletonRows(5, 4);
    try {
      items = await api.get('/api/beneficiaries');
      paint();
    } catch (err) {
      rows.innerHTML = errorRow(5, err.message);
      toast('Could not load beneficiaries', err.message, 'error');
    }
  }

  search.addEventListener('input', paint);

  if (addBtn) {
    addBtn.addEventListener('click', () => {
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('b-name').focus();
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const ok = validate([
      { id: 'b-name', test: (v) => String(v).trim().length >= 3, message: 'Enter their full name.' },
      { id: 'b-number', test: (v) => /^\d{6,20}$/.test(String(v).trim()), message: 'Enter a valid account number.' },
    ]);
    if (!ok) return;
    const button = document.getElementById('beneficiary-submit');
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> Saving…';
    try {
      const body = {
        name: form.name.value,
        bank: form.bank.value,
        account_number: form.account_number.value,
        nickname: form.nickname.value,
      };
      const data = await api.post('/api/beneficiaries', body);
      items.push(data.beneficiary);
      items.sort((a, b) => a.name.localeCompare(b.name));
      form.reset();
      paint();
      toast('Beneficiary saved', `${body.name} is ready to pay.`);
    } catch (err) {
      toast('Could not save', err.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Save beneficiary';
    }
  });

  load();
}
