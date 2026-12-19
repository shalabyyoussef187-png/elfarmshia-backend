// TEMPORARY read-only script: admin accounts + login analytics summary.
// Guarded by RUN_ADMIN_LIST=1. Emails and dates only; no passwords or hashes.
const prisma = require('../utils/prisma');

(async () => {
  if (process.env.RUN_ADMIN_LIST !== '1') {
    console.log('[admin-list] skipped (guard not set)');
    return;
  }
  try {
    const admins = await prisma.$queryRawUnsafe(
      'SELECT email, "createdAt" AS created_at FROM "Admin" ORDER BY "createdAt" ASC'
    );
    console.log('[admin-list] ADMINS=' + admins.length);
    for (const a of admins) {
      console.log('[admin-list] ADMIN ' + a.email + ' | created=' + new Date(a.created_at).toISOString());
    }
    const logins = await prisma.$queryRawUnsafe(
      "SELECT count(*)::int AS n, max(\"createdAt\") AS last_at, count(DISTINCT ip)::int AS ips " +
      "FROM \"Analytics\" WHERE path LIKE '%admin/auth/login%' AND status = 200"
    );
    const l = logins[0] || {};
    console.log('[admin-list] LOGIN_OK_COUNT=' + l.n + ' LAST=' + (l.last_at ? new Date(l.last_at).toISOString() : 'none') + ' DISTINCT_IPS=' + l.ips);
    const all = await prisma.$queryRawUnsafe(
      "SELECT count(*)::int AS n FROM \"Analytics\" WHERE path LIKE '%admin/auth/login%'"
    );
    console.log('[admin-list] LOGIN_ATTEMPTS_ALL=' + (all[0] ? all[0].n : 'n/a'));
  } catch (e) {
    console.log('[admin-list] ERROR ' + (e && e.message ? e.message : String(e)));
  } finally {
    await new Promise((r) => setTimeout(r, 200));
    process.exit(0);
  }
})();
