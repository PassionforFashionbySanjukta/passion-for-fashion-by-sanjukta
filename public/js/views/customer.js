/**
 * Customer Studio Workspace — Complete Implementation of:
 * Overview, Style Discovery Quiz, Digital Wardrobe (20 categories / 6 seasons / 9 occasions),
 * Styling Requests (7 statuses + revisions), Lookbooks, Messages (text/image/voice/doc),
 * Telecom-Style Recharge Plans & Gift Cards & Referrals (sandbox-honest checkout),
 * Reviews & Private Feedback, Notifications, Account & Privacy (revocable consent & deletion).
 */
import { api, readFileAsDataURL, downloadDataUrl } from '../api.js';
import { CATEGORIES, SEASONS, OCCASIONS, formatMoney, priceFor, formatDate, formatTime } from '../i18n.js';
import { esc, toast, openModal, statusBadge } from '../ui.js';

export const CUSTOMER_NAV = [
  { id: 'overview', label: 'Overview', group: 'Studio' },
  { id: 'style-discovery', label: 'Style Discovery', group: 'Studio' },
  { id: 'wardrobe', label: 'Digital Wardrobe', group: 'Studio' },
  { id: 'requests', label: 'Styling Requests', group: 'Styling' },
  { id: 'lookbooks', label: 'Lookbooks', group: 'Styling' },
  { id: 'messages', label: 'Messages', group: 'Styling' },
  { id: 'plans', label: 'Recharge & Plans', group: 'Account' },
  { id: 'reviews', label: 'Reviews & Feedback', group: 'Account' },
  { id: 'notifications', label: 'Notifications', group: 'Account' },
  { id: 'settings', label: 'Account & Privacy', group: 'Account' }
];

export async function renderCustomerView(el, section, state, refreshUser) {
  const { user, subscription, bootstrap } = state;
  const countries = bootstrap?.countries || [];
  const currencies = bootstrap?.currencies || [];
  const country = state.country || user.country_code || 'IN';

  // ---- OVERVIEW ----
  if (section === 'overview') {
    const [wRes, rRes, lRes] = await Promise.all([api('/api/wardrobe/items'), api('/api/requests'), api('/api/lookbooks')]);
    const myLookbooks = (lRes.lookbooks || []).filter((l) => l.customer_id === user.id);
    const activeSub = subscription;
    el.innerHTML = `
      <div class="between" style="margin-bottom:22px;">
        <div>
          <span class="eyebrow">Personal Styling Studio</span>
          <h2 class="page-title">Welcome, ${esc(user.name)}</h2>
          <p class="small muted" style="margin:0;">100% human-led styling · Your wardrobe & photos are strictly private by default.</p>
        </div>
        <div class="row">
          <button class="btn btn-sm" data-go="wardrobe">+ Upload Garment</button>
          <button class="btn btn-primary btn-sm" data-go="requests">New Styling Request</button>
        </div>
      </div>

      ${!activeSub ? `
        <div class="notice notice-warn" style="margin-bottom:20px;">
          <strong>No active recharge plan.</strong> Your account, saved outfits, purchase history, and ${myLookbooks.length} previous lookbook(s) remain completely accessible. Recharge whenever you're ready to submit a new styling request.
          <button class="btn btn-sm btn-accent" style="margin-left:12px;" data-go="plans">Explore Recharge Plans</button>
        </div>` : `
        <div class="notice notice-privacy" style="margin-bottom:20px;">
          <strong>Active Recharge Plan</strong> — Valid until <strong>${formatDate(activeSub.expires_at)}</strong> · Requests used: <strong>${activeSub.requests_used} / ${activeSub.request_limit}</strong> · Revision limit: <strong>${activeSub.revision_limit}</strong> · Wardrobe collection limit: <strong>${activeSub.collection_limit}</strong>.
        </div>`}

      <div class="grid grid-4" style="margin-bottom:24px;">
        <div class="kpi"><div class="kpi-label">Wardrobe Items</div><div class="kpi-value">${wRes.items.length}</div><div class="xs muted">Privately stored</div></div>
        <div class="kpi"><div class="kpi-label">Styling Requests</div><div class="kpi-value">${rRes.requests.length}</div><div class="xs muted">Crafted by Sanjukta</div></div>
        <div class="kpi"><div class="kpi-label">Personal Lookbooks</div><div class="kpi-value">${myLookbooks.length}</div><div class="xs muted">Always accessible</div></div>
        <div class="kpi"><div class="kpi-label">Referral Code</div><div class="kpi-value" style="font-size:24px;margin-top:12px;">${esc(user.referral_code)}</div><div class="xs muted">Share to earn rewards</div></div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="between" style="margin-bottom:12px;"><h3 style="font-size:24px;">Recent Requests</h3><button class="btn btn-ghost btn-sm" data-go="requests">View all →</button></div>
          ${rRes.requests.slice(0, 3).map((r) => `
            <div class="between" style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div><strong>${esc(r.title)}</strong><div class="xs muted">${esc(r.service_name)} · Due ${formatDate(r.scheduled_due_date)}</div></div>
              ${statusBadge(r.status)}
            </div>
          `).join('') || `<p class="small muted">No styling requests yet. Start whenever you feel ready!</p>`}
        </div>
        <div class="card">
          <div class="between" style="margin-bottom:12px;"><h3 style="font-size:24px;">Your Latest Lookbook</h3><button class="btn btn-ghost btn-sm" data-go="lookbooks">Open Lookbooks →</button></div>
          ${myLookbooks[0] ? `
            <div class="row" style="align-items:flex-start;flex-wrap:nowrap;">
              <img src="${esc(myLookbooks[0].collage_url)}" style="width:110px;height:135px;object-fit:cover;border-radius:6px;" />
              <div><strong>${esc(myLookbooks[0].title)}</strong><p class="small muted" style="margin:6px 0;">${esc(myLookbooks[0].styling_instructions)}</p><span class="xs muted"><em>“${esc(myLookbooks[0].founder_comments)}”</em></span></div>
            </div>` : `<p class="small muted">Once Sanjukta completes your first styling board, your curated lookbook will appear here.</p>`}
        </div>
      </div>
    `;
    el.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => state.navigate(b.dataset.go));
    return;
  }

  // ---- STYLE DISCOVERY ----
  if (section === 'style-discovery') {
    const res = await api('/api/style-profile');
    const p = res.profile || { aesthetics: [], preferred_colors: [], preferred_silhouettes: [], comfort_preferences: [], lifestyle_needs: [], inspiration_urls: [] };
    const aestheticOpts = ['Minimalist', 'Soft Classic', 'Modern Festive', 'Quiet Tailoring', 'Coastal Linen', 'Relaxed Streetwear', 'Bohemian Craft', 'Romantic Soft', 'Traditional Heritage', 'Monochrome Crisp', 'Sporty Casual', 'Unsure — Help Me Explore'];
    const colorOpts = ['Ivory', 'Cream', 'Taupe', 'Camel', 'Espresso', 'Charcoal', 'Burgundy', 'Olive', 'Sage', 'Navy', 'Blush', 'Mustard', 'Pastels', 'Jewel Tones'];
    const comfortOpts = ['Breathable natural fabrics', 'Relaxed waistbands', 'All-day walking comfort', 'Block heels & flats', 'Modest layering', 'Lightweight jewellery', 'Zero scratchy trims'];
    const silhouetteOpts = ['Wide-leg trousers', 'Straight jeans', 'Tailored blazers', 'A-line dresses', 'Flowy midi kurtas', 'Oversized shirts', 'Fitted knits', 'Co-ord sets'];
    const lifeOpts = ['Office & Studio', 'College / Campus', 'Remote / Work from Home', 'Casual Weekends', 'Travel & Vacations', 'Family Celebrations', 'Weddings & Festive'];

    const chipGroup = (name, opts, sel = []) => `<div class="row" data-group="${name}">${opts.map((o) => `<button type="button" class="chip ${sel.includes(o) ? 'active' : ''}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;

    el.innerHTML = `
      <div class="between" style="margin-bottom:20px;">
        <div>
          <span class="eyebrow">Personal Style Discovery</span>
          <h2 class="page-title">Tell us what feels like you</h2>
          <p class="small muted" style="margin:0;">Select as many aesthetics as you love — or skip any question. We never force anyone into a single box.</p>
        </div>
      </div>
      <form id="style-form" class="stack">
        <div class="card stack">
          <div class="between"><h3 style="font-size:24px;">1. Aesthetics you're drawn to (multi-select)</h3><span class="xs muted">Optional</span></div>
          ${chipGroup('aesthetics', aestheticOpts, p.aesthetics)}
        </div>
        <div class="card stack">
          <h3 style="font-size:24px;">2. Preferred colours</h3>
          ${chipGroup('preferred_colors', colorOpts, p.preferred_colors)}
        </div>
        <div class="card stack">
          <h3 style="font-size:24px;">3. Comfort preferences</h3>
          ${chipGroup('comfort_preferences', comfortOpts, p.comfort_preferences)}
        </div>
        <div class="card stack">
          <h3 style="font-size:24px;">4. Silhouettes you enjoy wearing</h3>
          ${chipGroup('preferred_silhouettes', silhouetteOpts, p.preferred_silhouettes)}
        </div>
        <div class="card stack">
          <h3 style="font-size:24px;">5. Everyday lifestyle requirements</h3>
          ${chipGroup('lifestyle_needs', lifeOpts, p.lifestyle_needs)}
        </div>
        <div class="card stack">
          <h3 style="font-size:24px;">6. Inspiration photos & personal notes</h3>
          <input type="file" id="sd-inspo-file" accept="image/*" multiple />
          ${p.inspiration_urls?.length ? `<div class="row">${p.inspiration_urls.map((u) => `<img src="${esc(u)}" style="width:76px;height:96px;object-fit:cover;border-radius:6px;border:1px solid var(--border);" />`).join('')}</div>` : ''}
          <div class="field"><label>Budget Comfort</label><input class="input" name="budget_comfort" value="${esc(p.budget_comfort || '')}" placeholder="e.g. Existing wardrobe first, occasional affordable pieces" /></div>
          <div class="field"><label>Anything else Sanjukta should know?</label><textarea class="input" name="notes" placeholder="Write freely — zero pressure!">${esc(p.notes || '')}</textarea></div>
          <label class="row small" style="padding:12px;background:var(--gold-soft);border-radius:6px;border:1px solid #E2D5BC;">
            <input type="checkbox" name="needs_founder_help" ${p.needs_founder_help ? 'checked' : ''} />
            <span><strong>I'm not sure how to describe my style — please ask Sanjukta to reach out and help me personally.</strong></span>
          </label>
        </div>
        <div class="row">
          <button type="submit" class="btn btn-primary btn-lg">Save My Style Profile</button>
          <span class="xs muted">Reviewed personally by your human stylist — never fed into an AI generator.</span>
        </div>
      </form>
    `;
    el.querySelectorAll('.chip').forEach((c) => { c.onclick = () => c.classList.toggle('active'); });
    el.querySelector('#style-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const getGroup = (n) => [...el.querySelectorAll(`[data-group="${n}"] .chip.active`)].map((c) => c.dataset.val);
      const files = [...(el.querySelector('#sd-inspo-file').files || [])];
      const uploads = await Promise.all(files.map(readFileAsDataURL));
      await api('/api/style-profile', {
        method: 'PUT',
        body: {
          aesthetics: getGroup('aesthetics'), preferred_colors: getGroup('preferred_colors'),
          comfort_preferences: getGroup('comfort_preferences'), preferred_silhouettes: getGroup('preferred_silhouettes'),
          lifestyle_needs: getGroup('lifestyle_needs'), budget_comfort: fd.get('budget_comfort'),
          notes: fd.get('notes'), needs_founder_help: fd.get('needs_founder_help') === 'on',
          inspiration_urls: p.inspiration_urls || [], inspiration_uploads: uploads
        }
      });
      toast('Your personal style profile is saved!', 'success');
    };
    return;
  }

  // ---- DIGITAL WARDROBE ----
  if (section === 'wardrobe') {
    const filter = { q: '', category: 'All', season: 'All', occasion: 'All', collection_id: 'All', favourites: false };
    const draw = async () => {
      const qs = new URLSearchParams();
      if (filter.q) qs.set('q', filter.q);
      if (filter.category !== 'All') qs.set('category', filter.category);
      if (filter.season !== 'All') qs.set('season', filter.season);
      if (filter.occasion !== 'All') qs.set('occasion', filter.occasion);
      if (filter.collection_id !== 'All') qs.set('collection_id', filter.collection_id);
      if (filter.favourites) qs.set('favourites', 'true');

      const [cRes, iRes] = await Promise.all([api('/api/wardrobe/collections'), api('/api/wardrobe/items?' + qs.toString())]);
      const cols = cRes.collections || [];
      const colLimit = cRes.collection_limit || 2;
      const items = iRes.items || [];

      el.innerHTML = `
        <div class="between" style="margin-bottom:18px;">
          <div>
            <span class="eyebrow">Private Digital Closet</span>
            <h2 class="page-title">Digital Wardrobe</h2>
            <p class="small muted" style="margin:0;">Collections used: <strong>${cols.length} / ${colLimit}</strong> on your current plan.</p>
          </div>
          <div class="row">
            <button class="btn btn-sm" id="wd-new-col">+ New Collection</button>
            <button class="btn btn-primary btn-sm" id="wd-add-item">+ Upload Clothing Item</button>
          </div>
        </div>

        <div class="row" style="margin-bottom:14px;">
          <button class="chip ${filter.collection_id === 'All' ? 'active' : ''}" data-col="All">All Items</button>
          ${cols.map((c) => `<button class="chip ${filter.collection_id === c.id ? 'active' : ''}" data-col="${esc(c.id)}">${esc(c.name)} <span class="xs muted">(${esc(c.season)})</span></button>`).join('')}
        </div>

        <div class="card card-muted row" style="margin-bottom:18px;padding:12px;">
          <input class="input" id="wd-search" placeholder="Search title, brand, colour..." value="${esc(filter.q)}" style="max-width:240px;" />
          <select class="input" id="wd-cat" style="max-width:170px;"><option value="All">All Categories</option>${CATEGORIES.map((c) => `<option ${filter.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          <select class="input" id="wd-sea" style="max-width:150px;"><option value="All">All Seasons</option>${SEASONS.map((s) => `<option ${filter.season === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select class="input" id="wd-occ" style="max-width:150px;"><option value="All">All Occasions</option>${OCCASIONS.map((o) => `<option ${filter.occasion === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
          <button class="chip ${filter.favourites ? 'active' : ''}" id="wd-fav-only">♥ Favourites</button>
        </div>

        ${items.length ? `
          <div class="grid grid-4">
            ${items.map((it) => `
              <div class="garment-card">
                <div class="garment-img">
                  <img src="${esc(it.image_url)}" alt="${esc(it.title)}" />
                  <button class="fav-btn" data-fav="${esc(it.id)}" data-cur="${it.is_favourite}" aria-label="Favourite">${it.is_favourite ? '♥' : '♡'}</button>
                </div>
                <div class="garment-body">
                  <strong class="small">${esc(it.title)}</strong>
                  <div class="row" style="gap:4px;"><span class="badge">${esc(it.category)}</span><span class="badge">${esc(it.season)}</span><span class="badge">${esc(it.occasion)}</span></div>
                  <div class="xs muted">${esc(it.color || '')}${it.brand ? ' · ' + esc(it.brand) : ''}</div>
                  <div class="row" style="margin-top:auto;padding-top:6px;">
                    <button class="btn btn-sm" data-edit="${esc(it.id)}">Edit</button>
                    <button class="btn btn-danger btn-sm" data-del="${esc(it.id)}">Delete</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>` : `<div class="empty-state"><h4>Your closet view is empty</h4><p class="small muted">Upload garments individually or adjust your filters.</p></div>`}
      `;

      el.querySelectorAll('[data-col]').forEach((b) => b.onclick = () => { filter.collection_id = b.dataset.col; draw(); });
      el.querySelector('#wd-search').onchange = (e) => { filter.q = e.target.value; draw(); };
      el.querySelector('#wd-cat').onchange = (e) => { filter.category = e.target.value; draw(); };
      el.querySelector('#wd-sea').onchange = (e) => { filter.season = e.target.value; draw(); };
      el.querySelector('#wd-occ').onchange = (e) => { filter.occasion = e.target.value; draw(); };
      el.querySelector('#wd-fav-only').onclick = () => { filter.favourites = !filter.favourites; draw(); };

      el.querySelector('#wd-new-col').onclick = () => openModal('New Wardrobe Collection', `
        <form id="new-col-f" class="stack">
          <div class="field"><label>Collection Name *</label><input class="input" name="name" required placeholder="e.g. Monsoon Essentials" /></div>
          <div class="grid grid-2">
            <div class="field"><label>Season</label><select class="input" name="season">${SEASONS.map((s) => `<option>${s}</option>`).join('')}</select></div>
            <div class="field"><label>Occasion</label><select class="input" name="occasion">${OCCASIONS.map((o) => `<option>${o}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Description</label><input class="input" name="description" /></div>
          <button class="btn btn-primary" type="submit">Create Collection</button>
        </form>
      `, { onMount: (close, body) => {
        body.querySelector('#new-col-f').onsubmit = async (e) => {
          e.preventDefault();
          try { await api('/api/wardrobe/collections', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) }); toast('Collection created!', 'success'); close(); draw(); }
          catch (err) { toast(err.message, 'error'); }
        };
      }});

      const openItemModal = (existing = null) => openModal(existing ? 'Edit Garment' : 'Upload Clothing Item', `
        <form id="item-f" class="stack">
          ${!existing ? `<div class="field"><label>Garment Photograph * (kept strictly private)</label><input type="file" name="photo" accept="image/*" required /></div>` : ''}
          <div class="grid grid-2">
            <div class="field"><label>Item Name *</label><input class="input" name="title" required value="${esc(existing?.title || '')}" placeholder="e.g. White Linen Shirt" /></div>
            <div class="field"><label>Category</label><select class="input" name="category">${CATEGORIES.map((c) => `<option ${existing?.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
          </div>
          <div class="grid grid-3">
            <div class="field"><label>Colour</label><input class="input" name="color" value="${esc(existing?.color || '')}" placeholder="Ivory" /></div>
            <div class="field"><label>Brand</label><input class="input" name="brand" value="${esc(existing?.brand || '')}" /></div>
            <div class="field"><label>Fabric</label><input class="input" name="fabric" value="${esc(existing?.fabric || '')}" /></div>
          </div>
          <div class="grid grid-3">
            <div class="field"><label>Season</label><select class="input" name="season">${SEASONS.map((s) => `<option ${existing?.season === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="field"><label>Occasion</label><select class="input" name="occasion">${OCCASIONS.map((o) => `<option ${existing?.occasion === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
            <div class="field"><label>Collection</label><select class="input" name="collection_id"><option value="">None</option>${cols.map((c) => `<option value="${esc(c.id)}" ${existing?.collection_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Notes for your stylist</label><textarea class="input" name="notes" style="min-height:60px;">${esc(existing?.notes || '')}</textarea></div>
          <button class="btn btn-primary" type="submit">${existing ? 'Save Changes' : 'Add to Digital Wardrobe'}</button>
        </form>
      `, { onMount: (close, body) => {
        body.querySelector('#item-f').onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = Object.fromEntries(fd.entries());
          if (!existing) {
            const file = fd.get('photo');
            if (!file || !file.size) return toast('Please choose a garment photograph.', 'error');
            payload.image_data = await readFileAsDataURL(file);
            delete payload.photo;
            await api('/api/wardrobe/items', { method: 'POST', body: payload });
            toast('Garment uploaded privately to your wardrobe!', 'success');
          } else {
            await api(`/api/wardrobe/items/${existing.id}`, { method: 'PATCH', body: payload });
            toast('Garment updated!', 'success');
          }
          close(); draw();
        };
      }});

      el.querySelector('#wd-add-item').onclick = () => openItemModal();
      el.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openItemModal(items.find((x) => x.id === b.dataset.edit)));
      el.querySelectorAll('[data-fav]').forEach((b) => b.onclick = async () => {
        await api(`/api/wardrobe/items/${b.dataset.fav}`, { method: 'PATCH', body: { is_favourite: b.dataset.cur !== 'true' } });
        draw();
      });
      el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
        await api(`/api/wardrobe/items/${b.dataset.del}`, { method: 'DELETE' });
        toast('Item removed from wardrobe.', 'info'); draw();
      });
    };
    await draw();
    return;
  }

  // ---- STYLING REQUESTS ----
  if (section === 'requests') {
    const rRes = await api('/api/requests');
    const services = bootstrap?.services || [];
    const avail = bootstrap?.availability || {};
    el.innerHTML = `
      <div class="between" style="margin-bottom:20px;">
        <div>
          <span class="eyebrow">Personal Requests</span>
          <h2 class="page-title">Styling Requests</h2>
          <p class="small muted" style="margin:0;">Estimated turnaround — Standard: ${avail.standard_days || 4} days · Priority: ${avail.priority_days || 2} days · Express: ${avail.express_days || 1} day (working hours aware).</p>
        </div>
        <button class="btn btn-primary" id="new-req-btn">+ Submit Styling Request</button>
      </div>
      <div class="stack">
        ${rRes.requests.map((r) => `
          <div class="card">
            <div class="between">
              <div>
                <h3 style="font-size:25px;">${esc(r.title)}</h3>
                <div class="xs muted">${esc(r.service_name)} · ${esc(r.occasion)} · ${esc(r.location)} · Priority: ${esc(r.priority)} · Scheduled due: <strong>${formatDate(r.scheduled_due_date)}</strong></div>
              </div>
              <div class="row">${statusBadge(r.status)}</div>
            </div>
            <p class="small soft" style="margin:10px 0;">${esc(r.requirements)}</p>
            <div class="row xs muted">
              <span><strong>Weather:</strong> ${esc(r.weather || '—')}</span>
              <span><strong>Budget:</strong> ${esc(r.budget || '—')}</span>
              <span><strong>Dress Code:</strong> ${esc(r.dress_code || '—')}</span>
              <span><strong>Revisions used:</strong> ${r.revisions_used || 0}</span>
            </div>
            ${r.founder_notes ? `<div class="notice notice-privacy small" style="margin-top:10px;"><strong>Sanjukta's Note:</strong> ${esc(r.founder_notes)}</div>` : ''}
            <div class="row" style="margin-top:12px;">
              ${r.status === 'Completed' ? `<button class="btn btn-sm" data-rev="${esc(r.id)}">Request Revision</button>` : ''}
              ${!['Completed', 'Cancelled'].includes(r.status) ? `<button class="btn btn-danger btn-sm" data-cancel="${esc(r.id)}">Cancel</button>` : ''}
              <button class="btn btn-ghost btn-sm" data-msg="messages">Message Sanjukta →</button>
            </div>
          </div>
        `).join('') || `<div class="empty-state"><h4>No styling requests yet</h4><p class="small muted">Submit your first request and Sanjukta will review your digital wardrobe personally.</p></div>`}
      </div>
    `;
    el.querySelectorAll('[data-msg]').forEach((b) => b.onclick = () => state.navigate('messages'));
    el.querySelectorAll('[data-rev]').forEach((b) => b.onclick = () => openModal('Request a Personal Revision', `
      <form id="rev-f" class="stack">
        <div class="field"><label>What would you like adjusted?</label><textarea class="input" name="note" required placeholder="e.g. Swap heels for comfortable flats, add a warmer layer..."></textarea></div>
        <button class="btn btn-accent" type="submit">Send Revision Request</button>
      </form>
    `, { onMount: (close, body) => {
      body.querySelector('#rev-f').onsubmit = async (e) => {
        e.preventDefault();
        try { await api(`/api/requests/${b.dataset.rev}`, { method: 'PATCH', body: { action: 'request_revision', note: new FormData(e.target).get('note') } }); toast('Revision requested!', 'success'); close(); renderCustomerView(el, section, state, refreshUser); }
        catch (err) { toast(err.message, 'error'); }
      };
    }}));
    el.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = async () => {
      await api(`/api/requests/${b.dataset.cancel}`, { method: 'PATCH', body: { action: 'cancel' } });
      toast('Request cancelled.', 'info'); renderCustomerView(el, section, state, refreshUser);
    });
    el.querySelector('#new-req-btn').onclick = () => openModal('Submit a Styling Request', `
      <form id="req-f" class="stack">
        <div class="grid grid-2">
          <div class="field"><label>Selected Service *</label><select class="input" name="service_id">${services.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Request Title *</label><input class="input" name="title" required placeholder="e.g. Sister's Mehendi Brunch" /></div>
        </div>
        <div class="grid grid-3">
          <div class="field"><label>Occasion</label><select class="input" name="occasion">${OCCASIONS.map((o) => `<option>${o}</option>`).join('')}</select></div>
          <div class="field"><label>Location</label><input class="input" name="location" placeholder="City, Country" /></div>
          <div class="field"><label>Weather Conditions</label><input class="input" name="weather" placeholder="e.g. Breezy 24°C" /></div>
        </div>
        <div class="grid grid-3">
          <div class="field"><label>Budget</label><input class="input" name="budget" placeholder="Existing closet only" /></div>
          <div class="field"><label>Dress Code</label><input class="input" name="dress_code" placeholder="Smart casual / Festive" /></div>
          <div class="field"><label>Priority</label><select class="input" name="priority"><option value="standard">Standard (${avail.standard_days || 4} days)</option><option value="priority">Priority (${avail.priority_days || 2} days)</option><option value="express">Express (${avail.express_days || 1} day)</option></select></div>
        </div>
        <div class="field"><label>Comfort Preferences</label><input class="input" name="comfort_preferences" placeholder="e.g. No heavy earrings, flat sandals only..." /></div>
        <div class="field"><label>Styling Requirements *</label><textarea class="input" name="requirements" required placeholder="Describe what you'd love Sanjukta to help style..."></textarea></div>
        <div class="field"><label>Inspiration Photos (optional)</label><input type="file" name="inspo" accept="image/*" multiple /></div>
        <div class="field"><label>Additional Comments</label><input class="input" name="comments" /></div>
        <button class="btn btn-primary" type="submit">Submit Styling Request</button>
      </form>
    `, { large: true, onMount: (close, body) => {
      body.querySelector('#req-f').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        const files = [...(body.querySelector('[name="inspo"]').files || [])];
        payload.inspiration_uploads = await Promise.all(files.map(readFileAsDataURL));
        delete payload.inspo;
        try {
          await api('/api/requests', { method: 'POST', body: payload });
          await refreshUser();
          toast('Request submitted to Sanjukta!', 'success');
          close(); renderCustomerView(el, section, state, refreshUser);
        } catch (err) { toast(err.message, 'error'); }
      };
    }});
    return;
  }

  // ---- LOOKBOOKS ----
  if (section === 'lookbooks') {
    const res = await api('/api/lookbooks');
    const items = res.lookbooks || [];
    const cols = res.collections || [];
    el.innerHTML = `
      <div class="between" style="margin-bottom:20px;">
        <div>
          <span class="eyebrow">Personalised Digital Lookbooks</span>
          <h2 class="page-title">Your Lookbooks</h2>
          <p class="small muted" style="margin:0;">Always accessible — even after a recharge plan expires.</p>
        </div>
        <button class="btn btn-sm" id="lb-new-col">+ New Collection</button>
      </div>
      <div class="row" style="margin-bottom:16px;">${cols.map((c) => `<span class="badge badge-gold">${esc(c.name)}</span>`).join('')}</div>
      <div class="grid grid-3">
        ${items.map((l) => `
          <article class="look-card">
            <div class="look-img"><img src="${esc(l.collage_url)}" alt="${esc(l.title)}" /></div>
            <div class="look-body stack" style="gap:8px;">
              <div class="between">
                <h3 style="font-size:22px;">${esc(l.title)}</h3>
                ${l.is_public_sample ? '<span class="badge">Sample</span>' : '<span class="badge badge-accent">For You</span>'}
              </div>
              <p class="small soft" style="margin:0;">${esc(l.styling_instructions)}</p>
              <div class="row" style="gap:6px;margin-top:4px;">
                <button class="btn btn-sm" data-view-lb="${esc(l.id)}">Open</button>
                <button class="btn btn-sm" data-fav-lb="${esc(l.id)}" data-cur="${l.is_favourited}">${l.is_favourited ? '♥ Saved' : '♡ Favourite'}</button>
                <button class="btn btn-sm" data-dl-lb="${esc(l.id)}">Download</button>
              </div>
            </div>
          </article>
        `).join('')}
      </div>
    `;
    el.querySelector('#lb-new-col').onclick = () => openModal('Create Lookbook Collection', `
      <form id="lbc-f" class="stack"><div class="field"><label>Collection Name *</label><input class="input" name="name" required placeholder="e.g. Vacation Edit" /></div><button class="btn btn-primary">Create</button></form>
    `, { onMount: (close, body) => {
      body.querySelector('#lbc-f').onsubmit = async (e) => {
        e.preventDefault();
        await api('/api/lookbooks/collections', { method: 'POST', body: { name: new FormData(e.target).get('name') } });
        toast('Collection created!', 'success'); close(); renderCustomerView(el, section, state, refreshUser);
      };
    }});
    el.querySelectorAll('[data-fav-lb]').forEach((b) => b.onclick = async () => {
      await api(`/api/lookbooks/${b.dataset.favLb}`, { method: 'PATCH', body: { is_favourited: b.dataset.cur !== 'true', is_saved: true } });
      renderCustomerView(el, section, state, refreshUser);
    });
    el.querySelectorAll('[data-dl-lb]').forEach((b) => b.onclick = () => {
      const lb = items.find((x) => x.id === b.dataset.dlLb);
      if (lb) { downloadDataUrl(lb.collage_url, `${lb.title.replace(/[^a-z0-9]+/gi, '-')}.png`); toast('Lookbook image downloaded!', 'success'); }
    });
    el.querySelectorAll('[data-view-lb]').forEach((b) => b.onclick = () => {
      const lb = items.find((x) => x.id === b.dataset.viewLb);
      if (!lb) return;
      openModal(lb.title, `
        <div class="grid grid-2" style="align-items:start;">
          <img src="${esc(lb.collage_url)}" style="border-radius:8px;border:1px solid var(--border);" />
          <div class="stack small">
            <div><strong>Clothing Combination:</strong><div class="row" style="margin-top:4px;">${(lb.garments || []).map((g) => `<span class="badge">${esc(g)}</span>`).join('')}</div></div>
            <div><strong>Styling Instructions:</strong><p class="soft" style="margin:4px 0 0;">${esc(lb.styling_instructions)}</p></div>
            ${lb.footwear_suggestions ? `<div><strong>Footwear:</strong> ${esc(lb.footwear_suggestions)}</div>` : ''}
            ${lb.accessory_suggestions ? `<div><strong>Accessories:</strong> ${esc(lb.accessory_suggestions)}</div>` : ''}
            ${lb.finishing_suggestions ? `<div><strong>Hair & Finishing:</strong> ${esc(lb.finishing_suggestions)}</div>` : ''}
            ${lb.founder_comments ? `<div class="notice notice-privacy"><strong>Sanjukta's Note:</strong> “${esc(lb.founder_comments)}”</div>` : ''}
            ${(lb.shopping_links || []).length ? `<div><strong>Optional Links:</strong> ${lb.shopping_links.map((s) => `<a href="${esc(s.url)}" target="_blank" style="text-decoration:underline;display:block;">${esc(s.label)}</a>`).join('')}</div>` : ''}
            <button class="btn btn-sm" id="lb-share-btn">Copy Share Summary</button>
          </div>
        </div>
      `, { large: true, onMount: () => {
        document.getElementById('lb-share-btn').onclick = () => {
          navigator.clipboard?.writeText(`${lb.title} — ${lb.styling_instructions}`).catch(() => {});
          toast('Look summary copied to clipboard!', 'success');
        };
      }});
    });
    return;
  }

  // ---- MESSAGES (Text, Image, Voice Recording, Document) ----
  if (section === 'messages') {
    await renderMessagingView(el, state);
    return;
  }

  // ---- RECHARGE & PLANS ----
  if (section === 'plans') {
    const [payRes] = await Promise.all([api('/api/payments')]);
    const plans = (bootstrap?.plans || []).filter((p) => !p.is_addon_pack);
    const packs = (bootstrap?.plans || []).filter((p) => p.is_addon_pack);
    const activeCountry = countries.find((c) => c.code === country);

    const openCheckout = (plan) => {
      const pr = priceFor(plan, country, countries);
      openModal(`Checkout — ${plan.name}`, `
        <form id="chk-f" class="stack">
          <div class="notice small"><strong>Sandbox Honesty Mode:</strong> Live Razorpay/Stripe credentials are not set yet. No real money or card details are collected or charged here.</div>
          <div class="between"><span>Country / Currency</span><strong>${esc(activeCountry?.name || country)} (${esc(pr.currency)})</strong></div>
          <div class="between"><span>Independent Price</span><strong style="font-family:var(--font-serif);font-size:30px;">${esc(formatMoney(pr.amount, pr.currency, currencies))}</strong></div>
          <div class="field"><label>Payment Method (${esc(activeCountry?.provider || 'stripe')})</label>
            <select class="input" name="method">${(activeCountry?.payment_methods || ['card']).map((m) => `<option value="${esc(m)}">${esc(m.toUpperCase())}</option>`).join('')}</select>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Promo Code (try FIRSTSTYLE15)</label><input class="input" name="promo_code" placeholder="OPTIONAL" /></div>
            <div class="field"><label>Gift Card Code</label><input class="input" name="gift_card_code" placeholder="PFF-XXXX" /></div>
          </div>
          ${plan.supports_auto_renew ? `<label class="row small"><input type="checkbox" name="auto_renew" /> Enable optional auto-renew reminder (live billing requires provider setup)</label>` : ''}
          <button class="btn btn-accent btn-block" type="submit">Review Authorization</button>
          <div id="chk-confirm"></div>
        </form>
      `, { onMount: (close, body) => {
        body.querySelector('#chk-f').onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = { plan_id: plan.id, country_code: country, method: fd.get('method'), promo_code: fd.get('promo_code'), gift_card_code: fd.get('gift_card_code'), auto_renew: fd.get('auto_renew') === 'on' };
          try {
            const res = await api('/api/subscriptions/checkout', { method: 'POST', body: payload });
            if (res.requires_confirmation) {
              body.querySelector('#chk-confirm').innerHTML = `
                <div class="card card-muted stack" style="margin-top:8px;">
                  <div class="small">${esc(res.message)}</div>
                  <div class="xs">Gross: ${res.summary.gross} ${res.summary.currency} · Discount: -${res.summary.discount} · Gift: -${res.summary.gift_deduction} · <strong>Net: ${res.summary.net} ${res.summary.currency}</strong></div>
                  <button type="button" class="btn btn-primary" id="confirm-sbx-btn">Record Sandbox Test Authorization</button>
                </div>`;
              body.querySelector('#confirm-sbx-btn').onclick = async () => {
                await api('/api/subscriptions/checkout', { method: 'POST', body: { ...payload, confirm_sandbox: true } });
                await refreshUser();
                toast('Sandbox recharge activated for testing!', 'success');
                close(); renderCustomerView(el, section, state, refreshUser);
              };
            } else {
              await refreshUser(); toast('Plan activated!', 'success'); close(); renderCustomerView(el, section, state, refreshUser);
            }
          } catch (err) { toast(err.message, 'error'); }
        };
      }});
    };

    el.innerHTML = `
      <div class="between" style="margin-bottom:18px;">
        <div>
          <span class="eyebrow">Telecom-Style Flexible Validity</span>
          <h2 class="page-title">Recharge & Plans</h2>
          <p class="small muted" style="margin:0;">Independent pricing for <strong>${esc(activeCountry?.name || country)}</strong>. Expired plans keep your lookbooks & saved outfits safe.</p>
        </div>
        <button class="btn btn-sm" id="buy-gc-btn">Buy a Gift Card</button>
      </div>
      <div class="grid grid-3" style="margin-bottom:24px;">
        ${plans.map((p) => {
          const pr = priceFor(p, country, countries);
          return `<div class="card plan-card ${p.is_featured ? 'featured' : ''}">
            <span class="plan-days">${p.validity_days} Days</span>
            <h3 style="font-size:25px;margin-top:4px;">${esc(p.name)}</h3>
            <div class="plan-price">${esc(formatMoney(pr.amount, pr.currency, currencies))}</div>
            <ul class="plan-list"><li>${p.request_limit} ${p.request_limit === 1 ? 'request' : 'requests'} · ${p.revision_limit} ${p.revision_limit === 1 ? 'revision' : 'revisions'}</li><li>${p.collection_limit} collections</li>${(p.benefits || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
            <button class="btn ${p.is_featured ? 'btn-accent' : 'btn-primary'} btn-block" data-buy="${esc(p.id)}">Choose Plan</button>
          </div>`;
        }).join('')}
      </div>
      <h3 style="font-size:26px;margin-bottom:12px;">Add-On Service Packs</h3>
      <div class="grid grid-2" style="margin-bottom:24px;">
        ${packs.map((pk) => {
          const pr = priceFor(pk, country, countries);
          return `<div class="card between"><div><strong>${esc(pk.name)}</strong><div class="xs muted">${esc(pk.description)}</div></div><button class="btn btn-sm" data-buy="${esc(pk.id)}">${esc(formatMoney(pr.amount, pr.currency, currencies))}</button></div>`;
        }).join('')}
      </div>
      <div class="card">
        <h3 style="font-size:24px;margin-bottom:10px;">Your Purchase History</h3>
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Item</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead><tbody>
          ${payRes.payments.map((p) => `<tr><td>${formatDate(p.created_at)}</td><td>${esc(p.item_type)}</td><td>${esc(p.provider)} · ${esc(p.method || 'card')}</td><td>${esc(formatMoney(p.net_amount, p.currency_code, currencies))}</td><td>${statusBadge(p.status)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No transactions yet.</td></tr>'}
        </tbody></table></div>
      </div>
    `;
    el.querySelectorAll('[data-buy]').forEach((b) => b.onclick = () => openCheckout((bootstrap.plans || []).find((p) => p.id === b.dataset.buy)));
    el.querySelector('#buy-gc-btn').onclick = () => openModal('Purchase a Paid Gift Card', `
      <form id="gc-buy-f" class="stack">
        <div class="grid grid-2">
          <div class="field"><label>Amount</label><input class="input" type="number" name="amount" required min="10" value="2500" /></div>
          <div class="field"><label>Currency</label><select class="input" name="currency_code">${currencies.map((c) => `<option ${c.code === user.preferred_currency ? 'selected' : ''}>${c.code}</option>`).join('')}</select></div>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>Recipient Name</label><input class="input" name="recipient_name" required /></div>
          <div class="field"><label>Recipient Email</label><input class="input" type="email" name="recipient_email" required /></div>
        </div>
        <div class="field"><label>Personal Note</label><textarea class="input" name="message" style="min-height:60px;"></textarea></div>
        <button class="btn btn-accent">Create Gift Card (Sandbox)</button>
      </form>
    `, { onMount: (close, body) => {
      body.querySelector('#gc-buy-f').onsubmit = async (e) => {
        e.preventDefault();
        const res = await api('/api/gift-cards/buy', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        toast(`Gift card created: ${res.gift_card.code}`, 'success'); close(); renderCustomerView(el, section, state, refreshUser);
      };
    }});
    return;
  }

  // ---- REVIEWS & PRIVATE FEEDBACK ----
  if (section === 'reviews') {
    const res = await api('/api/reviews');
    el.innerHTML = `
      <span class="eyebrow">Share Your Experience</span>
      <h2 class="page-title" style="margin-bottom:18px;">Reviews & Private Feedback</h2>
      <div class="grid grid-2" style="align-items:start;">
        <form id="rev-submit-f" class="card stack">
          <h3 style="font-size:24px;">Leave Feedback</h3>
          <div class="field"><label>Star Rating</label><select class="input" name="rating"><option value="5">★★★★★ (5)</option><option value="4">★★★★☆ (4)</option><option value="3">★★★☆☆ (3)</option><option value="2">★★☆☆☆ (2)</option><option value="1">★☆☆☆☆ (1)</option></select></div>
          <div class="field"><label>Public Review (optional — moderated before publishing)</label><textarea class="input" name="public_review" placeholder="How did styling make you feel?"></textarea></div>
          <div class="field"><label>Private Feedback for Sanjukta (NEVER made public)</label><textarea class="input" name="private_feedback" placeholder="Honest thoughts strictly between you and Sanjukta..."></textarea></div>
          <button class="btn btn-primary" type="submit">Submit Feedback</button>
        </form>
        <div class="stack">
          ${res.reviews.map((r) => `
            <div class="card">
              <div class="between"><span style="color:var(--gold);">${'★'.repeat(r.rating)}</span>${statusBadge(r.is_published ? 'approved' : 'pending')}</div>
              <p class="small soft" style="margin:8px 0 4px;">${esc(r.public_review || '(Private feedback only)')}</p>
              ${r.user_id === user.id && r.private_feedback ? `<p class="xs muted"><em>Private note sent: ${esc(r.private_feedback)}</em></p>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `;
    el.querySelector('#rev-submit-f').onsubmit = async (e) => {
      e.preventDefault();
      await api('/api/reviews', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      toast('Thank you! Review submitted for moderation; private feedback stays strictly private.', 'success');
      renderCustomerView(el, section, state, refreshUser);
    };
    return;
  }

  // ---- NOTIFICATIONS ----
  if (section === 'notifications') {
    const res = await api('/api/notifications');
    el.innerHTML = `
      <div class="between" style="margin-bottom:18px;">
        <h2 class="page-title">Notifications</h2>
        <button class="btn btn-sm" id="n-read-all">Mark all read</button>
      </div>
      <div class="stack">
        ${res.notifications.map((n) => `
          <div class="card ${n.is_read ? '' : 'card-muted'}" style="border-left:${n.is_read ? '1px solid var(--border)' : '3px solid var(--accent)'};">
            <div class="between"><strong>${esc(n.title)}</strong><span class="xs muted">${formatDate(n.created_at)} · ${formatTime(n.created_at)}</span></div>
            <p class="small soft" style="margin:4px 0 0;">${esc(n.body)}</p>
          </div>
        `).join('') || '<div class="empty-state"><h4>All caught up</h4></div>'}
      </div>
    `;
    el.querySelector('#n-read-all').onclick = async () => { await api('/api/notifications/read-all', { method: 'POST' }); toast('Marked all notifications read.', 'info'); renderCustomerView(el, section, state, refreshUser); };
    return;
  }

  // ---- ACCOUNT & PRIVACY ----
  if (section === 'settings') {
    el.innerHTML = `
      <span class="eyebrow">Privacy First</span>
      <h2 class="page-title" style="margin-bottom:18px;">Account & Privacy Settings</h2>
      <div class="grid grid-2" style="align-items:start;">
        <form id="prof-f" class="card stack">
          <h3 style="font-size:24px;">Profile & Preferences</h3>
          <div class="field"><label>Full Name</label><input class="input" name="name" value="${esc(user.name)}" /></div>
          <div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(user.phone || '')}" /></div>
          <div class="grid grid-2">
            <div class="field"><label>Country</label><select class="input" name="country_code">${countries.map((c) => `<option value="${esc(c.code)}" ${user.country_code === c.code ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Language</label><select class="input" name="preferred_language"><option value="en" ${user.preferred_language === 'en' ? 'selected' : ''}>English</option><option value="hi" ${user.preferred_language === 'hi' ? 'selected' : ''}>हिन्दी</option></select></div>
          </div>
          <div class="field"><label>Lifestyle Notes</label><textarea class="input" name="lifestyle_notes">${esc(user.lifestyle_notes || '')}</textarea></div>
          <button class="btn btn-primary" type="submit">Save Profile</button>
        </form>
        <div class="stack">
          <div class="card stack">
            <h3 style="font-size:24px;">Photo Consent Safeguard</h3>
            <div class="notice notice-privacy xs">Your wardrobe photographs are NEVER used in public portfolios or marketing unless you explicitly opt in below. You may revoke consent anytime — it is never a condition of receiving styling.</div>
            <label class="row small">
              <input type="checkbox" id="mkt-consent" ${user.marketing_photo_consent ? 'checked' : ''} />
              <span>Optional: Allow anonymous use of approved outfit boards in studio portfolio</span>
            </label>
          </div>
          <div class="card stack">
            <h3 style="font-size:24px;">Data Rights</h3>
            <button class="btn btn-sm" id="export-data-btn">Export My Account Data (JSON)</button>
            <button class="btn btn-danger btn-sm" id="del-acct-btn">Permanently Delete My Account</button>
          </div>
        </div>
      </div>
    `;
    el.querySelector('#prof-f').onsubmit = async (e) => {
      e.preventDefault();
      await api('/api/profile', { method: 'PUT', body: Object.fromEntries(new FormData(e.target).entries()) });
      await refreshUser(); toast('Profile updated!', 'success');
    };
    el.querySelector('#mkt-consent').onchange = async (e) => {
      await api('/api/profile', { method: 'PATCH', body: { marketing_photo_consent: e.target.checked } });
      await refreshUser(); toast(e.target.checked ? 'Optional consent recorded.' : 'Marketing consent revoked.', 'info');
    };
    el.querySelector('#export-data-btn').onclick = async () => {
      const data = await api('/api/account/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      downloadDataUrl(URL.createObjectURL(blob), 'passion-for-fashion-my-data.json');
      toast('Data export downloaded!', 'success');
    };
    el.querySelector('#del-acct-btn').onclick = async () => {
      if (!confirm('Permanently delete your account and wardrobe photographs? This cannot be undone.')) return;
      await api('/api/account', { method: 'DELETE' });
      toast('Account deleted.', 'info'); state.logout();
    };
  }
}

export async function renderMessagingView(el, state) {
  const cRes = await api('/api/conversations');
  let convs = cRes.conversations || [];
  let activeId = convs[0]?.id || null;
  let recorder = null;
  let chunks = [];

  const draw = async () => {
    const mRes = activeId ? await api(`/api/conversations/${activeId}/messages`) : { messages: [] };
    el.innerHTML = `
      <div class="between" style="margin-bottom:16px;">
        <div><span class="eyebrow">Direct Communication</span><h2 class="page-title">Messages</h2></div>
        ${state.user.role === 'customer' ? `<button class="btn btn-sm btn-primary" id="new-conv-btn">+ New Thread</button>` : ''}
      </div>
      <div class="chat-layout">
        <div class="chat-list">
          ${convs.map((c) => `
            <div class="chat-thread ${c.id === activeId ? 'active' : ''}" data-conv="${esc(c.id)}">
              <div class="between"><strong class="small">${esc(state.user.role === 'founder' ? c.customer_name : c.subject)}</strong>${c.unread ? `<span class="badge badge-accent">${c.unread}</span>` : ''}</div>
              <div class="xs muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${esc(c.last_message?.body || c.subject)}</div>
            </div>
          `).join('') || `<div class="small muted" style="padding:20px;">No conversations yet.</div>`}
        </div>
        <div class="chat-main">
          <div class="chat-messages" id="chat-msgs">
            ${mRes.messages.map((m) => `
              <div class="bubble ${m.sender_id === state.user.id ? 'mine' : ''}">
                ${m.message_type === 'image' && m.attachment_url ? `<img src="${esc(m.attachment_url)}" style="max-width:220px;border-radius:6px;margin-bottom:6px;" />` : ''}
                ${m.message_type === 'voice' && m.attachment_url ? `<audio controls src="${esc(m.attachment_url)}" style="max-width:230px;"></audio>` : ''}
                ${m.message_type === 'document' && m.attachment_url ? `<a href="${esc(m.attachment_url)}" download="${esc(m.attachment_name || 'file')}" style="text-decoration:underline;">📎 ${esc(m.attachment_name || 'Document')}</a>` : ''}
                ${m.body ? `<div>${esc(m.body)}</div>` : ''}
                <div class="bubble-meta"><span>${formatTime(m.created_at)}</span><span>${m.sender_id === state.user.id ? (m.is_read ? 'Read' : 'Sent') : ''}</span></div>
              </div>
            `).join('') || `<div class="muted small" style="margin:auto;">Start the conversation below.</div>`}
          </div>
          ${activeId ? `
            <form class="chat-compose" id="chat-form">
              <label class="btn btn-sm" title="Share image" style="cursor:pointer;">📷<input type="file" id="chat-img" accept="image/*" hidden /></label>
              <label class="btn btn-sm" title="Share document" style="cursor:pointer;">📎<input type="file" id="chat-doc" accept=".pdf,.txt,.doc,.docx" hidden /></label>
              <button type="button" class="btn btn-sm" id="chat-voice" title="Record voice note">🎙</button>
              <input class="input" id="chat-input" placeholder="Write a message..." style="flex:1;min-width:160px;" />
              <button class="btn btn-primary btn-sm" type="submit">Send</button>
            </form>` : ''}
        </div>
      </div>
    `;
    const box = el.querySelector('#chat-msgs');
    if (box) box.scrollTop = box.scrollHeight;

    el.querySelectorAll('[data-conv]').forEach((t) => t.onclick = () => { activeId = t.dataset.conv; draw(); });
    el.querySelector('#new-conv-btn')?.addEventListener('click', async () => {
      const res = await api('/api/conversations', { method: 'POST', body: { subject: 'Direct Question for Sanjukta' } });
      convs = [{ ...res.conversation, customer_name: state.user.name, unread: 0 }, ...convs];
      activeId = res.conversation.id; draw();
    });
    el.querySelector('#chat-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = el.querySelector('#chat-input');
      if (!inp.value.trim()) return;
      await api(`/api/conversations/${activeId}/messages`, { method: 'POST', body: { message_type: 'text', body: inp.value.trim() } });
      draw();
    });
    el.querySelector('#chat-img')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const data = await readFileAsDataURL(f);
      await api(`/api/conversations/${activeId}/messages`, { method: 'POST', body: { message_type: 'image', attachment_data: data, attachment_name: f.name } });
      draw();
    });
    el.querySelector('#chat-doc')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const data = await readFileAsDataURL(f);
      await api(`/api/conversations/${activeId}/messages`, { method: 'POST', body: { message_type: 'document', attachment_data: data, attachment_name: f.name, body: f.name } });
      draw();
    });
    el.querySelector('#chat-voice')?.addEventListener('click', async (e) => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop(); e.target.textContent = '🎙'; return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (ev) => chunks.push(ev.data);
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: 'audio/webm' });
          const data = await readFileAsDataURL(blob);
          await api(`/api/conversations/${activeId}/messages`, { method: 'POST', body: { message_type: 'voice', attachment_data: data, attachment_name: 'voice-note.webm' } });
          draw();
        };
        recorder.start();
        e.target.textContent = '⏹ Stop';
        toast('Recording voice note — click Stop to send.', 'info');
      } catch {
        toast('Microphone access unavailable in this browser.', 'error');
      }
    });
  };
  await draw();
}
