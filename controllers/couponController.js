const prisma = require('../utils/prisma');

// ══════════════════════════════════════════════════════════════
// الكوبونات — النظام بس. مفيش أي حملة ولا كوبون مفعّل من هنا.
// ══════════════════════════════════════════════════════════════

const normalizeCode = (code) => String(code || '').trim().toUpperCase();

/**
 * يقيّم كود على مبلغ معيّن ويرجّع الخصم أو سبب الرفض.
 * مستخدمة في التحقق (GET) وفي إنشاء الأوردر، فالقاعدة واحدة في المكانين.
 */
const evaluateCoupon = (coupon, subtotal) => {
  const total = Number(subtotal) || 0;
  if (!coupon) return { valid: false, message: 'كود الخصم غير صحيح' };
  if (!coupon.isActive) return { valid: false, message: 'كود الخصم موقوف' };
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now())
    return { valid: false, message: 'كود الخصم منتهي' };
  if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses)
    return { valid: false, message: 'كود الخصم وصل لأقصى عدد استخدامات' };

  const minOrder = Number(coupon.minOrder) || 0;
  if (total < minOrder)
    return {
      valid: false,
      message: `الكود بيشتغل على أوردر ${minOrder} ج.م أو أكتر`,
      minOrder,
    };

  let discount =
    coupon.type === 'fixed'
      ? Number(coupon.value) || 0
      : (total * (Number(coupon.value) || 0)) / 100;

  if (coupon.maxDiscount) discount = Math.min(discount, Number(coupon.maxDiscount));
  discount = Math.min(Math.round(discount * 100) / 100, total);

  return {
    valid: true,
    message: 'تم تطبيق كود الخصم',
    discount,
    type: coupon.type,
    value: coupon.value,
    code: coupon.code,
    label: coupon.label || null,
  };
};

exports.evaluateCoupon = evaluateCoupon;
exports.normalizeCode = normalizeCode;

/** GET /api/coupons/validate?code=WELCOME10&total=750 */
exports.validateCoupon = async (req, res) => {
  try {
    const code = normalizeCode(req.query.code);
    const total = Number(req.query.total) || 0;

    if (!code) return res.status(400).json({ success: false, valid: false, message: 'اكتب كود الخصم' });

    const coupon = await prisma.coupon.findUnique({ where: { code } });
    const result = evaluateCoupon(coupon, total);

    if (!result.valid) {
      return res.status(200).json({ success: true, valid: false, code, message: result.message, minOrder: result.minOrder ?? null });
    }
    res.status(200).json({ success: true, valid: true, code: result.code, type: result.type, value: result.value, discount: result.discount, label: result.label, message: result.message });
  } catch (error) {
    res.status(500).json({ success: false, valid: false, message: error.message });
  }
};

/** GET /api/coupons/active — الأكواد اللي تتعرّض في شريط المتجر (مش حملة، عرض أكواد مفعّلة بس) */
exports.getActiveCoupons = async (req, res) => {
  try {
    const rows = await prisma.coupon.findMany({
      where: {
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
      select: { code: true, type: true, value: true, minOrder: true, label: true, expiresAt: true, maxUses: true, usedCount: true },
    });
    const usable = rows.filter((c) => c.maxUses == null || c.usedCount < c.maxUses);
    res.status(200).json({ success: true, count: usable.length, data: usable });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** GET /api/coupons — كل الكوبونات (أدمن) */
exports.getAllCoupons = async (req, res) => {
  try {
    const rows = await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
    res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** POST /api/coupons (أدمن) */
exports.createCoupon = async (req, res) => {
  try {
    const { code, type = 'percent', value, minOrder = 0, maxUses = null, maxDiscount = null, expiresAt = null, isActive = true, label = null } = req.body;
    const cleanCode = normalizeCode(code);
    if (!cleanCode) return res.status(400).json({ success: false, message: 'الكود مطلوب' });
    if (value == null || Number.isNaN(Number(value))) return res.status(400).json({ success: false, message: 'قيمة الخصم مطلوبة' });
    if (!['percent', 'fixed'].includes(type)) return res.status(400).json({ success: false, message: 'نوع الخصم لازم percent أو fixed' });
    if (type === 'percent' && (Number(value) <= 0 || Number(value) > 100)) return res.status(400).json({ success: false, message: 'نسبة الخصم لازم بين 1 و 100' });

    const exists = await prisma.coupon.findUnique({ where: { code: cleanCode } });
    if (exists) return res.status(409).json({ success: false, message: 'الكود موجود بالفعل' });

    const coupon = await prisma.coupon.create({
      data: {
        code: cleanCode,
        type,
        value: Number(value),
        minOrder: Number(minOrder) || 0,
        maxUses: maxUses == null || maxUses === '' ? null : Number(maxUses),
        maxDiscount: maxDiscount == null || maxDiscount === '' ? null : Number(maxDiscount),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        isActive: Boolean(isActive),
        label,
      },
    });
    res.status(201).json({ success: true, data: coupon });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** PUT /api/coupons/:id (أدمن) */
exports.updateCoupon = async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const data = {};
    if (body.code != null) data.code = normalizeCode(body.code);
    if (body.type != null) data.type = body.type;
    if (body.value != null) data.value = Number(body.value);
    if (body.minOrder != null) data.minOrder = Number(body.minOrder);
    if (body.maxUses !== undefined) data.maxUses = body.maxUses === null || body.maxUses === '' ? null : Number(body.maxUses);
    if (body.maxDiscount !== undefined) data.maxDiscount = body.maxDiscount === null || body.maxDiscount === '' ? null : Number(body.maxDiscount);
    if (body.expiresAt !== undefined) data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if (body.isActive != null) data.isActive = Boolean(body.isActive);
    if (body.label !== undefined) data.label = body.label;

    const coupon = await prisma.coupon.update({ where: { id }, data });
    res.status(200).json({ success: true, data: coupon });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/** DELETE /api/coupons/:id (أدمن) */
exports.deleteCoupon = async (req, res) => {
  try {
    const used = await prisma.orderCoupon.count({ where: { couponId: req.params.id } });
    if (used > 0) {
      const coupon = await prisma.coupon.update({ where: { id: req.params.id }, data: { isActive: false } });
      return res.status(200).json({ success: true, message: 'الكود مستخدم في أوردرات، فاتوقف بدل ما يتحذف', data: coupon });
    }
    await prisma.coupon.delete({ where: { id: req.params.id } });
    res.status(200).json({ success: true, message: 'تم حذف الكود' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
