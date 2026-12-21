-- ══════════════════════════════════════════════════════════════════════
-- 20261221_add_collections_and_coupons
-- إضافة بحتة (additive only):
--   * ٤ جداول جديدة: Collection, CollectionProduct, Coupon, OrderCoupon
--   * صفر تعديل على أي جدول أو عمود موجود (Product / Order / …)
-- كل الأوامر idempotent (IF NOT EXISTS) فتقدر تتشغل أكتر من مرة بأمان.
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS "Collection" (
  "id"          TEXT NOT NULL,
  "slug"        TEXT NOT NULL,
  "name"        TEXT NOT NULL,
  "subtitle"    TEXT,
  "description" TEXT,
  "icon"        TEXT,
  "position"    INTEGER NOT NULL DEFAULT 0,
  "isActive"    BOOLEAN NOT NULL DEFAULT true,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Collection_slug_key" ON "Collection"("slug");

CREATE TABLE IF NOT EXISTS "CollectionProduct" (
  "id"           TEXT NOT NULL,
  "collectionId" TEXT NOT NULL,
  "productId"    TEXT NOT NULL,
  "group"        TEXT,
  "position"     INTEGER NOT NULL DEFAULT 0,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CollectionProduct_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CollectionProduct_collectionId_productId_key"
  ON "CollectionProduct"("collectionId", "productId");
CREATE INDEX IF NOT EXISTS "CollectionProduct_collectionId_group_idx"
  ON "CollectionProduct"("collectionId", "group");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CollectionProduct_collectionId_fkey') THEN
    ALTER TABLE "CollectionProduct"
      ADD CONSTRAINT "CollectionProduct_collectionId_fkey"
      FOREIGN KEY ("collectionId") REFERENCES "Collection"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CollectionProduct_productId_fkey') THEN
    ALTER TABLE "CollectionProduct"
      ADD CONSTRAINT "CollectionProduct_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES "Product"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "Coupon" (
  "id"          TEXT NOT NULL,
  "code"        TEXT NOT NULL,
  "type"        TEXT NOT NULL DEFAULT 'percent',
  "value"       DOUBLE PRECISION NOT NULL,
  "minOrder"    DOUBLE PRECISION NOT NULL DEFAULT 0,
  "maxUses"     INTEGER,
  "usedCount"   INTEGER NOT NULL DEFAULT 0,
  "maxDiscount" DOUBLE PRECISION,
  "expiresAt"   TIMESTAMP(3),
  "isActive"    BOOLEAN NOT NULL DEFAULT true,
  "label"       TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Coupon_code_key" ON "Coupon"("code");

CREATE TABLE IF NOT EXISTS "OrderCoupon" (
  "id"        TEXT NOT NULL,
  "orderId"   TEXT NOT NULL,
  "couponId"  TEXT NOT NULL,
  "code"      TEXT NOT NULL,
  "discount"  DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderCoupon_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "OrderCoupon_orderId_idx" ON "OrderCoupon"("orderId");
CREATE INDEX IF NOT EXISTS "OrderCoupon_couponId_idx" ON "OrderCoupon"("couponId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'OrderCoupon_couponId_fkey') THEN
    ALTER TABLE "OrderCoupon"
      ADD CONSTRAINT "OrderCoupon_couponId_fkey"
      FOREIGN KEY ("couponId") REFERENCES "Coupon"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
