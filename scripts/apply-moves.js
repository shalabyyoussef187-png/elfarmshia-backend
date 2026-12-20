// One-off: move non-medicine products out of the pharmacy department, move Puritan's Pride
// products under the vitamins category, and re-apply the 6,000 dept keep list.
// Triggered only by the temporary postinstall line; removed right after it runs.
const fs = require('fs');
const path = require('path');
const prisma = require('../utils/prisma');

const PLAN = JSON.parse(fs.readFileSync(path.join(__dirname, 'plan.json'), 'utf8'));
const EXPECT = { total: 17568, deptVisible: 6000, moved: 955, puritan: 22 };

(async () => {
  try {
    const before = await prisma.$queryRawUnsafe(
      'SELECT count(*)::int AS total, count(*) FILTER (WHERE hidden)::int AS hidden FROM "Product"'
    );
    console.log('[apply-moves] BEFORE ' + JSON.stringify(before));

    const out = await prisma.$transaction(async (tx) => {
      let moved = 0;
      for (const g of PLAN.moves) {
        const csv = g.ids.join(',');
        const n = await tx.$executeRawUnsafe(
          'UPDATE "Product" SET category = $1, "categoryPath" = $2 WHERE id = ANY(string_to_array($3, \',\'))',
          g.dest, g.dest + ' - ' + g.sub, csv
        );
        moved += Number(n);
      }
      let pur = 0;
      for (const g of PLAN.puritan) {
        const csv = g.ids.join(',');
        const n = await tx.$executeRawUnsafe(
          'UPDATE "Product" SET category = $1, "categoryPath" = $2 WHERE id = ANY(string_to_array($3, \',\'))',
          'الفيتامينات والمكملات', 'الفيتامينات والمكملات - ' + g.sub, csv
        );
        pur += Number(n);
      }
      const hid = await tx.$executeRawUnsafe(
        'UPDATE "Product" SET hidden = true WHERE category LIKE \'الأدوية والعلاجات%\' AND hidden = false'
      );
      const unhid = await tx.$executeRawUnsafe(
        'UPDATE "Product" SET hidden = false WHERE id = ANY(string_to_array($1, \',\'))',
        PLAN.keep
      );
      const after = await tx.$queryRawUnsafe(
        'SELECT count(*)::int AS total, count(*) FILTER (WHERE hidden)::int AS hidden, ' +
        'count(*) FILTER (WHERE NOT hidden AND category LIKE \'الأدوية والعلاجات%\')::int AS dept_visible ' +
        'FROM "Product"'
      );
      const a = after[0];
      console.log('[apply-moves] IN-TX moved=' + moved + ' puritan=' + pur + ' hid=' + hid + ' unhid=' + unhid + ' state=' + JSON.stringify(a));
      if (moved !== EXPECT.moved) throw new Error('moved mismatch ' + moved);
      if (pur !== EXPECT.puritan) throw new Error('puritan mismatch ' + pur);
      if (unhid !== EXPECT.deptVisible) throw new Error('unhid mismatch ' + unhid);
      if (a.total !== EXPECT.total || a.dept_visible !== EXPECT.deptVisible) throw new Error('state mismatch ' + JSON.stringify(a));
      return { moved: moved, puritan: pur, hid: hid, unhid: unhid, total: a.total, hidden: a.hidden, dept_visible: a.dept_visible };
    }, { timeout: 300000, maxWait: 30000 });

    console.log('[apply-moves] COMMITTED ' + JSON.stringify(out));
  } catch (e) {
    console.log('[apply-moves] FAILED / ROLLED BACK: ' + (e && e.message ? e.message : String(e)));
  } finally {
    await new Promise((r) => setTimeout(r, 200));
    process.exit(0);
  }
})();
