#!/usr/bin/env node
/**
 * Create an admin account straight from the server environment.
 *
 * The public POST /api/admin/auth/register endpoint now requires an existing
 * admin token, so this script is the only way to bootstrap the very first
 * admin (or to recover when no admin can sign in).
 *
 * Usage:
 *   node scripts/create-admin.js <email> <password>
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/create-admin.js
 *
 * Requires DATABASE_URL (same env the API runs with).
 */
const prisma = require('../utils/prisma');
const bcrypt = require('bcryptjs');

const MIN_PASSWORD_LENGTH = 8;

async function main() {
  const email = String(process.argv[2] || process.env.ADMIN_EMAIL || '')
    .toLowerCase()
    .trim();
  const password = process.argv[3] || process.env.ADMIN_PASSWORD || '';

  if (!email || !password) {
    console.error(
      'Usage: node scripts/create-admin.js <email> <password>\n' +
      '   or: ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/create-admin.js'
    );
    process.exitCode = 1;
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Invalid email address.');
    process.exitCode = 1;
    return;
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    process.exitCode = 1;
    return;
  }

  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    console.error(`Admin already exists: ${email}`);
    process.exitCode = 1;
    return;
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const admin = await prisma.admin.create({
    data: { email, password: hashedPassword },
  });

  console.log(`Admin created: ${admin.email} (id: ${admin.id})`);
}

main()
  .catch((err) => {
    console.error('Failed to create admin:', err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
