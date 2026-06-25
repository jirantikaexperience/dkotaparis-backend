// src/routes/stock.routes.js
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isOwnerOrMgr, isStaff, isKitchen } from '../middleware/auth.middleware.js';
import {
  getStockItems, getStockAlerts, getStockItemById,
  createStockItem, updateStockItem, deleteStockItem,
  addStockLog, getStockLogs, getRecentLogs,
} from '../controllers/stock.controller.js';

const router = Router();
router.use(requireAuth);

// ── LOG ENDPOINTS (harus sebelum /:id agar tidak bentrok) ──

// GET /api/stock/logs/recent
router.get('/logs/recent',
  isStaff,
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate, getRecentLogs
);

// GET /api/stock/alerts — item menipis & kritis
router.get('/alerts', isStaff, getStockAlerts);

// ── STOCK ITEMS ──

// GET /api/stock
router.get('/',
  isStaff,
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['ok', 'low', 'critical']),
  ],
  validate, getStockItems
);

// GET /api/stock/:id
router.get('/:id',
  isStaff,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, getStockItemById
);

// POST /api/stock
router.post('/',
  isOwnerOrMgr,
  [
    body('name').notEmpty().trim().withMessage('Nama bahan wajib diisi'),
    body('unit').notEmpty().trim().withMessage('Satuan wajib diisi (kg, liter, pcs, dll)'),
    body('quantity').isFloat({ min: 0 }).withMessage('Quantity harus angka positif'),
    body('minQuantity').isFloat({ min: 0 }).withMessage('Stok minimum harus angka positif'),
    body('category').optional().trim(),
  ],
  validate, createStockItem
);

// PATCH /api/stock/:id — update info (bukan quantity)
router.patch('/:id',
  isOwnerOrMgr,
  [
    param('id').isUUID(),
    body('name').optional().notEmpty().trim(),
    body('unit').optional().notEmpty().trim(),
    body('minQuantity').optional().isFloat({ min: 0 }),
    body('category').optional().trim(),
  ],
  validate, updateStockItem
);

// DELETE /api/stock/:id
router.delete('/:id',
  isOwnerOrMgr,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, deleteStockItem
);

// ── STOCK LOGS ──

// GET /api/stock/:id/logs
router.get('/:id/logs',
  isStaff,
  [
    param('id').isUUID(),
    query('type').optional().isIn(['IN', 'OUT', 'ADJUSTMENT']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  validate, getStockLogs
);

// POST /api/stock/:id/log — tambah/kurangi/koreksi stok
// Kitchen bisa OUT (pemakaian), Manager/Owner bisa semua
router.post('/:id/log',
  isKitchen,
  [
    param('id').isUUID().withMessage('ID tidak valid'),
    body('type').isIn(['IN', 'OUT', 'ADJUSTMENT']).withMessage('type harus IN, OUT, atau ADJUSTMENT'),
    body('quantity').isFloat({ min: 0.01 }).withMessage('Quantity harus lebih dari 0'),
    body('notes').optional().trim(),
  ],
  validate, addStockLog
);

export default router;
