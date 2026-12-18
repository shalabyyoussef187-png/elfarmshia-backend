const prisma = require('../utils/prisma');
const paginate = require('../utils/paginate');
const { buildTree } = require('../utils/productCategory');

// ✅ شجرة الأقسام الفرعية بالأرقام (public) — بتتحسب من الكتالوج وبتتخزن 10 دقايق
let treeCache = { at: 0, data: null };
const TREE_TTL_MS = 10 * 60 * 1000;

exports.getCategoryTree = async (req, res) => {
  try {
    const now = Date.now();
    if (treeCache.data && now - treeCache.at < TREE_TTL_MS) {
      return res.status(200).json({ success: true, cached: true, ...treeCache.data });
    }
    // ✅ المنتجات المخفية مش بتتحسب في شجرة الأقسام العامة
    const products = await prisma.product.findMany({
      where: { hidden: false },
      select: { id: true, name: true, brand: true, category: true, imageUrl: true, imageThumbnailUrl: true },
    });
    const data = {
      total: products.length,
      parents: buildTree(products),
      updatedAt: new Date().toISOString(),
    };
    treeCache = { at: now, data };
    res.status(200).json({ success: true, ...data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ✅ Get All Categorie
exports.getAllCategories = async (req, res) => {
  try {
    const result = await paginate('category', req);
    res.status(200).json({
      success: true,
      ...result
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ✅ Get Category By ID
exports.getCategoryById = async (req, res) => {
  try {
    const category = await prisma.category.findUnique({ where: { id: req.params.id } });

    if (!category)
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });

    res.status(200).json({
      success: true,
      data: category
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ✅ Create Category
exports.createCategory = async (req, res) => {
  try {
    const category = await prisma.category.create({ data: req.body });

    res.status(201).json({
      success: true,
      data: category
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// ✅ Update Category
exports.updateCategory = async (req, res) => {
  try {
    const category = await prisma.category.update({
      where: { id: req.params.id },
      data: req.body
    });

    res.status(200).json({
      success: true,
      data: category
    });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }
    res.status(400).json({ success: false, message: error.message });
  }
};

// ✅ Delete Category
exports.deleteCategory = async (req, res) => {
  try {
    await prisma.category.delete({ where: { id: req.params.id } });

    res.status(200).json({
      success: true,
      message: 'Category deleted successfully'
    });
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};
