// src/controllers/auth.controller.js
// Modul Auth — Login, Register (Owner only), Refresh Token

import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { generateTokenPair, verifyToken } from '../utils/jwt.js';
import { successResponse, errorResponse } from '../utils/response.js';

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS) || 12;

/**
 * POST /api/auth/login
 * Body: { email, password }
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // Cari user
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      return errorResponse(res, 'Email atau password salah.', 401);
    }

    // Verifikasi password
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return errorResponse(res, 'Email atau password salah.', 401);
    }

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = generateTokenPair(user);

    return successResponse(res, {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      ...tokens,
    }, 'Login berhasil');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/register
 * Hanya Owner yang bisa buat user baru (lewat endpoint ini)
 * Body: { name, email, password, role }
 */
export async function register(req, res, next) {
  try {
    const { name, email, password, role } = req.body;

    // Cek email sudah dipakai
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return errorResponse(res, 'Email sudah terdaftar.', 409);
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: { name, email, passwordHash, role },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });

    return successResponse(res, { user }, 'Pengguna berhasil dibuat', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/refresh
 * Body: { refreshToken }
 */
export async function refreshToken(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return errorResponse(res, 'Refresh token diperlukan.', 400);
    }

    const payload = verifyToken(refreshToken);

    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return errorResponse(res, 'Akun tidak ditemukan atau dinonaktifkan.', 401);
    }

    const tokens = generateTokenPair(user);
    return successResponse(res, tokens, 'Token diperbarui');
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return errorResponse(res, 'Refresh token habis. Silakan login ulang.', 401);
    }
    next(err);
  }
}

/**
 * POST /api/auth/change-password
 * Body: { currentPassword, newPassword }
 */
export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id;

    const user = await prisma.user.findUnique({ where: { id: userId } });

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return errorResponse(res, 'Password saat ini salah.', 400);
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    return successResponse(res, null, 'Password berhasil diubah');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 * Kembalikan data user yang sedang login
 */
export async function getMe(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true, name: true, email: true,
        role: true, lastLoginAt: true, createdAt: true,
      },
    });
    return successResponse(res, { user });
  } catch (err) {
    next(err);
  }
}
