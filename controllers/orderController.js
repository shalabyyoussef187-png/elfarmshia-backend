const prisma = require('../utils/prisma');
const pusher = require('../Pusher');
const { trackAction, getOrCreateSessionId } = require('../utils/trackVisit');
const { sendTelegramMessage } = require('../utils/telegram');
const { evaluateCoupon } = require('./couponController');

// ✅ إنشاء أوردر
exports.createOrder = async (req, res) => {
  try {
    const {
      customerName,
      phone,
      addressText,
      lat,
      lng,
      productId,
      quantity
    } = req.body;

    // 🔍 تأكد إن المنتج موجود ومتاح بكمية تكفي
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      return res.status(404).json({ message: 'المنتج مش موجود' });
    }
    // 🚫 منتج متوقف أو مخفي مايتباعش حتى لو لسه في المخزون أو مع حد الـid.
    if (product.isAvailable === false || product.hidden === true) {
      return res.status(400).json({ message: 'المنتج ده مش متوفر حالياً' });
    }
    if (product.quantity < quantity) {
      return res.status(400).json({ message: 'الكمية المطلوبة غير متوفرة' });
    }


    // ✅ إنشاء الأوردر وتحديث كمية المنتج
    const newQuantity = product.quantity - quantity;
    const isAvailable = newQuantity > 0 ? product.isAvailable : false;

    const [order, updatedProduct] = await prisma.$transaction([
      prisma.order.create({
        data: {
          customerName,
          phone,
          addressText,
          lat,
          lng,
          productId,
          productName: product.name,
          quantity,
        },
        include: { product: { select: { id: true, name: true, price: true } } }
      }),
      prisma.product.update({
        where: { id: productId },
        data: {
          quantity: newQuantity,
          isAvailable: isAvailable
        }
      })
    ]);

    // Track order creation as a business action in background.
    const sessionId = getOrCreateSessionId(req, res);
    trackAction({
      req,
      actionType: 'create_order',
      resourceId: String(order.id),
      resourceType: 'order',
      sessionId,
      properties: {
        productId: String(product.id),
        quantity,
      },
    });

    try {
      await pusher.trigger('pharma-channel', 'order-created', {
        message: `🛒 أوردر جديد: ${product.name}`,
        data: order,
        timestamp: new Date(),
      });
    } catch (pusherErr) {
      console.error('Pusher trigger failed:', pusherErr.message);
    }

    // Send Telegram Notification
    const telegramMessage = `
🛒 <b>أوردر جديد !</b>

👤 <b>العميل:</b> ${customerName}
📞 <b>الموبايل:</b> ${phone}
📍 <b>العنوان:</b> ${addressText}
🗺️ <b>الموقع (GPS):</b> <a href="https://www.google.com/maps/search/?api=1&query=${lat},${lng}">رابط جوجل ماب</a>
📦 <b>المنتج:</b> ${product.name}
🔢 <b>الكمية:</b> ${quantity}
💰 <b>السعر:</b> ${product.price}
💵 <b>الإجمالي:</b> ${product.price * quantity}
    `;
    await sendTelegramMessage(telegramMessage);

    res.status(201).json({ success: true, data: order });

  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};


// ✅ GET كل الأوردرات (للأدمن)
exports.getAllOrders = async (req, res) => {
  try {
    const orders = await prisma.order.findMany({
      include: { product: { select: { id: true, name: true, price: true } } },
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, data: orders });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};


// ✅ GET أوردر واحد
exports.getOrderById = async (req, res) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { product: { select: { id: true, name: true, price: true } } }
    });

    if (!order) {
      return res.status(404).json({ message: 'الأوردر مش موجود' });
    }

    res.json({ success: true, data: order });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};


// ✅ تحديث status (للأدمن)
exports.updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;

    // جلب الأوردر الحالي أولاً
    const existingOrder = await prisma.order.findUnique({
      where: { id: req.params.id }
    });

    if (!existingOrder) {
      return res.status(404).json({ message: 'الأوردر مش موجود' });
    }

    // تحديث الأوردر
    const order = await prisma.order.update({
      where: { id: req.params.id },
      data: { status },
      include: { product: { select: { id: true, name: true } } }
    });

    // الحالات اللي بتعتبر إن الأوردر تم تأكيده أو تسليمه
    const successStatuses = ['confirmed', 'delivered', 'تم التسليم', 'shipped'];
    
    // تم إلغاء خصم الكمية هنا لأنها بتنخصم تلقائي عند إنشاء الأوردر


    res.json({ success: true, data: order });

  } catch (err) {
    if (err.code === 'P2025') {
      return res.status(404).json({ message: 'الأوردر مش موجود' });
    }
    res.status(500).json({ message: err.message });
  }
};



// ✅ حذف أوردر
exports.deleteOrder = async (req, res) => {
  try {
    await prisma.order.delete({
      where: { id: req.params.id }
    });

    res.json({ success: true, message: 'تم حذف الأوردر' });

  } catch (err) {
    if (err.code === 'P2025') {
      return res.status(404).json({ message: 'الأوردر مش موجود' });
    }
    res.status(500).json({ message: err.message });
  }
};

// ✅ خصم العلاج الشهري والروشتات — شريحة واحدة حسب قيمة أدوية السلة.
// غيّر الأرقام هنا بس، أو خلي الأرقام فاضية/صفّر النسب عشان تقفل الخصم.
const MEDICINE_CATEGORY_PREFIX = 'الأدوية والعلاجات';
const MONTHLY_DISCOUNT_TIERS = [
  { min: 1500, percent: 15 },
  { min: 1000, percent: 10 },
  { min: 500, percent: 5 },
];

function monthlyDiscountPercentFor(medicinesSubtotal) {
  const tier = MONTHLY_DISCOUNT_TIERS.find((t) => medicinesSubtotal >= t.min);
  return tier ? tier.percent : 0;
}

// ✅ إنشاء أوردر للسلة كلها مرة واحدة (السيرفر هو اللي بيحسب الخصم)
exports.createCartOrders = async (req, res) => {
  try {
    const { customerName, phone, addressText, lat, lng, items, couponCode } = req.body;

    if (!customerName || !phone || !addressText) {
      return res.status(400).json({ success: false, message: 'بيانات العميل ناقصة' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'السلة فاضية' });
    }

    const idempotencyKey = req.get('Idempotency-Key') || req.body.idempotencyKey;

    // Retry-safe: if we already stored this key, return the same orders and
    // the same totals instead of creating a second set.
    if (idempotencyKey) {
      const prior = await prisma.analytics.findFirst({
        where: {
          actionType: 'cart_order_idempotency',
          sessionId: String(idempotencyKey),
        },
      });
      if (prior && prior.properties && Array.isArray(prior.properties.orderIds)) {
        const priorOrders = await prisma.order.findMany({
          where: { id: { in: prior.properties.orderIds } },
        });
        return res.status(200).json({
          success: true,
          data: {
            orders: priorOrders,
            subtotal: prior.properties.subtotal,
            discountPercent: prior.properties.discountPercent,
            discountAmount: prior.properties.discountAmount,
            total: prior.properties.total,
            duplicate: true,
          },
        });
      }
    }

    const ids = items.map((item) => String(item.productId));
    const products = await prisma.product.findMany({ where: { id: { in: ids } } });

    const lines = [];
    for (const item of items) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) {
        return res.status(404).json({ success: false, message: 'المنتج مش موجود' });
      }
      // 🚫 منتج متوقف أو مخفي مايتباعش حتى لو لسه في المخزون أو مع حد الـid.
      if (product.isAvailable === false || product.hidden === true) {
        return res.status(400).json({
          success: false,
          message: `المنتج ده مش متوفر حالياً: ${product.name}`,
        });
      }
      const quantity = Math.max(1, parseInt(item.quantity, 10) || 1);
      if (product.quantity < quantity) {
        return res.status(400).json({
          success: false,
          message: `الكمية المطلوبة غير متوفرة: ${product.name}`,
        });
      }
      lines.push({ product, quantity });
    }

    const lineTotal = (line) => (Number(line.product.price) || 0) * line.quantity;
    const subtotal = lines.reduce((sum, line) => sum + lineTotal(line), 0);
    const medicinesSubtotal = lines
      .filter(
        (line) =>
          String(line.product.category || '').startsWith(MEDICINE_CATEGORY_PREFIX) &&
          !line.product.isOffer,
      )
      .reduce((sum, line) => sum + lineTotal(line), 0);
    const monthlyPercent = monthlyDiscountPercentFor(medicinesSubtotal);
    const monthlyAmount = Math.round(medicinesSubtotal * monthlyPercent) / 100;

    // ✅ مفيش تراكب بين كود الخصم وخصم العلاج الشهري.
    // لو الاتنين ينفعوا، بيتطبق الأكبر بس — عشان العميل ما يتعاقبش
    // إنه كتب كود أقل من الخصم اللي كان بياخده أصلاً.
    // الكود بيتقيّم على الإجمالي قبل أي خصم، لأن الخصم الشهري مش مطبّق معاه.
    let coupon = null;
    let couponDiscount = 0;
    if (couponCode) {
      const code = String(couponCode).trim().toUpperCase();
      const found = await prisma.coupon.findUnique({ where: { code } });
      const verdict = evaluateCoupon(found, subtotal);
      if (!verdict.valid) {
        return res.status(400).json({ success: false, message: verdict.message });
      }
      coupon = found;
      couponDiscount = verdict.discount;
    }

    // الأكبر بس هو اللي بيتطبق، والتاني بيتصفّر تمامًا (مش بيتسجل ولا بيتحسب).
    const couponWins = couponDiscount > monthlyAmount;
    const appliedDiscountType = couponWins
      ? 'coupon'
      : monthlyAmount > 0
        ? 'monthly'
        : 'none';
    const discountPercent = couponWins ? 0 : monthlyPercent;
    const discountAmount = couponWins ? 0 : monthlyAmount;
    if (!couponWins) {
      coupon = null;
      couponDiscount = 0;
    }

    const total = Math.max(0, subtotal - discountAmount - couponDiscount);

    const createOps = lines.map((line) =>
      prisma.order.create({
        data: {
          customerName,
          phone,
          addressText,
          lat,
          lng,
          productId: line.product.id,
          productName: line.product.name,
          quantity: line.quantity,
        },
      }),
    );
    const updateOps = lines.map((line) => {
      const newQuantity = line.product.quantity - line.quantity;
      return prisma.product.update({
        where: { id: line.product.id },
        data: {
          quantity: newQuantity,
          isAvailable: newQuantity > 0 ? line.product.isAvailable : false,
        },
      });
    });

    const results = await prisma.$transaction([...createOps, ...updateOps]);
    const created = results.slice(0, lines.length);

    // تسجيل الكوبون على الأوردرات (جدول OrderCoupon — من غير أي عمود جديد على Order)
    if (coupon && couponDiscount > 0) {
      try {
        const payable = Math.max(1, subtotal - discountAmount);
        await prisma.$transaction([
          ...created.map((order) => {
            const line = lines.find((l) => l.product.id === order.productId);
            const share = line ? lineTotal(line) / payable : 0;
            return prisma.orderCoupon.create({
              data: {
                orderId: order.id,
                couponId: coupon.id,
                code: coupon.code,
                discount: Math.round(couponDiscount * share * 100) / 100,
              },
            });
          }),
          prisma.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } }),
        ]);
      } catch (couponErr) {
        console.error('coupon record failed:', couponErr.message);
      }
    }

    // Store the key with the totals the server actually charged, so a retry
    // can never re-price the order.
    if (idempotencyKey) {
      try {
        await prisma.analytics.create({
          data: {
            event: 'order',
            actionType: 'cart_order_idempotency',
            resourceType: 'order',
            resourceId: created.map((o) => String(o.id)).join(','),
            sessionId: String(idempotencyKey),
            properties: {
              orderIds: created.map((o) => String(o.id)),
              subtotal,
              discountPercent,
              discountAmount,
              total,
            },
          },
        });
      } catch (storeErr) {
        console.error('idempotency store failed:', storeErr.message);
      }
    }

    const sessionId = getOrCreateSessionId(req, res);
    trackAction({
      req,
      actionType: 'create_cart_order',
      resourceId: created.map((o) => String(o.id)).join(','),
      resourceType: 'order',
      sessionId,
      properties: { items: lines.length, subtotal, discountPercent, discountAmount, total },
    });

    for (const order of created) {
      try {
        await pusher.trigger('pharma-channel', 'order-created', {
          message: `🛒 أوردر جديد: ${order.productName}`,
          data: order,
          timestamp: new Date(),
        });
      } catch (pusherErr) {
        console.error('Pusher trigger failed:', pusherErr.message);
      }
    }

    const itemsText = lines
      .map((line) => `• ${line.product.name} × ${line.quantity} = ${lineTotal(line)} ج.م`)
      .join('\n');
    const locationLine =
      lat && lng
        ? `\n🗺️ <b>الموقع (GPS):</b> <a href="https://www.google.com/maps/search/?api=1&query=${lat},${lng}">رابط جوجل ماب</a>`
        : '';

    const telegramMessage = `
🛒 <b>أوردر جديد !</b>

👤 <b>العميل:</b> ${customerName}
📞 <b>الموبايل:</b> ${phone}
📍 <b>العنوان:</b> ${addressText}${locationLine}

📦 <b>المنتجات:</b>
${itemsText}

💰 <b>الإجمالي قبل الخصم:</b> ${subtotal} ج.م
${discountAmount > 0 ? `🎁 <b>خصم العلاج الشهري (${discountPercent}%):</b> -${discountAmount} ج.م\n` : ''}${couponDiscount > 0 ? `🎟️ <b>كود خصم (${coupon.code}):</b> -${couponDiscount} ج.م\n` : ''}
💵 <b>الإجمالي المطلوب:</b> ${total} ج.م
    `;
    try {
      await sendTelegramMessage(telegramMessage);
    } catch (telegramErr) {
      console.error('Telegram send failed:', telegramErr.message);
    }

    res.status(201).json({
      success: true,
      data: {
        orders: created,
        subtotal,
        medicinesSubtotal,
        discountPercent,
        discountAmount,
        couponCode: coupon ? coupon.code : null,
        couponDiscount,
        total,
        appliedDiscount: {
          type: appliedDiscountType,
          amount: discountAmount + couponDiscount,
        },
      },
    });
  } catch (error) {
    console.error('createCartOrders failed:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};
