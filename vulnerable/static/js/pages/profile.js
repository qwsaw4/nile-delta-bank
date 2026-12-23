import { api } from '../api.js';
import { toast } from '../ui.js';
import { validate } from '../validate.js';

export function init() {
  const save = (key, value) => api.post('/api/preferences', { [key]: value });

  const map = { 'pref-email': 'email_alerts', 'pref-sms': 'sms_alerts', 'pref-marketing': 'marketing' };
  Object.entries(map).forEach(([id, key]) => {
    const input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('change', async () => {
      try {
        await save(key, input.checked);
        toast('Preferences saved', input.checked ? 'That alert is on.' : 'That alert is off.', 'ok', 2200);
      } catch (err) {
        input.checked = !input.checked;
        toast('Could not save', err.message, 'error');
      }
    });
  });

  const passwordForm = document.getElementById('password-form');
  if (passwordForm) {
    passwordForm.addEventListener('submit', (event) => {
      const ok = validate([
        { id: 'current_password', test: (v) => String(v).length > 0, message: 'Enter your current password.' },
        { id: 'new_password', test: (v) => String(v).length >= 8, message: 'Use at least 8 characters.' },
        { id: 'new_password2', test: (v) => v === document.getElementById('new_password').value, message: 'The two passwords do not match.' },
      ]);
      if (!ok) event.preventDefault();
    });
  }
}
