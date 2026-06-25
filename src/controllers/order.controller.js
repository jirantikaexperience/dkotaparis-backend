// src/controllers/order.controller.js
// Manajemen Pesanan — buka sesi, tambah item, update status, kitchen display

import { prisma } from '../config/prisma.js';
import { io } from '../index.js';
import {
  emitToKitchen, emitToCashier, emitToTable,
  SOCKET_EVENTS,
} from '../utils/socket.js';
import {
  successResponse, errorResponse,
  getPagination, buildPaginationMeta, paginatedResponse,
} from '../utils/response.js';

// ─────────────────────────────────────
// GET ORDERS
// ─────────────────────────────────────

/**
 * GET /api/orders
 * Query: ?status=OPEN&tableId=...&page=1&limit=20
 * Untuk dashboard kasir & kitchen display
 */
export async function getOrders(req, res, next) {
  try {
    const { status, tableId, orderType, page, limit } = req.query;
    const { take, skip } = getPagination(page, limit);

    const where = {};
    if (status) where.status = status;
    if (tableId) where.tableId = tableId;
    if (orderType) where.orderType = orderType;

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          table: { select: { id: true, number: true, floor: true } },
          user: { select: { id: true, name: true, role: true } },
          orderItems: {
            include: {
              menuItem: { select: { id: true, name: true, price: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
          payment: { select: { id: true, status: true, total: true, method: true } },
        },
        orderBy: { createdAt: 'desc' },
        take, skip,
      }),
      prisma.order.count({ where }),
    ]);

    return paginatedResponse(
      res,
      orders.map(formatOrder),
      buildPaginationMeta(total, take, parseInt(page) || 1)
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/orders/kitchen
 * Khusus kitchen display — order aktif, diurutkan dari paling lama
 */
export async function getKitchenOrders(req, res, next) {
  try {
    const orders = await prisma.order.findMany({
      where: {
        status: { in: ['OPEN', 'IN_PROGRESS'] },
        orderItems: {
          some: { status: { in: ['PENDING', 'COOKING'] } },
        },
      },
      include: {
        table: { select: { number: true, floor: true } },
        orderItems: {
          include: { menuItem: { select: { name: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' }, // Paling lama duluan
    });

    // Hitung durasi tiap order
    const now = new Date();
    const data = orders.map(o => ({
      ...formatOrder(o),
      elapsedMinutes: Math.floor((now - new Date(o.createdAt)) / 60000),
      isUrgent: Math.floor((now - new Date(o.createdAt)) / 60000) >= 15,
    }));

    return successResponse(res, { orders: data });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/orders/:id
 */
export async function getOrderById(req, res, next) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        table: { select: { id: true, number: true, floor: true } },
        user: { select: { id: true, name: true, role: true } },
        orderItems: {
          include: { menuItem: { select: { id: true, name: true, price: true, imageUrl: true } } },
          orderBy: { createdAt: 'asc' },
        },
        payment: true,
      },
    });

    if (!order) return errorResponse(res, 'Pesanan tidak ditemukan.', 404);
    return successResponse(res, { order: formatOrder(order) });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// CREATE ORDER
// ─────────────────────────────────────

/**
 * POST /api/orders
 * Body: { tableId, items: [{ menuItemId, quantity, notes? }], notes?, orderType? }
 * orderType: 'MANUAL' (staf) | 'SELF_ORDER' (QR)
 */
export async function createOrder(req, res, next) {
  try {
    const { tableId, items, notes, orderType = 'MANUAL' } = req.body;

    // Validasi meja ada dan tidak billing
    const table = await prisma.table.findUnique({ where: { id: tableId } });
    if (!table) return errorResponse(res, 'Meja tidak ditemukan.', 404);
    if (table.status === 'BILLING') {
      return errorResponse(res, 'Meja sedang dalam proses pembayaran.', 400);
    }

    // Validasi semua menu ada & tersedia
    const menuIds = items.map(i => i.menuItemId);
    const menuItems = await prisma.menuItem.findMany({
      where: { id: { in: menuIds }, isAvailable: true },
    });

    if (menuItems.length !== menuIds.length) {
      const foundIds = menuItems.map(m => m.id);
      const missing = menuIds.filter(id => !foundIds.includes(id));
      return errorResponse(res, `Menu tidak tersedia atau tidak ditemukan: ${missing.join(', ')}`, 400);
    }

    // Buat map harga untuk snapshot
    const priceMap = Object.fromEntries(menuItems.map(m => [m.id, m.price]));

    // Buat order + items dalam satu transaksi
    const order = await prisma.$transaction(async (tx) => {
      // Buat order
      const newOrder = await tx.order.create({
        data: {
          tableId,
          userId: req.user?.id ?? null,
          orderType,
          notes: notes ?? null,
          status: 'OPEN',
          orderItems: {
            create: items.map(item => ({
              menuItemId: item.menuItemId,
              quantity: item.quantity,
              unitPrice: priceMap[item.menuItemId],
              notes: item.notes ?? null,
              status: 'PENDING',
            })),
          },
        },
        include: {
          table: { select: { id: true, number: true, floor: true } },
          orderItems: {
            include: { menuItem: { select: { id: true, name: true } } },
          },
        },
      });

      // Update status meja jadi OCCUPIED
      await tx.table.update({
        where: { id: tableId },
        data: { status: 'OCCUPIED' },
      });

      return newOrder;
    });

    const formatted = formatOrder(order);

    // Broadcast ke dapur & kasir
    emitToKitchen(io, SOCKET_EVENTS.ORDER_CREATED, formatted);
    emitToCashier(io, SOCKET_EVENTS.TABLE_STATUS_CHANGED, {
      tableId, tableNumber: table.number, status: 'OCCUPIED',
    });

    return successResponse(res, { order: formatted }, 'Pesanan berhasil dibuat', 201);
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// ADD ITEMS ke order yang sudah ada
// ─────────────────────────────────────

/**
 * POST /api/orders/:id/items
 * Body: { items: [{ menuItemId, quantity, notes? }] }
 */
export async function addOrderItems(req, res, next) {
  try {
    const { items } = req.body;
    const orderId = req.params.id;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, tableId: true },
    });

    if (!order) return errorResponse(res, 'Pesanan tidak ditemukan.', 404);
    if (order.status === 'DONE' || order.status === 'CANCELLED') {
      return errorResponse(res, 'Tidak bisa menambah item ke pesanan yang sudah selesai/dibatalkan.', 400);
    }

    // Validasi menu
    const menuIds = items.map(i => i.menuItemId);
    const menuItems = await prisma.menuItem.findMany({
      where: { id: { in: menuIds }, isAvailable: true },
    });
    if (menuItems.length !== menuIds.length) {
      return errorResponse(res, 'Beberapa menu tidak tersedia.', 400);
    }
    const priceMap = Object.fromEntries(menuItems.map(m => [m.id, m.price]));

    // Tambah items
    await prisma.orderItem.createMany({
      data: items.map(item => ({
        orderId,
        menuItemId: item.menuItemId,
        quantity: item.quantity,
        unitPrice: priceMap[item.menuItemId],
        notes: item.notes ?? null,
        status: 'PENDING',
      })),
    });

    // Fetch updated order
    const updated = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        table: { select: { id: true, number: true, floor: true } },
        orderItems: {
          include: { menuItem: { select: { id: true, name: true } } },
        },
      },
    });

    const formatted = formatOrder(updated);
    emitToKitchen(io, SOCKET_EVENTS.ORDER_CREATED, {
      ...formatted,
      newItems: items.map(i => ({
        menuItemId: i.menuItemId,
        name: menuItems.find(m => m.id === i.menuItemId)?.name,
        quantity: i.quantity,
      })),
    });

    return successResponse(res, { order: formatted }, 'Item berhasil ditambahkan');
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// UPDATE STATUS ITEM (kitchen)
// ─────────────────────────────────────

/**
 * PATCH /api/orders/:id/items/:itemId/status
 * Body: { status: 'COOKING' | 'READY' | 'SERVED' | 'CANCELLED' }
 */
export async function updateOrderItemStatus(req, res, next) {
  try {
    const { id: orderId, itemId } = req.params;
    const { status } = req.body;

    const item = await prisma.orderItem.update({
      where: { id: itemId },
      data: { status },
      include: { menuItem: { select: { name: true } } },
    });

    // Cek apakah semua item di order ini sudah READY/SERVED
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { orderItems: { select: { status: true } }, table: true },
    });

    const allDone = order.orderItems.every(i =>
      ['READY', 'SERVED', 'CANCELLED'].includes(i.status)
    );

    if (allDone && order.status === 'IN_PROGRESS') {
      await prisma.order.update({ where: { id: orderId }, data: { status: 'DONE' } });
      emitToCashier(io, SOCKET_EVENTS.ORDER_COMPLETED, { orderId, tableNumber: order.table.number });
    }

    // Broadcast update ke customer (QR)
    emitToTable(io, order.tableId, SOCKET_EVENTS.CUSTOMER_ORDER_UPDATE, {
      orderId,
      itemId,
      itemName: item.menuItem.name,
      status,
    });

    // Broadcast ke kasir
    emitToCashier(io, SOCKET_EVENTS.ORDER_ITEM_UPDATED, { orderId, itemId, status });

    return successResponse(res, { item }, 'Status item diperbarui');
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/orders/:id/status
 * Update status order keseluruhan
 * Body: { status: 'IN_PROGRESS' | 'DONE' | 'CANCELLED' }
 */
export async function updateOrderStatus(req, res, next) {
  try {
    const { status } = req.body;

    const order = await prisma.order.update({
      where: { id: req.params.id },
      data: { status },
      include: { table: { select: { number: true, id: true } } },
    });

    // Jika dibatalkan atau selesai, set meja jadi EMPTY
    if (['DONE', 'CANCELLED'].includes(status)) {
      // Cek tidak ada order aktif lain di meja ini
      const otherActive = await prisma.order.count({
        where: {
          tableId: order.tableId,
          id: { not: order.id },
          status: { in: ['OPEN', 'IN_PROGRESS'] },
        },
      });

      if (otherActive === 0) {
        await prisma.table.update({
          where: { id: order.tableId },
          data: { status: 'EMPTY' },
        });
        emitToCashier(io, SOCKET_EVENTS.TABLE_STATUS_CHANGED, {
          tableId: order.tableId,
          tableNumber: order.table.number,
          status: 'EMPTY',
        });
      }
    }

    return successResponse(res, { order }, 'Status pesanan diperbarui');
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// HELPERS
// ─────────────────────────────────────

function formatOrder(order) {
  const subtotal = order.orderItems?.reduce(
    (sum, item) => sum + parseFloat(item.unitPrice) * item.quantity, 0
  ) ?? 0;

  return {
    id: order.id,
    table: order.table,
    user: order.user ?? null,
    orderType: order.orderType,
    status: order.status,
    notes: order.notes,
    subtotal,
    itemCount: order.orderItems?.length ?? 0,
    items: order.orderItems?.map(item => ({
      id: item.id,
      menuItem: item.menuItem,
      quantity: item.quantity,
      unitPrice: parseFloat(item.unitPrice),
      subtotal: parseFloat(item.unitPrice) * item.quantity,
      notes: item.notes,
      status: item.status,
    })),
    payment: order.payment ?? null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}
