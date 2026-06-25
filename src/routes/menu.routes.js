// src/routes/menu.routes.js
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isOwnerOrMgr, isStaff } from '../middleware/auth.middleware.js';
import { upload, handleUploadError } from '../middleware/upload.middleware.js';

import {
  getMenuItems, getMenuItemById,
  createMenuItem, updateMenuItem,
  toggleAvailability, deleteMenuItem,
  bulkToggleAvailability,
} from '../controllers/menu.controller.js';

import {
  getCategories, createCategory,
  updateCategory, deleteCategory,
} from '../controllers/category.controller.js';

const router = Router();

// ── CATEGORIES ──
router.get('/categories', getCategories);

router.post('/categories',
  requireAuth, isOwnerOrMgr,
  body('name').notEmpty().trim().withMessage('Nama kategori wajib diisi'),
  body('sortOrder').optional().isInt({ min: 0 }),
  validate, createCategory
);

router.patch('/categories/:id',
  requireAuth, isOwnerOrMgr,
  [ param('id').isUUID(), body('name').optional().notEmpty().trim(),
    body('sortOrder').optional().isInt({ min: 0 }),
    body('isActive').optional().isBoolean() ],
  validate, updateCategory
);

router.delete('/categories/:id',
  requireAuth, isOwnerOrMgr,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, deleteCategory
);

// ── MENU ITEMS ──
router.get('/',
  [ query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('isAvailable').optional().isBoolean() ],
  validate, getMenuItems
);

router.get('/:id',
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, getMenuItemById
);

router.post('/',
  requireAuth, isOwnerOrMgr,
  upload.single('image'), handleUploadError,
  [ body('name').notEmpty().trim().withMessage('Nama menu wajib diisi'),
    body('price').notEmpty().isFloat({ min: 0 }).withMessage('Harga harus angka positif'),
    body('categoryId').isUUID().withMessage('categoryId tidak valid'),
    body('description').optional().trim(),
    body('stockAlert').optional().isInt({ min: 0 }) ],
  validate, createMenuItem
);

// HARUS sebelum /:id
router.patch('/bulk/availability',
  requireAuth, isOwnerOrMgr,
  [ body('ids').isArray({ min: 1 }),
    body('ids.*').isUUID(),
    body('isAvailable').isBoolean() ],
  validate, bulkToggleAvailability
);

router.patch('/:id',
  requireAuth, isOwnerOrMgr,
  upload.single('image'), handleUploadError,
  [ param('id').isUUID(),
    body('price').optional().isFloat({ min: 0 }),
    body('categoryId').optional().isUUID(),
    body('isAvailable').optional().isBoolean(),
    body('stockAlert').optional().isInt({ min: 0 }) ],
  validate, updateMenuItem
);

router.patch('/:id/toggle',
  requireAuth, isStaff,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, toggleAvailability
);

router.delete('/:id',
  requireAuth, isOwnerOrMgr,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, deleteMenuItem
);

export default router;
