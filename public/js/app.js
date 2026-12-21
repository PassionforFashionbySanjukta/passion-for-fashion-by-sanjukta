/**
 * PassionforFashionbySanjukta — Main Application Controller & Responsive Shell
 */
import { api, getToken, setToken } from './api.js';
import { t } from './i18n.js?v=sanjukta';
import { esc, toast } from './ui.js';
import { openAuthModal } from './views/auth.js?v=clean';
import { renderPublicSite, bindPublicEvents } from './views/public.js?v=clean';
import { CUSTOMER_NAV, renderCustomerView } from './views/customer.js';
import { FOUNDER_NAV, renderFounderView } from './views/founder.js';

const state = {
  bootstrap: null,
  user: null,
  subscription: null,
  lang: localStorage.getItem('pff_lang') || 'en',
  country: localStorage.getItem('pff_country') || 'IN',
  mode: 'public', // 'public' | 'app'
  section: 'overview',
  studioTarget: null,
  navigate: (sec) => {
    state.section = sec;
    state.mode = 'app';
    document.body.classList.remove('drawer-open');
    renderApp();
  },
  logout: () => {
    setToken('');
    state.user = null;
    state.subscription = null;
    state.mode = 'public';
    toast('Signed out safely.', 'info');
    renderApp();
  }
};

async function refreshBootstrap() {
  state.bootstrap = await api('/api/bootstrap');
}

async function refreshUser() {
  if (!getToken()) return;
  try {
    const me = await api('/api/auth/me');
    state.user = me.user;
    state.subscription = me.subscription;
    if (me.user.preferred_language) state.lang = me.user.preferred_language;
    if (me.user.country_code) state.country = me.user.country_code;
  } catch {
    setToken('');
    state.user = null;
    state.subscription = null;
  }
}

async function renderApp() {
  const root = document.getElementById('root');
  if (state.mode === 'public' || !state.user) {
    root.innerHTML = renderPublicSite(state, {});
    bindPublicEvents(root, state, {
      setCountry: (cc) => { state.country = cc; localStorage.setItem('pff_country', cc); renderApp(); },
      toggleLang: () => { state.lang = state.lang === 'en' ? 'hi' : 'en'; localStorage.setItem('pff_lang', state.lang); renderApp(); },
      openAuth: (m) => openAuthModal(m, state, (res) => {
        state.user = res.user;
        state.subscription = res.subscription;
        state.country = res.user.country_code || state.country;
        state.lang = res.user.preferred_language || state.lang;
        state.section = res.user.role === 'founder' ? 'founder-overview' : 'overview';
        state.mode = 'app';
        renderApp();
      }),
      enterApp: () => {
        state.section = state.user.role === 'founder' ? 'founder-overview' : 'overview';
        state.mode = 'app';
        renderApp();
      }
    });
    return;
  }

  const isFounder = state.user.role === 'founder' || state.user.role === 'admin';
  const nav = isFounder ? FOUNDER_NAV : CUSTOMER_NAV;
  const groups = [...new Set(nav.map((n) => n.group))];

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="sidebar-head">
          <div class="brand" id="side-home">
            <span class="brand-name" style="font-size:20px;">${esc(t('brand', state.lang))}</span>
            <span class="brand-tag">${isFounder ? 'Founder Admin' : 'Client Atelier'}</span>
          </div>
        </div>
        <nav class="sidebar-nav">
          ${groups.map((g) => `
            <div class="sidebar-group-label">${esc(g)}</div>
            ${nav.filter((n) => n.group === g).map((n) => `
              <button class="nav-item ${state.section === n.id ? 'active' : ''}" data-sec="${esc(n.id)}">${esc(n.label)}</button>
            `).join('')}
          `).join('')}
        </nav>
        <div class="sidebar-foot stack" style="gap:8px;">
          <div class="small"><strong>${esc(state.user.name)}</strong><div class="xs muted">${esc(state.user.country_code)} · ${esc(state.user.preferred_currency)}</div></div>
          <div class="row" style="gap:6px;">
            <button class="btn btn-sm" id="app-public-btn" style="flex:1;">Website</button>
            <button class="btn btn-sm" id="app-logout-btn" style="flex:1;">${esc(t('logout', state.lang))}</button>
          </div>
        </div>
      </aside>
      <div class="app-main">
        <header class="app-topbar">
          <div class="row">
            <button class="btn btn-sm mobile-menu-btn" id="drawer-toggle">☰</button>
            <span class="xs muted" style="letter-spacing:0.08em;text-transform:uppercase;">${esc(t('tagline', state.lang))}</span>
          </div>
          <div class="row">
            <button class="btn btn-ghost btn-sm" id="app-lang-btn">${state.lang === 'en' ? 'हिन्दी' : 'EN'}</button>
            ${!isFounder ? `<button class="btn btn-sm" id="app-notif-btn">🔔 Alerts</button>` : `<button class="btn btn-accent btn-sm" id="top-studio-btn">Styling Studio</button>`}
          </div>
        </header>
        <main class="app-content" id="app-view">
          <div class="muted small" style="padding:24px;">Loading workspace…</div>
        </main>
      </div>
    </div>
  `;

  root.querySelector('#drawer-toggle')?.addEventListener('click', () => document.body.classList.toggle('drawer-open'));
  root.querySelector('#side-home').onclick = () => { state.mode = 'public'; renderApp(); };
  root.querySelector('#app-public-btn').onclick = () => { state.mode = 'public'; renderApp(); };
  root.querySelector('#app-logout-btn').onclick = () => state.logout();
  root.querySelector('#app-lang-btn').onclick = () => { state.lang = state.lang === 'en' ? 'hi' : 'en'; localStorage.setItem('pff_lang', state.lang); renderApp(); };
  root.querySelector('#app-notif-btn')?.addEventListener('click', () => state.navigate('notifications'));
  root.querySelector('#top-studio-btn')?.addEventListener('click', () => state.navigate('founder-studio'));
  root.querySelectorAll('[data-sec]').forEach((b) => b.onclick = () => state.navigate(b.dataset.sec));

  const view = document.getElementById('app-view');
  try {
    if (isFounder) await renderFounderView(view, state.section, state, refreshBootstrap);
    else await renderCustomerView(view, state.section, state, refreshUser);
  } catch (err) {
    view.innerHTML = `<div class="card notice-warn"><strong>Error loading section:</strong> ${esc(err.message)}</div>`;
  }
}

async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try {
    await refreshBootstrap();
    await refreshUser();
    if (state.user) {
      state.section = state.user.role === 'founder' ? 'founder-overview' : 'overview';
      state.mode = 'app';
    }
    renderApp();
  } catch (err) {
    document.getElementById('root').innerHTML = `<div style="padding:48px;text-align:center;"><h2>Could not reach PassionforFashionbySanjukta server</h2><p>${esc(err.message)}</p><p>Start the backend server with <code>backend/start-windows.bat</code> or <code>node backend/server.js</code>.</p></div>`;
  }
}

boot();
