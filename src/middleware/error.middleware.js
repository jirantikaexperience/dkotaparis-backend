// src/middleware/error.middleware.js
// Global error handler — tangkap semua error yang tidak ter-handle

export function errorHandler(err, req, res, next) {
  console.error(`[Error] ${req.method} ${req.originalUrl}:`, err);

  // Prisma errors
  if (err.code === 'P2002') {
    return res.status(409).json({
      success: false,
      message: 'Data sudah ada (duplikasi). Periksa kembali input kamu.',
    });
  }
  if (err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Data tidak ditemukan.',
    });
  }
  if (err.code?.startsWith('P2')) {
    return res.status(400).json({
      success: false,
      message: 'Kesalahan data. Periksa input kamu.',
    });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, message: 'Token tidak valid.' });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, message: 'Sesi habis. Silakan login kembali.' });
  }

  // Default
  const statusCode = err.statusCode || 500;
  const message = process.env.NODE_ENV === 'production'
    ? 'Terjadi kesalahan pada server.'
    : err.message || 'Terjadi kesalahan pada server.';

  res.status(statusCode).json({ success: false, message });
}
