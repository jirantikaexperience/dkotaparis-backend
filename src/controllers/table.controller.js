// src/controllers/table.controller.js
// Manajemen Meja & QR Code

import { prisma } from '../config/prisma.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { io } from '../index.js';
import { emitToCashier, SOCKET_EVENTS } from '../utils/socket.js';

// ─────────────────────────────────────
// TABLES
// ─────────────────────────────────────

/**
 * GET /api/tables
 * Query: ?status=EMPTY|OCCUPIED|BILLING&floor=Lantai 1
 */
export async function getTables(req, res, next) {
  try {
    const { status, floor } = req.query;
    const where = {};
    if (status) where.status = status;
    if (floor) where.floor = floor;

    const tables = await prisma.table.findMany({
      where,
      orderBy: { number: 'asc' },
      include: {
        // Sertakan order aktif jika ada
        orders: {
          where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, status: true, orderType: true, createdAt: true,
            _count: { select: { orderItems: true } },
          },
        },
      },
    });

    const data = tables.map(t => ({
      id: t.id,
      number: t.number,
      capacity: t.capacity,
      status: t.status,
      floor: t.floor,
      activeOrder: t.orders[0] ?? null,
    }));

    return successResponse(res, { tables: data });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/tables/:id
 */
export async function getTableById(req, res, next) {
  try {
    const table = await prisma.table.findUnique({
      where: { id: req.params.id },
      include: {
        orders: {
          where: { status: { in: ['OPEN', 'IN_PROGRESS'] } },
          take: 1,
          orderBy: { createdAt: 'desc' },
          include: {
            orderItems: {
              include: { menuItem: { select: { id: true, name: true, price: true } } },
            },
          },
        },
        qrCodes: {
          where: { isActive: true },
          take: 1,
          select: { id: true, code: true, createdAt: true },
        },
      },
    });

    if (!table) return errorResponse(res, 'Meja tidak ditemukan.', 404);
    return successResponse(res, { table });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tables
 * Body: { number, capacity, floor? }
 */
export async function createTable(req, res, next) {
  try {
    const { number, capacity, floor } = req.body;

    const table = await prisma.table.create({
      data: { number: parseInt(number), capacity: parseInt(capacity), floor },
    });

    // Auto-generate QR code untuk meja baru
    await prisma.qrCode.create({ data: { tableId: table.id } });

    return successResponse(res, { table }, 'Meja berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/tables/:id
 * Body: { number?, capacity?, floor? }
 */
export async function updateTable(req, res, next) {
  try {
    const { number, capacity, floor } = req.body;
    const data = {};
    if (number !== undefined) data.number = parseInt(number);
    if (capacity !== undefined) data.capacity = parseInt(capacity);
    if (floor !== undefined) data.floor = floor;

    const table = await prisma.table.update({
      where: { id: req.params.id },
      data,
    });

    return successResponse(res, { table }, 'Meja berhasil diperbarui');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/tables/:id
 * Tidak bisa hapus meja yang sedang terisi
 */
export async function deleteTable(req, res, next) {
  try {
    const table = await prisma.table.findUnique({
      where: { id: req.params.id },
      select: { status: true, number: true },
    });

    if (!table) return errorResponse(res, 'Meja tidak ditemukan.', 404);
    if (table.status !== 'EMPTY') {
      return errorResponse(res, `Meja ${table.number} sedang terisi. Tidak bisa dihapus.`, 400);
    }

    await prisma.table.delete({ where: { id: req.params.id } });
    return successResponse(res, null, `Meja ${table.number} berhasil dihapus`);
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/tables/:id/status
 * Ubah status meja secara manual (override)
 * Body: { status: 'EMPTY' | 'OCCUPIED' | 'BILLING' }
 */
export async function updateTableStatus(req, res, next) {
  try {
    const { status } = req.body;

    const table = await prisma.table.update({
      where: { id: req.params.id },
      data: { status },
    });

    // Broadcast ke semua kasir
    emitToCashier(io, SOCKET_EVENTS.TABLE_STATUS_CHANGED, {
      tableId: table.id,
      tableNumber: table.number,
      status: table.status,
    });

    return successResponse(res, { table }, 'Status meja diperbarui');
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// QR CODE
// ─────────────────────────────────────

/**
 * POST /api/tables/:id/qr/regenerate
 * Buat ulang QR code meja (nonaktifkan yang lama)
 */
export async function regenerateQrCode(req, res, next) {
  try {
    const tableId = req.params.id;

    const table = await prisma.table.findUnique({ where: { id: tableId } });
    if (!table) return errorResponse(res, 'Meja tidak ditemukan.', 404);

    // Nonaktifkan QR lama
    await prisma.qrCode.updateMany({
      where: { tableId, isActive: true },
      data: { isActive: false },
    });

    // Buat QR baru
    const qrCode = await prisma.qrCode.create({
      data: { tableId },
      select: { id: true, code: true, createdAt: true },
    });

    // URL yang akan di-encode ke QR code
    const qrUrl = `${process.env.CUSTOMER_APP_URL ?? 'https://order.dkotaparis.id'}/t/${qrCode.code}`;

    return successResponse(res, { qrCode, qrUrl }, 'QR code berhasil dibuat ulang');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/tables/qr/:code
 * Validasi QR code dari customer — return info meja
 * Endpoint publik (diakses saat customer scan QR)
 */
export async function validateQrCode(req, res, next) {
  try {
    const { code } = req.params;

    const qr = await prisma.qrCode.findUnique({
      where: { code },
      include: {
        table: {
          select: { id: true, number: true, capacity: true, floor: true, status: true },
        },
      },
    });

    if (!qr || !qr.isActive) {
      return errorResponse(res, 'QR code tidak valid atau sudah kadaluarsa.', 404);
    }

    return successResponse(res, {
      table: qr.table,
      qrId: qr.id,
    }, 'QR code valid');
  } catch (err) {
    next(err);
  }
}
