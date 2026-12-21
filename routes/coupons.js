const express = require('express');
const router = express.Router();
const requireAdminAuth = require('../middleware/requireAdminAuth');
const couponController = require('../controllers/couponController');

/**
 * @swagger
 * tags:
 *   name: Coupons
 *   description: أكواد الخصم (نظام الكوبونات)
 */

/**
 * @swagger
 * /api/coupons/validate:
 *   get:
 *     summary: التحقق من كود خصم على مبلغ سلة
 *     tags: [Coupons]
 *     parameters:
 *       - in: query
 *         name: code
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: total
 *         required: true
 *         schema: { type: number }
 *     responses:
 *       200: { description: نتيجة التحقق }
 */
router.get('/validate', couponController.validateCoupon);

/**
 * @swagger
 * /api/coupons/active:
 *   get:
 *     summary: الأكواد المفعّلة اللي تتعرّض في المتجر
 *     tags: [Coupons]
 */
router.get('/active', couponController.getActiveCoupons);

/**
 * @swagger
 * /api/coupons:
 *   get:
 *     summary: كل الكوبونات (أدمن)
 *     tags: [Coupons]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/', requireAdminAuth, couponController.getAllCoupons);

/**
 * @swagger
 * /api/coupons:
 *   post:
 *     summary: إنشاء كود خصم (أدمن)
 *     tags: [Coupons]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/', requireAdminAuth, couponController.createCoupon);

/**
 * @swagger
 * /api/coupons/{id}:
 *   put:
 *     summary: تعديل كود خصم (أدمن)
 *     tags: [Coupons]
 *     security: [{ bearerAuth: [] }]
 */
router.put('/:id', requireAdminAuth, couponController.updateCoupon);

/**
 * @swagger
 * /api/coupons/{id}:
 *   delete:
 *     summary: حذف/إيقاف كود خصم (أدمن)
 *     tags: [Coupons]
 *     security: [{ bearerAuth: [] }]
 */
router.delete('/:id', requireAdminAuth, couponController.deleteCoupon);

module.exports = router;
