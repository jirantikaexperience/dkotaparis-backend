// src/controllers/menu.controller.js
// Manajemen Menu Item — CRUD + toggle ketersediaan + upload gambar (Supabase Storage)

import { createClient } from '@supabase/supabase-js';
import { prisma } from '../config/prisma.js';
import {
  successResponse, errorResponse,
  getPagination, buildPaginationMeta, paginatedResponse,
} from '../utils/response.js';

// Supabase client untuk storage gambar
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);
const BUCKET = 'menu-images';

// ─────────────────────────────────────
// GET ALL MENU ITEMS
// ─────────────────────────────────────

/**
 * GET /api/menu
 * Query: ?page=1&limit=20&categoryId=...&isAvailable=true&search=nasi
 * Publik — dipakai QR customer & kasir
 */
export async function getMenuItems(req, res, next) {
  try {
    const { page, limit, categoryId, isAvailable, search } = req.query;
    const { take, skip } = getPagination(page, limit);

    const where = {};
    if (categoryId) where.categoryId = categoryId;
    if (isAvailable !== undefined) where.isAvailable = isAvailable === 'true';
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.menuItem.findMany({
        where,
        include: {
          category: { select: { id: true, name: true } },
        },
        orderBy: [
          { category: { sortOrder: 'asc' } },
          { name: 'asc' },
        ],
        take,
        skip,
      }),
      prisma.menuItem.count({ where }),
    ]);

    return paginatedResponse(
      res,
      items.map(formatMenuItem),
      buildPaginationMeta(total, take, parseInt(page) || 1)
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/menu/:id
 */
export async function getMenuItemById(req, res, next) {
  try {
    const item = await prisma.menuItem.findUnique({
      where: { id: req.params.id },
      include: { category: { select: { id: true, name: true } } },
    });

    if (!item) return errorResponse(res, 'Menu tidak ditemukan.', 404);
    return successResponse(res, { menuItem: formatMenuItem(item) });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// CREATE MENU ITEM
// ─────────────────────────────────────

/**
 * POST /api/menu
 * Body: { name, description?, price, categoryId, stockAlert? }
 * File: image (multipart/form-data, opsional)
 */
export async function createMenuItem(req, res, next) {
  try {
    const { name, description, price, categoryId, stockAlert } = req.body;

    // Validasi kategori ada
    const category = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) return errorResponse(res, 'Kategori tidak ditemukan.', 404);

    // Upload gambar jika ada
    let imageUrl = null;
    if (req.file) {
      imageUrl = await uploadMenuImage(req.file);
    }

    const menuItem = await prisma.menuItem.create({
      data: {
        name,
        description: description || null,
        price: parseFloat(price),
        categoryId,
        imageUrl,
        stockAlert: stockAlert ? parseInt(stockAlert) : null,
      },
      include: { category: { select: { id: true, name: true } } },
    });

    return successResponse(res, { menuItem: formatMenuItem(menuItem) }, 'Menu berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// UPDATE MENU ITEM
// ─────────────────────────────────────

/**
 * PATCH /api/menu/:id
 * Body: { name?, description?, price?, categoryId?, isAvailable?, stockAlert? }
 */
export async function updateMenuItem(req, res, next) {
  try {
    const { name, description, price, categoryId, isAvailable, stockAlert } = req.body;
    const data = {};

    if (name !== undefined) data.name = name;
    if (description !== undefined) data.description = description;
    if (price !== undefined) data.price = parseFloat(price);
    if (categoryId !== undefined) {
      const cat = await prisma.category.findUnique({ where: { id: categoryId } });
      if (!cat) return errorResponse(res, 'Kategori tidak ditemukan.', 404);
      data.categoryId = categoryId;
    }
    if (isAvailable !== undefined) data.isAvailable = isAvailable;
    if (stockAlert !== undefined) data.stockAlert = stockAlert ? parseInt(stockAlert) : null;

    // Upload gambar baru jika ada
    if (req.file) {
      // Hapus gambar lama dulu
      const old = await prisma.menuItem.findUnique({
        where: { id: req.params.id },
        select: { imageUrl: true },
      });
      if (old?.imageUrl) await deleteMenuImage(old.imageUrl);
      data.imageUrl = await uploadMenuImage(req.file);
    }

    const menuItem = await prisma.menuItem.update({
      where: { id: req.params.id },
      data,
      include: { category: { select: { id: true, name: true } } },
    });

    return successResponse(res, { menuItem: formatMenuItem(menuItem) }, 'Menu berhasil diperbarui');
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// TOGGLE AVAILABILITY
// ─────────────────────────────────────

/**
 * PATCH /api/menu/:id/toggle
 * Cepat toggle tersedia/habis tanpa kirim body
 */
export async function toggleAvailability(req, res, next) {
  try {
    const current = await prisma.menuItem.findUnique({
      where: { id: req.params.id },
      select: { isAvailable: true, name: true },
    });
    if (!current) return errorResponse(res, 'Menu tidak ditemukan.', 404);

    const menuItem = await prisma.menuItem.update({
      where: { id: req.params.id },
      data: { isAvailable: !current.isAvailable },
      select: { id: true, name: true, isAvailable: true },
    });

    const status = menuItem.isAvailable ? 'tersedia' : 'habis/tidak tersedia';
    return successResponse(res, { menuItem }, `${menuItem.name} sekarang ${status}`);
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// DELETE
// ─────────────────────────────────────

/**
 * DELETE /api/menu/:id
 * Hanya bisa hapus jika tidak ada order aktif yang memuat menu ini
 */
export async function deleteMenuItem(req, res, next) {
  try {
    // Cek apakah menu sedang dipakai di order yang masih aktif
    const activeOrderItem = await prisma.orderItem.findFirst({
      where: {
        menuItemId: req.params.id,
        order: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
      },
    });

    if (activeOrderItem) {
      return errorResponse(
        res,
        'Menu ini sedang ada di pesanan aktif. Selesaikan pesanan terlebih dahulu.',
        400
      );
    }

    // Hapus gambar dari storage
    const item = await prisma.menuItem.findUnique({
      where: { id: req.params.id },
      select: { imageUrl: true },
    });
    if (item?.imageUrl) await deleteMenuImage(item.imageUrl);

    await prisma.menuItem.delete({ where: { id: req.params.id } });
    return successResponse(res, null, 'Menu berhasil dihapus');
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// BULK TOGGLE — aktifkan/nonaktifkan banyak menu sekaligus
// ─────────────────────────────────────

/**
 * PATCH /api/menu/bulk/availability
 * Body: { ids: [...], isAvailable: true/false }
 */
export async function bulkToggleAvailability(req, res, next) {
  try {
    const { ids, isAvailable } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return errorResponse(res, 'ids harus berupa array yang tidak kosong.', 400);
    }

    const result = await prisma.menuItem.updateMany({
      where: { id: { in: ids } },
      data: { isAvailable },
    });

    const status = isAvailable ? 'tersedia' : 'tidak tersedia';
    return successResponse(
      res,
      { updatedCount: result.count },
      `${result.count} menu berhasil diubah menjadi ${status}`
    );
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// HELPERS
// ─────────────────────────────────────

function formatMenuItem(item) {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    price: parseFloat(item.price),
    imageUrl: item.imageUrl,
    isAvailable: item.isAvailable,
    stockAlert: item.stockAlert,
    category: item.category,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

async function uploadMenuImage(file) {
  const ext = file.originalname.split('.').pop();
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .upload(filename, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) throw new Error(`Upload gambar gagal: ${error.message}`);

  const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(filename);
  return urlData.publicUrl;
}

async function deleteMenuImage(imageUrl) {
  try {
    // Ambil nama file dari URL
    const filename = imageUrl.split('/').pop();
    await supabase.storage.from(BUCKET).remove([filename]);
  } catch {
    // Gagal hapus gambar tidak fatal
    console.warn('[Storage] Gagal hapus gambar:', imageUrl);
  }
}
