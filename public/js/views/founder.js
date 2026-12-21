/**
 * Founder / Admin Dashboard — All 26 Operational Sections
 * Strictly protected by Founder RBAC on both API and UI.
 */
import { api, readFileAsDataURL } from '../api.js';
import { REQUEST_STATUSES, formatMoney, formatDate } from '../i18n.js';
import { esc, toast, openModal, statusBadge } from '../ui.js';
import { mountStylingStudio } from '../studio.js';
import { renderMessagingView } from './customer.js';

export const FOUNDER_NAV = [
  { id: 'founder-overview', label: '1. Overview', group: 'Core Studio' },
  { id: 'founder-customers', label: '2. Customers', group: 'Core Studio' },
  { id: 'founder-profiles', label: '3. Customer Profiles', group: 'Core Studio' },
  { id: 'founder-wardrobes', label: '4. Digital Wardrobes', group: 'Core Studio' },
  { id: 'founder-requests', label: '5. Styling Requests', group: 'Styling' },
  { id: 'founder-studio', label: '6. Styling Studio', group: 'Styling' },
  { id: 'founder-lookbooks', label: '7. Lookbook Mgmt', group: 'Styling' },
  { id: 'founder-messages', label: '8. Conversations', group: 'Styling' },
  { id: 'founder-subscriptions', label: '9. Subscriptions', group: 'Commerce' },
  { id: 'founder-payments', label: '10. Payments', group: 'Commerce' },
  { id: 'founder-plans', label: '11. Recharge Plans', group: 'Commerce' },
  { id: 'founder-packs', label: '12. Service Packs', group: 'Commerce' },
  { id: 'founder-giftcards', label: '13. Gift Cards', group: 'Commerce' },
  { id: 'founder-referrals', label: '14. Referrals', group: 'Commerce' },
  { id: 'founder-promos', label: '15. Promotions', group: 'Commerce' },
  { id: 'founder-services', label: '16. Services', group: 'Catalog' },
  { id: 'founder-pricing', label: '17. Pricing Matrix', group: 'Catalog' },
  { id: 'founder-countries', label: '18. Countries', group: 'Catalog' },
  { id: 'founder-currencies', label: '19. Currencies', group: 'Catalog' },
  { id: 'founder-calendar', label: '20. Calendar & Sched', group: 'Operations' },
  { id: 'founder-delivery', label: '21. Delivery Rules', group: 'Operations' },
  { id: 'founder-reviews', label: '22. Reviews & Feedback', group: 'Operations' },
  { id: 'founder-notifications', label: '23. Notifications', group: 'Operations' },
  { id: 'founder-cms', label: '24. Website CMS', group: 'Operations' },
  { id: 'founder-analytics', label: '25. Analytics', group: 'Operations' },
  { id: 'founder-security', label: '26. Security & Config', group: 'Operations' }
];

export async function renderFounderView(el, section, state, refreshBootstrap) {
  const ov = await api('/api/admin/overview');
  const [reqRes, lbRes, brdRes] = await Promise.all([api('/api/requests'), api('/api/lookbooks'), api('/api/studio/boards')]);
  const { customers, subscriptions, payments, services, plans, countries, currencies, promotions, referrals, gift_cards, consultations, availability, reviews, cms, metrics } = ov;
  const requests = reqRes.requests || [];
  const lookbooks = lbRes.lookbooks || [];
  const boards = brdRes.boards || [];
  const custName = (id) => customers.find((c) => c.id === id)?.name || 'Unknown';
  const rerender = () => renderFounderView(el, section, state, refreshBootstrap);

  // 1. OVERVIEW
  if (section === 'founder-overview') {
    const revEntries = Object.entries(metrics.revenue_by_currency || {});
    el.innerHTML = `
      <div class="between" style="margin-bottom:22px;">
        <div><span class="eyebrow">Founder Command Center</span><h2 class="page-title">Studio Overview</h2></div>
        <div class="row">
          <button class="btn btn-sm" data-go="founder-requests">View Requests (${metrics.open_requests})</button>
          <button class="btn btn-accent btn-sm" data-go="founder-studio">Open Styling Studio</button>
        </div>
      </div>
      <div class="grid grid-4" style="margin-bottom:22px;">
        <div class="kpi"><div class="kpi-label">Total Customers</div><div class="kpi-value">${metrics.total_customers}</div><div class="xs muted">Worldwide</div></div>
        <div class="kpi"><div class="kpi-label">Active Recharges</div><div class="kpi-value">${metrics.active_subscriptions}</div><div class="xs muted">Paid / sandbox active</div></div>
        <div class="kpi"><div class="kpi-label">Open Requests</div><div class="kpi-value">${metrics.open_requests}</div><div class="xs muted">Human review queue</div></div>
        <div class="kpi"><div class="kpi-label">Wardrobe Items</div><div class="kpi-value">${metrics.total_wardrobe_items}</div><div class="xs muted">${metrics.completed_lookbooks} lookbooks delivered</div></div>
      </div>
      <div class="grid grid-2">
        <div class="card">
          <h3 style="font-size:24px;margin-bottom:12px;">Revenue by Currency</h3>
          ${revEntries.map(([c, amt]) => `<div class="between" style="padding:8px 0;border-bottom:1px solid var(--border);"><span>${esc(c)}</span><strong>${esc(formatMoney(amt, c, currencies))}</strong></div>`).join('') || '<p class="small muted">No payments recorded yet.</p>'}
          <p class="xs muted" style="margin-top:8px;">Sandbox authorizations are clearly marked in Payments.</p>
        </div>
        <div class="card">
          <h3 style="font-size:24px;margin-bottom:12px;">Pending Styling Queue</h3>
          ${requests.slice(0, 5).map((r) => `
            <div class="between" style="padding:8px 0;border-bottom:1px solid var(--border);">
              <div><strong class="small">${esc(r.title)}</strong><div class="xs muted">${esc(r.customer_name)} · Due ${formatDate(r.scheduled_due_date)}</div></div>
              ${statusBadge(r.status)}
            </div>
          `).join('')}
        </div>
      </div>
    `;
    el.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => state.navigate(b.dataset.go));
    return;
  }

  // 2. CUSTOMERS & 3. PROFILES
  if (section === 'founder-customers' || section === 'founder-profiles') {
    el.innerHTML = `
      <span class="eyebrow">CRM</span>
      <h2 class="page-title" style="margin-bottom:16px;">${section === 'founder-profiles' ? 'Customer Profiles & Preferences' : 'Customer Management'}</h2>
      <div class="table-wrap"><table><thead><tr><th>Name</th><th>Email / Phone</th><th>Country</th><th>Language</th><th>Consent</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${customers.map((c) => {
          const sub = subscriptions.find((s) => s.user_id === c.id && s.status === 'active');
          return `<tr>
            <td><strong>${esc(c.name)}</strong><div class="xs muted">${esc(c.referral_code)}</div></td>
            <td>${esc(c.email || '—')}<div class="xs muted">${esc(c.phone || '')}</div></td>
            <td>${esc(c.country_code)} · ${esc(c.preferred_currency)}</td>
            <td>${esc(c.preferred_language)}</td>
            <td>${c.marketing_photo_consent ? '<span class="badge badge-sage">Opted In</span>' : '<span class="badge">Private Only</span>'}</td>
            <td>${sub ? statusBadge('active') : statusBadge('expired')} ${c.is_suspended ? '<span class="badge badge-danger">Suspended</span>' : ''}</td>
            <td class="row" style="gap:4px;">
              <button class="btn btn-sm" data-view-prof="${esc(c.id)}">Profile</button>
              <button class="btn btn-sm" data-sus="${esc(c.id)}" data-cur="${Boolean(c.is_suspended)}">${c.is_suspended ? 'Activate' : 'Suspend'}</button>
            </td>
          </tr>`;
        }).join('')}
      </tbody></table></div>
    `;
    el.querySelectorAll('[data-view-prof]').forEach((b) => b.onclick = async () => {
      const c = customers.find((x) => x.id === b.dataset.viewProf);
      const sp = await api(`/api/style-profile?user_id=${c.id}`);
      const wi = await api(`/api/wardrobe/items?user_id=${c.id}`);
      openModal(`${c.name} — Full Client Profile`, `
        <div class="stack small">
          <p><strong>Email:</strong> ${esc(c.email)} · <strong>Country:</strong> ${esc(c.country_code)} · <strong>Timezone:</strong> ${esc(c.timezone)}</p>
          <p><strong>Lifestyle:</strong> ${esc(c.lifestyle_notes || '—')}</p>
          <p><strong>Aesthetics:</strong> ${esc((sp.profile?.aesthetics || []).join(', ') || 'Not completed')}</p>
          <p><strong>Wardrobe items uploaded:</strong> ${wi.items.length} · <strong>Lookbooks:</strong> ${lookbooks.filter((l) => l.customer_id === c.id).length} · <strong>Purchases:</strong> ${payments.filter((p) => p.user_id === c.id).length}</p>
          <div class="row">${wi.items.slice(0, 6).map((i) => `<img src="${esc(i.image_url)}" style="width:68px;height:68px;object-fit:contain;border:1px solid var(--border);border-radius:4px;background:#fff;" />`).join('')}</div>
        </div>
      `);
    });
    el.querySelectorAll('[data-sus]').forEach((b) => b.onclick = async () => {
      await api('/api/admin/customers/status', { method: 'PATCH', body: { user_id: b.dataset.sus, is_suspended: b.dataset.cur !== 'true' } });
      toast('Customer status updated.', 'info'); rerender();
    });
    return;
  }

  // 4. DIGITAL WARDROBES
  if (section === 'founder-wardrobes') {
    let cid = customers[0]?.id || '';
    const draw = async () => {
      const res = cid ? await api(`/api/wardrobe/items?user_id=${cid}`) : { items: [] };
      el.innerHTML = `
        <div class="between" style="margin-bottom:16px;">
          <div><span class="eyebrow">Private Review</span><h2 class="page-title">Customer Digital Wardrobes</h2></div>
          <select class="input" id="fw-cust" style="width:240px;">${customers.map((c) => `<option value="${esc(c.id)}" ${c.id === cid ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        </div>
        <div class="grid grid-4">
          ${res.items.map((it) => `<div class="garment-card"><div class="garment-img"><img src="${esc(it.image_url)}" /></div><div class="garment-body"><strong class="small">${esc(it.title)}</strong><div class="xs muted">${esc(it.category)} · ${esc(it.season)} · ${esc(it.occasion)}</div></div></div>`).join('') || '<p class="muted">No items uploaded yet.</p>'}
        </div>
      `;
      el.querySelector('#fw-cust').onchange = (e) => { cid = e.target.value; draw(); };
    };
    await draw();
    return;
  }

  // 5. STYLING REQUESTS
  if (section === 'founder-requests') {
    el.innerHTML = `
      <span class="eyebrow">Human Styling Queue</span>
      <h2 class="page-title" style="margin-bottom:16px;">Styling Requests</h2>
      <div class="stack">
        ${requests.map((r) => `
          <div class="card">
            <div class="between">
              <div><h3 style="font-size:24px;">${esc(r.title)}</h3><div class="xs muted"><strong>${esc(r.customer_name)}</strong> (${esc(r.customer_country)}) · ${esc(r.service_name)} · ${esc(r.occasion)} · ${esc(r.priority)} · Due: ${formatDate(r.scheduled_due_date)}</div></div>
              <div class="row">${statusBadge(r.status)}<button class="btn btn-accent btn-sm" data-open-studio="${esc(r.user_id)}|${esc(r.id)}">Style in Studio</button></div>
            </div>
            <p class="small soft" style="margin:8px 0;">${esc(r.requirements)}</p>
            <div class="row">
              <select class="input" style="width:220px;" data-st-sel="${esc(r.id)}">${REQUEST_STATUSES.map((s) => `<option ${r.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
              <input class="input" style="flex:1;min-width:180px;" placeholder="Founder update note..." data-st-note="${esc(r.id)}" value="${esc(r.founder_notes || '')}" />
              <button class="btn btn-primary btn-sm" data-st-save="${esc(r.id)}">Update & Notify</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
    el.querySelectorAll('[data-open-studio]').forEach((b) => b.onclick = () => {
      const [cid, rid] = b.dataset.openStudio.split('|');
      state.studioTarget = { customerId: cid, requestId: rid };
      state.navigate('founder-studio');
    });
    el.querySelectorAll('[data-st-save]').forEach((b) => b.onclick = async () => {
      const id = b.dataset.stSave;
      await api(`/api/requests/${id}`, { method: 'PATCH', body: { status: el.querySelector(`[data-st-sel="${id}"]`).value, founder_notes: el.querySelector(`[data-st-note="${id}"]`).value } });
      toast('Request updated & customer notified!', 'success'); rerender();
    });
    return;
  }

  // 6. STYLING STUDIO
  if (section === 'founder-studio') {
    await mountStylingStudio(el, {
      customers, requests, boards,
      initialCustomerId: state.studioTarget?.customerId || '',
      initialRequestId: state.studioTarget?.requestId || '',
      apiConfigured: state.bootstrap?.integrations?.remove_bg_api,
      onPublished: () => state.navigate('founder-lookbooks')
    });
    state.studioTarget = null;
    return;
  }

  // 7. LOOKBOOK MANAGEMENT
  if (section === 'founder-lookbooks') {
    el.innerHTML = `
      <div class="between" style="margin-bottom:16px;">
        <div><span class="eyebrow">Curation Library</span><h2 class="page-title">Lookbook Management</h2></div>
        <button class="btn btn-primary btn-sm" id="lb-ext-btn">+ Publish External Collage</button>
      </div>
      <div class="grid grid-3">
        ${lookbooks.map((l) => `
          <div class="look-card"><div class="look-img"><img src="${esc(l.collage_url)}" /></div>
          <div class="look-body">
            <div class="between"><h3 style="font-size:20px;">${esc(l.title)}</h3>${l.is_public_sample ? '<span class="badge badge-gold">Sample</span>' : '<span class="badge badge-accent">Private</span>'}</div>
            <div class="xs muted">${l.customer_id ? 'Client: ' + esc(custName(l.customer_id)) : 'Public Editorial Sample'}</div>
          </div></div>
        `).join('')}
      </div>
    `;
    el.querySelector('#lb-ext-btn').onclick = () => openModal('Publish External Outfit Collage', `
      <form id="ext-lb-f" class="stack">
        <div class="field"><label>Collage Image *</label><input type="file" name="img" accept="image/*" required /></div>
        <div class="field"><label>Look Title *</label><input class="input" name="title" required /></div>
        <div class="field"><label>Customer</label><select class="input" name="customer_id">${customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Styling Instructions *</label><textarea class="input" name="styling_instructions" required></textarea></div>
        <label class="row small"><input type="checkbox" name="is_public_sample" /> Mark as Public Website Sample (never unconsented client photos!)</label>
        <button class="btn btn-primary">Publish</button>
      </form>
    `, { onMount: (close, body) => {
      body.querySelector('#ext-lb-f').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const collage_data = await readFileAsDataURL(fd.get('img'));
        await api('/api/lookbooks', { method: 'POST', body: { title: fd.get('title'), customer_id: fd.get('customer_id'), styling_instructions: fd.get('styling_instructions'), collage_data, is_public_sample: fd.get('is_public_sample') === 'on' } });
        toast('Lookbook published!', 'success'); close(); rerender();
      };
    }});
    return;
  }

  // 8. CONVERSATIONS
  if (section === 'founder-messages') { await renderMessagingView(el, state); return; }

  // 9. SUBSCRIPTIONS
  if (section === 'founder-subscriptions') {
    el.innerHTML = `<span class="eyebrow">Validity Tracking</span><h2 class="page-title" style="margin-bottom:16px;">Subscription Management</h2>
      <div class="table-wrap"><table><thead><tr><th>Customer</th><th>Plan</th><th>Started</th><th>Expires</th><th>Usage</th><th>Status</th></tr></thead><tbody>
        ${subscriptions.map((s) => `<tr><td>${esc(custName(s.user_id))}</td><td>${esc(s.plan_id)}</td><td>${formatDate(s.started_at)}</td><td>${formatDate(s.expires_at)}</td><td>${s.requests_used}/${s.request_limit} reqs · ${s.collection_limit} cols</td><td>${statusBadge(s.status)}</td></tr>`).join('')}
      </tbody></table></div>`;
    return;
  }

  // 10. PAYMENTS
  if (section === 'founder-payments') {
    el.innerHTML = `<span class="eyebrow">Ledger</span><h2 class="page-title" style="margin-bottom:16px;">Payment Management</h2>
      <div class="notice small" style="margin-bottom:14px;">Live payment capture activates once <code>RAZORPAY_KEY_ID</code> / <code>STRIPE_SECRET_KEY</code> are set in backend config. Sandbox authorizations are clearly tagged.</div>
      <div class="table-wrap"><table><thead><tr><th>Date</th><th>Customer</th><th>Provider / Method</th><th>Country</th><th>Net Amount</th><th>Status</th></tr></thead><tbody>
        ${payments.map((p) => `<tr><td>${formatDate(p.created_at)}</td><td>${esc(custName(p.user_id))}</td><td>${esc(p.provider)} · ${esc(p.method || 'card')}</td><td>${esc(p.country_code)}</td><td><strong>${esc(formatMoney(p.net_amount, p.currency_code, currencies))}</strong></td><td>${statusBadge(p.status)}</td></tr>`).join('')}
      </tbody></table></div>`;
    return;
  }

  // 11. RECHARGE PLANS & 12. SERVICE PACKS
  if (section === 'founder-plans' || section === 'founder-packs') {
    const isPack = section === 'founder-packs';
    const list = plans.filter((p) => Boolean(p.is_addon_pack) === isPack);
    el.innerHTML = `
      <div class="between" style="margin-bottom:16px;">
        <div><span class="eyebrow">Flexible Validity</span><h2 class="page-title">${isPack ? 'Additional Service Packs' : 'Recharge Plans'}</h2></div>
        <button class="btn btn-primary btn-sm" id="add-pl-btn">+ Create ${isPack ? 'Pack' : 'Plan'}</button>
      </div>
      <div class="grid grid-3">
        ${list.map((p) => `<div class="card">
          <div class="between"><span class="plan-days">${p.validity_days} Days</span>${p.is_active ? '<span class="badge badge-sage">Active</span>' : '<span class="badge">Inactive</span>'}</div>
          <h3 style="font-size:23px;margin:4px 0;">${esc(p.name)}</h3>
          <div class="xs muted">${p.request_limit} req · ${p.revision_limit} rev · ${p.collection_limit} cols</div>
          <div class="divider" style="margin:10px 0;"></div>
          <div class="xs">${Object.entries(p.prices || {}).map(([cc, pr]) => `${cc}: <strong>${esc(formatMoney(pr.amount, pr.currency, currencies))}</strong>`).join(' · ')}</div>
        </div>`).join('')}
      </div>
    `;
    el.querySelector('#add-pl-btn').onclick = () => openModal(`Create ${isPack ? 'Add-On Pack' : 'Recharge Plan'}`, `
      <form id="pl-f" class="stack">
        <div class="field"><label>Name *</label><input class="input" name="name" required placeholder="e.g. 30-Day Monsoon Edit" /></div>
        <div class="field"><label>Description</label><input class="input" name="description" /></div>
        <div class="grid grid-4">
          <div class="field"><label>Validity Days</label><input class="input" type="number" name="validity_days" value="30" required /></div>
          <div class="field"><label>Requests</label><input class="input" type="number" name="request_limit" value="3" /></div>
          <div class="field"><label>Revisions</label><input class="input" type="number" name="revision_limit" value="2" /></div>
          <div class="field"><label>Collections</label><input class="input" type="number" name="collection_limit" value="8" /></div>
        </div>
        <div class="grid grid-3">
          <div class="field"><label>IN Price (INR)</label><input class="input" type="number" name="p_IN" value="2499" /></div>
          <div class="field"><label>US Price (USD)</label><input class="input" type="number" name="p_US" value="59" /></div>
          <div class="field"><label>UK Price (GBP)</label><input class="input" type="number" name="p_GB" value="49" /></div>
        </div>
        <div class="field"><label>Benefits (one per line)</label><textarea class="input" name="benefits" style="min-height:60px;"></textarea></div>
        <button class="btn btn-primary">Save Plan</button>
      </form>
    `, { onMount: (close, body) => {
      body.querySelector('#pl-f').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await api('/api/admin/plans', { method: 'POST', body: {
          name: fd.get('name'), description: fd.get('description'), validity_days: fd.get('validity_days'),
          request_limit: fd.get('request_limit'), revision_limit: fd.get('revision_limit'), collection_limit: fd.get('collection_limit'),
          benefits: fd.get('benefits'), is_addon_pack: isPack,
          prices: { IN: { currency: 'INR', amount: Number(fd.get('p_IN')) }, US: { currency: 'USD', amount: Number(fd.get('p_US')) }, GB: { currency: 'GBP', amount: Number(fd.get('p_GB')) } }
        }});
        await refreshBootstrap(); toast('Plan saved!', 'success'); close(); rerender();
      };
    }});
    return;
  }

  // 13. GIFT CARDS
  if (section === 'founder-giftcards') {
    el.innerHTML = `<div class="between" style="margin-bottom:16px;"><h2 class="page-title">Gift Cards</h2><button class="btn btn-primary btn-sm" id="add-gc-btn">+ Issue Gift Card</button></div>
      <div class="table-wrap"><table><thead><tr><th>Code</th><th>Recipient</th><th>Currency</th><th>Balance</th><th>Expires</th></tr></thead><tbody>
        ${gift_cards.map((g) => `<tr><td><strong>${esc(g.code)}</strong></td><td>${esc(g.recipient_name)}</td><td>${esc(g.currency_code)}</td><td>${esc(formatMoney(g.balance_amount, g.currency_code, currencies))} / ${esc(formatMoney(g.initial_amount, g.currency_code, currencies))}</td><td>${esc(g.expires_at)}</td></tr>`).join('')}
      </tbody></table></div>`;
    el.querySelector('#add-gc-btn').onclick = () => openModal('Issue Gift Card', `
      <form id="agcf" class="stack">
        <div class="grid grid-2"><div class="field"><label>Amount</label><input class="input" type="number" name="initial_amount" required value="2000" /></div>
        <div class="field"><label>Currency</label><select class="input" name="currency_code">${currencies.map((c) => `<option>${c.code}</option>`).join('')}</select></div></div>
        <div class="field"><label>Recipient Name</label><input class="input" name="recipient_name" /></div>
        <div class="field"><label>Expires</label><input class="input" type="date" name="expires_at" value="2027-12-31" /></div>
        <button class="btn btn-primary">Issue</button>
      </form>
    `, { onMount: (close, body) => { body.querySelector('#agcf').onsubmit = async (e) => { e.preventDefault(); await api('/api/admin/gift-cards', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) }); toast('Gift card issued!', 'success'); close(); rerender(); }; }});
    return;
  }

  // 14. REFERRALS
  if (section === 'founder-referrals') {
    el.innerHTML = `<h2 class="page-title" style="margin-bottom:16px;">Referrals Programme</h2>
      <div class="table-wrap"><table><thead><tr><th>Referrer</th><th>Referred</th><th>Code Used</th><th>Reward Status</th><th>Note</th></tr></thead><tbody>
        ${referrals.map((r) => `<tr><td>${esc(custName(r.referrer_id))}</td><td>${esc(custName(r.referred_id))}</td><td><strong>${esc(r.code_used)}</strong></td><td>${statusBadge(r.reward_status)}</td><td>${esc(r.reward_note)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No referrals yet.</td></tr>'}
      </tbody></table></div>`;
    return;
  }

  // 15. PROMOTIONS
  if (section === 'founder-promos') {
    el.innerHTML = `<div class="between" style="margin-bottom:16px;"><h2 class="page-title">Promotions & Offers</h2><button class="btn btn-primary btn-sm" id="add-pr-btn">+ Create Offer</button></div>
      <div class="table-wrap"><table><thead><tr><th>Code</th><th>Title</th><th>Type</th><th>Discount</th><th>Countries</th><th>Uses</th></tr></thead><tbody>
        ${promotions.map((p) => `<tr><td><strong>${esc(p.code)}</strong></td><td>${esc(p.title)}</td><td>${esc(p.promo_type)}</td><td>${p.discount_type === 'percent' ? p.discount_value + '%' : p.discount_value + ' ' + (p.currency_code || '')}</td><td>${p.country_codes?.length ? esc(p.country_codes.join(', ')) : 'All'}</td><td>${p.uses_count}/${p.max_uses}</td></tr>`).join('')}
      </tbody></table></div>`;
    el.querySelector('#add-pr-btn').onclick = () => openModal('Create Promotional Offer', `
      <form id="prf" class="stack">
        <div class="grid grid-2"><div class="field"><label>Code *</label><input class="input" name="code" required placeholder="WINTER20" /></div>
        <div class="field"><label>Title *</label><input class="input" name="title" required /></div></div>
        <div class="grid grid-3"><div class="field"><label>Type</label><select class="input" name="promo_type"><option value="first_recharge">First Recharge</option><option value="festival">Festival</option><option value="limited_time">Limited Time</option><option value="international">International</option></select></div>
        <div class="field"><label>Discount Type</label><select class="input" name="discount_type"><option value="percent">Percent (%)</option><option value="fixed">Fixed</option></select></div>
        <div class="field"><label>Value</label><input class="input" type="number" name="discount_value" value="15" /></div></div>
        <div class="field"><label>Valid Until</label><input class="input" type="date" name="valid_until" value="2027-06-30" /></div>
        <button class="btn btn-primary">Save Offer</button>
      </form>
    `, { onMount: (close, body) => { body.querySelector('#prf').onsubmit = async (e) => { e.preventDefault(); await api('/api/admin/promotions', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) }); toast('Promotion saved!', 'success'); close(); rerender(); }; }});
    return;
  }

  // 16. SERVICES & 17. PRICING MATRIX
  if (section === 'founder-services' || section === 'founder-pricing') {
    el.innerHTML = `<div class="between" style="margin-bottom:16px;"><h2 class="page-title">${section === 'founder-pricing' ? 'Independent Country Pricing Matrix' : 'Service Management'}</h2><button class="btn btn-primary btn-sm" id="add-sv-btn">+ Add Service</button></div>
      <div class="table-wrap"><table><thead><tr><th>Service</th><th>Delivery</th>${countries.slice(0, 4).map((c) => `<th>${esc(c.code)} (${esc(c.default_currency)})</th>`).join('')}<th>Status</th></tr></thead><tbody>
        ${services.map((s) => `<tr><td><strong>${esc(s.name)}</strong><div class="xs muted">${esc(s.eligibility)}</div></td><td>${s.delivery_min_days}–${s.delivery_max_days}d</td>${countries.slice(0, 4).map((c) => `<td>${s.prices?.[c.code] ? esc(formatMoney(s.prices[c.code].amount, s.prices[c.code].currency, currencies)) : '—'}</td>`).join('')}<td>${s.is_active ? '<span class="badge badge-sage">Active</span>' : '<span class="badge">Off</span>'}</td></tr>`).join('')}
      </tbody></table></div>`;
    el.querySelector('#add-sv-btn').onclick = () => openModal('Add / Edit Styling Service', `
      <form id="svf" class="stack">
        <div class="field"><label>Name *</label><input class="input" name="name" required /></div>
        <div class="field"><label>Description *</label><textarea class="input" name="description" required></textarea></div>
        <div class="grid grid-3"><div class="field"><label>IN (INR)</label><input class="input" type="number" name="p_IN" value="1999" /></div>
        <div class="field"><label>US (USD)</label><input class="input" type="number" name="p_US" value="49" /></div>
        <div class="field"><label>GB (GBP)</label><input class="input" type="number" name="p_GB" value="39" /></div></div>
        <button class="btn btn-primary">Save Service</button>
      </form>
    `, { onMount: (close, body) => { body.querySelector('#svf').onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); await api('/api/admin/services', { method: 'POST', body: { name: fd.get('name'), description: fd.get('description'), delivery_min_days: 3, delivery_max_days: 5, prices: { IN: { currency: 'INR', amount: Number(fd.get('p_IN')) }, US: { currency: 'USD', amount: Number(fd.get('p_US')) }, GB: { currency: 'GBP', amount: Number(fd.get('p_GB')) } } } }); await refreshBootstrap(); toast('Service saved!', 'success'); close(); rerender(); }; }});
    return;
  }

  // 18. COUNTRIES & 19. CURRENCIES
  if (section === 'founder-countries') {
    el.innerHTML = `<div class="between" style="margin-bottom:16px;"><h2 class="page-title">Country Management</h2><button class="btn btn-primary btn-sm" id="add-ct-btn">+ Add Country</button></div>
      <div class="table-wrap"><table><thead><tr><th>Code</th><th>Name</th><th>Currency</th><th>Provider</th><th>Payment Methods</th><th>Timezone</th></tr></thead><tbody>
        ${countries.map((c) => `<tr><td><strong>${esc(c.code)}</strong></td><td>${esc(c.name)}</td><td>${esc(c.default_currency)}</td><td>${esc(c.provider)}</td><td>${esc((c.payment_methods || []).join(', '))}</td><td>${esc(c.timezone)}</td></tr>`).join('')}
      </tbody></table></div>`;
    el.querySelector('#add-ct-btn').onclick = () => openModal('Add Country', `
      <form id="ctf" class="stack"><div class="grid grid-2"><div class="field"><label>ISO Code *</label><input class="input" name="code" required placeholder="AU" /></div><div class="field"><label>Country Name *</label><input class="input" name="name" required placeholder="Australia" /></div></div>
      <div class="grid grid-2"><div class="field"><label>Currency</label><select class="input" name="default_currency">${currencies.map((x) => `<option>${x.code}</option>`).join('')}</select></div><div class="field"><label>Methods (comma sep)</label><input class="input" name="payment_methods" value="card,apple_pay" /></div></div>
      <div class="field"><label>Timezone</label><input class="input" name="timezone" value="Australia/Sydney" /></div><button class="btn btn-primary">Save</button></form>
    `, { onMount: (close, body) => { body.querySelector('#ctf').onsubmit = async (e) => { e.preventDefault(); await api('/api/admin/countries', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) }); await refreshBootstrap(); toast('Country saved!', 'success'); close(); rerender(); }; }});
    return;
  }

  if (section === 'founder-currencies') {
    el.innerHTML = `<div class="between" style="margin-bottom:16px;"><h2 class="page-title">Currency Management</h2><button class="btn btn-primary btn-sm" id="add-cu-btn">+ Add Currency</button></div>
      <div class="grid grid-4">${currencies.map((c) => `<div class="card"><div class="kpi-value" style="font-size:32px;">${esc(c.symbol)} ${esc(c.code)}</div><div class="small muted">${esc(c.name)} · ${c.decimals} decimals</div></div>`).join('')}</div>`;
    el.querySelector('#add-cu-btn').onclick = () => openModal('Add Currency', `
      <form id="cuf" class="stack"><div class="grid grid-3"><div class="field"><label>Code</label><input class="input" name="code" required placeholder="AUD" /></div><div class="field"><label>Symbol</label><input class="input" name="symbol" required placeholder="A$" /></div><div class="field"><label>Decimals</label><input class="input" type="number" name="decimals" value="2" /></div></div><div class="field"><label>Name</label><input class="input" name="name" required placeholder="Australian Dollar" /></div><button class="btn btn-primary">Save</button></form>
    `, { onMount: (close, body) => { body.querySelector('#cuf').onsubmit = async (e) => { e.preventDefault(); await api('/api/admin/currencies', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) }); await refreshBootstrap(); toast('Currency saved!', 'success'); close(); rerender(); }; }});
    return;
  }

  // 20. CALENDAR & 21. DELIVERY
  if (section === 'founder-calendar' || section === 'founder-delivery') {
    el.innerHTML = `
      <h2 class="page-title" style="margin-bottom:16px;">${section === 'founder-delivery' ? 'Delivery Rules & Capacity' : 'Calendar & Scheduling'}</h2>
      <div class="grid grid-2" style="align-items:start;">
        <form id="avail-f" class="card stack">
          <h3 style="font-size:24px;">Working Hours & Delivery SLA</h3>
          <div class="grid grid-3"><div class="field"><label>Start Hour</label><input class="input" name="start_hour" value="${esc(availability.start_hour)}" /></div>
          <div class="field"><label>End Hour</label><input class="input" name="end_hour" value="${esc(availability.end_hour)}" /></div>
          <div class="field"><label>Timezone</label><input class="input" name="timezone" value="${esc(availability.timezone)}" /></div></div>
          <div class="grid grid-4">
            <div class="field"><label>Max Active</label><input class="input" type="number" name="max_active_requests" value="${availability.max_active_requests}" /></div>
            <div class="field"><label>Standard (d)</label><input class="input" type="number" name="standard_days" value="${availability.standard_days}" /></div>
            <div class="field"><label>Priority (d)</label><input class="input" type="number" name="priority_days" value="${availability.priority_days}" /></div>
            <div class="field"><label>Express (d)</label><input class="input" type="number" name="express_days" value="${availability.express_days}" /></div>
          </div>
          <div class="field"><label>Blocked Dates (comma-separated YYYY-MM-DD)</label><input class="input" name="blocked_dates" value="${esc((availability.blocked_dates || []).join(','))}" /></div>
          <button class="btn btn-primary">Save Availability</button>
        </form>
        <div class="card stack">
          <h3 style="font-size:24px;">Scheduled Consultations</h3>
          ${consultations.map((c) => `<div style="padding:8px 0;border-bottom:1px solid var(--border);"><strong>${esc(c.topic)}</strong><div class="xs muted">${esc(custName(c.customer_id))} · ${formatDate(c.starts_at)} (${esc(c.timezone)})</div></div>`).join('')}
          <button class="btn btn-sm" id="add-con-btn">+ Schedule Consultation</button>
        </div>
      </div>
    `;
    el.querySelector('#avail-f').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api('/api/admin/availability', { method: 'PUT', body: {
        start_hour: fd.get('start_hour'), end_hour: fd.get('end_hour'), timezone: fd.get('timezone'),
        max_active_requests: Number(fd.get('max_active_requests')), standard_days: Number(fd.get('standard_days')),
        priority_days: Number(fd.get('priority_days')), express_days: Number(fd.get('express_days')),
        blocked_dates: String(fd.get('blocked_dates')).split(',').map((s) => s.trim()).filter(Boolean)
      }});
      await refreshBootstrap(); toast('Studio availability saved!', 'success');
    };
    el.querySelector('#add-con-btn').onclick = () => openModal('Schedule Consultation', `
      <form id="conf" class="stack"><div class="field"><label>Customer</label><select class="input" name="customer_id">${customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Topic</label><input class="input" name="topic" required /></div>
      <div class="grid grid-2"><div class="field"><label>Date & Time</label><input class="input" type="datetime-local" name="starts_at" required /></div><div class="field"><label>Timezone</label><input class="input" name="timezone" value="Asia/Kolkata" /></div></div>
      <button class="btn btn-primary">Schedule</button></form>
    `, { onMount: (close, body) => { body.querySelector('#conf').onsubmit = async (e) => { e.preventDefault(); await api('/api/admin/consultations', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) }); toast('Consultation scheduled!', 'success'); close(); rerender(); }; }});
    return;
  }

  // 22. REVIEWS & PRIVATE FEEDBACK
  if (section === 'founder-reviews') {
    el.innerHTML = `<h2 class="page-title" style="margin-bottom:16px;">Reviews & Private Feedback Moderation</h2>
      <div class="stack">${reviews.map((r) => `
        <div class="card">
          <div class="between"><div><strong>${esc(r.author_name)}</strong> (${esc(r.country)}) · <span style="color:var(--gold);">${'★'.repeat(r.rating)}</span></div>
          <div class="row">${statusBadge(r.is_published ? 'approved' : 'pending')}<button class="btn btn-sm" data-mod="${esc(r.id)}" data-pub="${!r.is_published}">${r.is_published ? 'Hide from Website' : 'Publish Review'}</button></div></div>
          <p class="small soft" style="margin:8px 0;"><strong>Public:</strong> ${esc(r.public_review || '—')}</p>
          ${r.private_feedback ? `<div class="notice notice-privacy xs"><strong>Strictly Private Feedback (never public):</strong> ${esc(r.private_feedback)}</div>` : ''}
        </div>
      `).join('')}</div>`;
    el.querySelectorAll('[data-mod]').forEach((b) => b.onclick = async () => {
      await api('/api/admin/reviews', { method: 'PATCH', body: { id: b.dataset.mod, is_published: b.dataset.pub === 'true' } });
      toast('Moderation updated!', 'success'); rerender();
    });
    return;
  }

  // 23. NOTIFICATIONS BROADCAST
  if (section === 'founder-notifications') {
    el.innerHTML = `<h2 class="page-title" style="margin-bottom:16px;">Notifications & Broadcasts</h2>
      <form id="bc-f" class="card stack" style="max-width:620px;">
        <div class="field"><label>Recipient</label><select class="input" name="user_id"><option value="">All Active Customers</option>${customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Title *</label><input class="input" name="title" required placeholder="New festive studio slots open" /></div>
        <div class="field"><label>Message *</label><textarea class="input" name="body" required></textarea></div>
        <button class="btn btn-primary">Send In-App Notification</button>
      </form>`;
    el.querySelector('#bc-f').onsubmit = async (e) => {
      e.preventDefault();
      const res = await api('/api/admin/notifications/broadcast', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      toast(`Delivered to ${res.sent} customer(s)!`, 'success'); e.target.reset();
    };
    return;
  }

  // 24. WEBSITE CMS
  if (section === 'founder-cms') {
    el.innerHTML = `<h2 class="page-title" style="margin-bottom:16px;">Website Content Management (EN / HI)</h2>
      <form id="cms-f" class="card stack" style="max-width:760px;">
        <div class="field"><label>Hero Title (English)</label><input class="input" name="ht_en" value="${esc(cms.hero_title?.en || '')}" /></div>
        <div class="field"><label>Hero Title (Hindi)</label><input class="input" name="ht_hi" value="${esc(cms.hero_title?.hi || '')}" /></div>
        <div class="field"><label>Hero Subtitle (English)</label><textarea class="input" name="hs_en">${esc(cms.hero_subtitle?.en || '')}</textarea></div>
        <div class="field"><label>About Story (English)</label><textarea class="input" name="ab_en">${esc(cms.about_body?.en || '')}</textarea></div>
        <div class="field"><label>Contact Email</label><input class="input" name="ce" value="${esc(cms.contact_email?.en || '')}" /></div>
        <button class="btn btn-primary">Save & Publish to Website</button>
      </form>`;
    el.querySelector('#cms-f').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api('/api/admin/cms', { method: 'PUT', body: {
        hero_title: { en: fd.get('ht_en'), hi: fd.get('ht_hi') },
        hero_subtitle: { ...cms.hero_subtitle, en: fd.get('hs_en') },
        about_body: { ...cms.about_body, en: fd.get('ab_en') },
        contact_email: { en: fd.get('ce'), hi: fd.get('ce') }
      }});
      await refreshBootstrap(); toast('Website content updated live!', 'success');
    };
    return;
  }

  // 25. ANALYTICS
  if (section === 'founder-analytics') {
    const ccEntries = Object.entries(metrics.customers_by_country || {});
    el.innerHTML = `<h2 class="page-title" style="margin-bottom:16px;">Analytics & Reports</h2>
      <div class="grid grid-2">
        <div class="card stack">
          <h3 style="font-size:24px;">Customers by Country</h3>
          ${ccEntries.map(([cc, cnt]) => {
            const pct = Math.round((cnt / Math.max(1, metrics.total_customers)) * 100);
            return `<div><div class="between small"><span>${esc(cc)}</span><strong>${cnt} (${pct}%)</strong></div><div style="height:8px;background:var(--bg-alt);border-radius:4px;overflow:hidden;margin-top:4px;"><div style="width:${pct}%;height:100%;background:var(--accent);"></div></div></div>`;
          }).join('')}
        </div>
        <div class="card stack">
          <h3 style="font-size:24px;">Studio Summary</h3>
          <div class="between small"><span>Total styling requests</span><strong>${requests.length}</strong></div>
          <div class="between small"><span>Completed lookbooks</span><strong>${metrics.completed_lookbooks}</strong></div>
          <div class="between small"><span>Wardrobe garments stored</span><strong>${metrics.total_wardrobe_items}</strong></div>
          <div class="between small"><span>Published testimonials</span><strong>${reviews.filter((r) => r.is_published).length}</strong></div>
        </div>
      </div>`;
    return;
  }

  // 26. SECURITY & INTEGRATIONS
  if (section === 'founder-security') {
    const integ = state.bootstrap?.integrations || {};
    const rows = [
      ['Razorpay (India UPI / Cards / Netbanking)', integ.razorpay, 'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET'],
      ['Stripe (International Cards & Regional)', integ.stripe, 'STRIPE_PUBLISHABLE_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET'],
      ['Remove.bg External API (optional — built-in cutout works!)', integ.remove_bg_api, 'REMOVE_BG_API_KEY'],
      ['Google Sign-In OAuth', integ.google_oauth, 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET'],
      ['Apple Sign-In OAuth', integ.apple_oauth, 'APPLE_SERVICE_ID, APPLE_TEAM_ID, APPLE_KEY_ID'],
      ['Phone OTP SMS (Twilio / Firebase)', integ.otp_sms, 'TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID'],
      ['Email Delivery (Resend / SMTP)', integ.email, 'RESEND_API_KEY, EMAIL_FROM']
    ];
    el.innerHTML = `<h2 class="page-title" style="margin-bottom:16px;">Account, Security & Integration Settings</h2>
      <div class="notice notice-privacy small" style="margin-bottom:16px;">RBAC is strictly enforced server-side. Customers can never access another customer's wardrobe, messages, or any <code>/api/admin/*</code> endpoint. Raw card data is never stored.</div>
      <div class="table-wrap"><table><thead><tr><th>Integration</th><th>Status</th><th>Required Environment Variables</th></tr></thead><tbody>
        ${rows.map(([n, ok, env]) => `<tr><td><strong>${esc(n)}</strong></td><td>${ok ? '<span class="badge badge-sage">Configured</span>' : '<span class="badge badge-gold">Pending Credentials</span>'}</td><td class="xs muted"><code>${esc(env)}</code></td></tr>`).join('')}
      </tbody></table></div>`;
  }
}
