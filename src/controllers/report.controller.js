// src/controllers/report.controller.js
// Laporan & Dashboard — pendapatan, menu terlaris, ringkasan shift

import { prisma } from '../config/prisma.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * GET /api/reports/dashboard
 * Ringkasan hari ini — untuk header dashboard kasir
 */
export async function getDashboard(req, res, next) {
  try {
    const today = startOfDay(new Date());
    const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);

    const [
      totalRevenue,
      totalOrders,
      totalTransactions,
      activeTables,
      tableStats,
    ] = await Promise.all([
      // Total pendapatan hari ini
      prisma.payment.aggregate({
        where: { status: 'SUCCESS', paidAt: { gte: today, lt: tomorrow } },
        _sum: { total: true },
      }),
      // Total order hari ini
      prisma.order.count({
        where: { createdAt: { gte: today, lt: tomorrow }, status: { not: 'CANCELLED' } },
      }),
      // Total transaksi (pembayaran berhasil)
      prisma.payment.count({
        where: { status: 'SUCCESS', paidAt: { gte: today, lt: tomorrow } },
      }),
      // Meja aktif sekarang
      prisma.table.count({ where: { status: { in: ['OCCUPIED', 'BILLING'] } } }),
      // Status semua meja
      prisma.table.groupBy({
        by: ['status'],
        _count: { status: true },
      }),
    ]);

    const tableStatusMap = Object.fromEntries(
      tableStats.map(t => [t.status, t._count.status])
    );

    return successResponse(res, {
      date: today,
      revenue: parseFloat(totalRevenue._sum.total ?? 0),
      totalOrders,
      totalTransactions,
      activeTables,
      tables: {
        empty: tableStatusMap.EMPTY ?? 0,
        occupied: tableStatusMap.OCCUPIED ?? 0,
        billing: tableStatusMap.BILLING ?? 0,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/reports/revenue
 * Query: ?period=daily|weekly|monthly&date=2025-06-13
 * Laporan pendapatan per jam / per hari / per minggu
 */
export async function getRevenue(req, res, next) {
  try {
    const { period = 'daily', date } = req.query;
    const baseDate = date ? new Date(date) : new Date();

    let start, end, groupFormat;

    if (period === 'daily') {
      start = startOfDay(baseDate);
      end = new Date(start); end.setDate(end.getDate() + 1);
      groupFormat = 'hour';
    } else if (period === 'weekly') {
      start = startOfWeek(baseDate);
      end = new Date(start); end.setDate(end.getDate() + 7);
      groupFormat = 'day';
    } else if (period === 'monthly') {
      start = startOfMonth(baseDate);
      end = new Date(start); end.setMonth(end.getMonth() + 1);
      groupFormat = 'day';
    } else {
      return errorResponse(res, 'period harus daily, weekly, atau monthly.', 400);
    }

    const payments = await prisma.payment.findMany({
      where: { status: 'SUCCESS', paidAt: { gte: start, lt: end } },
      select: { total: true, paidAt: true },
      orderBy: { paidAt: 'asc' },
    });

    // Group by jam/hari
    const grouped = groupRevenue(payments, groupFormat, start, end);

    const totalRevenue = payments.reduce((s, p) => s + parseFloat(p.total), 0);

    // Bandingkan dengan periode sebelumnya
    const prevStart = new Date(start);
    const prevEnd = new Date(end);
    const diff = end - start;
    prevStart.setTime(prevStart.getTime() - diff);
    prevEnd.setTime(prevEnd.getTime() - diff);

    const prevRevenue = await prisma.payment.aggregate({
      where: { status: 'SUCCESS', paidAt: { gte: prevStart, lt: prevEnd } },
      _sum: { total: true },
    });
    const prev = parseFloat(prevRevenue._sum.total ?? 0);
    const changePercent = prev === 0 ? 100 : Math.round(((totalRevenue - prev) / prev) * 100);

    return successResponse(res, {
      period,
      start,
      end,
      totalRevenue,
      previousRevenue: prev,
      changePercent,
      chart: grouped,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/reports/top-menu
 * Query: ?limit=10&startDate=...&endDate=...
 * Menu terlaris berdasarkan rentang waktu
 */
export async function getTopMenu(req, res, next) {
  try {
    const { limit = 10, startDate, endDate } = req.query;
    const start = startDate ? new Date(startDate) : startOfDay(new Date());
    const end = endDate ? new Date(endDate) : new Date();

    const topItems = await prisma.orderItem.groupBy({
      by: ['menuItemId'],
      where: {
        status: { not: 'CANCELLED' },
        order: {
          status: 'DONE',
          createdAt: { gte: start, lte: end },
        },
      },
      _sum: { quantity: true },
      _count: { id: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: parseInt(limit),
    });

    // Fetch nama menu
    const menuIds = topItems.map(i => i.menuItemId);
    const menuItems = await prisma.menuItem.findMany({
      where: { id: { in: menuIds } },
      select: { id: true, name: true, price: true, category: { select: { name: true } } },
    });
    const menuMap = Object.fromEntries(menuItems.map(m => [m.id, m]));

    const data = topItems.map((item, idx) => {
      const menu = menuMap[item.menuItemId];
      const qty = item._sum.quantity ?? 0;
      return {
        rank: idx + 1,
        menuItem: menu,
        totalQty: qty,
        totalRevenue: parseFloat(menu?.price ?? 0) * qty,
        orderCount: item._count.id,
      };
    });

    return successResponse(res, { topMenu: data });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/reports/summary
 * Summary shift — dipakai saat tutup shift
 * Query: ?startDate=...&endDate=...
 */
export async function getShiftSummary(req, res, next) {
  try {
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
      return errorResponse(res, 'startDate dan endDate wajib diisi.', 400);
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    const [payments, orders] = await Promise.all([
      prisma.payment.findMany({
        where: { status: 'SUCCESS', paidAt: { gte: start, lte: end } },
        select: { total: true, method: true },
      }),
      prisma.order.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: { status: true, orderType: true },
      }),
    ]);

    // Kelompokkan per metode bayar
    const byMethod = payments.reduce((acc, p) => {
      acc[p.method] = (acc[p.method] ?? 0) + parseFloat(p.total);
      return acc;
    }, {});

    const totalRevenue = payments.reduce((s, p) => s + parseFloat(p.total), 0);
    const totalOrders = orders.length;
    const cancelledOrders = orders.filter(o => o.status === 'CANCELLED').length;
    const selfOrderCount = orders.filter(o => o.orderType === 'SELF_ORDER').length;

    return successResponse(res, {
      period: { start, end },
      totalRevenue,
      totalTransactions: payments.length,
      totalOrders,
      cancelledOrders,
      selfOrderCount,
      manualOrderCount: totalOrders - selfOrderCount,
      revenueByMethod: byMethod,
    });
  } catch (err) {
    next(err);
  }
}

// ─────────────────────────────────────
// HELPERS
// ─────────────────────────────────────

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfMonth(date) {
  const d = new Date(date);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function groupRevenue(payments, groupFormat, start, end) {
  const result = [];

  if (groupFormat === 'hour') {
    for (let h = 0; h < 24; h++) {
      const hourPayments = payments.filter(p => new Date(p.paidAt).getHours() === h);
      result.push({
        label: `${String(h).padStart(2, '0')}:00`,
        value: hourPayments.reduce((s, p) => s + parseFloat(p.total), 0),
      });
    }
  } else {
    const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
    for (let d = 0; d < days; d++) {
      const day = new Date(start);
      day.setDate(day.getDate() + d);
      const dayPayments = payments.filter(p => {
        const pd = new Date(p.paidAt);
        return pd.getDate() === day.getDate() &&
          pd.getMonth() === day.getMonth() &&
          pd.getFullYear() === day.getFullYear();
      });
      result.push({
        label: day.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
        value: dayPayments.reduce((s, p) => s + parseFloat(p.total), 0),
      });
    }
  }

  return result;
}
