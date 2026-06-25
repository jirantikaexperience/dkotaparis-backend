// src/routes/order.routes.js
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isStaff, isKitchen, isCashier } from '../middleware/auth.middleware.js';
import {
  getOrders, getOrderById, getKitchenOrders,
  createOrder, addOrderItems,
  updateOrderItemStatus, updateOrderStatus,
} from '../controllers/order.controller.js';

const router = Router();
router.use(requireAuth);

// GET /api/orders/kitchen — kitchen display
router.get('/kitchen', isKitchen, getKitchenOrders);

// GET /api/orders
router.get('/',
  isStaff,
  [ query('status').optional().isIn(['OPEN','IN_PROGRESS','DONE','CANCELLED']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }) ],
  validate, getOrders
);

// GET /api/orders/:id
router.get('/:id', isStaff, param('id').isUUID(), validate, getOrderById);

// POST /api/orders
router.post('/',
  isStaff,
  [ body('tableId').isUUID().withMessage('tableId tidak valid'),
    body('items').isArray({ min: 1 }).withMessage('items harus array minimal 1 item'),
    body('items.*.menuItemId').isUUID().withMessage('menuItemId tidak valid'),
    body('items.*.quantity').isInt({ min: 1 }).withMessage('quantity minimal 1'),
    body('items.*.notes').optional().trim(),
    body('notes').optional().trim(),
    body('orderType').optional().isIn(['MANUAL','SELF_ORDER']) ],
  validate, createOrder
);

// POST /api/orders/:id/items — tambah item ke order yang sudah ada
router.post('/:id/items',
  isStaff,
  [ param('id').isUUID(),
    body('items').isArray({ min: 1 }),
    body('items.*.menuItemId').isUUID(),
    body('items.*.quantity').isInt({ min: 1 }),
    body('items.*.notes').optional().trim() ],
  validate, addOrderItems
);

// PATCH /api/orders/:id/status
router.patch('/:id/status',
  isCashier,
  [ param('id').isUUID(),
    body('status').isIn(['IN_PROGRESS','DONE','CANCELLED']).withMessage('Status tidak valid') ],
  validate, updateOrderStatus
);

// PATCH /api/orders/:id/items/:itemId/status — kitchen update status tiap item
router.patch('/:id/items/:itemId/status',
  isKitchen,
  [ param('id').isUUID(), param('itemId').isUUID(),
    body('status').isIn(['COOKING','READY','SERVED','CANCELLED']).withMessage('Status tidak valid') ],
  validate, updateOrderItemStatus
);

export default router;
