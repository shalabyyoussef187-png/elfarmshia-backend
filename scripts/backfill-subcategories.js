#!/usr/bin/env node
/**
 * Writes the sub-category of every product into the database, using exactly the
 * same rules the API serves (utils/productCategory.js).
 *
 *   node scripts/backfill-subcategories.js            # report only, no writes
 *   node scripts/backfill-subcategories.js --migrate  # add the column if missing
 *   node scripts/backfill-subcategories.js --apply    # write Product.subcategory
 *
 * Needs DATABASE_URL (the same one the API runs with). Only the new
 * `subcategory` column is written: `category`, price, stock and availability are
 * untouched, so no product can disappear from the store. A JSON file with the
 * previous values is written next to the script before anything changes.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { classify } = require('../utils/productCategory');

const APPLY = process.argv.includes('--apply');
const MIGRATE = process.argv.includes('--migrate');
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL is not set — nothing to do.');
  process.exit(1);
}

(async () => {
  const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });
  try {
    if (MIGRATE) {
      await pool.query('ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "subcategory" TEXT');
      await pool.query('CREATE INDEX IF NOT EXISTS "Product_subcategory_idx" ON "Product" ("subcategory")');
      console.log('العمود "subcategory" جاهز.');
    }

    const { rows: col } = await pool.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Product' AND column_name = 'subcategory'`
    );
    if (!col.length) {
      console.error('العمود "subcategory" مش موجود. شغّل بـ --migrate الأول.');
      process.exit(1);
    }

    const { rows } = await pool.query(
      'SELECT id, name, brand, category, subcategory FROM "Product"'
    );

    const changes = [];
    const perParent = new Map();
    let unclear = 0;

    for (const row of rows) {
      const { parent, sub, matched } = classify(row);
      if (!parent) continue;
      const bucket = perParent.get(parent) || { total: 0, subs: new Map(), unclear: 0 };
      bucket.total += 1;
      if (matched === 'fallback') { bucket.unclear += 1; unclear += 1; }
      bucket.subs.set(sub, (bucket.subs.get(sub) || 0) + 1);
      perParent.set(parent, bucket);
      if (row.subcategory !== sub) changes.push({ id: row.id, subcategory: sub });
    }

    for (const [parent, b] of [...perParent].sort((a, b) => b[1].total - a[1].total)) {
      console.log(`\n${parent} — ${b.total} منتج (غير واضح: ${b.unclear})`);
      for (const [sub, n] of [...b.subs].sort((a, b) => b[1] - a[1])) {
        console.log(`  ${String(n).padStart(6)}  ${sub}`);
      }
    }
    console.log(`\nإجمالي المنتجات: ${rows.length}`);
    console.log(`منتجات هتتحدث: ${changes.length}`);
    console.log(`منتجات في «منتجات أخرى»: ${unclear}`);

    if (!APPLY) {
      console.log('\nمفيش أي كتابة في الداتابيز. شغّل --apply للتنفيذ.');
      return;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(__dirname, `subcategory-backup-${stamp}.json`);
    fs.writeFileSync(backup, JSON.stringify(rows.map((r) => ({ id: r.id, subcategory: r.subcategory }))));
    console.log(`\nنسخة احتياطية من القيم القديمة: ${backup}`);

    let done = 0;
    for (let i = 0; i < changes.length; i += 500) {
      const batch = changes.slice(i, i + 500);
      const values = batch.map((_, k) => `($${k * 2 + 1}::text, $${k * 2 + 2}::text)`).join(',');
      const params = batch.flatMap((c) => [c.id, c.subcategory]);
      await pool.query(
        `UPDATE "Product" AS p SET "subcategory" = v.sub
           FROM (VALUES ${values}) AS v(id, sub)
          WHERE p.id = v.id`,
        params
      );
      done += batch.length;
      process.stdout.write(`\r  اتحدث ${done}/${changes.length}`);
    }
    console.log('\nتم.');
  } finally {
    await pool.end();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
