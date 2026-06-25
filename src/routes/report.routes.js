// src/routes/report.routes.js
import { Router } from 'express';
import { query } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isOwnerOrMgr, isStaff } from '../middleware/auth.middleware.js';
import { getDashboard, getRevenue, getTopMenu, getShiftSummary } from '../controllers/report.controller.js';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', isStaff, getDashboard);

router.get('/revenue',
  isOwnerOrMgr,
  [ query('period').optional().isIn(['daily','weekly','monthly']) ],
  validate, getRevenue
);

router.get('/top-menu',
  isStaff,
  [ query('limit').optional().isInt({ min: 1, max: 50 }) ],
  validate, getTopMenu
);

router.get('/summary',
  isOwnerOrMgr,
  [ query('startDate').notEmpty().withMessage('startDate wajib diisi'),
    query('endDate').notEmpty().withMessage('endDate wajib diisi') ],
  validate, getShiftSummary
);

export default router;
