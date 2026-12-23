import { api } from '../api.js';
import { toast, esc, relative, skeletonRows } from '../ui.js';

const ICONS = {
  credit: '&darr;', card: '▭', security: '⚿', statement: '≡', transfer: '⇄',
};

export function init() {
  const list = document.getElementById('notif-list');
  if (!list) return;

  const state = document.getElementById('notif-state');
  const sub = document.getElementById('notif-sub');
  const chips = document.querySelectorAll('#notif-filters .chip');
  let filter = 'all';
  let items = [];

  const paint = () => {
    const shown = filter === 'unread' ? items.filter((n) => !n.read) : items;
    const unread = items.filter((n) => !n.read).length;
    sub.textContent = unread ? `${unread} unread of ${items.length}` : `All ${items.length} read`;
    list.innerHTML = shown.length ? shown.map((n) => `
      <div class="notif ${n.read ? '' : 'unread'}" data-id="${n.id}">
        <div class="ico">${ICONS[n.kind] || '•'}</div>
        <div class="body">
          <div class="title">${esc(n.title)}</div>
          <div class="text">${esc(n.body)}</div>
        </div>
        <div class="when">${esc(relative(n.ts))}</div>
      </div>`).join('')
      : `<div class="empty"><div class="empty-title">Nothing here</div><div>${filter === 'unread' ? 'You have read every notification.' : 'No notifications yet.'}</div></div>`;
    state.innerHTML = '';

    list.querySelectorAll('.notif').forEach((el) => {
      el.addEventListener('click', async () => {
        if (!el.classList.contains('unread')) return;
        try {
          await api.post('/api/notifications/read', { id: Number(el.dataset.id) });
          const item = items.find((n) => String(n.id) === el.dataset.id);
          if (item) item.read = 1;
          paint();
        } catch (err) {
          toast('Could not mark as read', err.message, 'error');
        }
      });
    });
  };

  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      filter = chip.dataset.filter;
      chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      paint();
    });
  });

  document.getElementById('mark-all').addEventListener('click', async () => {
    try {
      await api.post('/api/notifications/read', { all: true });
      items = items.map((n) => ({ ...n, read: 1 }));
      paint();
      toast('All caught up', 'Every notification is marked as read.');
    } catch (err) {
      toast('Could not update', err.message, 'error');
    }
  });

  (async () => {
    list.innerHTML = skeletonRows(1, 5);
    try {
      const data = await api.get('/api/notifications');
      items = data.items || [];
      paint();
    } catch (err) {
      list.innerHTML = `<div class="empty"><div class="empty-title">Could not load notifications</div><div>${esc(err.message)}</div></div>`;
    }
  })();
}
