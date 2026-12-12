// utils/paginate.js
const prisma = require('./prisma');

const paginate = async (modelName, req, options = {}) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 8;
    const search = req.query.search || "";
    const category = req.query.category || "";
    const brand = req.query.brand || "";
    const onOffer = req.query.onOffer ?? req.query.offer ?? "";
    const bestSeller = req.query.bestSeller ?? req.query.isBestSeller ?? req.query.bestseller ?? "";
    const isAvailable = req.query.isAvailable ?? "";

    const skip = (page - 1) * limit;

    let where = {};
    
    // ✅ البحث - لو فيه search
    if (search && search.trim() !== "") {
      const searchField = options.searchField || "name";
      where[searchField] = { contains: search, mode: 'insensitive' };
    }
    
    // للـ Products بس — القسم الرئيسي بيشمل كل الأقسام الفرعية اللي تحته
    if (category) {
      where.category = String(category).includes(' - ')
        ? String(category)
        : { startsWith: String(category) };
    }
    if (brand) where.brand = brand;
    if (onOffer === "true" || onOffer === "1") where.isOffer = true;
    if (bestSeller === "true" || bestSeller === "1") where.isBestSeller = true;
    // فلتر التوفر
    if (isAvailable === "true") {
      where.isAvailable = true;
      where.quantity = { gt: 0 }; // لازم الكمية تكون أكبر من صفر
    }
    if (isAvailable === "false") where.isAvailable = false;
    // نطاق السعر (اختياري)
    const minPrice = parseFloat(req.query.minPrice);
    const maxPrice = parseFloat(req.query.maxPrice);
    if (Number.isFinite(minPrice) || Number.isFinite(maxPrice)) {
      where.price = {};
      if (Number.isFinite(minPrice)) where.price.gte = minPrice;
      if (Number.isFinite(maxPrice)) where.price.lte = maxPrice;
    }

    console.log('Filter:', where); // ✅ للتأكد
    console.log('Page:', page, 'Limit:', limit); // ✅ للتأكد

    // ترتيب النتائج (اختياري) — الافتراضي الأحدث
    const SORTS = {
      price_asc: [{ price: 'asc' }],
      price_desc: [{ price: 'desc' }],
      newest: [{ createdAt: 'desc' }],
      discount: [{ offerDiscountPercent: { sort: 'desc', nulls: 'last' } }],
      available: [{ isAvailable: 'desc' }, { quantity: 'desc' }],
    };
    const sortKey = String(req.query.sort || '').toLowerCase();
    const orderBy = SORTS[sortKey] || options.sort || { createdAt: 'desc' };

    const findArgs = {
      where,
      orderBy,
      skip,
      take: limit,
    };

    if (options.include) {
      findArgs.include = options.include;
    }

    const data = await prisma[modelName].findMany(findArgs);
    const total = await prisma[modelName].count({ where });
    const pages = Math.ceil(total / limit);

    return {
      data,
      pagination: {
        total,
        page,
        pages,
        limit,
        next: page < pages ? page + 1 : null,
        prev: page > 1 ? page - 1 : null
      }
    };

  } catch (error) {
    throw error;
  }
};

module.exports = paginate;
