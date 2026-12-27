const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const localEnv = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(localEnv)) dotenv.config({ path: localEnv });
dotenv.config();
const { DatabaseSync } = require('node:sqlite');
const { createClient } = require('@libsql/client');
const { initDb } = require('./db');

async function migrate() {
  if (!process.env.TURSO_DATABASE_URL) {
    console.error('ERROR: Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env first.');
    process.exit(1);
  }

  const localPath = path.join(__dirname, 'protail-lms.db');
  const local = new DatabaseSync(localPath);
  const turso = createClient({
    url: process.env.TURSO_DATABASE_URL,
    authToken: process.env.TURSO_AUTH_TOKEN || undefined,
  });

  console.log('1. Initializing schema on Turso...');
  await initDb();

  const tables = [
    {
      name: 'stores',
      cols: ['id', 'name', 'code', 'whatsapp_group_id', 'active', 'created_at'],
    },
    {
      name: 'users',
      cols: ['id', 'name', 'email', 'password_hash', 'mobile', 'role', 'store_id', 'active', 'created_at'],
    },
    {
      name: 'leads',
      cols: [
        'id', 'customer_name', 'customer_mobile', 'product', 'source', 'status',
        'store_id', 'assigned_to', 'approx_value', 'reminder_date', 'remarks',
        'created_at', 'updated_at', 'review_status', 'review_remarks', 'reviewed_by',
        'reviewed_at', 'last_followed_up_at', 'last_followed_up_by', 'is_deleted',
        'deleted_at', 'deleted_by', 'delete_reason', 'sm_review_status',
        'sm_review_remarks', 'sm_reviewed_by', 'sm_reviewed_at', 'loss_reason',
      ],
    },
    {
      name: 'lead_notes',
      cols: ['id', 'lead_id', 'author_name', 'author_email', 'content', 'created_at'],
    },
    {
      name: 'settings',
      cols: ['key', 'value'],
    },
    {
      name: 'audit_logs',
      cols: ['id', 'entity_type', 'entity_id', 'action', 'actor_name', 'actor_email', 'reason', 'details', 'created_at'],
    },
  ];

  for (const t of tables) {
    const rows = local.prepare(`SELECT ${t.cols.join(', ')} FROM ${t.name}`).all();
    const placeholders = t.cols.map(() => '?').join(', ');
    const sql = `INSERT OR REPLACE INTO ${t.name} (${t.cols.join(', ')}) VALUES (${placeholders})`;

    for (const row of rows) {
      await turso.execute({
        sql,
        args: t.cols.map((c) => row[c] ?? null),
      });
    }
    console.log(`   Migrated ${rows.length} rows -> ${t.name}`);
  }

  console.log('Migration to Turso complete!');
  process.exit(0);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
