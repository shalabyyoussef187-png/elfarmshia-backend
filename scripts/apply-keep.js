// One-off: apply the approved keep list (6,000 dept products) with a single transaction.
// Guarded: does nothing unless RUN_HIDE_4000=1.
const fs = require('fs');
const path = require('path');
const prisma = require('../utils/prisma');

const EXPECT = { total: 17568, hidden: 9358, deptVisible: 6000 };

(async () => {
  if (process.env.RUN_HIDE_4000 !== '1') {
    console.log('[apply-keep] skipped (guard not set)');
    return;
  }
  const csv = fs.readFileSync(path.join(__dirname, 'keep-6000.txt'), 'utf8').trim();
  const ids = csv.split(',').map((s) => s.trim()).filter(Boolean);
  console.log('[apply-keep] ids loaded=' + ids.length);
  if (ids.length !== 6000 || new Set(ids).size !== 6000) {
    console.log('[apply-keep] ABORT: keep list is not 6000 unique ids');
    return;
  }
  try {
    const before = await prisma.$queryRawUnsafe(
      'SELECT count(*)::int AS total, count(*) FILTER (WHERE hidden)::int AS hidden FROM "Product"'
    );
    console.log('[apply-keep] BEFORE ' + JSON.stringify(before));
    const out = await prisma.$transaction(async (tx) => {
      const hid = await tx.$executeRawUnsafe(
        'UPDATE "Product" SET hidden = true WHERE category LIKE \'الأدوية والعلاجات%\' AND hidden = false'
      );
      const unhid = await tx.$executeRawUnsafe(
        'UPDATE "Product" SET hidden = false WHERE id = ANY(string_to_array($1, \',\'))',
        csv
      );
      const after = await tx.$queryRawUnsafe(
        'SELECT count(*)::int AS total, count(*) FILTER (WHERE hidden)::int AS hidden, ' +
        'count(*) FILTER (WHERE NOT hidden AND category LIKE \'الأدوية والعلاجات%\')::int AS dept_visible ' +
        'FROM "Product"'
      );
      const a = after[0];
      console.log('[apply-keep] IN-TX hid=' + hid + ' unhid=' + unhid + ' state=' + JSON.stringify(a));
      if (unhid !== EXPECT.deptVisible) throw new Error('unhid mismatch ' + unhid);
      if (a.total !== EXPECT.total || a.hidden !== EXPECT.hidden || a.dept_visible !== EXPECT.deptVisible) {
        throw new Error('state mismatch ' + JSON.stringify(a));
      }
      return { hid: hid, unhid: unhid, total: a.total, hidden: a.hidden, dept_visible: a.dept_visible };
    }, { timeout: 180000, maxWait: 30000 });
    console.log('[apply-keep] COMMITTED ' + JSON.stringify(out));
  } catch (e) {
    console.log('[apply-keep] FAILED / ROLLED BACK: ' + (e && e.message ? e.message : String(e)));
  } finally {
    await new Promise((r) => setTimeout(r, 200));
    process.exit(0);
  }
})();
