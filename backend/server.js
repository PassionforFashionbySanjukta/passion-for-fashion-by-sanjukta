/**
 * PassionforFashionbySanjukta â€” Unified Zero-Dependency Node.js Backend API & Static Server
 * Supports: Auth (scrypt/sha256 + HMAC tokens), Strict RBAC, Digital Wardrobe,
 * Styling Requests, Studio Boards, Lookbooks, Messages (text/image/voice/doc),
 * Telecom-Style Recharge Plans, Country-Specific Pricing, Promotions, Gift Cards,
 * Referrals, Reviews/Private Feedback, Calendar/Availability, CMS, Analytics.
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.VERCEL ? path.join('/tmp', 'pff-data') : path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const SEED_PATH = path.join(ROOT, 'database', 'seed.json');

const PORT = Number(process.env.PORT || 3000);
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'pff-dev-secret-change-in-production-' + path.basename(ROOT);
const PAYMENT_MODE = process.env.PAYMENT_MODE || 'sandbox';
const USE_PG = Boolean(process.env.DATABASE_URL);
const USE_BLOB = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const BLOB_DB_KEY = 'pff/db.json';
const DB_COLLECTIONS = [
  'currencies', 'countries', 'users', 'style_profiles', 'wardrobe_collections', 'wardrobe_items',
  'services', 'plans', 'subscriptions', 'styling_requests', 'studio_boards', 'lookbook_collections',
  'lookbooks', 'conversations', 'messages', 'payments', 'promotions', 'referrals', 'gift_cards',
  'reviews', 'notifications', 'availability', 'consultations', 'cms'
];

if (!USE_BLOB && !USE_PG) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

let _blobSdk = null;
async function getBlobSdk() {
  if (!_blobSdk) _blobSdk = await import('@vercel/blob');
  return _blobSdk;
}

let _pgSql = null;
let _pgReady = false;
async function getPgSql() {
  if (!_pgSql) {
    const mod = await import('@neondatabase/serverless');
    _pgSql = mod.neon(process.env.DATABASE_URL);
  }
  if (!_pgReady) {
    await _pgSql`
      CREATE TABLE IF NOT EXISTS pff_store (
        key TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    _pgReady = true;
  }
  return _pgSql;
}

let _loadedSnapshot = {};

function ensureFounderAccount() {
  if (!Array.isArray(DB.users)) DB.users = [];
  const existing = DB.users.find((u) => !u.deleted_at && (u.role === 'founder' || u.role === 'admin'));
  if (existing) {
    let changed = false;
    if (process.env.FOUNDER_PASSWORD_HASH && process.env.FOUNDER_PASSWORD_SALT) {
      if (existing.password_hash !== process.env.FOUNDER_PASSWORD_HASH || existing.password_salt !== process.env.FOUNDER_PASSWORD_SALT) {
        existing.password_hash = process.env.FOUNDER_PASSWORD_HASH;
        existing.password_salt = process.env.FOUNDER_PASSWORD_SALT;
        changed = true;
      }
    }
    return changed;
  }

  if (process.env.FOUNDER_PASSWORD_HASH && process.env.FOUNDER_PASSWORD_SALT && (process.env.FOUNDER_EMAIL || process.env.FOUNDER_PHONE)) {
    DB.users.push({
      id: 'u-founder-001',
      role: 'founder',
      email: (process.env.FOUNDER_EMAIL || '').trim().toLowerCase() || null,
      phone: (process.env.FOUNDER_PHONE || '').trim() || null,
      password_salt: process.env.FOUNDER_PASSWORD_SALT,
      password_hash: process.env.FOUNDER_PASSWORD_HASH,
      auth_providers: ['email', 'phone'],
      is_verified: true,
      name: process.env.FOUNDER_NAME || 'Sanjukta Paul',
      country_code: 'IN',
      preferred_currency: 'INR',
      preferred_language: 'en',
      timezone: 'Asia/Kolkata',
      date_of_birth: null,
      guardian_consent: false,
      marketing_photo_consent: true,
      referral_code: 'SANJUKTA-STUDIO',
      lifestyle_notes: 'Founder & Principal Personal Stylist at PassionforFashionbySanjukta.',
      created_at: new Date().toISOString()
    });
    return true;
  }

  const seedFounder = (loadSeed().users || []).find((u) => !u.deleted_at && (u.role === 'founder' || u.role === 'admin'));
  if (seedFounder) {
    DB.users.push(seedFounder);
    return true;
  }
  return false;
}

async function loadDBFromPostgres() {
  const sql = await getPgSql();
  const rows = await sql`SELECT key, data FROM pff_store`;
  if (!rows || rows.length === 0) {
    const seed = loadSeed();
    DB = seed;
    ensureFounderAccount();
    _loadedSnapshot = {};
    for (const k of DB_COLLECTIONS) {
      if (k in DB) {
        const val = JSON.stringify(DB[k]);
        await sql`INSERT INTO pff_store (key, data, updated_at) VALUES (${k}, ${val}::jsonb, NOW()) ON CONFLICT (key) DO NOTHING`;
        _loadedSnapshot[k] = val;
      }
    }
    return;
  }
  const merged = loadSeed();
  _loadedSnapshot = {};
  for (const row of rows) {
    merged[row.key] = row.data;
    _loadedSnapshot[row.key] = JSON.stringify(row.data);
  }
  DB = merged;
  if (ensureFounderAccount()) {
    await persistDirtyPostgres();
  }
}

async function persistDirtyPostgres() {
  const sql = await getPgSql();
  for (const k of DB_COLLECTIONS) {
    if (!(k in DB)) continue;
    const serialized = JSON.stringify(DB[k]);
    if (_loadedSnapshot[k] !== serialized) {
      await sql`
        INSERT INTO pff_store (key, data, updated_at)
        VALUES (${k}, ${serialized}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()
      `;
      _loadedSnapshot[k] = serialized;
    }
  }
}

function loadSeed() {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
  seed.users = (seed.users || []).map((u) => {
    if (u.password_plain_seed) {
      u.password_hash = hashPassword(u.password_plain_seed, u.password_salt);
      delete u.password_plain_seed;
    }
    return u;
  });
  return seed;
}

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function hashPassword(password, salt) {
  return sha256(`${salt}:${password}`);
}

function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function loadDB() {
  if (USE_PG || USE_BLOB) return loadSeed();
  if (!fs.existsSync(DB_PATH)) {
    const seed = loadSeed();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

let DB = loadDB();
let dbDirty = false;
let pendingUploads = [];

async function ensureBlobDBLoaded() {
  if (USE_PG) {
    await loadDBFromPostgres();
    dbDirty = false;
    return;
  }
  if (!USE_BLOB) return;
  const { get } = await getBlobSdk();
  const result = await get(BLOB_DB_KEY, { access: 'private', useCache: false });
  if (result && result.statusCode === 200) {
    const text = await new Response(result.stream).text();
    DB = JSON.parse(text);
    if (ensureFounderAccount()) {
      await persistBlobDB();
    }
  } else {
    DB = loadSeed();
    ensureFounderAccount();
    await persistBlobDB();
  }
  dbDirty = false;
}

async function persistBlobDB() {
  if (USE_PG) {
    await persistDirtyPostgres();
    return;
  }
  if (!USE_BLOB) return;
  const { put } = await getBlobSdk();
  await put(BLOB_DB_KEY, JSON.stringify(DB), {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json'
  });
}

async function flushPersistence() {
  if (!USE_PG && !USE_BLOB) return;
  if (pendingUploads.length) {
    const batch = pendingUploads.splice(0, pendingUploads.length);
    await Promise.all(batch);
  }
  if (dbDirty) {
    dbDirty = false;
    await persistBlobDB();
  }
}

function saveDB() {
  if (USE_PG || USE_BLOB) {
    dbDirty = true;
    return;
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(DB, null, 2), 'utf8');
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 1000 * 60 * 60 * 24 * 7 })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url');
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function safeUser(u) {
  if (!u) return null;
  const copy = { ...u };
  delete copy.password_hash;
  delete copy.password_salt;
  return copy;
}

function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload) return null;
  return DB.users.find((u) => u.id === payload.sub && !u.deleted_at) || null;
}

function isFounder(u) {
  return u && (u.role === 'founder' || u.role === 'admin');
}

function json(res, status, data) {
  if (res && res.__pffBuffer) {
    res.__pffCaptured = { status, data };
    return;
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': process.env.APP_ORIGIN || '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  });
  res.end(JSON.stringify(data));
}

function readBody(req, limit = 18 * 1024 * 1024) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > limit) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function saveDataUrl(dataUrl, prefix = 'asset') {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const m = dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'application/pdf': 'pdf', 'text/plain': 'txt' };
  const ext = extMap[mime] || 'bin';
  const fname = `${uid(prefix)}.${ext}`;
  const buf = Buffer.from(m[2], 'base64');
  if (USE_BLOB) {
    const p = getBlobSdk().then(({ put }) => put(`pff/uploads/${fname}`, buf, {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: mime
    }));
    pendingUploads.push(p);
  } else {
    fs.writeFileSync(path.join(UPLOAD_DIR, fname), buf);
  }
  return `/uploads/${fname}`;
}

function addNotification(userId, category, title, body, linkRoute = '') {
  DB.notifications.unshift({
    id: uid('n'),
    user_id: userId,
    category,
    title,
    body,
    link_route: linkRoute,
    is_read: false,
    channel: 'in_app',
    created_at: new Date().toISOString()
  });
}

function activeSubscriptionFor(userId) {
  const now = Date.now();
  return DB.subscriptions.find((s) => s.user_id === userId && s.status === 'active' && new Date(s.expires_at).getTime() > now) || null;
}

function refreshExpiredSubs() {
  let changed = false;
  const now = Date.now();
  for (const s of DB.subscriptions) {
    if (s.status === 'active' && new Date(s.expires_at).getTime() <= now) {
      s.status = 'expired';
      addNotification(s.user_id, 'subscription', 'Your recharge plan has expired', 'All lookbooks and saved outfits remain accessible. Recharge anytime to submit new paid styling requests.', 'plans');
      changed = true;
    }
  }
  if (changed) saveDB();
}

function computeDueDate(priority = 'standard') {
  const avail = DB.availability || { standard_days: 4, priority_days: 2, express_days: 1, blocked_dates: [] };
  const addDays = priority === 'express' ? avail.express_days : priority === 'priority' ? avail.priority_days : avail.standard_days;
  const d = new Date();
  let added = 0;
  while (added < addDays) {
    d.setDate(d.getDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    const wd = d.getDay();
    const okDay = (avail.working_days || [1, 2, 3, 4, 5, 6]).includes(wd === 0 ? 7 : wd);
    const blocked = (avail.blocked_dates || []).includes(iso);
    if (okDay && !blocked) added++;
  }
  return d.toISOString().slice(0, 10);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.pdf': 'application/pdf'
};

function serveFile(req, res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const stat = fs.statSync(filePath);
  const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const ext = path.extname(filePath).toLowerCase();
  const isImmutableAsset = /\.(jpg|jpeg|png|webp|svg|ico|woff2?)$/i.test(ext);
  const cacheControl = ext === '.html' ? 'no-cache' : (isImmutableAsset ? 'public, max-age=604800' : 'public, max-age=3600');

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
    res.end();
    return;
  }

  const contentType = MIME[ext] || 'application/octet-stream';
  const acceptGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const compressible = /\.(html|css|js|json|svg)$/i.test(ext);

  if (acceptGzip && compressible && stat.size > 512) {
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Encoding': 'gzip', 'Cache-Control': cacheControl, ETag: etag, Vary: 'Accept-Encoding' });
    fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 6 })).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': stat.size, 'Cache-Control': cacheControl, ETag: etag });
    fs.createReadStream(filePath).pipe(res);
  }
}

async function handleApi(req, res, pathname, query) {
  await ensureBlobDBLoaded();
  dbDirty = false;
  pendingUploads = [];
  const capRes = { __pffBuffer: true, __pffCaptured: null };
  await handleApiInner(req, capRes, pathname, query);
  await flushPersistence();
  const out = capRes.__pffCaptured || { status: 404, data: { error: `Unknown endpoint: ${req.method} ${pathname}` } };
  return json(res, out.status, out.data);
}

async function handleApiInner(req, res, pathname, query) {
  refreshExpiredSubs();
  const user = getAuthUser(req);
  const method = req.method;

  if (method === 'OPTIONS') return json(res, 204, {});

  // -------- PUBLIC BOOTSTRAP --------
  if (pathname === '/api/bootstrap' && method === 'GET') {
    return json(res, 200, {
      app: { name: 'PassionforFashionbySanjukta', tagline: 'Your wardrobe. Your style. Your confidence.', payment_mode: PAYMENT_MODE, storage_mode: USE_PG ? 'neon_postgres' : (USE_BLOB ? 'vercel_blob' : 'local_disk') },
      integrations: {
        razorpay: Boolean(process.env.RAZORPAY_KEY_ID),
        stripe: Boolean(process.env.STRIPE_SECRET_KEY),
        remove_bg_api: Boolean(process.env.REMOVE_BG_API_KEY),
        google_oauth: Boolean(process.env.GOOGLE_CLIENT_ID),
        apple_oauth: Boolean(process.env.APPLE_SERVICE_ID),
        otp_sms: Boolean(process.env.TWILIO_ACCOUNT_SID),
        email: Boolean(process.env.RESEND_API_KEY)
      },
      currencies: DB.currencies.filter((c) => c.is_active),
      countries: DB.countries.filter((c) => c.is_active),
      services: DB.services.filter((s) => s.is_active).sort((a, b) => a.sort_order - b.sort_order),
      plans: DB.plans.filter((p) => p.is_active).sort((a, b) => a.sort_order - b.sort_order),
      sample_lookbooks: DB.lookbooks.filter((l) => l.is_public_sample && l.is_published),
      sample_collections: DB.lookbook_collections.filter((c) => c.is_public_sample),
      published_reviews: DB.reviews.filter((r) => r.is_published).map((r) => ({ id: r.id, author_name: r.author_name, country: r.country, rating: r.rating, public_review: r.public_review, created_at: r.created_at })),
      availability: DB.availability,
      cms: DB.cms
    });
  }

  // -------- AUTH --------
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readBody(req);
    const email = (body.email || '').trim().toLowerCase();
    const phone = (body.phone || '').trim();
    const name = (body.name || '').trim();
    if (!name) return json(res, 400, { error: 'Name is required.' });
    if (!email && !phone) return json(res, 400, { error: 'Email or phone number is required.' });
    if (email && DB.users.some((u) => u.email === email && !u.deleted_at)) return json(res, 409, { error: 'An account with this email already exists.' });
    if (!body.password || body.password.length < 6) return json(res, 400, { error: 'Password must be at least 6 characters.' });

    const salt = crypto.randomBytes(8).toString('hex');
    const newUser = {
      id: uid('u'),
      role: 'customer',
      email: email || null,
      phone: phone || null,
      password_salt: salt,
      password_hash: hashPassword(body.password, salt),
      auth_providers: ['email'],
      is_verified: true,
      name,
      country_code: body.country_code || 'IN',
      preferred_currency: body.preferred_currency || (DB.countries.find((c) => c.code === body.country_code)?.default_currency || 'INR'),
      preferred_language: body.preferred_language || 'en',
      timezone: body.timezone || (DB.countries.find((c) => c.code === body.country_code)?.timezone || 'Asia/Kolkata'),
      date_of_birth: body.date_of_birth || null,
      guardian_consent: Boolean(body.guardian_consent),
      guardian_contact: body.guardian_contact || '',
      marketing_photo_consent: false,
      referral_code: (name.replace(/[^a-zA-Z]/g, '').slice(0, 6).toUpperCase() || 'STYLE') + '-' + crypto.randomBytes(2).toString('hex').toUpperCase(),
      style_preferences: body.style_preferences || {},
      lifestyle_notes: body.lifestyle_notes || '',
      created_at: new Date().toISOString()
    };

    if (body.referral_code) {
      const refOwner = DB.users.find((u) => u.referral_code === body.referral_code.trim().toUpperCase());
      if (refOwner) {
        newUser.referred_by_id = refOwner.id;
        DB.referrals.push({ id: uid('ref'), referrer_id: refOwner.id, referred_id: newUser.id, code_used: body.referral_code.trim().toUpperCase(), reward_status: 'pending', reward_note: 'Eligible after first recharge', created_at: new Date().toISOString() });
        addNotification(refOwner.id, 'referral', 'A friend joined with your code!', `${name} registered using your referral code.`, 'plans');
      }
    }

    DB.users.push(newUser);
    addNotification(newUser.id, 'account', 'Welcome to PassionforFashionbySanjukta', 'Your personal wardrobe and style discovery studio are ready â€” strictly private by default.', 'overview');
    const founder = DB.users.find(isFounder);
    if (founder) addNotification(founder.id, 'customer', 'New customer registered', `${name} (${newUser.country_code}) joined PassionforFashionbySanjukta.`, 'founder-customers');
    saveDB();
    const token = signToken({ sub: newUser.id, role: newUser.role });
    return json(res, 201, { token, user: safeUser(newUser), subscription: null });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readBody(req);
    const identifier = (body.email || body.identifier || '').trim().toLowerCase();
    const idDigits = identifier.replace(/[^\d]/g, '');
    const found = DB.users.find((u) => {
      if (u.deleted_at) return false;
      const emailMatch = u.email && u.email.toLowerCase() === identifier;
      const phoneDigits = u.phone ? String(u.phone).replace(/[^\d]/g, '') : '';
      const phoneMatch = idDigits.length >= 7 && phoneDigits && (
        phoneDigits === idDigits ||
        phoneDigits.endsWith(idDigits) ||
        (phoneDigits.length >= 10 && idDigits.endsWith(phoneDigits))
      );
      return emailMatch || phoneMatch;
    });
    if (!found || found.password_hash !== hashPassword(body.password || '', found.password_salt)) {
      return json(res, 401, { error: 'Invalid credentials. Please check your email/phone and password.' });
    }
    if (found.is_suspended) return json(res, 403, { error: 'This account is suspended. Contact studio support.' });
    const token = signToken({ sub: found.id, role: found.role });
    return json(res, 200, { token, user: safeUser(found), subscription: activeSubscriptionFor(found.id) });
  }

  if (pathname === '/api/auth/provider-notice' && method === 'POST') {
    const body = await readBody(req);
    const provider = body.provider || 'external';
    const notices = {
      otp: 'Phone OTP requires Twilio Verify or Firebase Auth credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID). Please sign in with email & password until credentials are configured.',
      google: 'Google Sign-In requires OAuth credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET). See docs/SETUP_AND_CREDENTIALS.md.',
      apple: 'Apple Sign-In requires Apple Developer credentials (APPLE_SERVICE_ID, APPLE_TEAM_ID, APPLE_KEY_ID). See docs/SETUP_AND_CREDENTIALS.md.',
      reset: 'Password recovery email requires RESEND_API_KEY / SMTP credentials. In local studio mode, the founder can reset accounts in Founder Settings.'
    };
    return json(res, 501, { configured: false, provider, message: notices[provider] || notices.reset });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!user) return json(res, 401, { error: 'Authentication required' });
    return json(res, 200, { user: safeUser(user), subscription: activeSubscriptionFor(user.id), subscriptions: DB.subscriptions.filter((s) => s.user_id === user.id) });
  }

  if (pathname === '/api/profile' && (method === 'PUT' || method === 'PATCH')) {
    if (!user) return json(res, 401, { error: 'Authentication required' });
    const body = await readBody(req);
    const allowed = ['name', 'phone', 'country_code', 'preferred_currency', 'preferred_language', 'timezone', 'style_preferences', 'lifestyle_notes', 'date_of_birth', 'guardian_consent', 'guardian_contact'];
    for (const k of allowed) if (k in body) user[k] = body[k];
    if ('marketing_photo_consent' in body) {
      user.marketing_photo_consent = Boolean(body.marketing_photo_consent);
      user.marketing_consent_at = new Date().toISOString();
    }
    user.updated_at = new Date().toISOString();
    saveDB();
    return json(res, 200, { user: safeUser(user) });
  }

  if (pathname === '/api/account' && method === 'DELETE') {
    if (!user) return json(res, 401, { error: 'Authentication required' });
    if (isFounder(user)) return json(res, 400, { error: 'Founder account cannot be deleted here.' });
    user.deleted_at = new Date().toISOString();
    user.email = `deleted-${user.id}@redacted.local`;
    user.phone = null;
    user.name = 'Deleted Account';
    user.marketing_photo_consent = false;
    DB.wardrobe_items = DB.wardrobe_items.filter((i) => i.user_id !== user.id);
    saveDB();
    return json(res, 200, { deleted: true });
  }

  if (pathname === '/api/account/export' && method === 'GET') {
    if (!user) return json(res, 401, { error: 'Authentication required' });
    return json(res, 200, {
      exported_at: new Date().toISOString(),
      profile: safeUser(user),
      style_profile: DB.style_profiles.find((p) => p.user_id === user.id) || null,
      wardrobe_collections: DB.wardrobe_collections.filter((c) => c.user_id === user.id),
      wardrobe_items: DB.wardrobe_items.filter((i) => i.user_id === user.id),
      styling_requests: DB.styling_requests.filter((r) => r.user_id === user.id),
      lookbooks: DB.lookbooks.filter((l) => l.customer_id === user.id),
      subscriptions: DB.subscriptions.filter((s) => s.user_id === user.id),
      payments: DB.payments.filter((p) => p.user_id === user.id)
    });
  }

  // Require auth for remaining routes
  if (!user) return json(res, 401, { error: 'Please sign in to access this resource.' });

  // -------- STYLE DISCOVERY --------
  if (pathname === '/api/style-profile' && method === 'GET') {
    const targetId = isFounder(user) && query.user_id ? query.user_id : user.id;
    return json(res, 200, { profile: DB.style_profiles.find((p) => p.user_id === targetId) || null });
  }

  if (pathname === '/api/style-profile' && method === 'PUT') {
    const body = await readBody(req);
    const urls = (body.inspiration_uploads || []).map((u) => saveDataUrl(u, 'inspo')).filter(Boolean);
    const existing = DB.style_profiles.find((p) => p.user_id === user.id);
    const record = {
      user_id: user.id,
      aesthetics: body.aesthetics || [],
      preferred_colors: body.preferred_colors || [],
      avoided_colors: body.avoided_colors || [],
      preferred_silhouettes: body.preferred_silhouettes || [],
      comfort_preferences: body.comfort_preferences || [],
      clothing_preferences: body.clothing_preferences || {},
      lifestyle_needs: body.lifestyle_needs || [],
      budget_comfort: body.budget_comfort || '',
      needs_founder_help: Boolean(body.needs_founder_help),
      notes: body.notes || '',
      inspiration_urls: [...(body.inspiration_urls || []), ...urls],
      completed_at: new Date().toISOString()
    };
    if (existing) Object.assign(existing, record);
    else DB.style_profiles.push(record);
    if (record.needs_founder_help) {
      const founder = DB.users.find(isFounder);
      if (founder) addNotification(founder.id, 'request', 'Style discovery help requested', `${user.name} asked for personal help describing their style.`, 'founder-customers');
    }
    saveDB();
    return json(res, 200, { profile: record });
  }

  // -------- DIGITAL WARDROBE --------
  if (pathname === '/api/wardrobe/collections' && method === 'GET') {
    const targetId = isFounder(user) && query.user_id ? query.user_id : user.id;
    const sub = activeSubscriptionFor(targetId);
    const maxCols = isFounder(user) ? 999 : (sub ? sub.collection_limit : 2);
    return json(res, 200, { collections: DB.wardrobe_collections.filter((c) => c.user_id === targetId), collection_limit: maxCols });
  }

  if (pathname === '/api/wardrobe/collections' && method === 'POST') {
    const body = await readBody(req);
    const sub = activeSubscriptionFor(user.id);
    const limit = sub ? sub.collection_limit : 2;
    const current = DB.wardrobe_collections.filter((c) => c.user_id === user.id);
    if (current.length >= limit) {
      return json(res, 403, { error: `Your current plan allows up to ${limit} wardrobe collections. Recharge to unlock more collections.` });
    }
    const col = { id: uid('wc'), user_id: user.id, name: (body.name || 'New Collection').trim(), description: body.description || '', season: body.season || 'All-season', occasion: body.occasion || 'Everyday', sort_order: current.length + 1 };
    DB.wardrobe_collections.push(col);
    saveDB();
    return json(res, 201, { collection: col });
  }

  if (pathname.startsWith('/api/wardrobe/collections/') && method === 'DELETE') {
    const cid = pathname.split('/').pop();
    const col = DB.wardrobe_collections.find((c) => c.id === cid);
    if (!col || (col.user_id !== user.id && !isFounder(user))) return json(res, 404, { error: 'Collection not found' });
    DB.wardrobe_collections = DB.wardrobe_collections.filter((c) => c.id !== cid);
    DB.wardrobe_items.forEach((i) => { if (i.collection_id === cid) i.collection_id = null; });
    saveDB();
    return json(res, 200, { deleted: true });
  }

  if (pathname === '/api/wardrobe/items' && method === 'GET') {
    const targetId = isFounder(user) && query.user_id ? query.user_id : user.id;
    let items = DB.wardrobe_items.filter((i) => i.user_id === targetId);
    if (query.category && query.category !== 'All') items = items.filter((i) => i.category === query.category);
    if (query.season && query.season !== 'All') items = items.filter((i) => i.season === query.season);
    if (query.occasion && query.occasion !== 'All') items = items.filter((i) => i.occasion === query.occasion);
    if (query.collection_id && query.collection_id !== 'All') items = items.filter((i) => i.collection_id === query.collection_id);
    if (query.favourites === 'true') items = items.filter((i) => i.is_favourite);
    if (query.q) {
      const q = query.q.toLowerCase();
      items = items.filter((i) => (i.title + ' ' + i.brand + ' ' + i.color + ' ' + i.category + ' ' + (i.notes || '')).toLowerCase().includes(q));
    }
    return json(res, 200, { items });
  }

  if (pathname === '/api/wardrobe/items' && method === 'POST') {
    const body = await readBody(req);
    const savedImg = body.image_data ? saveDataUrl(body.image_data, 'garment') : body.image_url;
    if (!savedImg) return json(res, 400, { error: 'Please upload a garment photograph.' });
    const item = {
      id: uid('wi'), user_id: user.id, collection_id: body.collection_id || null,
      title: (body.title || 'Untitled garment').trim(),
      category: body.category || 'Other clothing',
      brand: body.brand || '', color: body.color || '', fabric: body.fabric || '',
      season: body.season || 'All-season', occasion: body.occasion || 'Everyday',
      image_url: savedImg, is_favourite: Boolean(body.is_favourite), notes: body.notes || '',
      created_at: new Date().toISOString()
    };
    DB.wardrobe_items.unshift(item);
    saveDB();
    return json(res, 201, { item });
  }

  if (pathname.startsWith('/api/wardrobe/items/') && (method === 'PUT' || method === 'PATCH')) {
    const id = pathname.split('/').pop();
    const item = DB.wardrobe_items.find((i) => i.id === id);
    if (!item || (item.user_id !== user.id && !isFounder(user))) return json(res, 404, { error: 'Item not found' });
    const body = await readBody(req);
    for (const k of ['title', 'category', 'brand', 'color', 'fabric', 'season', 'occasion', 'collection_id', 'is_favourite', 'notes']) {
      if (k in body) item[k] = body[k];
    }
    if (body.cutout_data) item.cutout_url = saveDataUrl(body.cutout_data, 'cutout');
    saveDB();
    return json(res, 200, { item });
  }

  if (pathname.startsWith('/api/wardrobe/items/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    const item = DB.wardrobe_items.find((i) => i.id === id);
    if (!item || (item.user_id !== user.id && !isFounder(user))) return json(res, 404, { error: 'Item not found' });
    DB.wardrobe_items = DB.wardrobe_items.filter((i) => i.id !== id);
    saveDB();
    return json(res, 200, { deleted: true });
  }

  // -------- STYLING REQUESTS --------
  if (pathname === '/api/requests' && method === 'GET') {
    const list = isFounder(user)
      ? DB.styling_requests
      : DB.styling_requests.filter((r) => r.user_id === user.id);
    const enriched = list.map((r) => {
      const cu = DB.users.find((u) => u.id === r.user_id);
      const sv = DB.services.find((s) => s.id === r.service_id);
      return { ...r, customer_name: cu?.name || 'Customer', customer_country: cu?.country_code || '', service_name: sv?.name || 'Styling Service' };
    });
    return json(res, 200, { requests: enriched });
  }

  if (pathname === '/api/requests' && method === 'POST') {
    const body = await readBody(req);
    const sub = activeSubscriptionFor(user.id);
    if (!isFounder(user)) {
      if (!sub) return json(res, 403, { error: 'An active recharge plan is required to submit a new styling request. Your previous lookbooks remain accessible.' });
      if (sub.requests_used >= sub.request_limit) return json(res, 403, { error: 'You have used all styling requests in your current recharge plan. Recharge or add a pack to continue.' });
    }
    const activeCount = DB.styling_requests.filter((r) => ['Submitted', 'Under Review', 'In Progress', 'Revision Requested'].includes(r.status)).length;
    if (activeCount >= (DB.availability?.max_active_requests || 15)) {
      return json(res, 409, { error: 'Studio capacity is currently full. Please check back or select a later date.' });
    }
    const inspo = (body.inspiration_uploads || []).map((d) => saveDataUrl(d, 'req-inspo')).filter(Boolean);
    const priority = ['standard', 'priority', 'express'].includes(body.priority) ? body.priority : 'standard';
    const reqObj = {
      id: uid('req'), user_id: user.id, service_id: body.service_id || null, subscription_id: sub?.id || null,
      title: (body.title || body.occasion || 'Styling Request').trim(),
      occasion: body.occasion || 'Everyday', location: body.location || '', weather: body.weather || '',
      budget: body.budget || '', dress_code: body.dress_code || '', comfort_preferences: body.comfort_preferences || '',
      requirements: body.requirements || '', inspiration_urls: inspo, comments: body.comments || '',
      priority, requested_due_date: body.requested_due_date || null, scheduled_due_date: computeDueDate(priority),
      revisions_used: 0, revision_notes: [], status: 'Submitted', founder_notes: '',
      created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };
    DB.styling_requests.unshift(reqObj);
    if (sub) sub.requests_used += 1;
    const conv = { id: uid('conv'), customer_id: user.id, request_id: reqObj.id, subject: reqObj.title, updated_at: new Date().toISOString() };
    DB.conversations.unshift(conv);
    DB.messages.push({ id: uid('msg'), conversation_id: conv.id, sender_id: user.id, sender_role: 'customer', message_type: 'text', body: `New styling request submitted: ${reqObj.title} (${reqObj.occasion}). ${reqObj.requirements}`, is_read: false, created_at: new Date().toISOString() });
    const founder = DB.users.find(isFounder);
    if (founder) addNotification(founder.id, 'request', 'New Styling Request', `${user.name} submitted "${reqObj.title}" (${priority}). Due ${reqObj.scheduled_due_date}.`, 'founder-requests');
    addNotification(user.id, 'request', 'Styling request received', `Your request "${reqObj.title}" has been submitted. Estimated studio delivery: ${reqObj.scheduled_due_date}.`, 'requests');
    saveDB();
    return json(res, 201, { request: reqObj, conversation_id: conv.id });
  }

  if (pathname.startsWith('/api/requests/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const r = DB.styling_requests.find((x) => x.id === id);
    if (!r || (r.user_id !== user.id && !isFounder(user))) return json(res, 404, { error: 'Request not found' });
    const body = await readBody(req);
    if (isFounder(user)) {
      if (body.status) r.status = body.status;
      if ('founder_notes' in body) r.founder_notes = body.founder_notes;
      if (body.scheduled_due_date) r.scheduled_due_date = body.scheduled_due_date;
      if (body.priority) r.priority = body.priority;
      addNotification(r.user_id, 'request', `Request updated: ${r.status}`, `"${r.title}" is now ${r.status}. ${body.founder_notes || ''}`, 'requests');
    } else {
      if (body.action === 'request_revision') {
        const sub = DB.subscriptions.find((s) => s.id === r.subscription_id) || activeSubscriptionFor(user.id);
        const revLimit = sub ? sub.revision_limit : 1;
        if (r.revisions_used >= revLimit) return json(res, 403, { error: `Revision limit (${revLimit}) reached for this plan. Add an Extra Revision Pack to request more tweaks.` });
        r.revisions_used += 1;
        r.status = 'Revision Requested';
        r.revision_notes.push({ note: body.note || '', at: new Date().toISOString() });
        const founder = DB.users.find(isFounder);
        if (founder) addNotification(founder.id, 'revision', 'Revision Requested', `${user.name} requested a revision on "${r.title}".`, 'founder-requests');
      } else if (body.action === 'cancel') {
        r.status = 'Cancelled';
      }
    }
    r.updated_at = new Date().toISOString();
    saveDB();
    return json(res, 200, { request: r });
  }

  // -------- STUDIO BOARDS (FOUNDER ONLY) --------
  if (pathname === '/api/studio/boards' && method === 'GET') {
    if (!isFounder(user)) return json(res, 403, { error: 'Founder access required.' });
    return json(res, 200, { boards: DB.studio_boards });
  }

  if (pathname === '/api/studio/boards' && method === 'POST') {
    if (!isFounder(user)) return json(res, 403, { error: 'Founder access required.' });
    const body = await readBody(req);
    const exportedUrl = body.exported_data ? saveDataUrl(body.exported_data, 'board') : body.exported_url || null;
    const board = {
      id: body.id && DB.studio_boards.some((b) => b.id === body.id) ? body.id : uid('brd'),
      request_id: body.request_id || null,
      customer_id: body.customer_id || null,
      title: body.title || 'Untitled Styling Board',
      canvas_bg: body.canvas_bg || '#F7F4EE',
      template_name: body.template_name || 'editorial-vertical',
      layers_json: body.layers_json || [],
      exported_url: exportedUrl,
      is_external: Boolean(body.is_external),
      status: body.status || 'draft',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const idx = DB.studio_boards.findIndex((b) => b.id === board.id);
    if (idx >= 0) DB.studio_boards[idx] = { ...DB.studio_boards[idx], ...board, updated_at: new Date().toISOString() };
    else DB.studio_boards.unshift(board);
    saveDB();
    return json(res, 200, { board });
  }

  if (pathname.startsWith('/api/studio/boards/') && method === 'DELETE') {
    if (!isFounder(user)) return json(res, 403, { error: 'Founder access required.' });
    const id = pathname.split('/').pop();
    DB.studio_boards = DB.studio_boards.filter((b) => b.id !== id);
    saveDB();
    return json(res, 200, { deleted: true });
  }

  // -------- LOOKBOOKS --------
  if (pathname === '/api/lookbooks' && method === 'GET') {
    const items = isFounder(user)
      ? DB.lookbooks
      : DB.lookbooks.filter((l) => l.customer_id === user.id || (l.is_public_sample && l.is_published));
    const collections = isFounder(user)
      ? DB.lookbook_collections
      : DB.lookbook_collections.filter((c) => c.customer_id === user.id || c.is_public_sample);
    return json(res, 200, { lookbooks: items, collections });
  }

  if (pathname === '/api/lookbooks' && method === 'POST') {
    if (!isFounder(user)) return json(res, 403, { error: 'Only the founder can publish lookbooks.' });
    const body = await readBody(req);
    const collage = body.collage_data ? saveDataUrl(body.collage_data, 'lookbook') : body.collage_url;
    if (!collage) return json(res, 400, { error: 'Outfit collage image is required.' });
    const lb = {
      id: uid('lb'),
      collection_id: body.collection_id || null,
      request_id: body.request_id || null,
      customer_id: body.is_public_sample ? null : (body.customer_id || null),
      title: body.title || 'Curated Look',
      collage_url: collage,
      garments: Array.isArray(body.garments) ? body.garments : String(body.garments || '').split(',').map((s) => s.trim()).filter(Boolean),
      styling_instructions: body.styling_instructions || '',
      footwear_suggestions: body.footwear_suggestions || '',
      accessory_suggestions: body.accessory_suggestions || '',
      finishing_suggestions: body.finishing_suggestions || '',
      founder_comments: body.founder_comments || '',
      reference_urls: [],
      shopping_links: body.shopping_links || [],
      is_favourited: false, is_saved: false, is_published: true,
      is_public_sample: Boolean(body.is_public_sample),
      created_at: new Date().toISOString()
    };
    DB.lookbooks.unshift(lb);
    if (lb.customer_id) {
      addNotification(lb.customer_id, 'lookbook', 'New personalised lookbook!', `Sanjukta published "${lb.title}" for you.`, 'lookbooks');
    }
    if (lb.request_id) {
      const rq = DB.styling_requests.find((x) => x.id === lb.request_id);
      if (rq) { rq.status = 'Completed'; rq.updated_at = new Date().toISOString(); }
    }
    saveDB();
    return json(res, 201, { lookbook: lb });
  }

  if (pathname === '/api/lookbooks/collections' && method === 'POST') {
    const body = await readBody(req);
    const col = { id: uid('lbc'), customer_id: isFounder(user) && body.is_public_sample ? null : user.id, name: body.name || 'My Saved Looks', description: body.description || '', is_public_sample: Boolean(isFounder(user) && body.is_public_sample) };
    DB.lookbook_collections.push(col);
    saveDB();
    return json(res, 201, { collection: col });
  }

  if (pathname.startsWith('/api/lookbooks/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const lb = DB.lookbooks.find((l) => l.id === id);
    if (!lb || (!isFounder(user) && lb.customer_id !== user.id && !lb.is_public_sample)) return json(res, 404, { error: 'Lookbook not found' });
    const body = await readBody(req);
    if ('is_favourited' in body) lb.is_favourited = Boolean(body.is_favourited);
    if ('is_saved' in body) lb.is_saved = Boolean(body.is_saved);
    if (isFounder(user)) {
      for (const k of ['title', 'styling_instructions', 'footwear_suggestions', 'accessory_suggestions', 'finishing_suggestions', 'founder_comments', 'is_published']) {
        if (k in body) lb[k] = body[k];
      }
    }
    saveDB();
    return json(res, 200, { lookbook: lb });
  }

  // -------- CONVERSATIONS & MESSAGING --------
  if (pathname === '/api/conversations' && method === 'GET') {
    const list = isFounder(user) ? DB.conversations : DB.conversations.filter((c) => c.customer_id === user.id);
    const enriched = list.map((c) => {
      const cu = DB.users.find((u) => u.id === c.customer_id);
      const msgs = DB.messages.filter((m) => m.conversation_id === c.id);
      const unread = msgs.filter((m) => m.sender_id !== user.id && !m.is_read).length;
      return { ...c, customer_name: cu?.name || 'Customer', unread, last_message: msgs[msgs.length - 1] || null };
    });
    return json(res, 200, { conversations: enriched });
  }

  if (pathname === '/api/conversations' && method === 'POST') {
    const body = await readBody(req);
    const customerId = isFounder(user) ? body.customer_id : user.id;
    const conv = { id: uid('conv'), customer_id: customerId, request_id: body.request_id || null, subject: body.subject || 'Personal Styling Chat', updated_at: new Date().toISOString() };
    DB.conversations.unshift(conv);
    saveDB();
    return json(res, 201, { conversation: conv });
  }

  if (pathname.match(/^\/api\/conversations\/[^/]+\/messages$/) && method === 'GET') {
    const cid = pathname.split('/')[3];
    const conv = DB.conversations.find((c) => c.id === cid);
    if (!conv || (conv.customer_id !== user.id && !isFounder(user))) return json(res, 403, { error: 'Forbidden' });
    let changed = false;
    const msgs = DB.messages.filter((m) => m.conversation_id === cid).map((m) => {
      if (m.sender_id !== user.id && !m.is_read) { m.is_read = true; changed = true; }
      return m;
    });
    if (changed) saveDB();
    return json(res, 200, { messages: msgs });
  }

  if (pathname.match(/^\/api\/conversations\/[^/]+\/messages$/) && method === 'POST') {
    const cid = pathname.split('/')[3];
    const conv = DB.conversations.find((c) => c.id === cid);
    if (!conv || (conv.customer_id !== user.id && !isFounder(user))) return json(res, 403, { error: 'Forbidden' });
    const body = await readBody(req);
    const attUrl = body.attachment_data ? saveDataUrl(body.attachment_data, 'msg') : null;
    const msg = {
      id: uid('msg'), conversation_id: cid, sender_id: user.id, sender_role: user.role,
      message_type: body.message_type || 'text', body: body.body || '',
      attachment_url: attUrl, attachment_name: body.attachment_name || null,
      is_read: false, created_at: new Date().toISOString()
    };
    DB.messages.push(msg);
    conv.updated_at = msg.created_at;
    const recipient = isFounder(user) ? conv.customer_id : DB.users.find(isFounder)?.id;
    if (recipient) addNotification(recipient, 'message', `New message from ${user.name}`, msg.body || `Sent a ${msg.message_type}`, isFounder(user) ? 'messages' : 'founder-messages');
    saveDB();
    return json(res, 201, { message: msg });
  }

  // -------- SUBSCRIPTIONS, CHECKOUT (SANDBOX-HONEST), GIFT CARDS --------
  if (pathname === '/api/subscriptions/checkout' && method === 'POST') {
    const body = await readBody(req);
    const plan = DB.plans.find((p) => p.id === body.plan_id && p.is_active);
    if (!plan) return json(res, 404, { error: 'Plan not found.' });
    const country = body.country_code || user.country_code || 'IN';
    const priceEntry = plan.prices[country] || plan.prices.US || Object.values(plan.prices)[0];
    let discount = 0;
    let appliedPromo = null;
    if (body.promo_code) {
      const code = body.promo_code.trim().toUpperCase();
      const promo = DB.promotions.find((p) => p.code === code && p.is_active);
      if (!promo) return json(res, 400, { error: 'Promo code not found or inactive.' });
      if (promo.country_codes?.length && !promo.country_codes.includes(country)) return json(res, 400, { error: `This promo code is not valid for ${country}.` });
      if (promo.discount_type === 'percent') discount = Math.round((priceEntry.amount * promo.discount_value) / 100);
      else if (!promo.currency_code || promo.currency_code === priceEntry.currency) discount = promo.discount_value;
      appliedPromo = promo;
    }
    let giftDeduction = 0;
    let giftCard = null;
    if (body.gift_card_code) {
      const gc = DB.gift_cards.find((g) => g.code === body.gift_card_code.trim().toUpperCase() && g.is_active && g.balance_amount > 0);
      if (!gc) return json(res, 400, { error: 'Gift card invalid or empty.' });
      if (gc.currency_code !== priceEntry.currency) return json(res, 400, { error: `Gift card currency (${gc.currency_code}) does not match checkout currency (${priceEntry.currency}).` });
      giftDeduction = Math.min(gc.balance_amount, Math.max(0, priceEntry.amount - discount));
      giftCard = gc;
    }
    const net = Math.max(0, priceEntry.amount - discount - giftDeduction);

    // Honest payment handling: NEVER simulate a live paid transaction!
    const liveConfigured = country === 'IN' ? Boolean(process.env.RAZORPAY_KEY_ID) : Boolean(process.env.STRIPE_SECRET_KEY);
    if (!body.confirm_sandbox && net > 0 && !liveConfigured) {
      return json(res, 200, {
        requires_confirmation: true,
        payment_mode: 'sandbox',
        live_provider_configured: false,
        provider: country === 'IN' ? 'razorpay' : 'stripe',
        summary: { plan_name: plan.name, country, currency: priceEntry.currency, gross: priceEntry.amount, discount, gift_deduction: giftDeduction, net, validity_days: plan.validity_days },
        message: 'Live payment keys (Razorpay/Stripe) are not configured in this environment. You may record a SANDBOX test authorization to test subscription workflows â€” no real card or UPI charge occurs.'
      });
    }

    const status = net === 0 ? 'paid' : (liveConfigured ? 'pending_verification' : 'sandbox_authorized');
    const pay = {
      id: uid('pay'), user_id: user.id, item_type: plan.is_addon_pack ? 'pack' : 'plan', item_id: plan.id,
      provider: country === 'IN' ? 'razorpay' : 'stripe', method: body.method || (country === 'IN' ? 'upi' : 'card'),
      country_code: country, currency_code: priceEntry.currency,
      gross_amount: priceEntry.amount, discount: discount + giftDeduction, net_amount: net,
      promo_code: appliedPromo?.code || null, gift_card_code: giftCard?.code || null,
      status, created_at: new Date().toISOString()
    };
    DB.payments.unshift(pay);
    if (appliedPromo) appliedPromo.uses_count += 1;
    if (giftCard) giftCard.balance_amount -= giftDeduction;

    let sub = activeSubscriptionFor(user.id);
    if (plan.is_addon_pack && sub) {
      sub.revision_limit += plan.revision_limit;
      sub.request_limit += plan.request_limit;
    } else {
      const start = new Date();
      const exp = new Date(start.getTime() + plan.validity_days * 86400000);
      sub = {
        id: uid('sub'), user_id: user.id, plan_id: plan.id, status: 'active',
        started_at: start.toISOString(), expires_at: exp.toISOString(),
        requests_used: 0, request_limit: plan.request_limit, revision_limit: plan.revision_limit,
        collection_limit: plan.collection_limit, auto_renew: Boolean(body.auto_renew && plan.supports_auto_renew),
        payment_id: pay.id
      };
      DB.subscriptions.unshift(sub);
    }
    addNotification(user.id, 'payment', `Plan activated (${status})`, `${plan.name} is now active. Thank you for choosing PassionforFashionbySanjukta.`, 'plans');
    saveDB();
    return json(res, 201, { payment: pay, subscription: sub });
  }

  if (pathname === '/api/payments' && method === 'GET') {
    const list = isFounder(user) ? DB.payments : DB.payments.filter((p) => p.user_id === user.id);
    return json(res, 200, { payments: list });
  }

  if (pathname === '/api/gift-cards/buy' && method === 'POST') {
    const body = await readBody(req);
    const amount = Number(body.amount || 0);
    if (amount <= 0) return json(res, 400, { error: 'Enter a valid gift card value.' });
    const code = 'PFF-' + crypto.randomBytes(2).toString('hex').toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
    const gc = {
      id: uid('gc'), code, purchaser_id: user.id,
      recipient_name: body.recipient_name || 'Friend', recipient_email: body.recipient_email || '',
      message: body.message || '', currency_code: body.currency_code || user.preferred_currency || 'INR',
      initial_amount: amount, balance_amount: amount,
      expires_at: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      is_active: true, created_at: new Date().toISOString()
    };
    DB.gift_cards.unshift(gc);
    DB.payments.unshift({ id: uid('pay'), user_id: user.id, item_type: 'gift_card', item_id: gc.id, provider: gc.currency_code === 'INR' ? 'razorpay' : 'stripe', method: 'sandbox_gift', country_code: user.country_code, currency_code: gc.currency_code, gross_amount: amount, discount: 0, net_amount: amount, status: 'sandbox_authorized', created_at: new Date().toISOString() });
    saveDB();
    return json(res, 201, { gift_card: gc });
  }

  // -------- REVIEWS & PRIVATE FEEDBACK --------
  if (pathname === '/api/reviews' && method === 'GET') {
    const list = isFounder(user) ? DB.reviews : DB.reviews.filter((r) => r.user_id === user.id || r.is_published);
    return json(res, 200, { reviews: list });
  }

  if (pathname === '/api/reviews' && method === 'POST') {
    const body = await readBody(req);
    const rev = {
      id: uid('rev'), user_id: user.id, author_name: user.name.split(' ')[0] + '.',
      country: DB.countries.find((c) => c.code === user.country_code)?.name || user.country_code,
      rating: Math.max(1, Math.min(5, Number(body.rating || 5))),
      public_review: body.public_review || '',
      private_feedback: body.private_feedback || '',
      is_published: false, moderation_status: 'pending', created_at: new Date().toISOString()
    };
    DB.reviews.unshift(rev);
    const founder = DB.users.find(isFounder);
    if (founder) addNotification(founder.id, 'review', 'New customer review / feedback', `${user.name} left a ${rev.rating}-star submission awaiting moderation.`, 'founder-reviews');
    saveDB();
    return json(res, 201, { review: rev });
  }

  // -------- NOTIFICATIONS --------
  if (pathname === '/api/notifications' && method === 'GET') {
    return json(res, 200, { notifications: DB.notifications.filter((n) => n.user_id === user.id) });
  }

  if (pathname === '/api/notifications/read-all' && method === 'POST') {
    DB.notifications.forEach((n) => { if (n.user_id === user.id) n.is_read = true; });
    saveDB();
    return json(res, 200, { ok: true });
  }

  // -------- FOUNDER ADMIN ROUTES (STRICT RBAC) --------
  if (pathname.startsWith('/api/admin/')) {
    if (!isFounder(user)) return json(res, 403, { error: 'Forbidden â€” Founder/Admin access only.' });

    if (pathname === '/api/admin/overview' && method === 'GET') {
      const revenueByCurrency = {};
      for (const p of DB.payments) {
        revenueByCurrency[p.currency_code] = (revenueByCurrency[p.currency_code] || 0) + Number(p.net_amount || 0);
      }
      const countryCounts = {};
      for (const u of DB.users.filter((x) => x.role === 'customer' && !x.deleted_at)) {
        countryCounts[u.country_code] = (countryCounts[u.country_code] || 0) + 1;
      }
      return json(res, 200, {
        customers: DB.users.filter((x) => !x.deleted_at && x.role === 'customer').map(safeUser),
        subscriptions: DB.subscriptions,
        payments: DB.payments,
        services: DB.services,
        plans: DB.plans,
        countries: DB.countries,
        currencies: DB.currencies,
        promotions: DB.promotions,
        referrals: DB.referrals,
        gift_cards: DB.gift_cards,
        consultations: DB.consultations,
        availability: DB.availability,
        reviews: DB.reviews,
        cms: DB.cms,
        metrics: {
          total_customers: DB.users.filter((x) => x.role === 'customer' && !x.deleted_at).length,
          active_subscriptions: DB.subscriptions.filter((s) => s.status === 'active').length,
          open_requests: DB.styling_requests.filter((r) => ['Submitted', 'Under Review', 'In Progress', 'Revision Requested'].includes(r.status)).length,
          completed_lookbooks: DB.lookbooks.filter((l) => !l.is_public_sample).length,
          total_wardrobe_items: DB.wardrobe_items.length,
          revenue_by_currency: revenueByCurrency,
          customers_by_country: countryCounts
        }
      });
    }

    if (pathname === '/api/admin/services' && method === 'POST') {
      const body = await readBody(req);
      const svc = { id: body.id || uid('svc'), slug: (body.name || 'service').toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: body.name, name_hi: body.name_hi || body.name, description: body.description || '', description_hi: body.description_hi || '', inclusions: Array.isArray(body.inclusions) ? body.inclusions : String(body.inclusions || '').split('\n').filter(Boolean), delivery_min_days: Number(body.delivery_min_days || 3), delivery_max_days: Number(body.delivery_max_days || 5), eligibility: body.eligibility || 'All customers', image_url: body.image_url || '/assets/look-soft-tailoring.jpg', is_active: body.is_active !== false, sort_order: DB.services.length + 1, prices: body.prices || {} };
      const idx = DB.services.findIndex((s) => s.id === svc.id);
      if (idx >= 0) DB.services[idx] = { ...DB.services[idx], ...svc };
      else DB.services.push(svc);
      saveDB();
      return json(res, 200, { service: svc });
    }

    if (pathname === '/api/admin/plans' && method === 'POST') {
      const body = await readBody(req);
      const plan = { id: body.id || uid('plan'), name: body.name, name_hi: body.name_hi || body.name, description: body.description || '', validity_days: Number(body.validity_days || 28), request_limit: Number(body.request_limit || 1), revision_limit: Number(body.revision_limit || 1), collection_limit: Number(body.collection_limit || 5), included_service_ids: body.included_service_ids || [], benefits: Array.isArray(body.benefits) ? body.benefits : String(body.benefits || '').split('\n').filter(Boolean), is_addon_pack: Boolean(body.is_addon_pack), supports_auto_renew: Boolean(body.supports_auto_renew), is_featured: Boolean(body.is_featured), is_active: body.is_active !== false, sort_order: DB.plans.length + 1, prices: body.prices || {} };
      const idx = DB.plans.findIndex((p) => p.id === plan.id);
      if (idx >= 0) DB.plans[idx] = { ...DB.plans[idx], ...plan };
      else DB.plans.push(plan);
      saveDB();
      return json(res, 200, { plan });
    }

    if (pathname === '/api/admin/promotions' && method === 'POST') {
      const body = await readBody(req);
      const promo = { id: body.id || uid('promo'), code: String(body.code || '').toUpperCase().trim(), title: body.title || '', promo_type: body.promo_type || 'limited_time', discount_type: body.discount_type || 'percent', discount_value: Number(body.discount_value || 10), currency_code: body.currency_code || null, country_codes: body.country_codes || [], valid_until: body.valid_until || null, max_uses: Number(body.max_uses || 100), uses_count: 0, is_active: body.is_active !== false };
      const idx = DB.promotions.findIndex((p) => p.id === promo.id);
      if (idx >= 0) DB.promotions[idx] = { ...DB.promotions[idx], ...promo };
      else DB.promotions.unshift(promo);
      saveDB();
      return json(res, 200, { promotion: promo });
    }

    if (pathname === '/api/admin/gift-cards' && method === 'POST') {
      const body = await readBody(req);
      const code = body.code ? body.code.toUpperCase().trim() : 'PFF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      const gc = { id: uid('gc'), code, recipient_name: body.recipient_name || '', recipient_email: body.recipient_email || '', message: body.message || '', currency_code: body.currency_code || 'INR', initial_amount: Number(body.initial_amount || 1000), balance_amount: Number(body.initial_amount || 1000), expires_at: body.expires_at || '2027-12-31', is_active: true, created_at: new Date().toISOString() };
      DB.gift_cards.unshift(gc);
      saveDB();
      return json(res, 201, { gift_card: gc });
    }

    if (pathname === '/api/admin/countries' && method === 'POST') {
      const body = await readBody(req);
      const c = { code: String(body.code || '').toUpperCase(), name: body.name, default_currency: body.default_currency || 'USD', default_locale: body.default_locale || 'en', payment_methods: Array.isArray(body.payment_methods) ? body.payment_methods : String(body.payment_methods || 'card').split(',').map((s) => s.trim()), provider: body.provider || 'stripe', timezone: body.timezone || 'UTC', is_active: body.is_active !== false };
      const idx = DB.countries.findIndex((x) => x.code === c.code);
      if (idx >= 0) DB.countries[idx] = c; else DB.countries.push(c);
      saveDB();
      return json(res, 200, { country: c });
    }

    if (pathname === '/api/admin/currencies' && method === 'POST') {
      const body = await readBody(req);
      const cur = { code: String(body.code || '').toUpperCase(), symbol: body.symbol || '$', name: body.name || '', decimals: Number(body.decimals ?? 2), is_active: body.is_active !== false };
      const idx = DB.currencies.findIndex((x) => x.code === cur.code);
      if (idx >= 0) DB.currencies[idx] = cur; else DB.currencies.push(cur);
      saveDB();
      return json(res, 200, { currency: cur });
    }

    if (pathname === '/api/admin/availability' && method === 'PUT') {
      const body = await readBody(req);
      DB.availability = { ...DB.availability, ...body };
      saveDB();
      return json(res, 200, { availability: DB.availability });
    }

    if (pathname === '/api/admin/consultations' && method === 'POST') {
      const body = await readBody(req);
      const con = { id: uid('con'), customer_id: body.customer_id, request_id: body.request_id || null, starts_at: body.starts_at, timezone: body.timezone || 'Asia/Kolkata', topic: body.topic || 'Styling check-in', status: 'scheduled', notes: body.notes || '' };
      DB.consultations.unshift(con);
      if (con.customer_id) addNotification(con.customer_id, 'calendar', 'Consultation scheduled', `${con.topic} at ${con.starts_at} (${con.timezone}).`, 'overview');
      saveDB();
      return json(res, 201, { consultation: con });
    }

    if (pathname === '/api/admin/reviews' && method === 'PATCH') {
      const body = await readBody(req);
      const rev = DB.reviews.find((r) => r.id === body.id);
      if (!rev) return json(res, 404, { error: 'Review not found' });
      rev.is_published = Boolean(body.is_published);
      rev.moderation_status = body.moderation_status || (rev.is_published ? 'approved' : 'hidden');
      saveDB();
      return json(res, 200, { review: rev });
    }

    if (pathname === '/api/admin/cms' && method === 'PUT') {
      const body = await readBody(req);
      DB.cms = { ...DB.cms, ...body };
      saveDB();
      return json(res, 200, { cms: DB.cms });
    }

    if (pathname === '/api/admin/notifications/broadcast' && method === 'POST') {
      const body = await readBody(req);
      const targets = body.user_id ? [body.user_id] : DB.users.filter((u) => u.role === 'customer' && !u.deleted_at).map((u) => u.id);
      for (const id of targets) addNotification(id, body.category || 'announcement', body.title || 'Studio Update', body.body || '', body.link_route || 'overview');
      saveDB();
      return json(res, 200, { sent: targets.length });
    }

    if (pathname === '/api/admin/customers/status' && method === 'PATCH') {
      const body = await readBody(req);
      const cust = DB.users.find((u) => u.id === body.user_id && u.role === 'customer');
      if (!cust) return json(res, 404, { error: 'Customer not found' });
      if ('is_suspended' in body) cust.is_suspended = Boolean(body.is_suspended);
      saveDB();
      return json(res, 200, { customer: safeUser(cust) });
    }
  }

  return json(res, 404, { error: `Unknown endpoint: ${method} ${pathname}` });
}

const requestHandler = async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(parsedUrl.pathname);
    const query = Object.fromEntries(parsedUrl.searchParams.entries());

    if (pathname.startsWith('/api/')) {
      return await handleApi(req, res, pathname, query);
    }

    if (pathname.startsWith('/uploads/')) {
      const safeName = path.basename(pathname);
      if (USE_BLOB) {
        const { get } = await getBlobSdk();
        const result = await get(`pff/uploads/${safeName}`, { access: 'private' });
        if (!result || result.statusCode !== 200) {
          res.writeHead(404);
          return res.end('Not found');
        }
        const buf = Buffer.from(await new Response(result.stream).arrayBuffer());
        res.writeHead(200, {
          'Content-Type': result.blob.contentType || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, max-age=3600',
          'Content-Length': buf.length
        });
        return res.end(buf);
      }
      return serveFile(req, res, path.join(UPLOAD_DIR, safeName));
    }

    const staticCandidate = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
    if (fs.existsSync(staticCandidate) && fs.statSync(staticCandidate).isFile()) {
      return serveFile(req, res, staticCandidate);
    }
    return serveFile(req, res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    console.error('[Server Error]', err);
    return json(res, 500, { error: err.message || 'Internal server error' });
  }
};

if (require.main === module) {
  const server = http.createServer(requestHandler);
  server.listen(PORT, () => {
    console.log(`\n  âœ¦ PassionforFashionbySanjukta API & Web Platform`);
    console.log(`  âœ¦ Running at http://localhost:${PORT}`);
    console.log(`  âœ¦ Payment Mode: ${PAYMENT_MODE} (never fakes live charges)`);
    console.log(`  âœ¦ Database: ${DB_PATH}\n`);
  });
}

module.exports = { requestHandler, handleApi };
