const express = require('express');
const router = express.Router();
const requireAdminAuth = require('../middleware/requireAdminAuth');
const collectionController = require('../controllers/collectionController');

/**
 * @swagger
 * tags:
 *   name: Collections
 *   description: تجميعات المنتجات (قسم جامع من غير ما المنتج يخرج من قسمه)
 */

/**
 * @swagger
 * /api/collections:
 *   get:
 *     summary: كل التجميعات
 *     tags: [Collections]
 *     parameters:
 *       - in: query
 *         name: all
 *         schema: { type: boolean }
 *         description: true = كل التجميعات (أدمن)
 *   post:
 *     summary: إنشاء تجميع (أدمن)
 *     tags: [Collections]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/', collectionController.getCollections);
router.post('/', requireAdminAuth, collectionController.createCollection);

/**
 * @swagger
 * /api/collections/{slug}:
 *   get:
 *     summary: تجميع بمنتجاته
 *     tags: [Collections]
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: group
 *         schema: { type: string }
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *       - in: query
 *         name: sort
 *         schema: { type: string, enum: [price_asc, price_desc, name_asc] }
 */
router.get('/:slug', collectionController.getCollectionBySlug);

/**
 * @swagger
 * /api/collections/{id}:
 *   put:
 *     summary: تعديل تجميع (أدمن)
 *     tags: [Collections]
 *     security: [{ bearerAuth: [] }]
 *   delete:
 *     summary: حذف تجميع (أدمن)
 *     tags: [Collections]
 *     security: [{ bearerAuth: [] }]
 */
router.put('/:id', requireAdminAuth, collectionController.updateCollection);
router.delete('/:id', requireAdminAuth, collectionController.deleteCollection);

/**
 * @swagger
 * /api/collections/{id}/products:
 *   post:
 *     summary: إضافة/إزالة منتجات من التجميع (أدمن)
 *     tags: [Collections]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/:id/products', requireAdminAuth, collectionController.updateCollectionProducts);

module.exports = router;
