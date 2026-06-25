// src/routes/payment.routes.js
import { Router } from 'express';
import { body, param } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isCashier, isStaff } from '../middleware/auth.middleware.js';
import { previewPayment, processPayment, getPaymentById } from '../controllers/payment.controller.js';

const router = Router();
router.use(requireAuth);

// GET /api/payments/preview/:orderId
router.get('/preview/:orderId',
  isStaff,
  param('orderId').isUUID().withMessage('orderId tidak valid'),
  validate, previewPayment
);

// POST /api/payments
router.post('/',
  isCashier,
  [ body('orderId').isUUID().withMessage('orderId tidak valid'),
    body('method').isIn(['CASH','QRIS','CARD','EWALLET']).withMessage('Metode pembayaran tidak valid'),
    body('amountPaid').isFloat({ min: 0 }).withMessage('Jumlah bayar harus angka positif'),
    body('paymentType').optional().isIn(['MANUAL','SELF_PAY']) ],
  validate, processPayment
);

// GET /api/payments/:id — untuk cetak struk
router.get('/:id',
  isStaff,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate, getPaymentById
);

export default router;
