const prisma = require('../utils/prisma');
const { decorateAll } = require('../utils/productCategory');

// ══════════════════════════════════════════════════════════════
// التجميعات (Collections) — قسم جامع من غير ما المنتج يخرج من قسمه.
// المنتج بيفضل في «الأدوية والعلاجات - السكري» وبيظهر كمان في «التخسيس».
// ══════════════════════════════════════════════════════════════

const SORTS = {
  'price_asc': [{ price: 'asc' }],
  'price_desc': [{ price: 'desc' }],
  'name_asc': [{ name: 'asc' }],
};

/** GET /api/collections */
exports.getCollections = async (req, res) => {
  try {
    const all = req.query.all === 'true';
    const rows = await prisma.collection.findMany({
      where: all ? {} : { isActive: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    const data = rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products }));
    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** GET /api/collections/:slug?group=&page=&limit=&sort= */
exports.getCollectionBySlug = async (req, res) => {
  try {
    const { slug } = req.params;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24));
    const group = req.query.group ? String(req.query.group) : null;
    const sort = SORTS[String(req.query.sort || '')] || [{ isAvailable: 'desc' }, { createdAt: 'desc' }];

    const collection = await prisma.collection.findUnique({ where: { slug } });
    if (!collection) return res.status(404).json({ success: false, message: 'التجميع مش موجود' });

    const links = await prisma.collectionProduct.findMany({
      where: { collectionId: collection.id },
      select: { productId: true, group: true },
    });
    const idsInGroup = group ? links.filter((l) => l.group === group).map((l) => l.productId) : links.map((l) => l.productId);

    const where = { id: { in: idsInGroup }, hidden: false };
    const [total, rows] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({ where, orderBy: sort, skip: (page - 1) * limit, take: limit }),
    ]);

    // عدّادات المجموعات جوه التجميع (زي: حقن ٢٥ / أقراص ٢٠)
    const visible = await prisma.product.findMany({
      where: { id: { in: links.map((l) => l.productId) }, hidden: false },
      select: { id: true },
    });
    const visibleIds = new Set(visible.map((p) => p.id));
    const groups = [];
    for (const link of links) {
      if (!visibleIds.has(link.productId)) continue;
      const key = link.group || 'أخرى';
      let g = groups.find((x) => x.name === key);
      if (!g) { g = { name: key, count: 0 }; groups.push(g); }
      g.count += 1;
    }
    groups.sort((a, b) => b.count - a.count);

    res.status(200).json({
      success: true,
      data: {
        collection,
        products: decorateAll(rows),
        groups,
        totalInCollection: visibleIds.size,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** POST /api/collections (أدمن) */
exports.createCollection = async (req, res) => {
  try {
    const { slug, name, subtitle = null, description = null, icon = null, position = 0, isActive = true } = req.body;
    if (!slug || !name) return res.status(400).json({ success: false, message: 'slug و name مطلوبين' });
    const exists = await prisma.collection.findUnique({ where: { slug: String(slug) } });
    if (exists) return res.status(409).json({ success: false, message: 'الـslug موجود بالفعل' });
    const collection = await prisma.collection.create({ data: { slug: String(slug), name, subtitle, description, icon, position: Number(position) || 0, isActive: Boolean(isActive) } });
    res.status(201).json({ success: true, data: collection });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** PUT /api/collections/:id (أدمن) */
exports.updateCollection = async (req, res) => {
  try {
    const body = req.body || {};
    const data = {};
    ['slug', 'name', 'subtitle', 'description', 'icon'].forEach((k) => { if (body[k] !== undefined) data[k] = body[k]; });
    if (body.position != null) data.position = Number(body.position);
    if (body.isActive != null) data.isActive = Boolean(body.isActive);
    const collection = await prisma.collection.update({ where: { id: req.params.id }, data });
    res.status(200).json({ success: true, data: collection });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** DELETE /api/collections/:id (أدمن) */
exports.deleteCollection = async (req, res) => {
  try {
    await prisma.collection.delete({ where: { id: req.params.id } });
    res.status(200).json({ success: true, message: 'تم حذف التجميع (منتجاته زي ما هي)' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/collections/:id/products (أدمن)
 * body: { add: [{ productId, group }], remove: [productId] }
 * بضيف/بشيل من التجميع بس — مفيش أي تعديل على المنتج نفسه.
 */
exports.updateCollectionProducts = async (req, res) => {
  try {
    const { id } = req.params;
    const { add = [], remove = [] } = req.body || {};
    const collection = await prisma.collection.findUnique({ where: { id } });
    if (!collection) return res.status(404).json({ success: false, message: 'التجميع مش موجود' });

    let added = 0;
    let removed = 0;

    if (Array.isArray(add) && add.length) {
      const ids = add.map((a) => String(a.productId || a)).filter(Boolean);
      const existing = await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true } });
      const validIds = new Set(existing.map((p) => p.id));
      const rows = add
        .map((a, i) => ({ productId: String(a.productId || a), group: a.group || null, position: Number(a.position ?? i) || 0 }))
        .filter((r) => validIds.has(r.productId));
      const result = await prisma.collectionProduct.createMany({ data: rows.map((r) => ({ ...r, collectionId: id })), skipDuplicates: true });
      added = result.count;
    }

    if (Array.isArray(remove) && remove.length) {
      const result = await prisma.collectionProduct.deleteMany({ where: { collectionId: id, productId: { in: remove.map(String) } } });
      removed = result.count;
    }

    const total = await prisma.collectionProduct.count({ where: { collectionId: id } });
    res.status(200).json({ success: true, added, removed, total });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
