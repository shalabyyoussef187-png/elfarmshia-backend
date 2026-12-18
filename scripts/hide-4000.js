// One-off maintenance script: hide every product outside the approved keep list.
// Guarded: does nothing unless RUN_HIDE_4000=1.
// One transaction; rolls back unless the result matches the approved numbers.
const fs = require('fs');
const path = require('path');
const prisma = require('../utils/prisma');

const EXPECT = { total: 17568, hidden: 11358, deptVisible: 4000 };

(async () => {
  if (process.env.RUN_HIDE_4000 !== '1') {
    console.log('[hide-4000] skipped (guard RUN_HIDE_4000 not set)');
    return;
  }
  const csv = fs.readFileSync(path.join(__dirname, 'keep-4000.txt'), 'utf8').trim();
  const ids = csv.split(',').map((s) => s.trim()).filter(Boolean);
  console.log('[hide-4000] keep ids loaded=' + ids.length);
  if (ids.length !== 4000 || new Set(ids).size !== 4000) {
    console.log('[hide-4000] ABORT: keep list is not 4000 unique ids');
    return;
  }
  try {
    const before = await prisma.$queryRawUnsafe(
      'SELECT count(*)::int AS total, count(*) FILTER (WHERE hidden)::int AS hidden FROM "Product"'
    );
    console.log('[hide-4000] BEFORE ' + JSON.stringify(before));

    const out = await prisma.$transaction(async (tx) => {
      const hid = await tx.$executeRawUnsafe(
        'UPDATE "Product" SET hidden = true WHERE category LIKE \'الأدوية والعلاجات%\' AND hidden = false'
      );
      const unhid = await tx.$executeRawUnsafe(
        'UPDATE "Product" SET hidden = false WHERE id = ANY(string_to_array($1, \',\')::uuid[])',
        csv
      );
      const after = await tx.$queryRawUnsafe(
        'SELECT count(*)::int AS total, count(*) FILTER (WHERE hidden)::int AS hidden, ' +
        'count(*) FILTER (WHERE NOT hidden AND category LIKE \'الأدوية والعلاجات%\')::int AS dept_visible ' +
        'FROM "Product"'
      );
      const a = after[0];
      console.log('[hide-4000] IN-TX hid=' + hid + ' unhid=' + unhid + ' state=' + JSON.stringify(a));
      if (hid !== EXPECT.hidden || unhid !== EXPECT.deptVisible) {
        throw new Error('unexpected update counts hid=' + hid + ' unhid=' + unhid);
      }
      if (a.total !== EXPECT.total || a.hidden !== EXPECT.hidden || a.dept_visible !== EXPECT.deptVisible) {
        throw new Error('unexpected state ' + JSON.stringify(a));
      }
      return { hid: hid, unhid: unhid, total: a.total, hidden: a.hidden, dept_visible: a.dept_visible };
    }, { timeout: 180000, maxWait: 30000 });

    console.log('[hide-4000] COMMITTED ' + JSON.stringify(out));
  } catch (e) {
    console.log('[hide-4000] FAILED / ROLLED BACK: ' + (e && e.message ? e.message : String(e)));
  } finally {
    await new Promise((r) => setTimeout(r, 200));
    process.exit(0);
  }
})();
