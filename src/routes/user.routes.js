// src/routes/user.routes.js
import { Router } from 'express';
import { body, param } from 'express-validator';
import { validate } from '../middleware/validate.middleware.js';
import { requireAuth, isOwnerOrMgr } from '../middleware/auth.middleware.js';
import {
  getUsers, getUserById, createUser, updateUser, deleteUser
} from '../controllers/user.controller.js';

const router = Router();

// Semua endpoint user butuh auth
router.use(requireAuth);

// GET /api/users
router.get('/', isOwnerOrMgr, getUsers);

// GET /api/users/:id
router.get('/:id',
  param('id').isUUID().withMessage('ID tidak valid'),
  validate,
  isOwnerOrMgr,
  getUserById
);

// POST /api/users
router.post('/',
  isOwnerOrMgr,
  [
    body('name').notEmpty().trim().withMessage('Nama wajib diisi'),
    body('email').isEmail().withMessage('Email tidak valid'),
    body('password').isLength({ min: 6 }).withMessage('Password minimal 6 karakter'),
    body('role').isIn(['OWNER','MANAGER','CASHIER','WAITER','KITCHEN'])
      .withMessage('Role tidak valid'),
  ],
  validate,
  createUser
);

// PATCH /api/users/:id
router.patch('/:id',
  isOwnerOrMgr,
  [
    param('id').isUUID().withMessage('ID tidak valid'),
    body('email').optional().isEmail().withMessage('Email tidak valid'),
    body('role').optional().isIn(['OWNER','MANAGER','CASHIER','WAITER','KITCHEN'])
      .withMessage('Role tidak valid'),
    body('isActive').optional().isBoolean().withMessage('isActive harus boolean'),
    body('password').optional().isLength({ min: 6 }).withMessage('Password minimal 6 karakter'),
  ],
  validate,
  updateUser
);

// DELETE /api/users/:id (soft delete)
router.delete('/:id',
  isOwnerOrMgr,
  param('id').isUUID().withMessage('ID tidak valid'),
  validate,
  deleteUser
);

export default router;
