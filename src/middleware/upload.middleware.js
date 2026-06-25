// src/middleware/upload.middleware.js
// Middleware upload gambar pakai multer (disimpan ke memory, lalu dikirim ke Supabase Storage)

import multer from 'multer';
import { errorResponse } from '../utils/response.js';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 2 * 1024 * 1024; // 2MB

const storage = multer.memoryStorage(); // simpan ke buffer dulu, bukan disk

const fileFilter = (req, file, cb) => {
  if (ALLOWED_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP.'), false);
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_SIZE },
});

// Error handler khusus multer
export function handleUploadError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return errorResponse(res, 'Ukuran gambar maksimal 2MB.', 400);
    }
    return errorResponse(res, `Upload error: ${err.message}`, 400);
  }
  if (err?.message?.includes('Format gambar')) {
    return errorResponse(res, err.message, 400);
  }
  next(err);
}
