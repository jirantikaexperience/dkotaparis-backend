// src/routes/auth.routes.js
import { Router } from 'express';
import { body } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isOwnerOrMgr } from '../middleware/auth.middleware.js';
import {
  login, register, refreshToken, changePassword, getMe
} from '../controllers/auth.controller.js';

const router = Router();

// POST /api/auth/login
router.post('/login',
  [
    body('email').isEmail().withMessage('Email tidak valid'),
    body('password').notEmpty().withMessage('Password wajib diisi'),
  ],
  validate,
  login
);

// POST /api/auth/register — hanya Owner/Manager
router.post('/register',
  requireAuth, isOwnerOrMgr,
  [
    body('name').notEmpty().trim().withMessage('Nama wajib diisi'),
    body('email').isEmail().withMessage('Email tidak valid'),
    body('password').isLength({ min: 6 }).withMessage('Password minimal 6 karakter'),
    body('role').isIn(['OWNER','MANAGER','CASHIER','WAITER','KITCHEN'])
      .withMessage('Role tidak valid'),
  ],
  validate,
  register
);

// POST /api/auth/refresh
router.post('/refresh',
  body('refreshToken').notEmpty().withMessage('Refresh token wajib diisi'),
  validate,
  refreshToken
);

// POST /api/auth/change-password
router.post('/change-password',
  requireAuth,
  [
    body('currentPassword').notEmpty().withMessage('Password saat ini wajib diisi'),
    body('newPassword').isLength({ min: 6 }).withMessage('Password baru minimal 6 karakter'),
  ],
  validate,
  changePassword
);

// GET /api/auth/me
router.get('/me', requireAuth, getMe);

export default router;
