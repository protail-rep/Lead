const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const localEnv = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(localEnv)) dotenv.config({ path: localEnv });
dotenv.config();
const crypto = require('crypto');

const isTurso = Boolean(process.env.TURSO_DATABASE_URL);

let localDb = null;
let tursoClient = null;

if (isTurso) {
  const { createClient } = require('@libsql/client');
  tursoClient = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN || undefined,
  });
} else {
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = path.join(__dirname, 'protail-lms.db');
  localDb = new DatabaseSync(dbPath);
  localDb.exec('PRAGMA journal_mode = WAL;');
}

const db = {
  async get(sql, ...params) {
    if (isTurso) {
      const res = await tursoClient.execute({ sql, args: params });
      return res.rows[0];
    }
    return localDb.prepare(sql).get(...params);
  },
  async all(sql, ...params) {
    if (isTurso) {
      const res = await tursoClient.execute({ sql, args: params });
      return res.rows;
    }
    return localDb.prepare(sql).all(...params);
  },
  async run(sql, ...params) {
    if (isTurso) {
      const res = await tursoClient.execute({ sql, args: params });
      return { changes: Number(res.rowsAffected || 0) };
    }
    return localDb.prepare(sql).run(...params);
  },
  async exec(sql) {
    if (isTurso) {
      await tursoClient.executeMultiple(sql);
      return;
    }
    localDb.exec(sql);
  },
};

function genId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function daysAgoIso(days) {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

function daysFromNowLocal(days, hour = 11) {
  const d = new Date(Date.now() + days * 86400 * 1000);
  d.setHours(hour, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function ensureColumns(table, additions) {
  const cols = await db.all(`PRAGMA table_info(${table})`);
  const existing = new Set(cols.map((c) => c.name));
  for (const [name, ddl] of additions) {
    if (!existing.has(name)) {
      await db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`);
    }
  }
}

async function initDb() {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS stores (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      whatsapp_group_id TEXT DEFAULT '',
      timings TEXT DEFAULT '10:30 AM – 9:00 PM',
      location_url TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT DEFAULT '',
      plain_password TEXT DEFAULT '',
      mobile TEXT DEFAULT '',
      role TEXT NOT NULL,
      store_id TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      customer_name TEXT DEFAULT '',
      customer_mobile TEXT NOT NULL,
      product TEXT NOT NULL,
      source TEXT DEFAULT 'Walk-in',
      status TEXT NOT NULL DEFAULT 'OPEN',
      store_id TEXT NOT NULL,
      assigned_to TEXT DEFAULT '',
      approx_value REAL,
      reminder_date TEXT DEFAULT '',
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lead_notes (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_email TEXT DEFAULT '',
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backup_history (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      filename_json TEXT NOT NULL,
      filename_csv TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_email TEXT DEFAULT '',
      reason TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      subscription_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  await ensureColumns('stores', [
    ['timings', "TEXT DEFAULT '10:30 AM – 9:00 PM'"],
    ['location_url', "TEXT DEFAULT ''"],
  ]);
  await ensureColumns('users', [
    ['password_hash', "TEXT DEFAULT ''"],
    ['plain_password', "TEXT DEFAULT ''"],
  ]);
  await ensureColumns('lead_notes', [['edited_at', "TEXT DEFAULT ''"]]);
  await ensureColumns('leads', [
    ['review_status', "TEXT DEFAULT ''"],
    ['review_remarks', "TEXT DEFAULT ''"],
    ['reviewed_by', "TEXT DEFAULT ''"],
    ['reviewed_at', "TEXT DEFAULT ''"],
    ['last_followed_up_at', "TEXT DEFAULT ''"],
    ['last_followed_up_by', "TEXT DEFAULT ''"],
    ['is_deleted', 'INTEGER NOT NULL DEFAULT 0'],
    ['deleted_at', "TEXT DEFAULT ''"],
    ['deleted_by', "TEXT DEFAULT ''"],
    ['delete_reason', "TEXT DEFAULT ''"],
    ['sm_review_status', "TEXT DEFAULT ''"],
    ['sm_review_remarks', "TEXT DEFAULT ''"],
    ['sm_reviewed_by', "TEXT DEFAULT ''"],
    ['sm_reviewed_at', "TEXT DEFAULT ''"],
    ['loss_reason', "TEXT DEFAULT ''"],
    ['created_at_edited', 'INTEGER NOT NULL DEFAULT 0'],
    ['priority', "TEXT DEFAULT 'Warm'"],
    ['last_call_status', "TEXT DEFAULT ''"],
    ['asm_support_status', "TEXT DEFAULT ''"],
    ['asm_support_type', "TEXT DEFAULT ''"],
    ['asm_support_note', "TEXT DEFAULT ''"],
    ['asm_support_by', "TEXT DEFAULT ''"],
    ['asm_support_at', "TEXT DEFAULT ''"],
    ['asm_support_action', "TEXT DEFAULT ''"],
    ['asm_support_resolved_by', "TEXT DEFAULT ''"],
    ['asm_support_resolved_at', "TEXT DEFAULT ''"],
    ['invoice_or_so_no', "TEXT DEFAULT ''"],
  ]);

  const row = await db.get('SELECT COUNT(*) as c FROM stores');
  if (Number(row?.c || 0) > 0) return;

  const now = new Date().toISOString();
  const s1 = 'store_andheri01';
  const s2 = 'store_bkc02';

  await db.run(
    'INSERT INTO stores (id, name, code, whatsapp_group_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    s1,
    'LG Best Shop — Andheri',
    'LG-AND-01',
    '',
    1,
    now
  );
  await db.run(
    'INSERT INTO stores (id, name, code, whatsapp_group_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    s2,
    'LG Best Shop — Bandra Kurla',
    'LG-BKC-02',
    '',
    1,
    now
  );

  const u1 = 'user_admin01';
  const u2 = 'user_mgr01';
  const u3 = 'user_sales01';
  const u4 = 'user_sales02';
  const seededHash = hashPassword('Admin@123');

  for (const u of [
    [u1, 'Retail Admin', 'admin@protail.local', seededHash, '9820011223', 'Super Admin', s1, 1, now],
    [u2, 'Priya Sharma', 'priya.sharma@protail.local', seededHash, '9820044556', 'Store Manager', s1, 1, now],
    [u3, 'Sales Andheri', 'sales.andheri@protail.local', seededHash, '9820077889', 'Sales Executive', s1, 1, now],
    [u4, 'Vikram Rao', 'vikram.rao@protail.local', seededHash, '9820099001', 'Sales Executive', s2, 1, now],
  ]) {
    await db.run(
      'INSERT INTO users (id, name, email, password_hash, plain_password, mobile, role, store_id, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      u[0], u[1], u[2], u[3], 'Admin@123', u[4], u[5], u[6], u[7], u[8]
    );
  }

  const sampleLeads = [
    { name: 'Rajesh Mehta', mobile: '9819011223', product: 'OLED TV', source: 'Walk-in', status: 'OPEN', store: s1, owner: u3, value: 185000, rem: daysFromNowLocal(-2, 14), remarks: 'Interested in 65-inch C4 OLED, comparing wall mount options.', age: 12 },
    { name: 'Ananya Deshmukh', mobile: '9821122334', product: 'Refrigerator', source: 'Phone', status: 'OPEN', store: s1, owner: u3, value: 92000, rem: daysFromNowLocal(0, 16), remarks: 'Side-by-side matte black model inquiry.', age: 5 },
    { name: 'Karan Kapoor', mobile: '9833044556', product: 'Air Conditioner', source: 'WhatsApp', status: 'OPEN', store: s2, owner: u4, value: 54000, rem: daysFromNowLocal(2, 11), remarks: 'Needs 2x 1.5 Ton Dual Inverter split ACs.', age: 18 },
    { name: 'Sneha Joshi', mobile: '9845066778', product: 'Washing Machine', source: 'Website', status: 'SUCCESS', store: s1, owner: u3, value: 64500, rem: '', remarks: 'Booked 9kg Front Load AI Direct Drive.', age: 14 },
  ];

  for (const l of sampleLeads) {
    const id = genId('lead');
    const createdAt = daysAgoIso(l.age);
    await db.run(
      `INSERT INTO leads (
        id, customer_name, customer_mobile, product, source, status,
        store_id, assigned_to, approx_value, reminder_date, remarks, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      l.name,
      l.mobile,
      l.product,
      l.source,
      l.status,
      l.store,
      l.owner,
      l.value,
      l.rem,
      l.remarks,
      createdAt,
      createdAt
    );
  }

  const defaults = [
    ['whatsapp_api', { enabled: false, api_url: 'https://cloudwa.aipowersolutions.in/api/send_group', instance_id: '', access_token: '' }],
    ['whatsapp_digest', { enabled: false, time: '09:30', last_sent_date: '' }],
    ['whatsapp_templates', [
      {
        name: 'Follow-up Greeting',
        body: 'Hello {name}, {greeting}! This is {sender} from Protail LG Best Shop ({store}). Following up on your {product} enquiry — how can I assist you today?',
      },
      {
        name: 'Store Visit & Timings',
        body: 'Hello {name}, {greeting}! We would love to welcome you to Protail LG Best Shop ({store}) for a live demo of the {product}. Our store is open 10:30 AM – 9:00 PM. Let me know when you plan to visit!',
      },
      {
        name: 'Offer & EMI Info',
        body: 'Hello {name}, {greeting}! This is {sender} from Protail LG Best Shop ({store}). We have special cashback & easy EMI offers on {product} right now. Would you like me to share the best price?',
      },
      {
        name: 'Quote Follow-up',
        body: 'Hello {name}, {greeting}! Checking in regarding the {product} quote from Protail LG Best Shop ({store}). Please let me know if you have any questions or would like to proceed.',
      },
    ]],
    ['lead_sources', ['Walk-in', 'Phone', 'WhatsApp', 'Website', 'Referral', 'Google Ads', 'Facebook', 'Instagram', 'Other']],
    ['product_types', ['OLED TV', 'QNED TV', 'LED TV', 'Refrigerator', 'Air Conditioner', 'Washing Machine', 'Microwave', 'Dishwasher', 'Soundbar', 'Monitor']],
    ['backups', { scheduled: true, daily_time: '02:00', encryption: false, email_recipients: [] }],
    ['google_sheets', { enabled: false, sheet_id: '', tab_name: 'Leads', service_account_email: '', service_account_json: '' }],
  ];
  for (const [k, v] of defaults) {
    await db.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', k, JSON.stringify(v));
  }
}

module.exports = { db, initDb, genId, hashPassword, verifyPassword, isTurso };
