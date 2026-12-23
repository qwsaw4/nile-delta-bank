import { validate, isAmount, isAccountNumber, clearError } from '../validate.js';
import { money, esc, toast } from '../ui.js';

export function init() {
  const form = document.getElementById('transfer-form');
  if (!form) return;

  const details = document.getElementById('step-details');
  const review = document.getElementById('step-review');
  const reviewList = document.getElementById('review-list');
  const warning = document.getElementById('review-warning');
  const from = document.getElementById('from_account');
  const to = document.getElementById('to_account');
  const amount = document.getElementById('amount');
  const note = document.getElementById('note');
  const available = document.getElementById('available');

  function accountBalance() {
    const option = from.options[from.selectedIndex];
    return Number(option.dataset.balance) || 0;
  }

  function showAvailable() {
    available.textContent = `EGP ${money(accountBalance())}`;
  }

  function step(n) {
    details.hidden = n !== 1;
    review.hidden = n !== 2;
    document.querySelectorAll('#stepper .step').forEach((el) => {
      const index = Number(el.dataset.step);
      el.classList.toggle('active', index === n);
      el.classList.toggle('done', index < n);
    });
  }

  document.querySelectorAll('.beneficiary-pick').forEach((button) => {
    button.addEventListener('click', () => {
      to.value = button.dataset.number;
      clearError(to);
      to.focus();
      toast('Beneficiary selected', `${button.dataset.number} filled in.`, 'ok', 2200);
    });
  });

  from.addEventListener('change', showAvailable);
  showAvailable();
  step(1);

  document.getElementById('to-review').addEventListener('click', () => {
    const ok = validate([
      { id: 'to_account', test: isAccountNumber, message: 'Enter the recipient account number (6 to 20 digits).' },
      { id: 'amount', test: isAmount, message: 'Enter an amount like 250 or 250.00.' },
    ]);
    if (!ok) return;
    const value = Number(amount.value);
    if (value <= 0) {
      validate([{ id: 'amount', test: () => false, message: 'The amount must be more than zero.' }]);
      return;
    }

    reviewList.innerHTML = `
      <div class="review-row"><span class="k">From</span><span>${esc(from.options[from.selectedIndex].textContent)}</span></div>
      <div class="review-row"><span class="k">To account</span><span class="mono">${esc(to.value)}</span></div>
      <div class="review-row"><span class="k">Note</span><span>${note.value ? esc(note.value) : '<span class="muted">No note</span>'}</span></div>
      <div class="review-row"><span class="k">Available</span><span>EGP ${money(accountBalance())}</span></div>
      <div class="review-row total"><span class="k">Amount</span><span>EGP ${money(value)}</span></div>`;

    if (value > accountBalance()) {
      warning.hidden = false;
      warning.className = 'alert error mt-2';
      warning.textContent = 'This is more than the balance shown for that account. The transfer may be refused.';
    } else {
      warning.hidden = true;
    }
    step(2);
    review.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  document.getElementById('back-to-details').addEventListener('click', () => step(1));

  form.addEventListener('submit', (event) => {
    const ok = validate([
      { id: 'to_account', test: isAccountNumber, message: 'Enter the recipient account number.' },
      { id: 'amount', test: isAmount, message: 'Enter a valid amount.' },
    ]);
    if (!ok) { event.preventDefault(); step(1); return; }
    const button = document.getElementById('confirm-transfer');
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> Sending…';
  });
}
