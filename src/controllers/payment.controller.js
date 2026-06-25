// src/controllers/payment.controller.js
// Proses Pembayaran — hitung total, pajak, kembalian

import { prisma } from '../config/prisma.js';
import { io } from '../index.js';
import { emitToCashier, emitToTable, SOCKET_EVENTS } from '../utils/socket.js';
import { successResponse, errorResponse } from '../utils/response.js';

const TAX = parseFloat(process.env.TAX_PERCENT ?? 11) / 100;
const SERVICE = parseFloat(process.env.SERVICE_CHARGE_PERCENT ?? 5) / 100;

// ─────────────────────────────────────
// PREVIEW TAGIHAN (sebelum bayar)
// ─────────────────────────────────────

/**
 * GET /api/payments/preview/:orderId
 * Hitung total tagihan sebelum proses pembayaran
 */
export async function previewPayment(req, res, next) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.orderId },
      include: {
        table: { select: { number: true } },
        orderItems: {
          where: { status: { not: 'CANCELLED' } },
          include: { menuItem: { select: { name: true } } },
        },
        payment: true,
      },
    });

    if (!order) return errorResponse(res, 'Pesanan tidak ditemukan.', 404);
    if (order.payment?.status === 'SUCCESS') {
      return errorResponse(res, 'Pesanan ini sudah dibayar.', 400);
    }

    const breakdown = calculateBill(order.orderItems);

    return successResponse(res, {
      orderId: order.id,
      tableNumber: order.table.number,
      items: order.orderItems.map(i => ({
        name: i.menuItem.name,
        quantity: i.quantity,
        unitPrice: parseFloat(i.unitPrice),
        subtotal: parseFloat(i.unitPrice) * i.quantity,
      })),
      ...breakdown,
    });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// PROSES PEMBAYARAN
// ─────────────────────────────────────

/**
 * POST /api/payments
 * Body: { orderId, method, amountPaid, paymentType? }
 * method: CASH | QRIS | CARD | EWALLET
 */
export async function processPayment(req, res, next) {
  try {
    const { orderId, method, amountPaid, paymentType = 'MANUAL' } = req.body;

    // Validasi order
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        table: { select: { id: true, number: true } },
        orderItems: { where: { status: { not: 'CANCELLED' } } },
        payment: true,
      },
    });

    if (!order) return errorResponse(res, 'Pesanan tidak ditemukan.', 404);
    if (order.payment?.status === 'SUCCESS') {
      return errorResponse(res, 'Pesanan ini sudah dibayar.', 400);
    }
    if (order.orderItems.length === 0) {
      return errorResponse(res, 'Tidak ada item yang bisa ditagih.', 400);
    }

    const bill = calculateBill(order.orderItems);
    const paid = parseFloat(amountPaid);

    if (method === 'CASH' && paid < bill.total) {
      return errorResponse(
        res,
        `Uang tidak cukup. Total: Rp ${bill.total.toLocaleString('id-ID')}, diterima: Rp ${paid.toLocaleString('id-ID')}`,
        400
      );
    }

    const change = method === 'CASH' ? paid - bill.total : 0;

    // Transaksi: buat payment + update status order + status meja
    const payment = await prisma.$transaction(async (tx) => {
      // Hapus payment pending lama jika ada
      if (order.payment) {
        await tx.payment.delete({ where: { id: order.payment.id } });
      }

      const newPayment = await tx.payment.create({
        data: {
          orderId,
          userId: req.user?.id ?? null,
          paymentType,
          method,
          subtotal: bill.subtotal,
          tax: bill.tax,
          serviceCharge: bill.serviceCharge,
          total: bill.total,
          amountPaid: paid,
          change,
          status: 'SUCCESS',
          paidAt: new Date(),
        },
      });

      // Order selesai
      await tx.order.update({
        where: { id: orderId },
        data: { status: 'DONE' },
      });

      // Meja kembali kosong (jika tidak ada order aktif lain)
      const otherActive = await tx.order.count({
        where: {
          tableId: order.tableId,
          id: { not: orderId },
          status: { in: ['OPEN', 'IN_PROGRESS'] },
        },
      });
      if (otherActive === 0) {
        await tx.table.update({
          where: { id: order.tableId },
          data: { status: 'EMPTY' },
        });
      }

      return newPayment;
    });

    // Broadcast
    emitToCashier(io, SOCKET_EVENTS.PAYMENT_SUCCESS, {
      orderId,
      tableNumber: order.table.number,
      total: bill.total,
      method,
    });
    emitToCashier(io, SOCKET_EVENTS.TABLE_STATUS_CHANGED, {
      tableId: order.tableId,
      tableNumber: order.table.number,
      status: 'EMPTY',
    });
    emitToTable(io, order.tableId, SOCKET_EVENTS.PAYMENT_SUCCESS, {
      orderId,
      total: bill.total,
      change,
    });

    return successResponse(res, {
      payment: {
        id: payment.id,
        method: payment.method,
        ...bill,
        amountPaid: paid,
        change,
        paidAt: payment.paidAt,
      },
    }, 'Pembayaran berhasil');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/payments/:id
 * Detail pembayaran — untuk cetak struk
 */
export async function getPaymentById(req, res, next) {
  try {
    const payment = await prisma.payment.findUnique({
      where: { id: req.params.id },
      include: {
        order: {
          include: {
            table: { select: { number: true, floor: true } },
            orderItems: {
              include: { menuItem: { select: { name: true } } },
            },
            user: { select: { name: true } },
          },
        },
        user: { select: { name: true } },
      },
    });

    if (!payment) return errorResponse(res, 'Data pembayaran tidak ditemukan.', 404);

    // Format untuk struk
    const receipt = {
      receiptNo: `DK-${payment.id.slice(-6).toUpperCase()}`,
      restaurantName: 'dkotaparis',
      tableNumber: payment.order.table.number,
      floor: payment.order.table.floor,
      cashierName: payment.user?.name ?? 'Self-Pay',
      waiterName: payment.order.user?.name ?? '-',
      paidAt: payment.paidAt,
      items: payment.order.orderItems.map(i => ({
        name: i.menuItem.name,
        quantity: i.quantity,
        unitPrice: parseFloat(i.unitPrice),
        subtotal: parseFloat(i.unitPrice) * i.quantity,
      })),
      subtotal: parseFloat(payment.subtotal),
      tax: parseFloat(payment.tax),
      serviceCharge: parseFloat(payment.serviceCharge),
      total: parseFloat(payment.total),
      amountPaid: parseFloat(payment.amountPaid),
      change: parseFloat(payment.change),
      method: payment.method,
      paymentType: payment.paymentType,
    };

    return successResponse(res, { receipt });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// HELPER
// ─────────────────────────────────────

function calculateBill(orderItems) {
  const subtotal = orderItems.reduce(
    (sum, item) => sum + parseFloat(item.unitPrice) * item.quantity,
    0
  );
  const tax = Math.round(subtotal * TAX);
  const serviceCharge = Math.round(subtotal * SERVICE);
  const total = subtotal + tax + serviceCharge;

  return { subtotal, tax, serviceCharge, total };
}
