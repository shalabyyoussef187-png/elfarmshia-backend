// utils/paginate.js
const prisma = require('./prisma');
const productSearch = require('./productSearch');

// A search page never returns more than this, whatever the caller asks for.
const MAX_SEARCH_PAGE = 60;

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
    const hidden = req.query.hidden ?? "";

    const skip = (page - 1) * limit;

    let where = {};
    let smart = null;

    // ✅ البحث
    // smartSearch: الأسماء في الكتالوج إنجليزي والعميل بيكتب عربي أو بيغلط حرف،
    // فالمطابقة بتتم على فهرس الأسماء في الذاكرة (نفس منطق الواجهة) وبعدها
    // الداتابيز هي اللي بتفلتر وبتعدّ وبتجيب الصفحة — فالأسعار والتوفر والأقسام
    // كلها زي ما هي. لو الفهرس وقع، بنرجع للبحث الحرفي القديم.
    if (search && search.trim() !== "") {
      const useSmart = options.smartSearch && String(req.query.smart || "") !== "0";
      if (useSmart) {
        const hit = await productSearch.matchIds(search);
        if (hit.failed) {
          const searchField = options.searchField || "name";
          where[searchField] = { contains: search, mode: 'insensitive' };
        } else {
          smart = { ids: hit.items.map((e) => e.id), approx: !!hit.approx, truncated: !!hit.truncated };
          if (!smart.ids.length) {
            return {
              data: [],
              pagination: { total: 0, page, pages: 0, limit, next: null, prev: null },
              search: { approx: smart.approx, truncated: false },
            };
          }
          where.id = { in: smart.ids };
        }
      } else {
        const searchField = options.searchField || "name";
        where[searchField] = { contains: search, mode: 'insensitive' };
      }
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

    // ✅ الإخفاء: بيتفعّل بس للمسارات اللي بتطلبه صريح (المتجر العام يستبعد المخفي)
    if (options.excludeHidden) where.hidden = false;
    // فلتر اختياري للمخفي — للوحة التحكم بس (hidden=true / hidden=false)
    if (options.allowHiddenFilter) {
      if (hidden === "true" || hidden === "1") where.hidden = true;
      if (hidden === "false" || hidden === "0") where.hidden = false;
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

    // ✅ نتيجة بحث: نجيب الصفوف المطابقة كلها (بحد أقصى فهرس البحث) ونرتّبها
    //    بدرجة المطابقة، وبعدين نقطّع الصفحة. الصفحة نفسها صغيرة زي العادي.
    if (smart) {
      const cappedLimit = Math.min(limit, MAX_SEARCH_PAGE);
      const findArgs = { where, orderBy };
      if (options.include) findArgs.include = options.include;
      const rows = await prisma[modelName].findMany(findArgs);
      if (!sortKey) {
        const rank = new Map(smart.ids.map((id, i) => [id, i]));
        rows.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
      }
      const total = rows.length;
      const pages = Math.ceil(total / cappedLimit);
      return {
        data: rows.slice(skip, skip + cappedLimit),
        pagination: {
          total,
          page,
          pages,
          limit: cappedLimit,
          next: page < pages ? page + 1 : null,
          prev: page > 1 ? page - 1 : null,
        },
        search: { approx: smart.approx, truncated: smart.truncated },
      };
    }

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
