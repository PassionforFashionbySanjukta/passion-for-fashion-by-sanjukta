/**
 * Founder Visual Styling Studio — Genuine HTML5 Canvas Outfit Flat-Lay Editor
 * Supports: Garment upload, customer wardrobe palette, client-side flood-fill
 * background removal (with tolerance & feather edge refinement), manual eraser brush,
 * transparent PNG cutouts, drag & drop, resize, rotate, crop, opacity, layer ordering,
 * text insertion, background customization, templates, undo/redo, save drafts,
 * duplicate designs, external collage upload, export PNG, publish directly to lookbook!
 */
import { api, readFileAsDataURL, downloadDataUrl } from './api.js';
import { esc, toast, openModal } from './ui.js';

const TEMPLATES = {
  'editorial-vertical': {
    label: 'Editorial Flat-Lay',
    bg: '#F7F4EE',
    slots: [
      { x: 185, y: 40, w: 230, h: 230, rotation: 0 },
      { x: 185, y: 265, w: 225, h: 270, rotation: 0 },
      { x: 425, y: 310, w: 140, h: 140, rotation: 4 },
      { x: 205, y: 530, w: 185, h: 115, rotation: -2 }
    ]
  },
  'layered-duo': {
    label: 'Layered Blazer Duo',
    bg: '#F1EAE0',
    slots: [
      { x: 95, y: 65, w: 215, h: 215, rotation: -3 },
      { x: 300, y: 80, w: 215, h: 215, rotation: 4 },
      { x: 190, y: 295, w: 215, h: 260, rotation: 0 },
      { x: 415, y: 460, w: 155, h: 105, rotation: 3 }
    ]
  },
  'gallery-minimal': {
    label: 'Pure Gallery White',
    bg: '#FFFFFF',
    slots: [
      { x: 120, y: 70, w: 180, h: 180, rotation: 0 },
      { x: 325, y: 70, w: 180, h: 180, rotation: 0 },
      { x: 120, y: 290, w: 180, h: 210, rotation: 0 },
      { x: 325, y: 290, w: 180, h: 210, rotation: 0 }
    ]
  }
};

function removeBackgroundAuto(imgEl, tolerance = 32, feather = 16) {
  const w = imgEl.naturalWidth || imgEl.width;
  const h = imgEl.naturalHeight || imgEl.height;
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const off = document.createElement('canvas');
  off.width = cw; off.height = ch;
  const ctx = off.getContext('2d');
  ctx.drawImage(imgEl, 0, 0, cw, ch);
  const imgData = ctx.getImageData(0, 0, cw, ch);
  const d = imgData.data;

  // Sample average corner background colour
  const corners = [0, (cw - 1) * 4, ((ch - 1) * cw) * 4, ((ch - 1) * cw + cw - 1) * 4];
  let br = 0, bg = 0, bb = 0;
  for (const idx of corners) { br += d[idx]; bg += d[idx + 1]; bb += d[idx + 2]; }
  br /= 4; bg /= 4; bb /= 4;

  const dist = (i) => Math.hypot(d[i] - br, d[i + 1] - bg, d[i + 2] - bb);
  const visited = new Uint8Array(cw * ch);
  const queue = new Int32Array(cw * ch);
  let head = 0, tail = 0;
  const push = (x, y) => {
    const p = y * cw + x;
    if (visited[p]) return;
    visited[p] = 1;
    queue[tail++] = p;
  };
  for (let x = 0; x < cw; x++) { push(x, 0); push(x, ch - 1); }
  for (let y = 0; y < ch; y++) { push(0, y); push(cw - 1, y); }

  const hardT = tolerance;
  const softT = tolerance + feather;
  while (head < tail) {
    const p = queue[head++];
    const i = p * 4;
    const dd = dist(i);
    if (dd <= hardT) {
      d[i + 3] = 0;
      const x = p % cw, y = (p - x) / cw;
      if (x > 0) push(x - 1, y);
      if (x < cw - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < ch - 1) push(x, y + 1);
    } else if (dd <= softT) {
      const alpha = Math.round(((dd - hardT) / Math.max(1, feather)) * 255);
      d[i + 3] = Math.min(d[i + 3], alpha);
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return off.toDataURL('image/png');
}

export async function mountStylingStudio(container, { customers = [], requests = [], boards = [], initialCustomerId = '', initialRequestId = '', apiConfigured = false, onPublished }) {
  const defaultCust = initialCustomerId || customers[0]?.id || '';
  const state = {
    boardId: null,
    title: 'Untitled Outfit Board',
    customerId: defaultCust,
    requestId: initialRequestId || '',
    bg: '#F7F4EE',
    layers: [],
    selectedId: null,
    history: [],
    redo: [],
    eraserMode: false,
    eraserSize: 22,
    wardrobe: [],
    boards: [...boards],
    imgCache: new Map(),
    drag: null
  };

  if (boards.length && !initialRequestId) {
    const first = boards[0];
    state.boardId = first.id;
    state.title = first.title;
    state.customerId = first.customer_id || defaultCust;
    state.requestId = first.request_id || '';
    state.bg = first.canvas_bg || '#F7F4EE';
    state.layers = JSON.parse(JSON.stringify(first.layers_json || []));
  }

  const pushHistory = () => {
    state.history.push(JSON.stringify({ bg: state.bg, layers: state.layers }));
    if (state.history.length > 30) state.history.shift();
    state.redo = [];
  };

  const loadImage = (src) => new Promise((resolve) => {
    if (state.imgCache.has(src)) return resolve(state.imgCache.get(src));
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => { state.imgCache.set(src, im); resolve(im); };
    im.onerror = () => resolve(null);
    im.src = src;
  });

  const loadWardrobe = async (cid) => {
    if (!cid) { state.wardrobe = []; return; }
    try {
      const res = await api(`/api/wardrobe/items?user_id=${encodeURIComponent(cid)}`);
      state.wardrobe = res.items || [];
    } catch { state.wardrobe = []; }
  };

  await loadWardrobe(state.customerId);

  const renderShell = () => {
    container.innerHTML = `
      <div class="between" style="margin-bottom:16px;">
        <div>
          <span class="eyebrow">Founder Visual Styling Studio</span>
          <h2 class="page-title">Compose Outfit Flat-Lays</h2>
          <p class="small muted" style="margin:0;">Select a customer's garments, cut out backgrounds cleanly (local auto-cutout + manual eraser brush), layer them, export PNG, or publish directly to their Lookbook.</p>
        </div>
        <div class="row">
          <button class="btn btn-sm" id="st-undo">↶ Undo</button>
          <button class="btn btn-sm" id="st-redo">↷ Redo</button>
          <button class="btn btn-sm" id="st-dup">Duplicate</button>
          <button class="btn btn-sm" id="st-save">Save Draft</button>
          <button class="btn btn-sm" id="st-export">Export PNG</button>
          <button class="btn btn-accent btn-sm" id="st-publish">Publish to Lookbook</button>
        </div>
      </div>

      <div class="studio-shell">
        <!-- LEFT: Wardrobe & Assets -->
        <aside class="studio-panel stack">
          <div class="field">
            <label>Board Title</label>
            <input class="input" id="st-title" value="${esc(state.title)}" />
          </div>
          <div class="field">
            <label>Customer Wardrobe</label>
            <select class="input" id="st-customer">
              ${customers.map((c) => `<option value="${esc(c.id)}" ${c.id === state.customerId ? 'selected' : ''}>${esc(c.name)} (${esc(c.country_code)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Link Styling Request (optional)</label>
            <select class="input" id="st-request">
              <option value="">None / standalone</option>
              ${requests.filter((r) => !state.customerId || r.user_id === state.customerId).map((r) => `<option value="${esc(r.id)}" ${r.id === state.requestId ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}
            </select>
          </div>
          <div class="row">
            <label class="btn btn-sm btn-block" style="cursor:pointer;">+ Upload Garment Photo<input type="file" id="st-upload-garment" accept="image/*" hidden /></label>
            <label class="btn btn-sm btn-block" style="cursor:pointer;">+ Upload External Collage<input type="file" id="st-upload-collage" accept="image/*" hidden /></label>
          </div>
          <div>
            <span class="xs muted" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:600;">Customer Garments (${state.wardrobe.length})</span>
            <div class="grid grid-2" style="gap:8px;margin-top:8px;" id="st-wardrobe-grid"></div>
          </div>
          <div class="divider" style="margin:6px 0;"></div>
          <div>
            <span class="xs muted" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:600;">Saved Drafts (${state.boards.length})</span>
            <div class="stack" style="gap:6px;margin-top:6px;">
              ${state.boards.map((b) => `<button class="btn btn-sm" style="justify-content:flex-start;overflow:hidden;text-overflow:ellipsis;" data-load-board="${esc(b.id)}">${esc(b.title)}</button>`).join('') || '<span class="xs muted">No saved drafts yet.</span>'}
            </div>
          </div>
        </aside>

        <!-- CENTER: Interactive Canvas -->
        <section class="studio-canvas-wrap">
          <div class="row" style="width:100%;justify-content:space-between;">
            <div class="row">
              <button class="chip" id="st-add-text">+ Add Text</button>
              <button class="chip ${state.eraserMode ? 'active' : ''}" id="st-eraser-toggle">Manual Eraser</button>
              ${Object.entries(TEMPLATES).map(([k, t]) => `<button class="btn btn-sm" data-tpl="${k}">${esc(t.label)}</button>`).join('')}
            </div>
            <div class="row">
              <span class="xs muted">Canvas BG:</span>
              ${['#F7F4EE', '#FFFFFF', '#F1EAE0', '#ECE5EC', '#E7ECE9', '#1E1B18'].map((hex) => `
                <button data-bg="${hex}" title="${hex}" style="width:20px;height:20px;border-radius:50%;border:1px solid #999;background:${hex};cursor:pointer;"></button>
              `).join('')}
              <input type="color" id="st-bg-picker" value="${esc(state.bg)}" style="width:26px;height:22px;border:none;padding:0;background:none;cursor:pointer;" />
            </div>
          </div>
          <canvas id="studio-canvas" width="600" height="720"></canvas>
          <span class="xs muted">${state.eraserMode ? 'Eraser active: drag directly over the selected garment to manually erase stray pixels. Toggle off to move layers.' : 'Tip: Click any garment to select it, drag to arrange, and use the right panel for background removal, edge refinement, cropping, rotation & layers.'}</span>
        </section>

        <!-- RIGHT: Inspector & Layers -->
        <aside class="studio-panel stack">
          <div id="st-inspector"></div>
          <div class="divider" style="margin:6px 0;"></div>
          <div>
            <span class="xs muted" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:600;">Layers (top to bottom)</span>
            <div id="st-layers" style="margin-top:8px;"></div>
          </div>
          <div class="notice xs">
            <strong>Background Removal:</strong> Built-in client-side corner-flood cutout + feather refinement + manual eraser work offline. ${apiConfigured ? 'External API is configured.' : 'Optional external API (<code>REMOVE_BG_API_KEY</code>) can be added in backend config for complex busy photos.'}
          </div>
        </aside>
      </div>
    `;
    renderWardrobeGrid();
    renderLayers();
    renderInspector();
    drawCanvas();
    bindStudioEvents();
  };

  const renderWardrobeGrid = () => {
    const grid = container.querySelector('#st-wardrobe-grid');
    if (!grid) return;
    if (!state.wardrobe.length) {
      grid.innerHTML = `<div class="xs muted" style="grid-column:1/-1;">No garments uploaded for this customer yet. Upload one above!</div>`;
      return;
    }
    grid.innerHTML = state.wardrobe.map((w) => `
      <div class="studio-thumb" data-add-item="${esc(w.id)}" title="Click to add ${esc(w.title)}">
        <img src="${esc(w.cutout_url || w.image_url)}" alt="${esc(w.title)}" />
        <div class="xs" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px;">${esc(w.title)}</div>
      </div>
    `).join('');
    grid.querySelectorAll('[data-add-item]').forEach((el) => {
      el.onclick = () => {
        const it = state.wardrobe.find((x) => x.id === el.dataset.addItem);
        if (!it) return;
        pushHistory();
        const maxZ = state.layers.reduce((m, l) => Math.max(m, l.zIndex || 0), 0);
        const nl = { id: 'l-' + Date.now().toString(36), type: 'image', name: it.title, src: it.cutout_url || it.image_url, x: 180 + (Math.random() * 40 - 20), y: 140 + (Math.random() * 40 - 20), w: 210, h: 210, rotation: 0, opacity: 1, cropInset: 0, zIndex: maxZ + 1 };
        state.layers.push(nl);
        state.selectedId = nl.id;
        renderLayers(); renderInspector(); drawCanvas();
      };
    });
  };

  const renderLayers = () => {
    const box = container.querySelector('#st-layers');
    if (!box) return;
    const sorted = [...state.layers].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));
    if (!sorted.length) { box.innerHTML = `<div class="xs muted">Canvas is empty. Click a garment on the left.</div>`; return; }
    box.innerHTML = sorted.map((l) => `
      <div class="layer-row ${l.id === state.selectedId ? 'active' : ''}" data-sel-layer="${esc(l.id)}">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${l.type === 'text' ? 'T · ' : '◻ · '}${esc(l.name || l.text || 'Layer')}</span>
        <span class="xs muted">z${l.zIndex || 0}</span>
      </div>
    `).join('');
    box.querySelectorAll('[data-sel-layer]').forEach((r) => {
      r.onclick = () => { state.selectedId = r.dataset.selLayer; renderLayers(); renderInspector(); drawCanvas(); };
    });
  };

  const renderInspector = () => {
    const box = container.querySelector('#st-inspector');
    if (!box) return;
    const l = state.layers.find((x) => x.id === state.selectedId);
    if (!l) {
      box.innerHTML = `<span class="xs muted" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:600;">Layer Tools</span><p class="xs muted" style="margin-top:8px;">Select any layer on the canvas to resize, rotate, crop, remove background, refine edges, reorder, or delete.</p>`;
      return;
    }
    box.innerHTML = `
      <div class="between" style="margin-bottom:8px;">
        <span class="xs muted" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:600;">Selected Layer</span>
        <button class="btn btn-danger btn-sm" id="ins-del">Delete</button>
      </div>
      <div class="stack" style="gap:10px;">
        <div class="row" style="gap:6px;">
          <button class="btn btn-sm" id="ins-fwd">Bring Forward</button>
          <button class="btn btn-sm" id="ins-bwd">Send Back</button>
        </div>
        ${l.type === 'text' ? `
          <div class="field"><label>Text</label><input class="input" id="ins-text" value="${esc(l.text || '')}" /></div>
          <div class="grid grid-2">
            <div class="field"><label>Font Size</label><input class="input" type="number" id="ins-fsize" value="${l.fontSize || 26}" min="12" max="90" /></div>
            <div class="field"><label>Color</label><input class="input" type="color" id="ins-color" value="${esc(l.color || '#1E1B18')}" style="height:38px;padding:2px;" /></div>
          </div>
        ` : `
          <div class="field"><label>Scale Width (${Math.round(l.w)}px)</label><input type="range" id="ins-w" min="40" max="580" value="${Math.round(l.w)}" /></div>
          <div class="field"><label>Scale Height (${Math.round(l.h)}px)</label><input type="range" id="ins-h" min="40" max="680" value="${Math.round(l.h)}" /></div>
          <div class="field"><label>Rotate (${Math.round(l.rotation || 0)}°)</label><input type="range" id="ins-rot" min="-180" max="180" value="${Math.round(l.rotation || 0)}" /></div>
          <div class="field"><label>Crop Inset (${Math.round((l.cropInset || 0) * 100)}%)</label><input type="range" id="ins-crop" min="0" max="35" value="${Math.round((l.cropInset || 0) * 100)}" /></div>
          <div class="field"><label>Opacity (${Math.round((l.opacity ?? 1) * 100)}%)</label><input type="range" id="ins-op" min="10" max="100" value="${Math.round((l.opacity ?? 1) * 100)}" /></div>
          <div class="divider" style="margin:4px 0;"></div>
          <span class="xs muted" style="font-weight:600;text-transform:uppercase;letter-spacing:0.08em;">Background Cutout & Refinement</span>
          <div class="field"><label>Tolerance (<span id="bg-tol-val">32</span>)</label><input type="range" id="bg-tol" min="8" max="90" value="32" /></div>
          <div class="field"><label>Edge Feather (<span id="bg-fth-val">16</span>)</label><input type="range" id="bg-fth" min="2" max="45" value="16" /></div>
          <button class="btn btn-primary btn-sm" id="ins-rm-bg">✦ Remove Background (PNG)</button>
          <div class="field"><label>Manual Eraser Size (${state.eraserSize}px)</label><input type="range" id="ins-eraser-sz" min="6" max="60" value="${state.eraserSize}" /></div>
        `}
      </div>
    `;

    box.querySelector('#ins-del').onclick = () => {
      pushHistory();
      state.layers = state.layers.filter((x) => x.id !== l.id);
      state.selectedId = null;
      renderLayers(); renderInspector(); drawCanvas();
    };
    box.querySelector('#ins-fwd').onclick = () => { pushHistory(); l.zIndex = (l.zIndex || 0) + 2; renderLayers(); drawCanvas(); };
    box.querySelector('#ins-bwd').onclick = () => { pushHistory(); l.zIndex = Math.max(0, (l.zIndex || 0) - 2); renderLayers(); drawCanvas(); };

    if (l.type === 'text') {
      box.querySelector('#ins-text').oninput = (e) => { l.text = e.target.value; l.name = e.target.value; drawCanvas(); };
      box.querySelector('#ins-fsize').oninput = (e) => { l.fontSize = Number(e.target.value); drawCanvas(); };
      box.querySelector('#ins-color').oninput = (e) => { l.color = e.target.value; drawCanvas(); };
    } else {
      box.querySelector('#ins-w').oninput = (e) => { l.w = Number(e.target.value); drawCanvas(); };
      box.querySelector('#ins-h').oninput = (e) => { l.h = Number(e.target.value); drawCanvas(); };
      box.querySelector('#ins-rot').oninput = (e) => { l.rotation = Number(e.target.value); drawCanvas(); };
      box.querySelector('#ins-crop').oninput = (e) => { l.cropInset = Number(e.target.value) / 100; drawCanvas(); };
      box.querySelector('#ins-op').oninput = (e) => { l.opacity = Number(e.target.value) / 100; drawCanvas(); };
      const tolEl = box.querySelector('#bg-tol');
      const fthEl = box.querySelector('#bg-fth');
      tolEl.oninput = () => { box.querySelector('#bg-tol-val').textContent = tolEl.value; };
      fthEl.oninput = () => { box.querySelector('#bg-fth-val').textContent = fthEl.value; };
      box.querySelector('#ins-eraser-sz').oninput = (e) => { state.eraserSize = Number(e.target.value); };
      box.querySelector('#ins-rm-bg').onclick = async () => {
        const im = await loadImage(l.src);
        if (!im) return toast('Could not read garment image for cutout.', 'error');
        try {
          pushHistory();
          const png = removeBackgroundAuto(im, Number(tolEl.value), Number(fthEl.value));
          l.src = png;
          await loadImage(png);
          drawCanvas();
          toast('Background removed into transparent PNG cutout!', 'success');
        } catch (err) {
          toast('Cutout error: ' + err.message, 'error');
        }
      };
    }
  };

  const drawCanvas = async (showSelection = true) => {
    const canvas = container.querySelector('#studio-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = state.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sorted = [...state.layers].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
    for (const l of sorted) {
      ctx.save();
      ctx.globalAlpha = l.opacity ?? 1;
      if (l.type === 'text') {
        ctx.translate(l.x, l.y);
        ctx.rotate(((l.rotation || 0) * Math.PI) / 180);
        ctx.fillStyle = l.color || '#1E1B18';
        ctx.font = `500 ${l.fontSize || 26}px ${l.fontFamily || 'Georgia, serif'}`;
        ctx.fillText(l.text || '', 0, 0);
        if (showSelection && l.id === state.selectedId) {
          const m = ctx.measureText(l.text || '');
          ctx.strokeStyle = '#6B2D38';
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(-6, -(l.fontSize || 26), Math.max(40, m.width) + 12, (l.fontSize || 26) + 14);
        }
      } else {
        const im = await loadImage(l.src);
        const cx = l.x + l.w / 2;
        const cy = l.y + l.h / 2;
        ctx.translate(cx, cy);
        ctx.rotate(((l.rotation || 0) * Math.PI) / 180);
        if (im) {
          const ins = l.cropInset || 0;
          const nw = im.naturalWidth || im.width || l.w;
          const nh = im.naturalHeight || im.height || l.h;
          if (ins > 0 && nw > 0 && nh > 0) {
            const sx = nw * ins;
            const sy = nh * ins;
            const sw = Math.max(1, nw * (1 - 2 * ins));
            const sh = Math.max(1, nh * (1 - 2 * ins));
            ctx.drawImage(im, sx, sy, sw, sh, -l.w / 2, -l.h / 2, l.w, l.h);
          } else {
            ctx.drawImage(im, -l.w / 2, -l.h / 2, l.w, l.h);
          }
        }
        if (showSelection && l.id === state.selectedId) {
          ctx.strokeStyle = state.eraserMode ? '#8D2A2A' : '#6B2D38';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.strokeRect(-l.w / 2, -l.h / 2, l.w, l.h);
        }
      }
      ctx.restore();
    }
  };

  const getPointer = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (canvas.width / rect.width), y: (e.clientY - rect.top) * (canvas.height / rect.height) };
  };

  const eraseAt = async (l, px, py) => {
    const im = await loadImage(l.src);
    if (!im) return;
    const off = document.createElement('canvas');
    off.width = im.naturalWidth || 400;
    off.height = im.naturalHeight || 400;
    const octx = off.getContext('2d');
    octx.drawImage(im, 0, 0, off.width, off.height);
    const localX = ((px - l.x) / l.w) * off.width;
    const localY = ((py - l.y) / l.h) * off.height;
    const rad = (state.eraserSize / l.w) * off.width;
    octx.globalCompositeOperation = 'destination-out';
    octx.beginPath();
    octx.arc(localX, localY, Math.max(3, rad), 0, Math.PI * 2);
    octx.fill();
    const updated = off.toDataURL('image/png');
    l.src = updated;
    state.imgCache.delete(updated);
    await loadImage(updated);
    drawCanvas();
  };

  const exportCleanPng = async () => {
    await drawCanvas(false);
    const canvas = container.querySelector('#studio-canvas');
    const url = canvas.toDataURL('image/png');
    await drawCanvas(true);
    return url;
  };

  const bindStudioEvents = () => {
    const canvas = container.querySelector('#studio-canvas');
    canvas.onpointerdown = async (e) => {
      const pt = getPointer(e, canvas);
      if (state.eraserMode && state.selectedId) {
        const l = state.layers.find((x) => x.id === state.selectedId && x.type === 'image');
        if (l) { pushHistory(); state.drag = { mode: 'erase', layer: l }; await eraseAt(l, pt.x, pt.y); }
        return;
      }
      const hit = [...state.layers].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0)).find((l) => {
        if (l.type === 'text') return pt.x >= l.x - 10 && pt.x <= l.x + 260 && pt.y >= l.y - 36 && pt.y <= l.y + 16;
        return pt.x >= l.x && pt.x <= l.x + l.w && pt.y >= l.y && pt.y <= l.y + l.h;
      });
      state.selectedId = hit ? hit.id : null;
      if (hit) { pushHistory(); state.drag = { mode: 'move', layer: hit, ox: pt.x - hit.x, oy: pt.y - hit.y }; }
      renderLayers(); renderInspector(); drawCanvas();
    };
    canvas.onpointermove = async (e) => {
      if (!state.drag) return;
      const pt = getPointer(e, canvas);
      if (state.drag.mode === 'erase') { await eraseAt(state.drag.layer, pt.x, pt.y); return; }
      state.drag.layer.x = pt.x - state.drag.ox;
      state.drag.layer.y = pt.y - state.drag.oy;
      drawCanvas();
    };
    window.onpointerup = () => { state.drag = null; };

    container.querySelector('#st-title').oninput = (e) => { state.title = e.target.value; };
    container.querySelector('#st-customer').onchange = async (e) => { state.customerId = e.target.value; await loadWardrobe(state.customerId); renderShell(); };
    container.querySelector('#st-request').onchange = (e) => { state.requestId = e.target.value; };
    container.querySelector('#st-eraser-toggle').onclick = () => { state.eraserMode = !state.eraserMode; renderShell(); };
    container.querySelector('#st-bg-picker').oninput = (e) => { state.bg = e.target.value; drawCanvas(); };
    container.querySelectorAll('[data-bg]').forEach((b) => b.onclick = () => { pushHistory(); state.bg = b.dataset.bg; drawCanvas(); });

    container.querySelectorAll('[data-tpl]').forEach((b) => {
      b.onclick = () => {
        const tpl = TEMPLATES[b.dataset.tpl];
        pushHistory();
        state.bg = tpl.bg;
        const imgs = state.layers.filter((l) => l.type === 'image');
        tpl.slots.forEach((slot, i) => { if (imgs[i]) Object.assign(imgs[i], slot); });
        drawCanvas();
        toast(`Applied ${tpl.label} template`, 'info');
      };
    });

    container.querySelector('#st-add-text').onclick = () => {
      pushHistory();
      const maxZ = state.layers.reduce((m, l) => Math.max(m, l.zIndex || 0), 0);
      const tl = { id: 't-' + Date.now().toString(36), type: 'text', name: 'Styling Note', text: 'Your Editorial Edit', x: 160, y: 675, fontSize: 28, color: '#1E1B18', fontFamily: 'Cormorant Garamond, Georgia, serif', rotation: 0, zIndex: maxZ + 1 };
      state.layers.push(tl); state.selectedId = tl.id;
      renderLayers(); renderInspector(); drawCanvas();
    };

    container.querySelector('#st-upload-garment').onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const data = await readFileAsDataURL(f);
      pushHistory();
      const nl = { id: 'l-' + Date.now().toString(36), type: 'image', name: f.name.replace(/\.[^.]+$/, ''), src: data, x: 190, y: 180, w: 220, h: 220, rotation: 0, opacity: 1, cropInset: 0, zIndex: state.layers.length + 2 };
      state.layers.push(nl); state.selectedId = nl.id;
      renderLayers(); renderInspector(); drawCanvas();
    };

    container.querySelector('#st-upload-collage').onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const data = await readFileAsDataURL(f);
      pushHistory();
      state.layers = [{ id: 'ext-' + Date.now().toString(36), type: 'image', name: 'External Collage', src: data, x: 0, y: 0, w: 600, h: 720, rotation: 0, opacity: 1, cropInset: 0, zIndex: 1 }];
      state.selectedId = state.layers[0].id;
      renderLayers(); renderInspector(); drawCanvas();
      toast('External outfit collage loaded!', 'success');
    };

    container.querySelector('#st-undo').onclick = () => {
      if (!state.history.length) return;
      state.redo.push(JSON.stringify({ bg: state.bg, layers: state.layers }));
      const prev = JSON.parse(state.history.pop());
      state.bg = prev.bg; state.layers = prev.layers;
      renderLayers(); renderInspector(); drawCanvas();
    };
    container.querySelector('#st-redo').onclick = () => {
      if (!state.redo.length) return;
      state.history.push(JSON.stringify({ bg: state.bg, layers: state.layers }));
      const nxt = JSON.parse(state.redo.pop());
      state.bg = nxt.bg; state.layers = nxt.layers;
      renderLayers(); renderInspector(); drawCanvas();
    };
    container.querySelector('#st-dup').onclick = () => {
      state.boardId = null; state.title += ' (Copy)';
      toast('Board duplicated — click Save Draft to persist.', 'info');
      renderShell();
    };
    container.querySelector('#st-export').onclick = async () => {
      const url = await exportCleanPng();
      downloadDataUrl(url, `${state.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`);
      toast('Flat-lay PNG exported!', 'success');
    };
    container.querySelector('#st-save').onclick = async () => {
      const exported = await exportCleanPng();
      try {
        const res = await api('/api/studio/boards', { method: 'POST', body: { id: state.boardId, title: state.title, customer_id: state.customerId, request_id: state.requestId || null, canvas_bg: state.bg, layers_json: state.layers, exported_data: exported, status: 'draft' } });
        state.boardId = res.board.id;
        state.boards = [res.board, ...state.boards.filter((b) => b.id !== res.board.id)];
        toast('Draft board saved to database!', 'success');
      } catch (err) { toast(err.message, 'error'); }
    };
    container.querySelectorAll('[data-load-board]').forEach((b) => {
      b.onclick = async () => {
        const found = state.boards.find((x) => x.id === b.dataset.loadBoard);
        if (!found) return;
        state.boardId = found.id; state.title = found.title; state.bg = found.canvas_bg || '#F7F4EE';
        state.customerId = found.customer_id || state.customerId;
        state.requestId = found.request_id || '';
        state.layers = JSON.parse(JSON.stringify(found.layers_json || []));
        await loadWardrobe(state.customerId);
        renderShell();
      };
    });
    container.querySelector('#st-publish').onclick = async () => {
      const exported = await exportCleanPng();
      openModal('Publish Outfit Board to Lookbook', `
        <form id="pub-lb-form" class="stack">
          <div class="field"><label>Look Name *</label><input class="input" name="title" required value="${esc(state.title)}" /></div>
          <div class="field"><label>Clothing Combination (comma separated)</label><input class="input" name="garments" value="${esc(state.layers.filter((l) => l.type === 'image').map((l) => l.name).join(', '))}" /></div>
          <div class="field"><label>Styling Instructions *</label><textarea class="input" name="styling_instructions" required placeholder="How to wear, tuck, layer, and balance proportions..."></textarea></div>
          <div class="grid grid-2">
            <div class="field"><label>Footwear Suggestions</label><input class="input" name="footwear_suggestions" /></div>
            <div class="field"><label>Accessory Suggestions</label><input class="input" name="accessory_suggestions" /></div>
          </div>
          <div class="field"><label>Hair & Finishing Suggestions (optional)</label><input class="input" name="finishing_suggestions" /></div>
          <div class="field"><label>Founder Comments</label><textarea class="input" name="founder_comments" style="min-height:60px;"></textarea></div>
          <label class="row small"><input type="checkbox" name="is_public_sample" /> Publish as public website sample (NEVER use unconsented customer photos!)</label>
          <button class="btn btn-accent" type="submit">Publish Lookbook</button>
        </form>
      `, {
        onMount: (close, body) => {
          body.querySelector('#pub-lb-form').onsubmit = async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await api('/api/lookbooks', {
                method: 'POST',
                body: {
                  customer_id: state.customerId, request_id: state.requestId || null,
                  title: fd.get('title'), garments: fd.get('garments'), collage_data: exported,
                  styling_instructions: fd.get('styling_instructions'),
                  footwear_suggestions: fd.get('footwear_suggestions'),
                  accessory_suggestions: fd.get('accessory_suggestions'),
                  finishing_suggestions: fd.get('finishing_suggestions'),
                  founder_comments: fd.get('founder_comments'),
                  is_public_sample: fd.get('is_public_sample') === 'on'
                }
              });
              toast('Lookbook published & customer notified!', 'success');
              close();
              if (onPublished) onPublished();
            } catch (err) { toast(err.message, 'error'); }
          };
        }
      });
    };
  };

  renderShell();
}
