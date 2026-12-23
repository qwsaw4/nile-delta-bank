/* Boot: pick the controller for the page and start it. */
import { toast, setProgressBars } from './ui.js';

const page = document.body.dataset.page || '';
const controllers = {
  login: () => import('./pages/auth.js'),
  register: () => import('./pages/auth.js'),
  dashboard: () => import('./pages/dashboard.js'),
  statements: () => import('./pages/statements.js'),
  transfer: () => import('./pages/transfer.js'),
  cards: () => import('./pages/cards.js'),
  beneficiaries: () => import('./pages/beneficiaries.js'),
  notifications: () => import('./pages/notifications.js'),
  profile: () => import('./pages/profile.js'),
  staff: () => import('./pages/staff.js'),
  staff_search: () => import('./pages/staff_search.js'),
  customer: () => import('./pages/staff_search.js'),
};

setProgressBars();

const load = controllers[page];
if (load) {
  load()
    .then((mod) => { if (mod && typeof mod.init === 'function') return mod.init(); return null; })
    .catch((err) => {
      console.error('[nile-delta] page failed to start', err);
      toast('This page did not finish loading', err.message || String(err), 'error', 8000);
    });
}
