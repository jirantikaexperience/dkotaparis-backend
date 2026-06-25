// src/index.js
// dkotaparis Backend — Entry Point

import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import tableRoutes from './routes/table.routes.js';
import menuRoutes from './routes/menu.routes.js';
import orderRoutes from './routes/order.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import stockRoutes from './routes/stock.routes.js';
import reportRoutes from './routes/report.routes.js';

import { errorHandler } from './middleware/error.middleware.js';
import { setupSocketHandlers } from './utils/socket.js';

const app = express();
const httpServer = createServer(app);

// ── Socket.io (real-time kitchen display & order status) ──
export const io = new Server(httpServer, {
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
    methods: ['GET', 'POST'],
  },
});
setupSocketHandlers(io);

// ── Middleware ──
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  credentials: true,
}));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting — lebih longgar untuk dev
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 menit
  max: process.env.NODE_ENV === 'production' ? 100 : 500,
  message: { success: false, message: 'Terlalu banyak request, coba lagi nanti.' },
});
app.use('/api', limiter);

// ── Routes ──
app.use('/api/auth',     authRoutes);
app.use('/api/users',    userRoutes);
app.use('/api/tables',   tableRoutes);
app.use('/api/menu',     menuRoutes);
app.use('/api/orders',   orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/stock',    stockRoutes);
app.use('/api/reports',  reportRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    app: 'dkotaparis-backend',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} tidak ditemukan.` });
});

// Global error handler
app.use(errorHandler);

// ── Start ──
const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`\n🍽️  dkotaparis backend berjalan di http://localhost:${PORT}`);
  console.log(`🔌  Socket.io aktif`);
  console.log(`📦  Mode: ${process.env.NODE_ENV || 'development'}\n`);
});

export default app;
