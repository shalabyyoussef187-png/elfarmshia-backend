// مؤقت: بيشغّل ملف الـmigration على قاعدة البيانات مرة واحدة (idempotent).
// بيتشال من الريبو بعد ما يتنفّذ.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

(async () => {
  const file = path.join(__dirname, '..', 'prisma', 'migrations', '20261221_add_collections_and_coupons.sql');
  const sql = fs.readFileSync(file, 'utf8');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(sql);
  const tables = await client.query(
    `select table_name from information_schema.tables where table_schema='public' and table_name in ('Collection','CollectionProduct','Coupon','OrderCoupon') order by 1`,
  );
  console.log('MIGRATION_OK tables:', tables.rows.map((r) => r.table_name).join(', '));
  const cols = await client.query(
    `select count(*)::int as n from information_schema.columns where table_schema='public' and table_name in ('Product','Order')`,
  );
  console.log('MIGRATION_EXISTING_COLUMNS_PRODUCT_ORDER:', cols.rows[0].n);
  await client.end();
})().catch((e) => {
  console.error('MIGRATION_FAILED', e.message);
  process.exit(1);
});
