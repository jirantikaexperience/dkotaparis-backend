// src/controllers/category.controller.js
// Manajemen Kategori Menu

import { prisma } from '../config/prisma.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * GET /api/menu/categories
 * Publik — dipakai QR customer app juga
 */
export async function getCategories(req, res, next) {
  try {
    const categories = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: { select: { menuItems: { where: { isAvailable: true } } } },
      },
    });

    const data = categories.map(c => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sortOrder,
      availableItemCount: c._count.menuItems,
    }));

    return successResponse(res, { categories: data });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/menu/categories
 * Body: { name, sortOrder? }
 */
export async function createCategory(req, res, next) {
  try {
    const { name, sortOrder = 0 } = req.body;

    const category = await prisma.category.create({
      data: { name, sortOrder },
    });

    return successResponse(res, { category }, 'Kategori berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/menu/categories/:id
 * Body: { name?, sortOrder?, isActive? }
 */
export async function updateCategory(req, res, next) {
  try {
    const { name, sortOrder, isActive } = req.body;
    const data = {};
    if (name !== undefined) data.name = name;
    if (sortOrder !== undefined) data.sortOrder = sortOrder;
    if (isActive !== undefined) data.isActive = isActive;

    const category = await prisma.category.update({
      where: { id: req.params.id },
      data,
    });

    return successResponse(res, { category }, 'Kategori berhasil diperbarui');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/menu/categories/:id
 * Hanya bisa hapus jika tidak ada menu aktif di dalamnya
 */
export async function deleteCategory(req, res, next) {
  try {
    const count = await prisma.menuItem.count({
      where: { categoryId: req.params.id },
    });

    if (count > 0) {
      return errorResponse(
        res,
        `Tidak bisa menghapus kategori yang masih memiliki ${count} menu. Pindahkan atau hapus menu terlebih dahulu.`,
        400
      );
    }

    await prisma.category.delete({ where: { id: req.params.id } });
    return successResponse(res, null, 'Kategori berhasil dihapus');
  } catch (err) {
    next(err);
  }
}
