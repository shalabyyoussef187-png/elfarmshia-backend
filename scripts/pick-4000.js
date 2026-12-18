// One-off, read-only ranking run from inside the Vercel build.
// Guarded by RUN_PICK_4000=1. Reads only: no writes to any table.

const { Pool } = require('pg');

if (process.env.RUN_PICK_4000 !== '1') {
  console.log('[pick] RUN_PICK_4000 is not "1" - nothing to do.');
  process.exit(0);
}

const KEEP = 4000;
const W_VIEW = 1, W_CART = 3, W_BUY = 10;

(async () => {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  });

  try {
    const q = async (sql) => (await pool.query(sql)).rows;

    const [rowsAll] = await q(`SELECT COUNT(*)::int AS n FROM "Analytics" WHERE event='product_analytics'`);
    const [distinct] = await q(`SELECT COUNT(DISTINCT "resourceId")::int AS n FROM "Analytics" WHERE event='product_analytics' AND "resourceId" IS NOT NULL`);
    const byType = await q(`SELECT "actionType", COUNT(*)::int AS n FROM "Analytics" WHERE event='product_analytics' GROUP BY 1 ORDER BY 2 DESC`);
    console.log('[pick] analytics rows:', rowsAll.n, '| distinct resourceId:', distinct.n);
    console.log('[pick] by actionType:', JSON.stringify(byType));

    const rows = await q(`
      WITH a AS (
        SELECT "resourceId" AS rid,
               COUNT(*) FILTER (WHERE "actionType" = 'product_view') AS views,
               COUNT(*) FILTER (WHERE "actionType" = 'add_to_cart') AS carts,
               COUNT(*) FILTER (WHERE "actionType" = 'purchase') AS purchases
          FROM "Analytics"
         WHERE event = 'product_analytics' AND "resourceId" IS NOT NULL
         GROUP BY 1
      )
      SELECT p.id, p.name, p.category,
             COALESCE(p."imageUrl", '') AS image,
             COALESCE(p."isOffer", false) AS offer,
             COALESCE(p.description, '') AS descr,
             COALESCE(p.price, 0) AS price,
             COALESCE(a.views, 0)::int AS views,
             COALESCE(a.carts, 0)::int AS carts,
             COALESCE(a.purchases, 0)::int AS purchases
        FROM "Product" p
        LEFT JOIN a ON a.rid = p.id
       WHERE p.category LIKE 'الأدوية والعلاجات%' AND p.hidden = false
    `);
    console.log('[pick] pharmacy rows:', rows.length);

    const scored = rows.map((r) => ({
      ...r,
      score: W_VIEW * r.views + W_CART * r.carts + W_BUY * r.purchases,
      quality: (r.image ? 4 : 0) + (r.offer ? 2 : 0) + (r.descr.trim() ? 1 : 0) + (Number(r.price) > 0 ? 1 : 0),
    }));
    const withSignal = scored.filter((r) => r.score > 0);
    console.log('[pick] products with any analytics signal:', withSignal.length);

    const cmp = (a, b) => b.score - a.score || b.quality - a.quality || String(a.name).localeCompare(String(b.name));
    withSignal.sort(cmp);
    const keep = withSignal.slice(0, KEEP);
    const keptIds = new Set(keep.map((r) => r.id));

    // Fill the rest by quality, proportional to each subcategory's remaining size.
    const rest = scored.filter((r) => !keptIds.has(r.id));
    const need = KEEP - keep.length;
    if (need > 0 && rest.length) {
      const byCat = new Map();
      for (const r of rest) {
        if (!byCat.has(r.category)) byCat.set(r.category, []);
        byCat.get(r.category).push(r);
      }
      const total = rest.length;
      const cats = [...byCat.keys()];
      const quota = new Map();
      let used = 0;
      const raw = new Map(cats.map((c) => [c, (need * byCat.get(c).length) / total]));
      for (const c of cats) {
        quota.set(c, Math.floor(raw.get(c)));
        used += Math.floor(raw.get(c));
      }
      for (const c of cats.sort((a, b) => (raw.get(b) - Math.floor(raw.get(b))) - (raw.get(a) - Math.floor(raw.get(a))))) {
        if (used >= need) break;
        quota.set(c, quota.get(c) + 1);
        used += 1;
      }
      for (const c of cats) {
        const list = byCat.get(c).sort((a, b) => b.quality - a.quality || String(a.name).localeCompare(String(b.name)));
        for (const r of list.slice(0, quota.get(c))) keep.push(r);
      }
    }

    const byCat = new Map();
    for (const r of keep) {
      const k = r.category;
      const e = byCat.get(k) || { total: 0, keep: 0, img: 0, sig: 0 };
      e.keep += 1;
      if (r.image) e.img += 1;
      if (r.score > 0) e.sig += 1;
      byCat.set(k, e);
    }
    const allByCat = new Map();
    for (const r of scored) allByCat.set(r.category, (allByCat.get(r.category) || 0) + 1);

    console.log('[pick] FINAL keep:', keep.length, '| with image:', keep.filter((r) => r.image).length,
      '| with analytics signal:', keep.filter((r) => r.score > 0).length);
    console.log('[pick] DISTRIBUTION');
    for (const [c, e] of [...byCat.entries()].sort((a, b) => b[1].keep - a[1].keep)) {
      console.log(`[pick] ${c} | total ${allByCat.get(c)} | keep ${e.keep} | img ${e.img} | sig ${e.sig}`);
    }

    console.log('[pick] IDS_BEGIN');
    const ids = keep.map((r) => r.id);
    for (let i = 0; i < ids.length; i += 100) {
      console.log('[pick] ' + ids.slice(i, i + 100).join(','));
    }
    console.log('[pick] IDS_END');
    console.log('[pick] done');
  } catch (err) {
    console.error('[pick] FAILED:', err && err.message);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
})();
