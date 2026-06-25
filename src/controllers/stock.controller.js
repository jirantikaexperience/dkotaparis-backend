// src/controllers/stock.controller.js
// Manajemen Stok Bahan Baku — CRUD + log masuk/keluar/koreksi + alert menipis

import { prisma } from '../config/prisma.js';
import {
  successResponse, errorResponse,
  getPagination, buildPaginationMeta, paginatedResponse,
} from '../utils/response.js';

// ─────────────────────────────────────
// GET ALL STOCK ITEMS
// ─────────────────────────────────────

/**
 * GET /api/stock
 * Query: ?category=Protein&status=low|critical|ok&page=1&limit=20&search=ayam
 */
export async function getStockItems(req, res, next) {
  try {
    const { category, status, search, page, limit } = req.query;
    const { take, skip } = getPagination(page, limit);

    const where = {};
    if (category) where.category = category;
    if (search) where.name = { contains: search, mode: 'insensitive' };

    let items = await prisma.stockItem.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take, skip,
    });

    // Tambah field status berdasarkan qty vs minQty
    items = items.map(enrichStockItem);

    // Filter by status setelah enrich
    if (status) {
      items = items.filter(i => i.stockStatus === status);
    }

    const total = await prisma.stockItem.count({ where });

    // Hitung ringkasan
    const allItems = await prisma.stockItem.findMany({ where: {}, select: { quantity: true, minQuantity: true } });
    const summary = allItems.reduce(
      (acc, i) => {
        const s = getStockStatus(parseFloat(i.quantity), parseFloat(i.minQuantity));
        acc[s] = (acc[s] ?? 0) + 1;
        return acc;
      },
      { ok: 0, low: 0, critical: 0 }
    );

    return paginatedResponse(
      res,
      items,
      { ...buildPaginationMeta(total, take, parseInt(page) || 1), summary }
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/stock/alerts
 * Hanya item yang stoknya menipis atau kritis — untuk notifikasi
 */
export async function getStockAlerts(req, res, next) {
  try {
    const items = await prisma.stockItem.findMany({
      orderBy: { name: 'asc' },
    });

    const alerts = items
      .map(enrichStockItem)
      .filter(i => i.stockStatus !== 'ok');

    return successResponse(res, {
      alertCount: alerts.length,
      critical: alerts.filter(i => i.stockStatus === 'critical'),
      low: alerts.filter(i => i.stockStatus === 'low'),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/stock/:id
 */
export async function getStockItemById(req, res, next) {
  try {
    const item = await prisma.stockItem.findUnique({
      where: { id: req.params.id },
    });
    if (!item) return errorResponse(res, 'Stok tidak ditemukan.', 404);

    return successResponse(res, { stockItem: enrichStockItem(item) });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// CREATE
// ─────────────────────────────────────

/**
 * POST /api/stock
 * Body: { name, unit, quantity, minQuantity, category? }
 */
export async function createStockItem(req, res, next) {
  try {
    const { name, unit, quantity, minQuantity, category } = req.body;

    const stockItem = await prisma.stockItem.create({
      data: {
        name,
        unit,
        quantity: parseFloat(quantity),
        minQuantity: parseFloat(minQuantity),
        category: category ?? null,
      },
    });

    return successResponse(
      res,
      { stockItem: enrichStockItem(stockItem) },
      'Bahan baku berhasil ditambahkan',
      201
    );
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// UPDATE INFO (nama, unit, minimum)
// ─────────────────────────────────────

/**
 * PATCH /api/stock/:id
 * Body: { name?, unit?, minQuantity?, category? }
 * Catatan: quantity TIDAK diubah di sini — pakai endpoint log
 */
export async function updateStockItem(req, res, next) {
  try {
    const { name, unit, minQuantity, category } = req.body;
    const data = {};
    if (name !== undefined) data.name = name;
    if (unit !== undefined) data.unit = unit;
    if (minQuantity !== undefined) data.minQuantity = parseFloat(minQuantity);
    if (category !== undefined) data.category = category;

    const stockItem = await prisma.stockItem.update({
      where: { id: req.params.id },
      data,
    });

    return successResponse(res, { stockItem: enrichStockItem(stockItem) }, 'Stok berhasil diperbarui');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/stock/:id
 */
export async function deleteStockItem(req, res, next) {
  try {
    await prisma.stockItem.delete({ where: { id: req.params.id } });
    return successResponse(res, null, 'Bahan baku berhasil dihapus');
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// STOCK LOG — masuk / keluar / koreksi
// ─────────────────────────────────────

/**
 * POST /api/stock/:id/log
 * Body: { type: 'IN'|'OUT'|'ADJUSTMENT', quantity, notes? }
 *
 * IN          → tambah stok (restock dari supplier)
 * OUT         → kurangi stok (pemakaian dapur, dll)
 * ADJUSTMENT  → koreksi stok (audit fisik — set ke nilai tertentu)
 */
export async function addStockLog(req, res, next) {
  try {
    const { type, quantity, notes } = req.body;
    const stockItemId = req.params.id;
    const qty = parseFloat(quantity);

    const current = await prisma.stockItem.findUnique({
      where: { id: stockItemId },
      select: { id: true, name: true, quantity: true, unit: true, minQuantity: true },
    });
    if (!current) return errorResponse(res, 'Stok tidak ditemukan.', 404);

    const currentQty = parseFloat(current.quantity);
    let newQty;

    if (type === 'IN') {
      newQty = currentQty + qty;
    } else if (type === 'OUT') {
      if (qty > currentQty) {
        return errorResponse(
          res,
          `Stok tidak cukup. Tersedia: ${currentQty} ${current.unit}, diminta: ${qty} ${current.unit}`,
          400
        );
      }
      newQty = currentQty - qty;
    } else if (type === 'ADJUSTMENT') {
      // Untuk ADJUSTMENT, quantity adalah nilai akhir yang diinginkan
      newQty = qty;
    } else {
      return errorResponse(res, 'type harus IN, OUT, atau ADJUSTMENT.', 400);
    }

    // Transaksi: update stok + buat log
    const [updatedItem, log] = await prisma.$transaction([
      prisma.stockItem.update({
        where: { id: stockItemId },
        data: { quantity: newQty },
      }),
      prisma.stockLog.create({
        data: {
          stockItemId,
          userId: req.user.id,
          type,
          quantity: qty,
          notes: notes ?? null,
        },
        include: {
          user: { select: { name: true, role: true } },
        },
      }),
    ]);

    const enriched = enrichStockItem(updatedItem);

    return successResponse(res, {
      stockItem: enriched,
      log: formatLog(log),
      previousQty: currentQty,
      newQty,
    }, `Stok ${current.name} berhasil ${type === 'IN' ? 'ditambah' : type === 'OUT' ? 'dikurangi' : 'dikoreksi'}`);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/stock/:id/logs
 * Histori perubahan stok
 * Query: ?page=1&limit=20&type=IN|OUT|ADJUSTMENT
 */
export async function getStockLogs(req, res, next) {
  try {
    const { type, page, limit } = req.query;
    const { take, skip } = getPagination(page, limit);
    const stockItemId = req.params.id;

    const item = await prisma.stockItem.findUnique({
      where: { id: stockItemId },
      select: { id: true, name: true, unit: true },
    });
    if (!item) return errorResponse(res, 'Stok tidak ditemukan.', 404);

    const where = { stockItemId };
    if (type) where.type = type;

    const [logs, total] = await Promise.all([
      prisma.stockLog.findMany({
        where,
        include: { user: { select: { name: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take, skip,
      }),
      prisma.stockLog.count({ where }),
    ]);

    return paginatedResponse(
      res,
      logs.map(formatLog),
      buildPaginationMeta(total, take, parseInt(page) || 1),
      `Histori stok ${item.name}`
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/stock/logs/recent
 * Log terbaru dari semua bahan — untuk audit cepat
 * Query: ?limit=20
 */
export async function getRecentLogs(req, res, next) {
  try {
    const limit = Math.min(parseInt(req.query.limit ?? 20), 100);

    const logs = await prisma.stockLog.findMany({
      include: {
        stockItem: { select: { id: true, name: true, unit: true } },
        user: { select: { name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return successResponse(res, { logs: logs.map(formatLog) });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// HELPERS
// ─────────────────────────────────────

function getStockStatus(qty, minQty) {
  if (qty <= 0) return 'critical';
  if (qty < minQty) return 'critical';
  if (qty < minQty * 1.5) return 'low';   // < 1.5x minimum = menipis
  return 'ok';
}

function getStockPercentage(qty, minQty) {
  // Persentase relatif terhadap 3x minimum (dianggap "penuh")
  const full = minQty * 3;
  return Math.min(Math.round((qty / full) * 100), 100);
}

function enrichStockItem(item) {
  const qty = parseFloat(item.quantity);
  const min = parseFloat(item.minQuantity);
  const status = getStockStatus(qty, min);

  return {
    id: item.id,
    name: item.name,
    unit: item.unit,
    quantity: qty,
    minQuantity: min,
    category: item.category,
    stockStatus: status,        // 'ok' | 'low' | 'critical'
    percentage: getStockPercentage(qty, min),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function formatLog(log) {
  return {
    id: log.id,
    type: log.type,               // IN | OUT | ADJUSTMENT
    quantity: parseFloat(log.quantity),
    notes: log.notes,
    user: log.user,
    stockItem: log.stockItem ?? undefined,
    createdAt: log.createdAt,
  };
}
