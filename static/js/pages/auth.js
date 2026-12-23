import { isEmail, validate, busy } from '../validate.js';
import { toast } from '../ui.js';

export function init() {
  const login = document.getElementById('login-form');
  if (login) {
    login.addEventListener('submit', (event) => {
      const ok = validate([
        { id: 'email', test: isEmail, message: 'Enter a valid email address.' },
        { id: 'password', test: (v) => String(v).length > 0, message: 'Enter your password.' },
      ]);
      if (!ok) { event.preventDefault(); return; }
      busy(document.getElementById('login-submit'), true, 'Signing in…');
    });
  }

  const register = document.getElementById('register-form');
  if (register) {
    register.addEventListener('submit', (event) => {
      const ok = validate([
        { id: 'full_name', test: (v) => String(v).trim().length >= 3, message: 'Enter your full name.' },
        { id: 'email', test: isEmail, message: 'Enter a valid email address.' },
        { id: 'national_id', test: (v) => !String(v).trim() || /^\d{14}$/.test(String(v).trim()), message: 'National ID must be 14 digits.' },
        { id: 'phone', test: (v) => !String(v).trim() || /^[+0-9 ()-]{8,20}$/.test(String(v).trim()), message: 'Enter a valid mobile number.' },
        { id: 'password', test: (v) => String(v).length >= 8, message: 'Use at least 8 characters.' },
        { id: 'password2', test: (v) => v === document.getElementById('password').value, message: 'The two passwords do not match.' },
        { id: 'terms', test: (v) => v === true, message: 'Accept the terms to continue.' },
      ]);
      if (!ok) { event.preventDefault(); return; }
      busy(register.querySelector('button[type="submit"]'), true, 'Opening your account…');
    });
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get('next')) {
    const hidden = document.querySelector('input[name="next"]');
    if (hidden) hidden.value = params.get('next');
  }
  if (params.get('registered')) toast('Account created', 'You can sign in with your new details.', 'ok');
}
