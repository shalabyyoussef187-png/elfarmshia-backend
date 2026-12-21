// مؤقت: بيشغّل الـmigration ويزرع تجميع «التخسيس» مرة واحدة (idempotent).
// بيتشال من الريبو بعد التنفيذ. مش بيلمس أي منتج: بضيف روابط تجميع بس.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { PrismaClient } = require('@prisma/client');
const { Pool } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');

const ITEMS = [
  { productId: "0a0f2b45-e60c-45b7-b8d8-9ece0a8e6776", group: "مكملات وحرق دهون" },
  { productId: "8cc4219e-7c4a-46f6-a2cc-65c4474bd436", group: "مكملات وحرق دهون" },
  { productId: "9550a905-f713-425a-b8c0-c54250fc1857", group: "مكملات وحرق دهون" },
  { productId: "938b309c-7104-4ba6-8827-555ecdba2e09", group: "مكملات وحرق دهون" },
  { productId: "ff25735c-b04d-496c-95b0-a9e852c9382e", group: "مكملات وحرق دهون" },
  { productId: "f60fad1d-4272-45ad-b777-1d82c5ffa9ea", group: "مكملات وحرق دهون" },
  { productId: "e64b7805-05f0-4469-bbe7-5cc49be7ecb2", group: "مكملات وحرق دهون" },
  { productId: "5d14772e-b0b0-41ed-b010-b890446cf092", group: "أقراص التخسيس" },
  { productId: "96fc009c-3a47-4d17-b6d8-3042ead3f121", group: "أقراص التخسيس" },
  { productId: "084d5d9c-86eb-478f-87f1-afa7cd85c711", group: "مكملات وحرق دهون" },
  { productId: "03ec9581-8add-4516-9e0e-3031ec6bd1b9", group: "مكملات وحرق دهون" },
  { productId: "7f71b365-d1cd-45ae-9e99-599d2a144a4a", group: "حقن التخسيس" },
  { productId: "91156bb7-869f-47b0-9d40-5b210f512af7", group: "حقن التخسيس" },
  { productId: "32165cfe-cafe-45a6-a4b1-ad298a59a2d9", group: "حقن التخسيس" },
  { productId: "f1fb9290-e55d-43e1-bc47-5dc92e65632a", group: "أقراص التخسيس" },
  { productId: "0200d4c5-46c9-4d0b-9ef9-0c21eb66d472", group: "أقراص التخسيس" },
  { productId: "0f03f762-15b3-4a2e-8f25-353a7f2062f2", group: "أقراص التخسيس" },
  { productId: "885e09ec-d73e-4c0a-934a-74358b3e143c", group: "مكملات وحرق دهون" },
  { productId: "bc1697d0-1ef9-41c3-806e-496d8b37f690", group: "مكملات وحرق دهون" },
  { productId: "55cb7e0a-f04f-4121-a771-187f4d3f648b", group: "حقن التخسيس" },
  { productId: "a0f78a36-3691-4d7b-8178-131f2d65fcdd", group: "حقن التخسيس" },
  { productId: "de6b2595-78e0-4864-9d4f-c44bde46a49d", group: "حقن التخسيس" },
  { productId: "e887d769-e20c-4030-8451-e5d3b3ef5413", group: "حقن التخسيس" },
  { productId: "902a13c3-7b24-4d94-bb9c-09a885a85d57", group: "حقن التخسيس" },
  { productId: "76153543-a8dd-418f-b080-23031bf47833", group: "حقن التخسيس" },
  { productId: "51fc6c4e-1d06-488d-aa4e-48d9718b4fde", group: "حقن التخسيس" },
  { productId: "82feb6d9-8b2b-4cd6-8c5d-ffd67f08b313", group: "حقن التخسيس" },
  { productId: "4d5891db-8061-440c-9337-c12d9866d678", group: "حقن التخسيس" },
  { productId: "cb8d3c24-f030-43f1-b543-ec8f9cabe3df", group: "حقن التخسيس" },
  { productId: "16682d3e-0585-4c68-be80-cdf01ecd3835", group: "حقن التخسيس" },
  { productId: "f3bc8dbd-06b4-4a57-b756-2c7cd95cd38c", group: "حقن التخسيس" },
  { productId: "0f29b9bd-509d-409e-bd80-168250d2a130", group: "حقن التخسيس" },
  { productId: "f950d814-8bf7-4d25-922f-64042cf34c5f", group: "حقن التخسيس" },
  { productId: "4dcaadd1-4a4b-4128-9598-ee73e0d9e6cb", group: "حقن التخسيس" },
  { productId: "c7d3b247-af22-46a9-814d-b0410c7474bd", group: "حقن التخسيس" },
  { productId: "9d86013d-6523-46ca-b5e5-a35ac8c74ff6", group: "حقن التخسيس" },
  { productId: "849d13fd-13ee-44e8-8383-fcfd0386196c", group: "حقن التخسيس" },
  { productId: "ae2f1e9a-3f0d-4aa0-9790-bbc6f5bf3e0b", group: "حقن التخسيس" },
  { productId: "699897be-5943-4323-8f3e-09115cc49139", group: "حقن التخسيس" },
  { productId: "b6c6591a-ca4e-4e7b-9e99-199d41237c0c", group: "حقن التخسيس" },
  { productId: "341f8b32-11ea-4b7d-84f8-46b34148f258", group: "حقن التخسيس" },
  { productId: "c765e14e-af48-4e11-b914-d63825f4bc65", group: "مكملات وحرق دهون" },
  { productId: "98faf1b1-3066-49ff-839a-94b31d47721c", group: "مكملات وحرق دهون" },
  { productId: "8e882210-d1af-4853-95c8-44b4196e1644", group: "مكملات وحرق دهون" },
  { productId: "1a57fd32-8305-41fc-88f1-cf94093d43d1", group: "مكملات وحرق دهون" },
  { productId: "47bb08eb-bd5e-4d1a-bf6c-adf83c8dc1cb", group: "مكملات وحرق دهون" },
  { productId: "19876758-0d32-4214-8bf5-13f32d0c315a", group: "مكملات وحرق دهون" },
  { productId: "6bfc541d-4c90-4144-803e-291c5d9334dd", group: "مكملات وحرق دهون" },
  { productId: "5e332a37-47e3-4846-a9ac-234ba51b000c", group: "مكملات وحرق دهون" },
  { productId: "1cad1efd-7cbf-4fb7-8c29-14bf2458f107", group: "مكملات وحرق دهون" },
  { productId: "730b654b-c4e1-4b19-90eb-f4368df885f9", group: "مكملات وحرق دهون" }
];

(async () => {
  const file = path.join(__dirname, '..', 'prisma', 'migrations', '20261221_add_collections_and_coupons.sql');
  const sql = fs.readFileSync(file, 'utf8');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(sql);
  const t = await client.query(
    `select table_name from information_schema.tables where table_schema='public' and table_name in ('Collection','CollectionProduct','Coupon','OrderCoupon') order by 1`,
  );
  console.log('MIGRATION_OK tables:', t.rows.map((r) => r.table_name).join(', '));
  await client.end();

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  const collection = await prisma.collection.upsert({
    where: { slug: 'weight-loss' },
    update: {},
    create: {
      slug: 'weight-loss',
      name: 'التخسيس',
      subtitle: 'حقن وأقراص ومكملات تساعدك توصل لوزنك المثالي',
      description: 'حقن وأقراص التخسيس أدوية لازم تتاخد بوصفة ومتابعة الطبيب. اسأل الصيدلي قبل الاستخدام.',
      icon: 'scale',
      position: 1,
      isActive: true,
    },
  });
  console.log('COLLECTION_ID', collection.id, collection.slug);

  const ids = ITEMS.map((i) => i.productId);
  const existing = await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true } });
  const valid = new Set(existing.map((p) => p.id));
  const data = ITEMS.filter((i) => valid.has(i.productId)).map((i, idx) => ({
    collectionId: collection.id,
    productId: i.productId,
    group: i.group,
    position: idx,
  }));
  const created = await prisma.collectionProduct.createMany({ data, skipDuplicates: true });
  const total = await prisma.collectionProduct.count({ where: { collectionId: collection.id } });
  console.log('SEED_OK inserted:', created.count, 'total_in_collection:', total, 'missing_ids:', ids.length - valid.size);

  await prisma.$disconnect();
  await pool.end();
})().catch((e) => {
  console.error('SEED_FAILED', e.message);
  process.exit(1);
});
