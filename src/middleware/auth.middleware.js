// src/middleware/auth.middleware.js
// Middleware autentikasi & otorisasi

import { verifyToken } from '../utils/jwt.js';
import { errorResponse } from '../utils/response.js';
import { prisma } from '../config/prisma.js';

/**
 * Middleware — wajib login
 * Attach user ke req.user jika token valid
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return errorResponse(res, 'Token tidak ditemukan. Silakan login.', 401);
    }

    const token = authHeader.split(' ')[1];
    const payload = verifyToken(token);

    // Cek user masih aktif di DB
    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return errorResponse(res, 'Akun tidak ditemukan atau sudah dinonaktifkan.', 401);
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return errorResponse(res, 'Sesi habis. Silakan login kembali.', 401);
    }
    return errorResponse(res, 'Token tidak valid.', 401);
  }
}

/**
 * Middleware — cek role
 * Contoh: requireRole('OWNER', 'MANAGER')
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Tidak terautentikasi.', 401);
    }
    if (!roles.includes(req.user.role)) {
      return errorResponse(
        res,
        `Akses ditolak. Hanya ${roles.join(' / ')} yang diizinkan.`,
        403
      );
    }
    next();
  };
}

// Shorthand role groups
export const isOwner        = requireRole('OWNER');
export const isOwnerOrMgr   = requireRole('OWNER', 'MANAGER');
export const isStaff        = requireRole('OWNER', 'MANAGER', 'CASHIER', 'WAITER');
export const isKitchen      = requireRole('OWNER', 'MANAGER', 'KITCHEN');
export const isCashier      = requireRole('OWNER', 'MANAGER', 'CASHIER');
