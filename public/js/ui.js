/**
 * Shared Editorial UI Helpers (XSS-safe escaping, modals, toasts, badges).
 */
export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function toast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

export function openModal(title, bodyHtml, { large = false, onMount = null } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="active-modal-backdrop">
      <div class="modal ${large ? 'modal-lg' : ''}" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div><h3>${esc(title)}</h3></div>
          <button class="btn btn-ghost btn-sm" id="modal-close-btn" aria-label="Close">✕</button>
        </div>
        <div id="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  const close = () => { root.innerHTML = ''; };
  document.getElementById('modal-close-btn').onclick = close;
  document.getElementById('active-modal-backdrop').onclick = (e) => { if (e.target.id === 'active-modal-backdrop') close(); };
  if (onMount) onMount(close, document.getElementById('modal-body'));
  return close;
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function statusBadge(status) {
  const map = {
    'Submitted': 'badge-gold',
    'Under Review': 'badge-gold',
    'Awaiting Customer Response': 'badge-amber',
    'In Progress': 'badge-accent',
    'Completed': 'badge-sage',
    'Revision Requested': 'badge-amber',
    'Cancelled': 'badge-danger',
    'active': 'badge-sage',
    'expired': 'badge-danger',
    'approved': 'badge-sage',
    'pending': 'badge-gold',
    'sandbox_authorized': 'badge-gold',
    'paid': 'badge-sage'
  };
  return `<span class="badge ${map[status] || ''}">${esc(status)}</span>`;
}
