// مؤقت: يزرع كوبونات البداية مرة واحدة (idempotent). بيتشال بعد التنفيذ.
const { PrismaClient } = require('@prisma/client');
const { Pool } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');

const COUPONS = [
  { code: 'PHARMA10', type: 'percent', value: 10, minOrder: 0, maxUses: null, expiresAt: null, label: 'خصم ١٠٪' },
  { code: 'SAVE10', type: 'percent', value: 10, minOrder: 0, maxUses: null, expiresAt: null, label: 'خصم ١٠٪' },
  { code: 'WELCOME10', type: 'percent', value: 10, minOrder: 300, maxUses: 500, expiresAt: new Date('2027-01-31T23:59:59+02:00'), label: 'خصم الترحيب ١٠٪' },
];

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  for (const c of COUPONS) {
    const row = await prisma.coupon.upsert({
      where: { code: c.code },
      update: { type: c.type, value: c.value, minOrder: c.minOrder, maxUses: c.maxUses, expiresAt: c.expiresAt, isActive: true, label: c.label },
      create: { ...c, isActive: true },
    });
    console.log('COUPON_OK', row.code, row.type, row.value, 'min', row.minOrder, 'max', row.maxUses, 'exp', row.expiresAt);
  }

  const all = await prisma.coupon.findMany({ select: { code: true, isActive: true } });
  console.log('COUPONS_TOTAL', all.length, all.map((c) => `${c.code}:${c.isActive}`).join(','));

  await prisma.$disconnect();
  await pool.end();
})().catch((e) => {
  console.error('COUPON_SEED_FAILED', e.message);
  process.exit(1);
});
