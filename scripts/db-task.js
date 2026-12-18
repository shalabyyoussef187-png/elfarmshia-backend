// One-off database task, run once from inside the Vercel build.
//
// It does exactly three things, all idempotent, and nothing else:
//   1. a backup copy of the Product table inside the database itself
//   2. adds the Product.hidden column (default false, so nothing disappears)
//   3. verifies: column present, total rows, hidden rows (must be 0)
//
// No UPDATE, no DELETE, no change to any product data.
// Runs only when RUN_DB_TASK=1 is set; otherwise it exits immediately.

const { Pool } = require('pg');

const RUN = process.env.RUN_DB_TASK === '1';

if (!RUN) {
  console.log('[db-task] RUN_DB_TASK is not "1" - nothing to do.');
  process.exit(0);
}

const BACKUP = 'Product_backup_20261218';

(async () => {
  if (!process.env.DATABASE_URL) {
    console.error('[db-task] FAILED: DATABASE_URL is not set in this environment.');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  });

  try {
    const one = async (sql) => (await pool.query(sql)).rows;

    console.log('[db-task] 1/3 backup ->', BACKUP);
    await one(`CREATE TABLE IF NOT EXISTS "${BACKUP}" AS SELECT * FROM "Product"`);
    const [backup] = await one(`SELECT COUNT(*)::int AS n FROM "${BACKUP}"`);
    console.log('[db-task] backup rows:', backup.n);

    console.log('[db-task] 2/3 add column Product.hidden');
    await one('ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "hidden" BOOLEAN NOT NULL DEFAULT false');

    console.log('[db-task] 3/3 verify');
    const col = await one(
      `SELECT column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
        WHERE table_name = 'Product' AND column_name = 'hidden'`
    );
    const [total] = await one('SELECT COUNT(*)::int AS n FROM "Product"');
    const [hidden] = await one('SELECT COUNT(*)::int AS n FROM "Product" WHERE "hidden" = true');
    const [backupTotal] = await one(`SELECT COUNT(*)::int AS n FROM "${BACKUP}"`);

    console.log('[db-task] column:', JSON.stringify(col));
    console.log('[db-task] Product rows:', total.n, '| hidden rows:', hidden.n, '| backup rows:', backupTotal.n);
    console.log('[db-task] RESULT', JSON.stringify({
      column: col[0] ? col[0].column_name : null,
      nullable: col[0] ? col[0].is_nullable : null,
      default: col[0] ? col[0].column_default : null,
      total: total.n,
      hidden: hidden.n,
      backup: backupTotal.n,
    }));
    console.log('[db-task] done');
  } catch (err) {
    console.error('[db-task] FAILED:', err && err.message);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
})();
