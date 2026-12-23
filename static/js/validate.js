/* Small form validation helpers: inline errors, focus on the first bad field. */
export function setError(input, message) {
  if (!input) return;
  input.classList.add('invalid');
  input.setAttribute('aria-invalid', 'true');
  const slot = document.querySelector(`[data-error-for="${input.id}"]`);
  if (slot) slot.textContent = message;
}

export function clearError(input) {
  if (!input) return;
  input.classList.remove('invalid');
  input.removeAttribute('aria-invalid');
  const slot = document.querySelector(`[data-error-for="${input.id}"]`);
  if (slot) slot.textContent = '';
}

export function clearAll(form) {
  form.querySelectorAll('.invalid').forEach((el) => clearError(el));
}

export function isEmail(value) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(value || '').trim());
}

export function isAmount(value) {
  return /^\d{1,9}(\.\d{1,2})?$/.test(String(value || '').trim());
}

export function isAccountNumber(value) {
  return /^\d{6,20}$/.test(String(value || '').trim());
}

export function validate(fields) {
  let firstBad = null;
  fields.forEach((field) => {
    const input = document.getElementById(field.id);
    if (!input) return;
    const value = input.type === 'checkbox' ? input.checked : input.value;
    const message = field.test(value) ? '' : (field.message || 'Check this field.');
    if (message) {
      setError(input, message);
      if (!firstBad) firstBad = input;
    } else {
      clearError(input);
    }
  });
  if (firstBad) firstBad.focus();
  return !firstBad;
}

export function busy(button, on, label) {
  if (!button) return;
  if (on) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span> ${label || 'Working…'}`;
  } else {
    button.disabled = false;
    if (button.dataset.label) button.innerHTML = button.dataset.label;
  }
}
