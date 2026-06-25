// src/controllers/user.controller.js
// Manajemen User — CRUD (Owner/Manager only)

import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { successResponse, errorResponse, getPagination, buildPaginationMeta, paginatedResponse } from '../utils/response.js';

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS) || 12;

/**
 * GET /api/users
 * Query: ?page=1&limit=20&role=CASHIER&isActive=true
 */
export async function getUsers(req, res, next) {
  try {
    const { page, limit, role, isActive } = req.query;
    const { take, skip } = getPagination(page, limit);

    const where = {};
    if (role) where.role = role;
    if (isActive !== undefined) where.isActive = isActive === 'true';

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true, name: true, email: true,
          role: true, isActive: true,
          lastLoginAt: true, createdAt: true,
        },
        orderBy: [{ role: 'asc' }, { name: 'asc' }],
        take, skip,
      }),
      prisma.user.count({ where }),
    ]);

    return paginatedResponse(
      res, users,
      buildPaginationMeta(total, take, parseInt(page) || 1)
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/users/:id
 */
export async function getUserById(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true, name: true, email: true,
        role: true, isActive: true,
        lastLoginAt: true, createdAt: true,
      },
    });

    if (!user) return errorResponse(res, 'Pengguna tidak ditemukan.', 404);
    return successResponse(res, { user });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/users
 * Body: { name, email, password, role }
 */
export async function createUser(req, res, next) {
  try {
    const { name, email, password, role } = req.body;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return errorResponse(res, 'Email sudah terdaftar.', 409);

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await prisma.user.create({
      data: { name, email, passwordHash, role },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });

    return successResponse(res, { user }, 'Pengguna berhasil ditambahkan', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/users/:id
 * Body: { name?, email?, role?, isActive? }
 */
export async function updateUser(req, res, next) {
  try {
    const { name, email, role, isActive, password } = req.body;
    const userId = req.params.id;

    // Jangan izinkan ubah diri sendiri jadi non-aktif
    if (userId === req.user.id && isActive === false) {
      return errorResponse(res, 'Tidak bisa menonaktifkan akun sendiri.', 400);
    }

    const data = {};
    if (name !== undefined) data.name = name;
    if (email !== undefined) data.email = email;
    if (role !== undefined) data.role = role;
    if (isActive !== undefined) data.isActive = isActive;
    if (password) data.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.user.update({
      where: { id: userId },
      data,
      select: { id: true, name: true, email: true, role: true, isActive: true, updatedAt: true },
    });

    return successResponse(res, { user }, 'Pengguna berhasil diperbarui');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/users/:id
 * Soft delete — set isActive = false
 */
export async function deleteUser(req, res, next) {
  try {
    const userId = req.params.id;

    if (userId === req.user.id) {
      return errorResponse(res, 'Tidak bisa menghapus akun sendiri.', 400);
    }

    await prisma.user.update({
      where: { id: userId },
      data: { isActive: false },
    });

    return successResponse(res, null, 'Pengguna berhasil dinonaktifkan');
  } catch (err) {
    next(err);
  }
}
