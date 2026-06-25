// src/routes/table.routes.js
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isOwnerOrMgr, isStaff } from '../middleware/auth.middleware.js';
import {
  getTables, getTableById, createTable, updateTable,
  deleteTable, updateTableStatus, regenerateQrCode, validateQrCode,
} from '../controllers/table.controller.js';

const router = Router();

// GET /api/tables/qr/:code — publik (customer scan)
router.get('/qr/:code', validateQrCode);

// Semua endpoint lain butuh auth
router.use(requireAuth);

// GET /api/tables
router.get('/',
  [ query('status').optional().isIn(['EMPTY','OCCUPIED','BILLING']) ],
  validate, getTables
);

// GET /api/tables/:id
router.get('/:id', param('id').isUUID(), validate, getTableById);

// POST /api/tables
router.post('/',
  isOwnerOrMgr,
  [ body('number').isInt({ min: 1 }).withMessage('Nomor meja harus angka positif'),
    body('capacity').isInt({ min: 1 }).withMessage('Kapasitas harus angka positif'),
    body('floor').optional().trim() ],
  validate, createTable
);

// PATCH /api/tables/:id
router.patch('/:id',
  isOwnerOrMgr,
  [ param('id').isUUID(),
    body('number').optional().isInt({ min: 1 }),
    body('capacity').optional().isInt({ min: 1 }),
    body('floor').optional().trim() ],
  validate, updateTable
);

// PATCH /api/tables/:id/status — staf bisa akses (pelayan minta bill, dll)
router.patch('/:id/status',
  isStaff,
  [ param('id').isUUID(),
    body('status').isIn(['EMPTY','OCCUPIED','BILLING']).withMessage('Status tidak valid') ],
  validate, updateTableStatus
);

// POST /api/tables/:id/qr/regenerate
router.post('/:id/qr/regenerate',
  isOwnerOrMgr,
  param('id').isUUID(),
  validate, regenerateQrCode
);

// DELETE /api/tables/:id
router.delete('/:id', isOwnerOrMgr, param('id').isUUID(), validate, deleteTable);

export default router;
