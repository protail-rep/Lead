const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const localEnv = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(localEnv)) dotenv.config({ path: localEnv });
dotenv.config();
const express = require('express');
const cors = require('cors');
const zlib = require('zlib');
const webpush = require('web-push');
const { db, initDb, genId, hashPassword, verifyPassword, isTurso } = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Async route wrapper so Express 4 catches rejected promises cleanly
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function getAppVersion() {
  try {
    const idxPath = path.join(__dirname, '..', 'client', 'dist', 'index.html');
    if (fs.existsSync(idxPath)) {
      return fs.readFileSync(idxPath, 'utf-8').slice(0, 256) + ':' + Math.round(fs.statSync(idxPath).mtimeMs);
    }
  } catch {}
  return 'v1';
}

async function getAuthUser(req) {
  const token = req.headers['x-session-token'];
  if (!token) return null;
  const user = await db.get(
    `SELECT u.id, u.name, u.email, u.mobile, u.role, u.store_id, u.active, u.created_at,
            s.name as store_name, s.code as store_code
     FROM user_sessions sess
     JOIN users u ON sess.user_id = u.id
     LEFT JOIN stores s ON u.store_id = s.id
     WHERE sess.token = ? AND u.active = 1`,
    token
  );
  return user || null;
}

const requireAuth = asyncHandler(async (req, res, next) => {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ detail: 'Not authenticated' });
  req.user = user;
  next();
});

function requireSuperAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'Super Admin') {
    return res.status(403).json({ detail: 'Super Admin access required.' });
  }
  next();
}

function getAgingBucket(createdAt) {
  const days = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000);
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  if (days <= 180) return '91-180';
  return '180+';
}

function isSameLocalDay(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function isOverdue(reminderDate, status) {
  if (!reminderDate || status !== 'OPEN') return false;
  const d = new Date(reminderDate);
  return !isNaN(d.getTime()) && d.getTime() < Date.now();
}

function scopeLeadsForUser(leads, user) {
  if (user.role === 'Super Admin' || user.role === 'Area Sales Manager') {
    return leads;
  }
  if (user.role === 'Store Manager' || user.role === 'Sales Executive') {
    return user.store_id ? leads.filter((l) => l.store_id === user.store_id) : [];
  }
  return [];
}

async function sendWhatsAppGroupMessage(groupId, message) {
  if (!groupId) return { sent: false, reason: 'No WhatsApp Group ID on store' };
  const row = await db.get("SELECT value FROM settings WHERE key = 'whatsapp_api'");
  if (!row) return { sent: false, reason: 'WhatsApp API not configured' };

  const cfg = JSON.parse(row.value);
  if (!cfg.enabled) return { sent: false, reason: 'WhatsApp API is disabled in Settings' };
  if (!cfg.api_url || !cfg.instance_id || !cfg.access_token) {
    return { sent: false, reason: 'Missing API URL, Instance ID, or Access Token' };
  }

  const payload = {
    group_id: groupId,
    type: 'text',
    message,
    instance_id: cfg.instance_id,
    access_token: cfg.access_token,
  };

  const qs = new URLSearchParams(payload).toString();
  const sep = cfg.api_url.includes('?') ? '&' : '?';

  let res = await fetch(`${cfg.api_url}${sep}${qs}`, { method: 'GET' });
  let text = await res.text();

  if (!res.ok || !text || text.trim() === '[]') {
    const postRes = await fetch(cfg.api_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const postText = await postRes.text();
    if (postRes.ok && postText && postText.trim() !== '[]') {
      res = postRes;
      text = postText;
    }
  }

  if (!res.ok) {
    throw new Error(`WhatsApp API error (${res.status}): ${text}`);
  }

  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {}

  if (!text || text.trim() === '[]' || (parsed && parsed.status === 'error')) {
    return {
      sent: false,
      reason: `Gateway rejected or returned empty (${text || 'empty'}). Check that Instance ID "${cfg.instance_id}" is connected/online in CloudWA and the Group ID is valid.`,
    };
  }

  return { sent: true, response: text };
}

const MOTIVATION_QUOTES = [
  '🔥 Create business with speed and action!',
  '⚡ Fast follow-up wins the deal—call now!',
  '🚀 Every enquiry is a future happy customer!',
  '🎯 Strike while the iron is hot—connect today!',
  '💪 Great service turns walk-ins into lifelong buyers!',
  '🏆 Speed + clarity = closed deals. Let’s go!',
  '✨ One quick call can turn interest into an order!',
  '🔔 Be the first to respond and lead the sale!',
  '📈 Consistency builds champions—own this lead!',
  '🤝 Listen well, solve fast, and close with confidence!',
  '⏱️ Minutes matter—reach out before the moment cools!',
  '💡 Show the value, win the trust, close the sale!',
  '🌟 Today’s follow-up is tomorrow’s revenue!',
  '🔥 Energy and urgency create unstoppable results!',
  '🎉 Turn this enquiry into a 5-star LG Best Shop experience!',
];

// --- WEB PUSH (VAPID) ---
let vapidPublicKey = '';
async function initWebPush() {
  const row = await db.get("SELECT value FROM settings WHERE key = 'vapid_keys'");
  let keys;
  if (row) {
    keys = JSON.parse(row.value);
  } else {
    keys = webpush.generateVAPIDKeys();
    await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'vapid_keys', JSON.stringify(keys));
  }
  vapidPublicKey = keys.publicKey;
  webpush.setVapidDetails('mailto:admin@lgonline.co.in', keys.publicKey, keys.privateKey);
}

async function notifyStoreUsersPush(lead, storeName) {
  if (!vapidPublicKey) return;
  const subs = await db.all(
    `SELECT ps.id, ps.subscription_json
     FROM push_subscriptions ps
     JOIN users u ON ps.user_id = u.id
     WHERE u.active = 1
       AND (u.role IN ('Super Admin', 'Area Sales Manager') OR u.store_id = ?)`,
    lead.store_id
  );
  if (!subs.length) return;

  const payload = JSON.stringify({
    title: `🔔 New Lead — ${storeName || 'Protail LMS'}`,
    body: `${lead.customer_name || lead.customer_mobile} · ${lead.product}`,
    url: `/leads/${lead.id}`,
    tag: lead.id,
  });

  await Promise.all(
    subs.map(async (row) => {
      try {
        await webpush.sendNotification(JSON.parse(row.subscription_json), payload);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.run('DELETE FROM push_subscriptions WHERE id = ?', row.id);
        }
      }
    })
  );
}

async function notifyAsmSupportPush(lead, storeName, supportType, supportNote, requestedBy) {
  if (!vapidPublicKey) return;
  const subs = await db.all(
    `SELECT ps.id, ps.subscription_json
     FROM push_subscriptions ps
     JOIN users u ON ps.user_id = u.id
     WHERE u.active = 1
       AND u.role IN ('Super Admin', 'Area Sales Manager')`
  );
  if (!subs.length) return;

  const payload = JSON.stringify({
    title: `🆘 ASM Support Needed — ${storeName || 'Store'}`,
    body: `${supportType}: ${lead.customer_name || lead.customer_mobile} (${lead.product}) — by ${requestedBy}`,
    url: `/leads/${lead.id}`,
    tag: `asm-support-${lead.id}`,
  });

  await Promise.all(
    subs.map(async (row) => {
      try {
        await webpush.sendNotification(JSON.parse(row.subscription_json), payload);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.run('DELETE FROM push_subscriptions WHERE id = ?', row.id);
        }
      }
    })
  );
}

async function notifyStoreAsmResolvedPush(lead, storeName, actionTaken, resolvedBy) {
  if (!vapidPublicKey) return;
  const subs = await db.all(
    `SELECT ps.id, ps.subscription_json
     FROM push_subscriptions ps
     JOIN users u ON ps.user_id = u.id
     WHERE u.active = 1
       AND u.role IN ('Sales Executive', 'Store Manager')
       AND u.store_id = ?`,
    lead.store_id
  );
  if (!subs.length) return;

  const payload = JSON.stringify({
    title: `✅ ASM Action Taken — ${storeName || 'Protail LMS'}`,
    body: `${lead.customer_name || lead.customer_mobile} (${lead.product}): ${actionTaken} — by ${resolvedBy}`,
    url: `/leads/${lead.id}`,
    tag: `asm-resolved-${lead.id}`,
  });

  await Promise.all(
    subs.map(async (row) => {
      try {
        await webpush.sendNotification(JSON.parse(row.subscription_json), payload);
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          await db.run('DELETE FROM push_subscriptions WHERE id = ?', row.id);
        }
      }
    })
  );
}

app.get('/api/push/public-key', requireAuth, asyncHandler(async (req, res) => {
  if (!vapidPublicKey) await initWebPush();
  res.json({ publicKey: vapidPublicKey });
}));

app.post('/api/push/subscribe', requireAuth, asyncHandler(async (req, res) => {
  const { subscription } = req.body || {};
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ detail: 'Valid push subscription required.' });
  }
  const now = new Date().toISOString();
  await db.run(
    'INSERT OR REPLACE INTO push_subscriptions (id, user_id, endpoint, subscription_json, created_at) VALUES (?, ?, ?, ?, ?)',
    genId('push'),
    req.user.id,
    subscription.endpoint,
    JSON.stringify(subscription),
    now
  );
  res.json({ ok: true });
}));

app.post('/api/push/unsubscribe', requireAuth, asyncHandler(async (req, res) => {
  const { endpoint } = req.body || {};
  if (endpoint) {
    await db.run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', endpoint, req.user.id);
  }
  res.json({ ok: true });
}));

// --- PUBLIC QUICK-LEAD FORM (Token-Protected, No Login) ---
async function getOrInitQuickLeadConfig() {
  const row = await db.get("SELECT value FROM settings WHERE key = 'quick_lead'");
  if (row) return JSON.parse(row.value);
  const cfg = { enabled: true, secret: genId('ql').replace('ql_', ''), default_source: 'Direct / Boss' };
  await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'quick_lead', JSON.stringify(cfg));
  return cfg;
}

const STORE_SEQUENCE = [
  'kr puram',
  'haralur',
  'kadugudi',
  'sarjapur',
  'koramangala',
  'hsr',
  'carmelaram',
  'high priority',
  'b2b',
];

function getStoreOrderIndex(name) {
  const n = String(name || '').trim().toLowerCase();
  const idx = STORE_SEQUENCE.findIndex((key) => n === key || n.includes(key));
  return idx === -1 ? STORE_SEQUENCE.length : idx;
}

function sortStoresBySequence(stores) {
  return [...stores].sort((a, b) => {
    const diff = getStoreOrderIndex(a.name) - getStoreOrderIndex(b.name);
    return diff !== 0 ? diff : String(a.name || '').localeCompare(String(b.name || ''));
  });
}

app.get('/api/public/quick-lead/meta', asyncHandler(async (req, res) => {
  const cfg = await getOrInitQuickLeadConfig();
  if (!cfg.enabled || !req.query.key || req.query.key !== cfg.secret) {
    return res.status(403).json({ detail: 'Invalid or disabled Quick-Lead link.' });
  }
  const stores = sortStoresBySequence(
    await db.all('SELECT id, name, code FROM stores WHERE active = 1 ORDER BY created_at ASC')
  );
  const users = await db.all('SELECT id, name, store_id, role FROM users WHERE active = 1 ORDER BY name ASC');
  const catRow = await db.get("SELECT value FROM settings WHERE key = 'product_categories'");
  const srcRow = await db.get("SELECT value FROM settings WHERE key = 'lead_sources'");
  res.json({
    stores,
    users,
    product_categories: catRow ? JSON.parse(catRow.value) : null,
    lead_sources: srcRow ? JSON.parse(srcRow.value) : ['Walk-in', 'Phone', 'WhatsApp', 'Referral'],
    default_source: cfg.default_source || 'Direct / Boss',
  });
}));

app.post('/api/public/quick-lead', asyncHandler(async (req, res) => {
  const cfg = await getOrInitQuickLeadConfig();
  if (!cfg.enabled || !req.body?.key || req.body.key !== cfg.secret) {
    return res.status(403).json({ detail: 'Invalid or disabled Quick-Lead link.' });
  }
  const {
    customer_name = '',
    customer_mobile,
    product,
    source = cfg.default_source || 'Direct / Boss',
    store_id,
    assigned_to = '',
    priority = 'Hot',
    approx_value = null,
    remarks = '',
  } = req.body || {};

  if (!customer_mobile || !product || !store_id) {
    return res.status(400).json({ detail: 'Mobile, product, and store are required.' });
  }

  const id = genId('lead');
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO leads (
      id, customer_name, customer_mobile, product, source, status,
      store_id, assigned_to, approx_value, reminder_date, remarks, priority, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, '', ?, ?, ?, ?)`,
    id,
    String(customer_name || '').trim(),
    String(customer_mobile).trim(),
    product,
    source,
    store_id,
    assigned_to || '',
    approx_value !== '' && approx_value !== null ? Number(approx_value) : null,
    String(remarks || '').trim(),
    ['Hot', 'Warm', 'Cold'].includes(priority) ? priority : 'Hot',
    now,
    now
  );

  await db.run(
    'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    genId('note'),
    id,
    'Quick-Lead Form',
    '',
    'Submitted via Quick-Lead mobile link.',
    now
  );

  const created = await db.get('SELECT * FROM leads WHERE id = ?', id);
  const store = await db.get('SELECT name, whatsapp_group_id FROM stores WHERE id = ?', store_id);

  let whatsapp_status = { sent: false };
  if (store?.whatsapp_group_id) {
    const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    const quote = MOTIVATION_QUOTES[Math.floor(Math.random() * MOTIVATION_QUOTES.length)];
    const msg = [
      '🌟 FRESH BUSINESS LEAD ALERT 🌟',
      `📌 Lead Source ${(created.source || 'Direct').toUpperCase()}`,
      '━━━━━━━━━━━━━━━',
      `👤 ${(created.customer_name || 'Customer').toUpperCase()} | 📞 ${created.customer_mobile}`,
      `📺 ${(created.product || '').toUpperCase()}`,
      created.remarks ? `📝 ${created.remarks.toUpperCase()}` : null,
      '━━━━━━━━━━━━━━━',
      `${quote} | 🕒 ${timestamp}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      whatsapp_status = await sendWhatsAppGroupMessage(store.whatsapp_group_id, msg);
    } catch (err) {
      whatsapp_status = { sent: false, error: err.message };
    }
  }

  notifyStoreUsersPush(created, store?.name).catch(() => {});

  res.status(201).json({ id: created.id, whatsapp_status });
}));

// --- HEALTH ---
app.get('/api/health', asyncHandler(async (req, res) => {
  await db.get('SELECT 1 as ok');
  res.json({ ok: true, mode: isTurso ? 'turso' : 'local-sqlite', version: getAppVersion() });
}));

// --- AUTH ROUTES ---
app.post('/api/auth/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ detail: 'Email and password are required.' });
  }
  const user = await db.get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', String(email).trim());

  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ detail: 'Invalid email or password.' });
  }
  if (!user.active) {
    return res.status(403).json({ detail: 'Your account is deactivated. Contact a Super Admin.' });
  }

  const token = genId('sess');
  await db.run(
    'INSERT INTO user_sessions (token, user_id, created_at) VALUES (?, ?, ?)',
    token,
    user.id,
    new Date().toISOString()
  );
  const fullUser = await db.get(
    `SELECT u.id, u.name, u.email, u.mobile, u.role, u.store_id, u.active, u.created_at,
            s.name as store_name, s.code as store_code
     FROM users u LEFT JOIN stores s ON u.store_id = s.id
     WHERE u.id = ?`,
    user.id
  );
  res.json({ token, user: fullUser });
}));

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json(req.user);
});

app.post('/api/auth/logout', asyncHandler(async (req, res) => {
  const token = req.headers['x-session-token'];
  if (token) await db.run('DELETE FROM user_sessions WHERE token = ?', token);
  res.json({ ok: true });
}));

function toIstDateStr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

// --- DASHBOARD ---
app.get('/api/dashboard', requireAuth, asyncHandler(async (req, res) => {
  const { store_id = '', from = '', to = '' } = req.query;
  const allLeads = await db.all('SELECT * FROM leads WHERE COALESCE(is_deleted, 0) = 0');
  let leads = scopeLeadsForUser(allLeads, req.user);

  if (store_id && ['Super Admin', 'Area Sales Manager'].includes(req.user.role)) {
    leads = leads.filter((l) => l.store_id === store_id);
  }
  if (from) {
    leads = leads.filter((l) => toIstDateStr(l.created_at) >= from);
  }
  if (to) {
    leads = leads.filter((l) => toIstDateStr(l.created_at) <= to);
  }

  const statuses = ['OPEN', 'LONG TERM', 'SUCCESS', 'LOST', 'DROPPED'];
  const statusSummary = {};
  for (const st of statuses) {
    const matching = leads.filter((l) => l.status === st);
    statusSummary[st] = {
      count: matching.length,
      value: matching.reduce((sum, l) => sum + (Number(l.approx_value) || 0), 0),
    };
  }

  const todaysLeads = leads.filter((l) => isSameLocalDay(l.created_at)).length;
  const todayFollowUps = leads.filter((l) => l.status === 'OPEN' && isSameLocalDay(l.reminder_date)).length;
  const overdue = leads.filter((l) => isOverdue(l.reminder_date, l.status)).length;
  const unattended = leads.filter((l) => l.status === 'OPEN' && !(l.last_followed_up_at || '')).length;

  const buildReviewSummary = (statusField) => ({
    pendingOpenReview: leads.filter((l) => l.status === 'OPEN' && !(l[statusField] || '')).length,
    pendingLostReview: leads.filter((l) => l.status === 'LOST' && !(l[statusField] || '')).length,
    pendingDroppedReview: leads.filter((l) => l.status === 'DROPPED' && !(l[statusField] || '')).length,
    interventionNeeded: leads.filter(
      (l) => l.status === 'OPEN' && l[statusField] === 'Intervention Needed'
    ).length,
  });

  const smReviewSummary = buildReviewSummary('sm_review_status');
  const asmReviewSummary = buildReviewSummary('review_status');

  const storesRows = await db.all('SELECT id, name FROM stores');
  const usersRows = await db.all('SELECT id, name, store_id FROM users');
  const storesMap = new Map(storesRows.map((s) => [s.id, s.name]));
  const usersMap = new Map(usersRows.map((u) => [u.id, u]));

  const storeStats = new Map();
  const execStats = new Map();

  for (const l of leads) {
    const sName = storesMap.get(l.store_id) || 'Unknown Store';
    if (!storeStats.has(l.store_id)) {
      storeStats.set(l.store_id, { id: l.store_id, name: sName, total: 0, open: 0, won: 0, wonValue: 0 });
    }
    const st = storeStats.get(l.store_id);
    st.total++;
    if (l.status === 'OPEN') st.open++;
    if (l.status === 'SUCCESS') {
      st.won++;
      st.wonValue += Number(l.approx_value) || 0;
    }

    const execKey = l.assigned_to || `unassigned_${l.store_id}`;
    const execUser = l.assigned_to ? usersMap.get(l.assigned_to) : null;
    if (!execStats.has(execKey)) {
      execStats.set(execKey, {
        id: execKey,
        name: execUser ? execUser.name : 'Unassigned',
        store: sName,
        total: 0,
        open: 0,
        won: 0,
        wonValue: 0,
      });
    }
    const ex = execStats.get(execKey);
    ex.total++;
    if (l.status === 'OPEN') ex.open++;
    if (l.status === 'SUCCESS') {
      ex.won++;
      ex.wonValue += Number(l.approx_value) || 0;
    }
  }

  const sortLeaderboard = (arr) =>
    arr
      .map((r) => ({ ...r, conversion: r.total > 0 ? Math.round((r.won / r.total) * 100) : 0 }))
      .sort((a, b) => b.wonValue - a.wonValue || b.won - a.won || b.total - a.total);

  const storeLeaderboard = sortLeaderboard(Array.from(storeStats.values()));
  const execLeaderboard = sortLeaderboard(Array.from(execStats.values()));

  const buckets = ['0-30', '31-60', '61-90', '91-180', '180+'];
  const matrix = buckets.map((bucket) => {
    const row = {
      bucket,
      OPEN: 0,
      'LONG TERM': 0,
      SUCCESS: 0,
      LOST: 0,
      DROPPED: 0,
      total: 0,
      values: { OPEN: 0, 'LONG TERM': 0, SUCCESS: 0, LOST: 0, DROPPED: 0, total: 0 },
    };
    for (const l of leads) {
      if (getAgingBucket(l.created_at) === bucket) {
        const val = Number(l.approx_value) || 0;
        if (row[l.status] !== undefined) {
          row[l.status]++;
          row.values[l.status] += val;
        }
        row.total++;
        row.values.total += val;
      }
    }
    return row;
  });

  const grandTotalValue = leads.reduce((sum, l) => sum + (Number(l.approx_value) || 0), 0);

  const asmSupportRequests = leads
    .filter((l) => l.asm_support_status === 'Requested')
    .sort((a, b) => String(b.asm_support_at || '').localeCompare(String(a.asm_support_at || '')))
    .map((l) => ({
      id: l.id,
      customer_name: l.customer_name,
      customer_mobile: l.customer_mobile,
      product: l.product,
      approx_value: l.approx_value,
      store_id: l.store_id,
      store_name: storesMap.get(l.store_id) || '',
      asm_support_type: l.asm_support_type || 'Support',
      asm_support_note: l.asm_support_note || '',
      asm_support_by: l.asm_support_by || '',
      asm_support_at: l.asm_support_at || '',
    }));

  const sevenDaysAgoMs = Date.now() - 7 * 86400000;
  const asmSupportResolved = leads
    .filter(
      (l) =>
        l.asm_support_status === 'Resolved' &&
        l.asm_support_resolved_at &&
        new Date(l.asm_support_resolved_at).getTime() >= sevenDaysAgoMs
    )
    .sort((a, b) =>
      String(b.asm_support_resolved_at || '').localeCompare(String(a.asm_support_resolved_at || ''))
    )
    .map((l) => ({
      id: l.id,
      customer_name: l.customer_name,
      customer_mobile: l.customer_mobile,
      product: l.product,
      approx_value: l.approx_value,
      store_id: l.store_id,
      store_name: storesMap.get(l.store_id) || '',
      asm_support_type: l.asm_support_type || 'Support',
      asm_support_note: l.asm_support_note || '',
      asm_support_action: l.asm_support_action || '',
      asm_support_resolved_by: l.asm_support_resolved_by || '',
      asm_support_resolved_at: l.asm_support_resolved_at || '',
    }));

  res.json({
    statusSummary,
    todaysLeads,
    todayFollowUps,
    overdue,
    unattended,
    smReviewSummary,
    asmReviewSummary,
    asmSupportRequests,
    asmSupportResolved,
    storeLeaderboard,
    execLeaderboard,
    matrix,
    grandTotal: leads.length,
    grandTotalValue,
  });
}));

// --- LEADS ---
app.get('/api/leads/latest', requireAuth, asyncHandler(async (req, res) => {
  const rows = await db.all(
    `SELECT l.id, l.customer_name, l.customer_mobile, l.product, l.store_id, l.created_at, s.name as store_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     WHERE COALESCE(l.is_deleted, 0) = 0
     ORDER BY l.created_at DESC
     LIMIT 20`
  );
  const scoped = scopeLeadsForUser(rows, req.user);
  const latestLead = scoped[0] || null;

  let latestSupportEvent = null;
  if (['Super Admin', 'Area Sales Manager'].includes(req.user.role)) {
    const reqRow = await db.get(
      `SELECT l.id, l.customer_name, l.customer_mobile, l.product, l.store_id, s.name as store_name,
              l.asm_support_type, l.asm_support_note, l.asm_support_by, l.asm_support_at
       FROM leads l
       LEFT JOIN stores s ON l.store_id = s.id
       WHERE COALESCE(l.is_deleted, 0) = 0
         AND l.asm_support_status = 'Requested'
       ORDER BY l.asm_support_at DESC
       LIMIT 1`
    );
    if (reqRow && reqRow.asm_support_at) {
      latestSupportEvent = {
        key: `req:${reqRow.id}:${reqRow.asm_support_at}`,
        kind: 'request',
        id: reqRow.id,
        customer_name: reqRow.customer_name,
        customer_mobile: reqRow.customer_mobile,
        product: reqRow.product,
        store_name: reqRow.store_name,
        type: reqRow.asm_support_type,
        note: reqRow.asm_support_note,
        actor: reqRow.asm_support_by,
      };
    }
  } else if (req.user.store_id) {
    const resRow = await db.get(
      `SELECT l.id, l.customer_name, l.customer_mobile, l.product, l.store_id, s.name as store_name,
              l.asm_support_type, l.asm_support_action, l.asm_support_resolved_by, l.asm_support_resolved_at
       FROM leads l
       LEFT JOIN stores s ON l.store_id = s.id
       WHERE COALESCE(l.is_deleted, 0) = 0
         AND l.store_id = ?
         AND l.asm_support_status = 'Resolved'
       ORDER BY l.asm_support_resolved_at DESC
       LIMIT 1`,
      req.user.store_id
    );
    if (resRow && resRow.asm_support_resolved_at) {
      latestSupportEvent = {
        key: `res:${resRow.id}:${resRow.asm_support_resolved_at}`,
        kind: 'resolved',
        id: resRow.id,
        customer_name: resRow.customer_name,
        customer_mobile: resRow.customer_mobile,
        product: resRow.product,
        store_name: resRow.store_name,
        type: resRow.asm_support_type,
        note: resRow.asm_support_action,
        actor: resRow.asm_support_resolved_by,
      };
    }
  }

  let unattendedOver5m = null;
  if (['Sales Executive', 'Store Manager'].includes(req.user.role) && req.user.store_id) {
    const cutoffIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const pendingRows = await db.all(
      `SELECT l.id, l.customer_name, l.customer_mobile, l.product, l.created_at, s.name as store_name
       FROM leads l
       LEFT JOIN stores s ON l.store_id = s.id
       WHERE COALESCE(l.is_deleted, 0) = 0
         AND l.store_id = ?
         AND l.status = 'OPEN'
         AND COALESCE(l.last_followed_up_at, '') = ''
         AND l.created_at <= ?
       ORDER BY l.created_at ASC`,
      req.user.store_id,
      cutoffIso
    );
    if (pendingRows.length > 0) {
      const oldest = pendingRows[0];
      unattendedOver5m = {
        count: pendingRows.length,
        oldestId: oldest.id,
        oldestName: oldest.customer_name || oldest.customer_mobile,
        oldestProduct: oldest.product,
        storeName: oldest.store_name || 'Store',
      };
    }
  }

  if (!latestLead) {
    return res.json(latestSupportEvent || unattendedOver5m ? { id: null, latestSupportEvent, unattendedOver5m } : null);
  }
  res.json({ ...latestLead, latestSupportEvent, unattendedOver5m });
}));

app.get('/api/leads/check-duplicate', requireAuth, asyncHandler(async (req, res) => {
  const digits = String(req.query.mobile || '').replace(/\D/g, '');
  if (digits.length < 7) return res.json([]);
  const tail = digits.length >= 10 ? digits.slice(-10) : digits;
  const rows = await db.all(
    `SELECT l.id, l.customer_name, l.customer_mobile, l.product, l.status, s.name as store_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     WHERE COALESCE(l.is_deleted, 0) = 0
       AND l.status IN ('OPEN', 'LONG TERM')
     ORDER BY l.created_at DESC`
  );
  const matches = rows
    .filter((r) => {
      const rDigits = String(r.customer_mobile || '').replace(/\D/g, '');
      return rDigits.endsWith(tail) || (digits.length >= 7 && rDigits === digits);
    })
    .slice(0, 5);
  res.json(matches);
}));

app.get('/api/leads', requireAuth, asyncHandler(async (req, res) => {
  const { search = '', status = '', store_id = '', aging = '', priority = '', call_status = '', review_status = '', review_scope = '', filter = '', from = '', to = '', sort = 'newest' } = req.query;
  const orderDir = sort === 'oldest' ? 'ASC' : 'DESC';
  const rawLeads = await db.all(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE COALESCE(l.is_deleted, 0) = 0
     ORDER BY l.created_at ${orderDir}`
  );

  let leads = scopeLeadsForUser(rawLeads, req.user);

  if (search) {
    const q = search.toLowerCase();
    leads = leads.filter(
      (l) =>
        (l.customer_name || '').toLowerCase().includes(q) ||
        (l.customer_mobile || '').toLowerCase().includes(q) ||
        (l.product || '').toLowerCase().includes(q)
    );
  }
  if (status) {
    leads = leads.filter((l) => l.status === status);
  }
  if (store_id) {
    leads = leads.filter((l) => l.store_id === store_id);
  }
  if (aging) {
    leads = leads.filter((l) => getAgingBucket(l.created_at) === aging);
  }
  if (priority) {
    leads = leads.filter((l) => (l.priority || 'Warm') === priority);
  }
  if (call_status) {
    leads = leads.filter((l) => (l.last_call_status || '') === call_status);
  }
  if (from) {
    leads = leads.filter((l) => toIstDateStr(l.created_at) >= from);
  }
  if (to) {
    leads = leads.filter((l) => toIstDateStr(l.created_at) <= to);
  }
  const scopeField =
    review_scope === 'sm' || (!review_scope && req.user.role === 'Store Manager')
      ? 'sm_review_status'
      : 'review_status';

  if (review_status === 'pending') {
    leads = leads.filter((l) => !(l[scopeField] || ''));
  } else if (review_status) {
    leads = leads.filter((l) => (l[scopeField] || '') === review_status);
  }
  if (filter === 'today_leads') {
    leads = leads.filter((l) => isSameLocalDay(l.created_at));
  } else if (filter === 'today_followups') {
    leads = leads.filter((l) => l.status === 'OPEN' && isSameLocalDay(l.reminder_date));
  } else if (filter === 'overdue') {
    leads = leads.filter((l) => isOverdue(l.reminder_date, l.status));
  } else if (filter === 'unattended') {
    leads = leads.filter((l) => l.status === 'OPEN' && !(l.last_followed_up_at || ''));
  }

  res.json(leads);
}));

app.get('/api/leads/export', requireAuth, asyncHandler(async (req, res) => {
  if (!['Super Admin', 'Area Sales Manager'].includes(req.user.role)) {
    return res.status(403).json({ detail: 'Only Super Admins and Area Sales Managers can export leads.' });
  }
  const { search = '', status = '', store_id = '', aging = '', priority = '', call_status = '', review_status = '', review_scope = '', filter = '', from = '', to = '', sort = 'newest' } = req.query;
  const orderDir = sort === 'oldest' ? 'ASC' : 'DESC';
  const rawLeads = await db.all(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE COALESCE(l.is_deleted, 0) = 0
     ORDER BY l.created_at ${orderDir}`
  );

  let leads = scopeLeadsForUser(rawLeads, req.user);

  if (search) {
    const q = search.toLowerCase();
    leads = leads.filter(
      (l) =>
        (l.customer_name || '').toLowerCase().includes(q) ||
        (l.customer_mobile || '').toLowerCase().includes(q) ||
        (l.product || '').toLowerCase().includes(q)
    );
  }
  if (status) leads = leads.filter((l) => l.status === status);
  if (store_id) leads = leads.filter((l) => l.store_id === store_id);
  if (aging) leads = leads.filter((l) => getAgingBucket(l.created_at) === aging);
  if (priority) leads = leads.filter((l) => (l.priority || 'Warm') === priority);
  if (call_status) leads = leads.filter((l) => (l.last_call_status || '') === call_status);
  if (from) leads = leads.filter((l) => toIstDateStr(l.created_at) >= from);
  if (to) leads = leads.filter((l) => toIstDateStr(l.created_at) <= to);

  const scopeField =
    review_scope === 'sm' || (!review_scope && req.user.role === 'Store Manager')
      ? 'sm_review_status'
      : 'review_status';
  if (review_status === 'pending') leads = leads.filter((l) => !(l[scopeField] || ''));
  else if (review_status) leads = leads.filter((l) => (l[scopeField] || '') === review_status);

  if (filter === 'today_leads') leads = leads.filter((l) => isSameLocalDay(l.created_at));
  else if (filter === 'today_followups') leads = leads.filter((l) => l.status === 'OPEN' && isSameLocalDay(l.reminder_date));
  else if (filter === 'overdue') leads = leads.filter((l) => isOverdue(l.reminder_date, l.status));
  else if (filter === 'unattended') leads = leads.filter((l) => l.status === 'OPEN' && !(l.last_followed_up_at || ''));

  const headers = [
    'Lead ID',
    'Created Date',
    'Customer Name',
    'Mobile',
    'Product',
    'Lead Source',
    'Store',
    'Store Code',
    'Sales Executive',
    'Priority',
    'Status',
    'Loss / Drop Reason',
    'Approx Value',
    'Follow-up Date',
    'Last Attended Date',
    'Last Attended By',
    'Last Call Outcome',
    'Remarks',
    'Invoice / SO No.',
    'SM Review Status',
    'SM Remarks',
    'ASM / Admin Review Status',
    'ASM / Admin Remarks',
  ];

  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  };
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const csvLines = [headers.join(',')].concat(
    leads.map((l) =>
      [
        l.id,
        fmtDate(l.created_at),
        l.customer_name || '',
        l.customer_mobile,
        l.product,
        l.source || '',
        l.store_name || '',
        l.store_code || '',
        l.owner_name || 'Unassigned',
        l.priority || 'Warm',
        l.status,
        l.loss_reason || '',
        l.approx_value ?? '',
        l.invoice_or_so_no || '',
        fmtDate(l.reminder_date),
        fmtDate(l.last_followed_up_at),
        l.last_followed_up_by || '',
        l.last_call_status || '',
        l.remarks || '',
        l.sm_review_status || '',
        l.sm_review_remarks || '',
        l.review_status || '',
        l.review_remarks || '',
      ]
        .map(esc)
        .join(',')
    )
  );

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="leads-export-${stamp}.csv"`);
  res.send(csvLines.join('\n'));
}));

app.post('/api/leads', requireAuth, asyncHandler(async (req, res) => {
  const {
    customer_name = '',
    customer_mobile,
    product,
    source = 'Walk-in',
    status = 'OPEN',
    store_id,
    assigned_to = '',
    approx_value = null,
    reminder_date = '',
    remarks = '',
    loss_reason = '',
    invoice_or_so_no = '',
    priority = 'Warm',
  } = req.body || {};

  const targetStoreId =
    ['Sales Executive', 'Store Manager'].includes(req.user.role) && req.user.store_id
      ? req.user.store_id
      : store_id;

  if (!customer_mobile || !product || !targetStoreId) {
    return res.status(400).json({ detail: 'Mobile, product, and store are required.' });
  }
  if (status === 'SUCCESS' && !String(invoice_or_so_no || '').trim()) {
    return res.status(400).json({
      detail: 'Invoice No. or Sales Order No. is required when marking a lead as SUCCESS.',
    });
  }
  if (['LOST', 'DROPPED'].includes(status)) {
    if (!String(loss_reason || '').trim()) {
      return res.status(400).json({ detail: `Reason is required when status is ${status}.` });
    }
    if (String(remarks || '').trim().length < 10) {
      return res.status(400).json({
        detail: `Detailed remarks (at least 10 characters) are required when marking a lead as ${status}.`,
      });
    }
  }

  const id = genId('lead');
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO leads (
      id, customer_name, customer_mobile, product, source, status,
      store_id, assigned_to, approx_value, reminder_date, remarks, loss_reason, invoice_or_so_no, priority, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    customer_name.trim(),
    customer_mobile.trim(),
    product,
    source,
    status,
    targetStoreId,
    assigned_to || '',
    approx_value !== '' && approx_value !== null ? Number(approx_value) : null,
    reminder_date || '',
    remarks.trim(),
    ['LOST', 'DROPPED'].includes(status) ? String(loss_reason || '').trim() : '',
    status === 'SUCCESS' ? String(invoice_or_so_no || '').trim() : '',
    ['Hot', 'Warm', 'Cold'].includes(priority) ? priority : 'Warm',
    now,
    now
  );

  const created = await db.get('SELECT * FROM leads WHERE id = ?', id);
  const store = await db.get('SELECT name, whatsapp_group_id FROM stores WHERE id = ?', targetStoreId);

  let whatsapp_status = { sent: false };
  if (store?.whatsapp_group_id) {
    const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
    const quote = MOTIVATION_QUOTES[Math.floor(Math.random() * MOTIVATION_QUOTES.length)];
    const msg = [
      '🌟 FRESH BUSINESS LEAD ALERT 🌟',
      `📌 Lead Source ${(created.source || 'Walk-in').toUpperCase()}`,
      '━━━━━━━━━━━━━━━',
      `👤 ${(created.customer_name || 'Customer').toUpperCase()} | 📞 ${created.customer_mobile}`,
      `📺 ${(created.product || '').toUpperCase()}`,
      created.remarks ? `📝 ${created.remarks.toUpperCase()}` : null,
      '━━━━━━━━━━━━━━━',
      `${quote} | 🕒 ${timestamp}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      whatsapp_status = await sendWhatsAppGroupMessage(store.whatsapp_group_id, msg);
    } catch (err) {
      console.error('WhatsApp trigger failed:', err.message);
      whatsapp_status = { sent: false, error: err.message };
    }
  }

  notifyStoreUsersPush(created, store?.name).catch(() => {});

  res.status(201).json({ ...created, whatsapp_status });
}));

app.get('/api/leads/:id', requireAuth, asyncHandler(async (req, res) => {
  const lead = await db.get(
    `SELECT l.*, s.name as store_name, s.code as store_code, s.timings as store_timings, s.location_url as store_location, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.id = ?`,
    req.params.id
  );
  if (!lead) return res.status(404).json({ detail: 'Lead not found' });

  const notes = await db.all('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC', lead.id);
  res.json({ ...lead, notes });
}));

app.patch('/api/leads/:id', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM leads WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Lead not found' });

  const fields = req.body || {};
  if (
    !['Area Sales Manager', 'Super Admin'].includes(req.user.role) &&
    fields.store_id !== undefined &&
    fields.store_id !== existing.store_id
  ) {
    return res.status(403).json({ detail: 'Only Area Sales Managers or Super Admins can reassign stores.' });
  }
  if (
    !['Store Manager', 'Area Sales Manager', 'Super Admin'].includes(req.user.role) &&
    fields.assigned_to !== undefined &&
    fields.assigned_to !== existing.assigned_to
  ) {
    return res.status(403).json({ detail: 'Only Managers or Super Admins can assign sales executives.' });
  }
  const nextStoreId = fields.store_id !== undefined ? fields.store_id : existing.store_id;
  let nextAssigned = fields.assigned_to !== undefined ? fields.assigned_to : existing.assigned_to;
  if (fields.store_id !== undefined && fields.store_id !== existing.store_id && fields.assigned_to === undefined) {
    nextAssigned = '';
  }

  const nextStatus = fields.status !== undefined ? fields.status : existing.status;
  let nextLossReason = existing.loss_reason || '';
  let nextInvoiceNo = existing.invoice_or_so_no || '';
  if (fields.status !== undefined) {
    if (fields.status === 'SUCCESS') {
      nextInvoiceNo =
        fields.invoice_or_so_no !== undefined
          ? String(fields.invoice_or_so_no).trim()
          : nextInvoiceNo;
      if (!nextInvoiceNo) {
        return res.status(400).json({
          detail: 'Invoice No. or Sales Order No. is required when marking a lead as SUCCESS.',
        });
      }
      nextLossReason = '';
    } else if (['LOST', 'DROPPED'].includes(fields.status)) {
      nextLossReason = fields.loss_reason !== undefined ? String(fields.loss_reason).trim() : nextLossReason;
      nextInvoiceNo = '';
      if (fields.status !== existing.status) {
        if (!nextLossReason) {
          return res.status(400).json({ detail: `Reason is required when marking a lead as ${fields.status}.` });
        }
        if (String(fields.remarks ?? '').trim().length < 10) {
          return res.status(400).json({
            detail: `Detailed remarks (at least 10 characters) are required when marking a lead as ${fields.status}.`,
          });
        }
      }
    } else {
      nextLossReason = '';
      nextInvoiceNo = '';
    }
  } else {
    if (fields.loss_reason !== undefined) {
      nextLossReason = String(fields.loss_reason).trim();
    }
    if (fields.invoice_or_so_no !== undefined) {
      nextInvoiceNo = String(fields.invoice_or_so_no).trim();
    }
  }

  const now = new Date().toISOString();
  let nextCreatedAt = existing.created_at;
  let nextCreatedAtEdited = existing.created_at_edited ? 1 : 0;
  let createdDateChanged = false;

  if (fields.created_at !== undefined && fields.created_at !== existing.created_at) {
    if (existing.created_at_edited) {
      return res.status(403).json({ detail: 'Original lead date can only be changed once.' });
    }
    const parsed = new Date(fields.created_at);
    if (isNaN(parsed.getTime())) {
      return res.status(400).json({ detail: 'Invalid lead date.' });
    }
    nextCreatedAt = parsed.toISOString();
    nextCreatedAtEdited = 1;
    createdDateChanged = true;
  }

  await db.run(
    `UPDATE leads SET
      customer_name = ?,
      customer_mobile = ?,
      product = ?,
      source = ?,
      status = ?,
      store_id = ?,
      assigned_to = ?,
      approx_value = ?,
      reminder_date = ?,
      remarks = ?,
      loss_reason = ?,
      invoice_or_so_no = ?,
      priority = ?,
      created_at = ?,
      created_at_edited = ?,
      updated_at = ?
     WHERE id = ?`,
    fields.customer_name !== undefined ? fields.customer_name : existing.customer_name,
    fields.customer_mobile !== undefined ? fields.customer_mobile : existing.customer_mobile,
    fields.product !== undefined ? fields.product : existing.product,
    fields.source !== undefined ? fields.source : existing.source,
    nextStatus,
    nextStoreId,
    nextAssigned,
    fields.approx_value !== undefined
      ? fields.approx_value === '' || fields.approx_value === null
        ? null
        : Number(fields.approx_value)
      : existing.approx_value,
    fields.reminder_date !== undefined ? fields.reminder_date : existing.reminder_date,
    fields.remarks !== undefined ? fields.remarks : existing.remarks,
    nextLossReason,
    nextInvoiceNo,
    ['Hot', 'Warm', 'Cold'].includes(fields.priority) ? fields.priority : (existing.priority || 'Warm'),
    nextCreatedAt,
    nextCreatedAtEdited,
    now,
    existing.id
  );

  if (createdDateChanged) {
    await db.run(
      'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('note'),
      existing.id,
      req.user.name,
      req.user.email,
      `[Original Lead Date Updated] Changed from ${new Date(existing.created_at).toLocaleDateString('en-IN')} to ${new Date(nextCreatedAt).toLocaleDateString('en-IN')}.`,
      now
    );
  }

  if (
    fields.status !== undefined &&
    fields.status === 'SUCCESS' &&
    fields.status !== existing.status &&
    nextInvoiceNo
  ) {
    await db.run(
      'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('note'),
      existing.id,
      req.user.name,
      req.user.email,
      `[SUCCESS · Invoice / SO No.] ${nextInvoiceNo}`,
      now
    );
  }

  if (
    fields.status !== undefined &&
    ['LOST', 'DROPPED'].includes(fields.status) &&
    nextLossReason
  ) {
    await db.run(
      'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('note'),
      existing.id,
      req.user.name,
      req.user.email,
      `[${fields.status} Reason] ${nextLossReason}${fields.remarks ? ` — ${String(fields.remarks).trim()}` : ''}`,
      now
    );
  }

  const updated = await db.get(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.id = ?`,
    existing.id
  );
  const notes = await db.all('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC', existing.id);

  res.json({ ...updated, notes });
}));

app.delete('/api/leads/:id', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'Super Admin') {
    return res.status(403).json({ detail: 'Only Super Admins can delete leads.' });
  }
  const existing = await db.get('SELECT * FROM leads WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Lead not found' });

  const { reason } = req.body || {};
  if (!reason || !String(reason).trim()) {
    return res.status(400).json({ detail: 'A deletion reason is required.' });
  }
  const cleanReason = String(reason).trim();
  const now = new Date().toISOString();

  await db.run(
    `UPDATE leads SET is_deleted = 1, deleted_at = ?, deleted_by = ?, delete_reason = ?, updated_at = ? WHERE id = ?`,
    now,
    req.user.name,
    cleanReason,
    now,
    existing.id
  );

  await db.run(
    'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    genId('note'),
    existing.id,
    req.user.name,
    req.user.email,
    `[Deleted] Reason: ${cleanReason}`,
    now
  );

  await db.run(
    `INSERT INTO audit_logs (id, entity_type, entity_id, action, actor_name, actor_email, reason, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    genId('aud'),
    'lead',
    existing.id,
    'DELETE_LEAD',
    req.user.name,
    req.user.email,
    cleanReason,
    JSON.stringify({
      customer_name: existing.customer_name || 'Customer',
      customer_mobile: existing.customer_mobile,
      product: existing.product,
      approx_value: existing.approx_value,
    }),
    now
  );

  res.json({ ok: true });
}));

app.get('/api/deleted-leads', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const leads = await db.all(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE COALESCE(l.is_deleted, 0) = 1
     ORDER BY l.deleted_at DESC`
  );

  const auditLogs = await db.all('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200');
  res.json({ leads, auditLogs });
}));

app.post('/api/deleted-leads/:id/restore', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM leads WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Lead not found' });

  const now = new Date().toISOString();
  await db.run(
    `UPDATE leads SET is_deleted = 0, deleted_at = '', deleted_by = '', delete_reason = '', updated_at = ? WHERE id = ?`,
    now,
    existing.id
  );

  await db.run(
    'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    genId('note'),
    existing.id,
    req.user.name,
    req.user.email,
    '[Restored] Lead restored from Deleted Leads.',
    now
  );

  await db.run(
    `INSERT INTO audit_logs (id, entity_type, entity_id, action, actor_name, actor_email, reason, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    genId('aud'),
    'lead',
    existing.id,
    'RESTORE_LEAD',
    req.user.name,
    req.user.email,
    'Restored by Super Admin',
    JSON.stringify({
      customer_name: existing.customer_name || 'Customer',
      customer_mobile: existing.customer_mobile,
      product: existing.product,
    }),
    now
  );

  res.json({ ok: true });
}));

app.post('/api/leads/:id/notes', requireAuth, asyncHandler(async (req, res) => {
  const { content } = req.body || {};
  if (!content || !content.trim()) {
    return res.status(400).json({ detail: 'Note content is required.' });
  }
  const lead = await db.get('SELECT id FROM leads WHERE id = ?', req.params.id);
  if (!lead) return res.status(404).json({ detail: 'Lead not found' });

  const id = genId('note');
  const now = new Date().toISOString();
  await db.run(
    'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id,
    lead.id,
    req.user.name,
    req.user.email,
    content.trim(),
    now
  );
  await db.run(
    'UPDATE leads SET last_followed_up_at = ?, last_followed_up_by = ?, updated_at = ? WHERE id = ?',
    now,
    req.user.name,
    now,
    lead.id
  );

  const note = await db.get('SELECT * FROM lead_notes WHERE id = ?', id);
  res.status(201).json(note);
}));

app.patch('/api/leads/:id/notes/:noteId', requireAuth, asyncHandler(async (req, res) => {
  const note = await db.get(
    'SELECT * FROM lead_notes WHERE id = ? AND lead_id = ?',
    req.params.noteId,
    req.params.id
  );
  if (!note) return res.status(404).json({ detail: 'Note not found' });

  if ((note.author_email || '').toLowerCase() !== (req.user.email || '').toLowerCase()) {
    return res.status(403).json({ detail: 'Only the author can edit this note.' });
  }
  const c = note.content || '';
  if (c.startsWith('[') || c === 'Marked as followed up today.') {
    return res.status(403).json({ detail: 'System and review notes cannot be edited.' });
  }
  if (Date.now() - new Date(note.created_at).getTime() > 15 * 60 * 1000) {
    return res.status(403).json({ detail: 'Notes can only be edited within 15 minutes of posting.' });
  }

  const { content } = req.body || {};
  if (!content || !String(content).trim()) {
    return res.status(400).json({ detail: 'Note content is required.' });
  }

  const now = new Date().toISOString();
  await db.run(
    'UPDATE lead_notes SET content = ?, edited_at = ? WHERE id = ?',
    String(content).trim(),
    now,
    note.id
  );
  const updated = await db.get('SELECT * FROM lead_notes WHERE id = ?', note.id);
  res.json(updated);
}));

app.get('/api/reports/manager-reviews', requireAuth, asyncHandler(async (req, res) => {
  if (!['Super Admin', 'Area Sales Manager'].includes(req.user.role)) {
    return res.status(403).json({ detail: 'Only Super Admins and Area Sales Managers can download this report.' });
  }

  const rows = await db.all(
    `SELECT l.id, l.created_at, l.customer_name, l.customer_mobile, l.product,
            s.name as store_name, u.name as owner_name, l.status, l.loss_reason, l.approx_value,
            l.sm_review_status, l.sm_review_remarks, l.sm_reviewed_by, l.sm_reviewed_at,
            l.review_status, l.review_remarks, l.reviewed_by, l.reviewed_at
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE COALESCE(l.is_deleted, 0) = 0
       AND (
         COALESCE(l.sm_review_status, '') != '' OR COALESCE(l.sm_review_remarks, '') != '' OR
         COALESCE(l.review_status, '') != '' OR COALESCE(l.review_remarks, '') != ''
       )
     ORDER BY COALESCE(NULLIF(l.reviewed_at, ''), l.sm_reviewed_at, l.created_at) DESC`
  );

  const headers = [
    'Lead ID',
    'Created Date',
    'Customer Name',
    'Mobile',
    'Product',
    'Store',
    'Sales Executive',
    'Lead Status',
    'Loss / Drop Reason',
    'Approx Value',
    'SM Review Status',
    'SM Remarks',
    'SM Reviewed By',
    'SM Reviewed Date',
    'ASM / Admin Review Status',
    'ASM / Admin Remarks',
    'ASM / Admin Reviewed By',
    'ASM / Admin Reviewed Date',
  ];

  const fmtDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d.getTime())
      ? ''
      : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  };

  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const csvLines = [headers.join(',')].concat(
    rows.map((r) =>
      [
        r.id,
        fmtDate(r.created_at),
        r.customer_name || 'Customer',
        r.customer_mobile,
        r.product,
        r.store_name || '',
        r.owner_name || 'Unassigned',
        r.status,
        r.loss_reason || '',
        r.approx_value ?? '',
        r.sm_review_status || '',
        r.sm_review_remarks || '',
        r.sm_reviewed_by || '',
        fmtDate(r.sm_reviewed_at),
        r.review_status || '',
        r.review_remarks || '',
        r.reviewed_by || '',
        fmtDate(r.reviewed_at),
      ]
        .map(esc)
        .join(',')
    )
  );

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="manager-review-report-${stamp}.csv"`);
  res.send(csvLines.join('\n'));
}));

app.get('/api/reports/daily-activity', requireAuth, asyncHandler(async (req, res) => {
  if (!['Super Admin', 'Area Sales Manager', 'Store Manager'].includes(req.user.role)) {
    return res.status(403).json({ detail: 'Only Managers, ASM, or Super Admin can view this report.' });
  }

  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 1), 90);
  const format = String(req.query.format || '').toLowerCase();

  const toIstDay = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  };

  const formatDDMMYYYY = (ymd) => {
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y}`;
  };

  const todayYmd = toIstDay(new Date().toISOString());
  const dateList = [];
  const [ty, tm, td] = todayYmd.split('-').map(Number);
  const baseUtc = Date.UTC(ty, tm - 1, td);
  for (let i = 0; i < days; i++) {
    const dt = new Date(baseUtc - i * 86400000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    dateList.push(`${y}-${m}-${d}`);
  }
  const minDate = dateList[dateList.length - 1];

  let stores = sortStoresBySequence(await db.all('SELECT id, name FROM stores ORDER BY name ASC'));
  if (req.user.role === 'Store Manager' && req.user.store_id) {
    stores = stores.filter((s) => s.id === req.user.store_id);
  }
  const storeIds = new Set(stores.map((s) => s.id));

  const allLeads = await db.all(
    `SELECT id, store_id, status, created_at, updated_at, last_followed_up_at, sm_reviewed_at
     FROM leads
     WHERE COALESCE(is_deleted, 0) = 0`
  );
  const leads = allLeads.filter((l) => storeIds.has(l.store_id));
  const leadStoreMap = new Map(leads.map((l) => [l.id, l.store_id]));

  const notes = await db.all(
    `SELECT lead_id, content, created_at FROM lead_notes`
  );

  // Map day -> storeId -> Set of lead IDs for follow-ups and SM reviews
  const execSets = new Map();
  const smSets = new Map();
  const ensureSet = (map, day, storeId) => {
    const key = `${day}|${storeId}`;
    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    return set;
  };

  for (const l of leads) {
    const fDay = toIstDay(l.last_followed_up_at);
    if (fDay && fDay >= minDate) {
      ensureSet(execSets, fDay, l.store_id).add(l.id);
    }
    const smDay = toIstDay(l.sm_reviewed_at);
    if (smDay && smDay >= minDate) {
      ensureSet(smSets, smDay, l.store_id).add(l.id);
    }
  }

  for (const n of notes) {
    const sId = leadStoreMap.get(n.lead_id);
    if (!sId) continue;
    const nDay = toIstDay(n.created_at);
    if (!nDay || nDay < minDate) continue;
    const txt = String(n.content || '');
    if (txt.startsWith('[Store Manager ·')) {
      ensureSet(smSets, nDay, sId).add(n.lead_id);
    } else if (
      !txt.startsWith('[ASM / Admin ·') &&
      !txt.startsWith('[Original Lead Date Updated]')
    ) {
      ensureSet(execSets, nDay, sId).add(n.lead_id);
    }
  }

  const rows = dateList.map((ymd) => {
    const byStore = {};
    let totalOpen = 0;
    let totalExec = 0;
    let totalSm = 0;

    for (const st of stores) {
      let openCount = 0;
      for (const l of leads) {
        if (l.store_id !== st.id) continue;
        const cDay = toIstDay(l.created_at);
        if (!cDay || cDay > ymd) continue;
        if (l.status === 'OPEN') {
          openCount++;
        } else {
          const uDay = toIstDay(l.updated_at);
          if (uDay && uDay > ymd) openCount++;
        }
      }
      const execCount = (execSets.get(`${ymd}|${st.id}`) || new Set()).size;
      const smCount = (smSets.get(`${ymd}|${st.id}`) || new Set()).size;

      byStore[st.id] = { open: openCount, followedUp: execCount, smReviewed: smCount };
      totalOpen += openCount;
      totalExec += execCount;
      totalSm += smCount;
    }

    return {
      date: ymd,
      label: formatDDMMYYYY(ymd),
      byStore,
      total: { open: totalOpen, followedUp: totalExec, smReviewed: totalSm },
    };
  });

  if (format === 'csv') {
    const pad2 = (n) => String(n).padStart(2, '0');
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Date', ...stores.map((s) => `${s.name} (OPEN | Exec | SM)`)];
    if (stores.length > 1) headers.push('All Stores (OPEN | Exec | SM)');
    const csvLines = [headers.map(esc).join(',')].concat(
      rows.map((r) => {
        const cols = [r.label];
        for (const st of stores) {
          const c = r.byStore[st.id] || { open: 0, followedUp: 0, smReviewed: 0 };
          cols.push(`${pad2(c.open)} | ${pad2(c.followedUp)} | ${pad2(c.smReviewed)}`);
        }
        if (stores.length > 1) {
          cols.push(`${pad2(r.total.open)} | ${pad2(r.total.followedUp)} | ${pad2(r.total.smReviewed)}`);
        }
        return cols.map(esc).join(',');
      })
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="daily-activity-report-${todayYmd}.csv"`);
    return res.send(csvLines.join('\n'));
  }

  res.json({ stores, rows });
}));

app.post('/api/leads/:id/follow-up', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM leads WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Lead not found' });

  const { call_status = '' } = req.body || {};
  const cleanCallStatus = String(call_status || '').trim();
  const nextCallStatus = cleanCallStatus || existing.last_call_status || '';

  const now = new Date().toISOString();
  await db.run(
    'UPDATE leads SET last_followed_up_at = ?, last_followed_up_by = ?, last_call_status = ?, updated_at = ? WHERE id = ?',
    now,
    req.user.name,
    nextCallStatus,
    now,
    existing.id
  );

  const noteMsg = cleanCallStatus
    ? `[Call Outcome: ${cleanCallStatus}] Marked as followed up today.`
    : 'Marked as followed up today.';

  await db.run(
    'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    genId('note'),
    existing.id,
    req.user.name,
    req.user.email,
    noteMsg,
    now
  );

  const updated = await db.get(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.id = ?`,
    existing.id
  );
  const notes = await db.all('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC', existing.id);

  res.json({ ...updated, notes });
}));

app.post('/api/leads/:id/asm-support', requireAuth, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM leads WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Lead not found' });
  if (
    ['Sales Executive', 'Store Manager'].includes(req.user.role) &&
    req.user.store_id &&
    existing.store_id !== req.user.store_id
  ) {
    return res.status(403).json({ detail: 'Forbidden for another store.' });
  }

  const { action = 'request', support_type = 'Pricing / Discount Support', support_note = '', support_action = '' } = req.body || {};
  const now = new Date().toISOString();

  if (action === 'resolve') {
    if (!['Area Sales Manager', 'Super Admin'].includes(req.user.role)) {
      return res.status(403).json({ detail: 'Only ASM or Super Admin can resolve support requests.' });
    }
    const cleanAction = String(support_action || '').trim() || 'Resolved by ASM';
    await db.run(
      `UPDATE leads SET
        asm_support_status = 'Resolved',
        asm_support_action = ?,
        asm_support_resolved_by = ?,
        asm_support_resolved_at = ?,
        updated_at = ?
       WHERE id = ?`,
      cleanAction,
      req.user.name,
      now,
      now,
      existing.id
    );
    await db.run(
      'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('note'),
      existing.id,
      req.user.name,
      req.user.email,
      `[ASM Support Resolved] ${cleanAction}`,
      now
    );

    const store = await db.get('SELECT name FROM stores WHERE id = ?', existing.store_id);
    notifyStoreAsmResolvedPush(existing, store?.name, cleanAction, req.user.name).catch(() => {});
  } else {
    const cleanNote = String(support_note || '').trim();
    if (!cleanNote) {
      return res.status(400).json({ detail: 'Please describe the support needed from ASM.' });
    }
    const cleanType = String(support_type || 'Pricing / Discount Support').trim();
    await db.run(
      `UPDATE leads SET
        asm_support_status = 'Requested',
        asm_support_type = ?,
        asm_support_note = ?,
        asm_support_by = ?,
        asm_support_at = ?,
        asm_support_action = '',
        asm_support_resolved_by = '',
        asm_support_resolved_at = '',
        updated_at = ?
       WHERE id = ?`,
      cleanType,
      cleanNote,
      req.user.name,
      now,
      now,
      existing.id
    );
    await db.run(
      'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('note'),
      existing.id,
      req.user.name,
      req.user.email,
      `[ASM Support Requested · ${cleanType}] ${cleanNote}`,
      now
    );

    const store = await db.get('SELECT name FROM stores WHERE id = ?', existing.store_id);
    notifyAsmSupportPush(existing, store?.name, cleanType, cleanNote, req.user.name).catch(() => {});
  }

  const updated = await db.get(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.id = ?`,
    existing.id
  );
  const notes = await db.all('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC', existing.id);
  res.json({ ...updated, notes });
}));

app.post('/api/leads/:id/review', requireAuth, asyncHandler(async (req, res) => {
  if (!['Area Sales Manager', 'Store Manager', 'Super Admin'].includes(req.user.role)) {
    return res.status(403).json({ detail: 'Only Managers or Super Admins can review cases.' });
  }
  const existing = await db.get('SELECT * FROM leads WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Lead not found' });
  if (req.user.role === 'Store Manager' && existing.store_id !== req.user.store_id) {
    return res.status(403).json({ detail: 'Store Managers can only review leads from their own store.' });
  }

  const { review_status = 'Reviewed', review_remarks = '' } = req.body || {};
  if (!['Reviewed', 'Intervention Needed'].includes(review_status)) {
    return res.status(400).json({ detail: 'Invalid review status.' });
  }
  const now = new Date().toISOString();
  const isSM = req.user.role === 'Store Manager';

  if (isSM) {
    await db.run(
      `UPDATE leads SET sm_review_status = ?, sm_review_remarks = ?, sm_reviewed_by = ?, sm_reviewed_at = ?, updated_at = ? WHERE id = ?`,
      review_status,
      review_remarks.trim(),
      req.user.name,
      now,
      now,
      existing.id
    );
  } else {
    await db.run(
      `UPDATE leads SET review_status = ?, review_remarks = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`,
      review_status,
      review_remarks.trim(),
      req.user.name,
      now,
      now,
      existing.id
    );
  }

  if (review_remarks.trim()) {
    const prefix = isSM ? 'Store Manager Review' : 'ASM / Admin Review';
    await db.run(
      'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('note'),
      existing.id,
      req.user.name,
      req.user.email,
      `[${prefix} · ${review_status}] ${review_remarks.trim()}`,
      now
    );
  }

  const updated = await db.get(
    `SELECT l.*, s.name as store_name, s.code as store_code, u.name as owner_name
     FROM leads l
     LEFT JOIN stores s ON l.store_id = s.id
     LEFT JOIN users u ON l.assigned_to = u.id
     WHERE l.id = ?`,
    existing.id
  );
  const notes = await db.all('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC', existing.id);

  res.json({ ...updated, notes });
}));

app.post('/api/leads/import', requireAuth, asyncHandler(async (req, res) => {
  if (!['Super Admin', 'Area Sales Manager'].includes(req.user.role)) {
    return res.status(403).json({ detail: 'Only Super Admins and Area Sales Managers can import leads.' });
  }
  const { rows } = req.body || {};
  if (!Array.isArray(rows)) return res.status(400).json({ detail: 'rows array required' });

  const storesList = await db.all('SELECT * FROM stores');
  const usersList = await db.all('SELECT * FROM users');
  const existingLeads = await db.all(
    'SELECT customer_mobile, product, store_id FROM leads WHERE COALESCE(is_deleted, 0) = 0'
  );
  const normMob = (m) => {
    const d = String(m || '').replace(/\D/g, '');
    return d.length >= 10 ? d.slice(-10) : d;
  };
  const seenKeys = new Set(
    existingLeads.map((l) => `${normMob(l.customer_mobile)}|${(l.product || '').toLowerCase()}|${l.store_id}`)
  );

  const storesByCode = new Map(storesList.map((s) => [s.code.toLowerCase(), s.id]));
  const usersByEmail = new Map(usersList.map((u) => [u.email.toLowerCase(), u.id]));
  const defaultStore = storesList[0]?.id;

  let imported = 0;
  let skipped = 0;
  const now = new Date().toISOString();

  const parseImportDate = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return now;
    // Match DD/MM/YYYY or DD-MM-YYYY (with optional time)
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (dmy) {
      const day = Number(dmy[1]);
      const month = Number(dmy[2]);
      const year = Number(dmy[3]);
      const hour = dmy[4] !== undefined ? Number(dmy[4]) : 12;
      const min = dmy[5] !== undefined ? Number(dmy[5]) : 0;
      const d = new Date(year, month - 1, day, hour, min, 0);
      if (!isNaN(d.getTime())) return d.toISOString();
    }
    const parsed = new Date(s);
    return !isNaN(parsed.getTime()) ? parsed.toISOString() : now;
  };

  for (const r of rows) {
    if (!r.customer_mobile || !r.product) {
      skipped++;
      continue;
    }
    const storeId = (r.store_code && storesByCode.get(String(r.store_code).toLowerCase())) || defaultStore;
    if (!storeId) {
      skipped++;
      continue;
    }
    const key = `${normMob(r.customer_mobile)}|${String(r.product).trim().toLowerCase()}|${storeId}`;
    if (seenKeys.has(key)) {
      skipped++;
      continue;
    }
    seenKeys.add(key);
    const assigned = r.assigned_executive_email
      ? usersByEmail.get(String(r.assigned_executive_email).toLowerCase()) || ''
      : '';
    const leadCreatedAt = parseImportDate(r.created_at || r.lead_date || r.date);
    const leadId = genId('lead');
    await db.run(
      `INSERT INTO leads (
        id, customer_name, customer_mobile, product, source, status,
        store_id, assigned_to, approx_value, reminder_date, remarks, priority, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      leadId,
      r.customer_name || '',
      String(r.customer_mobile).trim(),
      r.product,
      r.source || 'Walk-in',
      ['OPEN', 'LONG TERM', 'SUCCESS', 'LOST', 'DROPPED'].includes(r.status) ? r.status : 'OPEN',
      storeId,
      assigned,
      r.approx_value ? Number(r.approx_value) : null,
      r.reminder_date || '',
      r.remarks || '',
      ['Hot', 'Warm', 'Cold'].includes(r.priority) ? r.priority : 'Warm',
      leadCreatedAt,
      leadCreatedAt
    );
    const noteText = String(r.notes || r.note || '').trim();
    if (noteText) {
      await db.run(
        'INSERT INTO lead_notes (id, lead_id, author_name, author_email, content, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        genId('note'),
        leadId,
        req.user.name,
        req.user.email,
        noteText,
        leadCreatedAt
      );
    }
    imported++;
  }

  res.json({ imported, skipped });
}));

// --- STORES ---
app.get('/api/stores', requireAuth, asyncHandler(async (req, res) => {
  let stores = sortStoresBySequence(await db.all('SELECT * FROM stores ORDER BY created_at ASC'));
  if (['Sales Executive', 'Store Manager'].includes(req.user.role) && req.user.store_id) {
    stores = stores.filter((s) => s.id === req.user.store_id);
  }
  res.json(stores.map((s) => ({ ...s, active: Boolean(s.active) })));
}));

app.post('/api/stores', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const { name, code, whatsapp_group_id = '', timings = '10:30 AM – 9:00 PM', location_url = '', active = true } = req.body || {};
  if (!name || !code) return res.status(400).json({ detail: 'Name and code are required.' });
  const id = genId('store');
  const now = new Date().toISOString();
  try {
    await db.run(
      'INSERT INTO stores (id, name, code, whatsapp_group_id, timings, location_url, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      name.trim(),
      code.trim(),
      whatsapp_group_id.trim(),
      String(timings || '10:30 AM – 9:00 PM').trim(),
      String(location_url || '').trim(),
      active ? 1 : 0,
      now
    );
    const created = await db.get('SELECT * FROM stores WHERE id = ?', id);
    res.status(201).json({ ...created, active: Boolean(created.active) });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
}));

app.patch('/api/stores/:id', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM stores WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'Store not found' });
  const { name, code, whatsapp_group_id, timings, location_url, active } = req.body || {};
  try {
    await db.run(
      'UPDATE stores SET name = ?, code = ?, whatsapp_group_id = ?, timings = ?, location_url = ?, active = ? WHERE id = ?',
      name !== undefined ? name.trim() : existing.name,
      code !== undefined ? code.trim() : existing.code,
      whatsapp_group_id !== undefined ? whatsapp_group_id.trim() : existing.whatsapp_group_id,
      timings !== undefined ? String(timings).trim() : (existing.timings || '10:30 AM – 9:00 PM'),
      location_url !== undefined ? String(location_url).trim() : (existing.location_url || ''),
      active !== undefined ? (active ? 1 : 0) : existing.active,
      existing.id
    );
    const updated = await db.get('SELECT * FROM stores WHERE id = ?', existing.id);
    res.json({ ...updated, active: Boolean(updated.active) });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
}));

app.delete('/api/stores/:id', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const result = await db.run('DELETE FROM stores WHERE id = ?', req.params.id);
  if (result.changes === 0) return res.status(404).json({ detail: 'Store not found' });
  res.json({ ok: true });
}));

app.post('/api/stores/import', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const { rows } = req.body || {};
  if (!Array.isArray(rows)) return res.status(400).json({ detail: 'rows array required' });
  let imported = 0;
  let skipped = 0;
  const now = new Date().toISOString();
  for (const r of rows) {
    if (!r.name || !r.code) {
      skipped++;
      continue;
    }
    const info = await db.run(
      'INSERT OR IGNORE INTO stores (id, name, code, whatsapp_group_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      genId('store'),
      String(r.name).trim(),
      String(r.code).trim(),
      String(r.whatsapp_group_id || '').trim(),
      String(r.active).toLowerCase() === 'false' || r.active === '0' ? 0 : 1,
      now
    );
    if (info.changes > 0) imported++;
    else skipped++;
  }
  res.json({ imported, skipped });
}));

// --- USERS ---
app.get('/api/users', requireAuth, asyncHandler(async (req, res) => {
  const isSA = req.user.role === 'Super Admin';
  const users = await db.all(
    `SELECT u.id, u.name, u.email, ${isSA ? 'u.plain_password,' : ''} u.mobile, u.role, u.store_id, u.active, u.created_at,
            s.name as store_name, s.code as store_code
     FROM users u LEFT JOIN stores s ON u.store_id = s.id
     ORDER BY u.created_at ASC`
  );
  res.json(users.map((u) => ({ ...u, active: Boolean(u.active) })));
}));

app.get('/api/users/export', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const users = await db.all(
    `SELECT u.name, u.email, u.plain_password, u.mobile, u.role, u.active, u.created_at,
            s.name as store_name, s.code as store_code
     FROM users u LEFT JOIN stores s ON u.store_id = s.id
     ORDER BY u.created_at ASC`
  );
  const headers = ['Name', 'Email', 'Password', 'Mobile', 'Role', 'Store', 'Store Code', 'Status', 'Created Date'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.join(',')].concat(
    users.map((u) =>
      [
        u.name,
        u.email,
        u.plain_password || '',
        u.mobile || '',
        u.role,
        u.store_name || '',
        u.store_code || '',
        u.active ? 'Active' : 'Inactive',
        u.created_at ? new Date(u.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
      ]
        .map(esc)
        .join(',')
    )
  );
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="users-credentials-${stamp}.csv"`);
  res.send(lines.join('\n'));
}));

app.post('/api/users', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const { name, email, password, mobile = '', role = 'Sales Executive', store_id = '', active = true } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ detail: 'Name, email, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ detail: 'Password must be at least 6 characters.' });
  }
  const id = genId('user');
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  try {
    await db.run(
      'INSERT INTO users (id, name, email, password_hash, plain_password, mobile, role, store_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      name.trim(),
      email.trim().toLowerCase(),
      passwordHash,
      String(password),
      mobile.trim(),
      role,
      store_id || null,
      active ? 1 : 0,
      now
    );
    const created = await db.get(
      `SELECT u.id, u.name, u.email, u.plain_password, u.mobile, u.role, u.store_id, u.active, u.created_at,
              s.name as store_name
       FROM users u LEFT JOIN stores s ON u.store_id = s.id WHERE u.id = ?`,
      id
    );
    res.status(201).json({ ...created, active: Boolean(created.active) });
  } catch (err) {
    res.status(400).json({ detail: err.message });
  }
}));

app.patch('/api/users/:id', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const existing = await db.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!existing) return res.status(404).json({ detail: 'User not found' });
  const { name, mobile, role, store_id, active, password } = req.body || {};
  if (password !== undefined && password !== '' && String(password).length < 6) {
    return res.status(400).json({ detail: 'Password must be at least 6 characters.' });
  }
  const nextHash = password ? hashPassword(password) : existing.password_hash;
  const nextPlain = password ? String(password) : (existing.plain_password || '');
  await db.run(
    'UPDATE users SET name = ?, password_hash = ?, plain_password = ?, mobile = ?, role = ?, store_id = ?, active = ? WHERE id = ?',
    name !== undefined ? name.trim() : existing.name,
    nextHash,
    nextPlain,
    mobile !== undefined ? mobile.trim() : existing.mobile,
    role !== undefined ? role : existing.role,
    store_id !== undefined ? store_id || null : existing.store_id,
    active !== undefined ? (active ? 1 : 0) : existing.active,
    existing.id
  );
  const updated = await db.get(
    `SELECT u.id, u.name, u.email, u.plain_password, u.mobile, u.role, u.store_id, u.active, u.created_at,
            s.name as store_name
     FROM users u LEFT JOIN stores s ON u.store_id = s.id WHERE u.id = ?`,
    existing.id
  );
  if (active === false) {
    await db.run('DELETE FROM user_sessions WHERE user_id = ?', existing.id);
  }
  res.json({ ...updated, active: Boolean(updated.active) });
}));

app.delete('/api/users/:id', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ detail: 'You cannot delete your own active account.' });
  }
  await db.run('DELETE FROM user_sessions WHERE user_id = ?', req.params.id);
  const result = await db.run('DELETE FROM users WHERE id = ?', req.params.id);
  if (result.changes === 0) return res.status(404).json({ detail: 'User not found' });
  res.json({ ok: true });
}));

app.post('/api/users/import', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const { rows } = req.body || {};
  if (!Array.isArray(rows)) return res.status(400).json({ detail: 'rows array required' });
  const storesList = await db.all('SELECT * FROM stores');
  const storesByCode = new Map(storesList.map((s) => [s.code.toLowerCase(), s.id]));
  let imported = 0;
  let skipped = 0;
  const now = new Date().toISOString();
  for (const r of rows) {
    if (!r.name || !r.email) {
      skipped++;
      continue;
    }
    const storeId = r.store_code ? storesByCode.get(String(r.store_code).toLowerCase()) || null : null;
    const rawPw = r.password || 'Admin@123';
    const pwHash = hashPassword(rawPw);
    const info = await db.run(
      'INSERT OR IGNORE INTO users (id, name, email, password_hash, plain_password, mobile, role, store_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      genId('user'),
      String(r.name).trim(),
      String(r.email).trim().toLowerCase(),
      pwHash,
      String(rawPw),
      String(r.mobile || '').trim(),
      r.role || 'Sales Executive',
      storeId,
      String(r.active).toLowerCase() === 'false' || r.active === '0' ? 0 : 1,
      now
    );
    if (info.changes > 0) imported++;
    else skipped++;
  }
  res.json({ imported, skipped });
}));

// --- SETTINGS & BACKUPS ---
app.get('/api/settings', requireAuth, asyncHandler(async (req, res) => {
  const rows = await db.all('SELECT * FROM settings');
  const result = {};
  for (const r of rows) {
    result[r.key] = JSON.parse(r.value);
  }
  if (!result.quick_lead) {
    result.quick_lead = await getOrInitQuickLeadConfig();
  }
  const backups = await db.all('SELECT * FROM backup_history ORDER BY created_at DESC LIMIT 30');
  res.json({ ...result, backup_history: backups });
}));

app.put('/api/settings/:key', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const { key } = req.params;
  const allowed = ['whatsapp_api', 'whatsapp_digest', 'whatsapp_templates', 'quick_lead', 'lead_sources', 'product_types', 'product_categories', 'backups', 'google_sheets'];
  if (!allowed.includes(key)) return res.status(400).json({ detail: 'Invalid settings key' });
  await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, JSON.stringify(req.body));
  res.json(req.body);
}));

async function sendMorningDigestForAllStores() {
  const stores = await db.all("SELECT * FROM stores WHERE active = 1 AND whatsapp_group_id != ''");
  const openLeads = await db.all("SELECT * FROM leads WHERE COALESCE(is_deleted, 0) = 0 AND status = 'OPEN'");

  const results = [];
  for (const store of stores) {
    const storeLeads = openLeads.filter((l) => l.store_id === store.id);
    const overdueList = storeLeads.filter((l) => isOverdue(l.reminder_date, l.status));
    const todayList = storeLeads.filter((l) => isSameLocalDay(l.reminder_date));

    if (overdueList.length === 0 && todayList.length === 0) {
      results.push({ store: store.name, sent: false, reason: 'No overdue or today follow-ups' });
      continue;
    }

    const formatLine = (l) =>
      `• ${(l.customer_name || 'Customer').toUpperCase()} (${l.customer_mobile}) — ${l.product}`;

    const lines = [
      `☀️ *MORNING FOLLOW-UP DIGEST — ${store.name}*`,
      `━━━━━━━━━━━━━━━`,
      `🔴 Overdue: *${overdueList.length}* | 🟡 Today: *${todayList.length}*`,
    ];

    if (overdueList.length > 0) {
      lines.push('', '*Overdue Follow-ups:*');
      overdueList.slice(0, 8).forEach((l) => lines.push(formatLine(l)));
      if (overdueList.length > 8) lines.push(`_+${overdueList.length - 8} more overdue_`);
    }
    if (todayList.length > 0) {
      lines.push('', '*Today’s Follow-ups:*');
      todayList.slice(0, 8).forEach((l) => lines.push(formatLine(l)));
      if (todayList.length > 8) lines.push(`_+${todayList.length - 8} more today_`);
    }
    lines.push('━━━━━━━━━━━━━━━', '⚡ Let’s follow up early and close strong!');

    try {
      const r = await sendWhatsAppGroupMessage(store.whatsapp_group_id, lines.join('\n'));
      results.push({ store: store.name, ...r });
    } catch (err) {
      results.push({ store: store.name, sent: false, reason: err.message });
    }
  }
  return results;
}

app.post('/api/settings/whatsapp-digest-now', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const results = await sendMorningDigestForAllStores();
  res.json({ results });
}));

app.post('/api/settings/whatsapp-test', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const { group_id, message } = req.body || {};
  if (!group_id || !message) {
    return res.status(400).json({ detail: 'Group ID and message are required.' });
  }
  try {
    const result = await sendWhatsAppGroupMessage(group_id.trim(), message.trim());
    if (!result.sent) {
      return res.status(400).json({ detail: result.reason });
    }
    res.json(result);
  } catch (err) {
    res.status(502).json({ detail: err.message });
  }
}));

async function runFullBackup() {
  const start = Date.now();
  const backupDir = path.join(__dirname, 'backups');
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const leads = await db.all('SELECT * FROM leads');
  const stores = await db.all('SELECT * FROM stores');
  const users = await db.all('SELECT id, name, email, mobile, role, store_id, active, created_at FROM users');
  const notes = await db.all('SELECT * FROM lead_notes');
  const settingsRows = await db.all('SELECT * FROM settings');
  const auditLogs = await db.all('SELECT * FROM audit_logs');

  const jsonPayload = JSON.stringify(
    { exported_at: new Date().toISOString(), stores, users, leads, notes, settings: settingsRows, audit_logs: auditLogs },
    null,
    2
  );
  const gzBuffer = zlib.gzipSync(Buffer.from(jsonPayload, 'utf-8'));
  const filenameJson = `protail-backup-${stamp}.json.gz`;
  fs.writeFileSync(path.join(backupDir, filenameJson), gzBuffer);

  const headers = ['id', 'customer_name', 'customer_mobile', 'product', 'source', 'status', 'loss_reason', 'store_id', 'approx_value', 'reminder_date', 'created_at'];
  const csvRows = [headers.join(',')].concat(
    leads.map((l) => headers.map((h) => `"${String(l[h] ?? '').replace(/"/g, '""')}"`).join(','))
  );
  const csvString = csvRows.join('\n');
  const filenameCsv = `protail-leads-${stamp}.csv`;
  fs.writeFileSync(path.join(backupDir, filenameCsv), csvString, 'utf-8');

  let statusLabel = 'Completed (Local)';
  const cfgRow = await db.get("SELECT value FROM settings WHERE key = 'backups'");
  const cfg = cfgRow ? JSON.parse(cfgRow.value) : {};

  if (cfg.gdrive_webhook_url) {
    try {
      const resp = await fetch(cfg.gdrive_webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder_id: cfg.gdrive_folder_id || '',
          files: [
            {
              name: filenameJson,
              mimeType: 'application/gzip',
              contentBase64: gzBuffer.toString('base64'),
            },
            {
              name: filenameCsv,
              mimeType: 'text/csv',
              contentBase64: Buffer.from(csvString, 'utf-8').toString('base64'),
            },
          ],
        }),
      });
      const respText = await resp.text();
      if (!resp.ok) throw new Error(`Drive webhook ${resp.status}: ${respText}`);
      statusLabel = 'Uploaded to Drive';
    } catch (err) {
      console.error('Google Drive backup upload failed:', err.message);
      statusLabel = `Drive Error: ${err.message.slice(0, 60)}`;
    }
  }

  const id = genId('bkp');
  const duration = Math.max(12, Date.now() - start);
  await db.run(
    'INSERT INTO backup_history (id, created_at, status, size_bytes, duration_ms, filename_json, filename_csv) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id,
    new Date().toISOString(),
    statusLabel,
    gzBuffer.length,
    duration,
    filenameJson,
    filenameCsv
  );

  return db.get('SELECT * FROM backup_history WHERE id = ?', id);
}

app.post('/api/settings/backup-now', requireAuth, requireSuperAdmin, asyncHandler(async (req, res) => {
  const record = await runFullBackup();
  res.status(201).json(record);
}));

app.get('/api/backups/download/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(__dirname, 'backups', safeName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ detail: 'Backup file not found' });
  res.download(filePath);
});

// Serve built frontend in production
const distPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(distPath, 'index.html'));
    }
  });
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ detail: err.message || 'Internal server error' });
});

// Morning WhatsApp Digest & Daily Backup Scheduler (checks every 60s in Asia/Kolkata)
setInterval(async () => {
  try {
    const now = new Date();
    const istDate = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const istTime = now.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const row = await db.get("SELECT value FROM settings WHERE key = 'whatsapp_digest'");
    if (row) {
      const cfg = JSON.parse(row.value);
      if (cfg.enabled && cfg.time && istTime === cfg.time && cfg.last_sent_date !== istDate) {
        cfg.last_sent_date = istDate;
        await db.run(
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
          'whatsapp_digest',
          JSON.stringify(cfg)
        );
        await sendMorningDigestForAllStores();
      }
    }

    const bkpRow = await db.get("SELECT value FROM settings WHERE key = 'backups'");
    if (bkpRow) {
      const bkpCfg = JSON.parse(bkpRow.value);
      if (
        bkpCfg.scheduled &&
        bkpCfg.daily_time &&
        istTime === bkpCfg.daily_time &&
        bkpCfg.last_backup_date !== istDate
      ) {
        bkpCfg.last_backup_date = istDate;
        await db.run(
          'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
          'backups',
          JSON.stringify(bkpCfg)
        );
        await runFullBackup();
      }
    }
  } catch (err) {
    console.error('Scheduler error:', err.message);
  }
}, 60000);

async function remindUnattendedStoreLeads() {
  if (!vapidPublicKey) return;
  try {
    const cutoffIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const pending = await db.all(
      `SELECT l.id, l.customer_name, l.customer_mobile, l.product, l.store_id, l.created_at, s.name as store_name
       FROM leads l
       JOIN stores s ON l.store_id = s.id
       WHERE COALESCE(l.is_deleted, 0) = 0
         AND s.active = 1
         AND l.status = 'OPEN'
         AND COALESCE(l.last_followed_up_at, '') = ''
         AND l.created_at <= ?
       ORDER BY l.created_at ASC`,
      cutoffIso
    );
    if (!pending.length) return;

    const byStore = new Map();
    for (const row of pending) {
      if (!byStore.has(row.store_id)) byStore.set(row.store_id, []);
      byStore.get(row.store_id).push(row);
    }

    for (const [storeId, rows] of byStore.entries()) {
      const subs = await db.all(
        `SELECT ps.id, ps.subscription_json
         FROM push_subscriptions ps
         JOIN users u ON ps.user_id = u.id
         WHERE u.active = 1
           AND u.role IN ('Sales Executive', 'Store Manager')
           AND u.store_id = ?`,
        storeId
      );
      if (!subs.length) continue;

      const oldest = rows[0];
      const payload = JSON.stringify({
        title: `⏰ ${rows.length} Unattended Lead${rows.length > 1 ? 's' : ''} (>5m) — ${oldest.store_name}`,
        body: `Attend now: ${oldest.customer_name || oldest.customer_mobile} (${oldest.product})`,
        url: `/leads/${oldest.id}`,
        tag: `unattended-reminder-${storeId}`,
      });

      await Promise.all(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(JSON.parse(sub.subscription_json), payload);
          } catch (err) {
            if (err.statusCode === 404 || err.statusCode === 410) {
              await db.run('DELETE FROM push_subscriptions WHERE id = ?', sub.id);
            }
          }
        })
      );
    }
  } catch (err) {
    console.error('Unattended reminder error:', err.message);
  }
}

initDb()
  .then(async () => {
    await initWebPush();
    setInterval(remindUnattendedStoreLeads, 5 * 60 * 1000);
    app.listen(PORT, () => {
      console.log(`Protail LMS API running on http://localhost:${PORT} (${isTurso ? 'Turso' : 'local SQLite'})`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
