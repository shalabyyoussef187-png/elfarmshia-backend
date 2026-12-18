-- إخفاء المنتجات من غير حذف
-- شغّل السطر ده مرة واحدة على قاعدة البيانات (Postgres) قبل نشر الباك إند الجديد.
-- المنتجات الموجودة كلها بتفضل ظاهرة (القيمة الافتراضية false) — مفيش أي بيانات بتتغير.

ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "hidden" BOOLEAN NOT NULL DEFAULT false;

-- تأكيد سريع بعد التنفيذ
-- SELECT COUNT(*) FILTER (WHERE "hidden") AS hidden_count, COUNT(*) AS total FROM "Product";
