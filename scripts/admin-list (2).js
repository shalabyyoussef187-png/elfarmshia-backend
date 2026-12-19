// TEMPORARY read-only script: list admin accounts (emails + dates only).
// Guarded by RUN_ADMIN_LIST=1. No passwords or hashes are selected.
const prisma = require('../utils/prisma');

(async () => {
  if (process.env.RUN_ADMIN_LIST !== '1') {
    console.log('[admin-list] skipped (guard not set)');
    return;
  }
  try {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT a.email AS email, a."createdAt" AS created_at, MAX(an."createdAt") AS last_login ' +
      'FROM "Admin" a LEFT JOIN "Analytics" an ON an."userId" = a.id ' +
      "AND an.path LIKE '%admin/auth/login%' AND an.status = 200 " +
      'GROUP BY a.email, a."createdAt" ORDER BY a."createdAt" ASC'
    );
    console.log('[admin-list] COUNT=' + rows.length);
    for (const r of rows) {
      const created = r.created_at ? new Date(r.created_at).toISOString() : 'n/a';
      const last = r.last_login ? new Date(r.last_login).toISOString() : 'never';
      console.log('[admin-list] ' + r.email + ' | created=' + created + ' | last_login=' + last);
    }
  } catch (e) {
    console.log('[admin-list] ERROR ' + (e && e.message ? e.message : String(e)));
  } finally {
    await new Promise((r) => setTimeout(r, 200));
    process.exit(0);
  }
})();
