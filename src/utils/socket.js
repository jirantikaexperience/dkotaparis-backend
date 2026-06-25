// src/utils/socket.js
// Real-time events — Kitchen Display & Order Status

/**
 * Event names — dipakai di backend & frontend
 * Export ini agar konsisten antara server dan client
 */
export const SOCKET_EVENTS = {
  // Order events
  ORDER_CREATED:       'order:created',        // order baru masuk → dapur
  ORDER_ITEM_UPDATED:  'order:item:updated',   // status item berubah
  ORDER_COMPLETED:     'order:completed',      // semua item selesai
  ORDER_CANCELLED:     'order:cancelled',

  // Table events
  TABLE_STATUS_CHANGED: 'table:status:changed', // meja berubah status

  // Payment events
  PAYMENT_SUCCESS:     'payment:success',       // pembayaran berhasil

  // Kitchen events
  KITCHEN_ITEM_READY:  'kitchen:item:ready',    // item siap disajikan

  // Customer events (QR)
  CUSTOMER_ORDER_UPDATE: 'customer:order:update', // update status ke customer
};

/**
 * Socket room names
 */
export const ROOMS = {
  KITCHEN: 'room:kitchen',
  CASHIER: 'room:cashier',
  table: (tableId) => `room:table:${tableId}`,
};

export function setupSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log(`[Socket] Client terhubung: ${socket.id}`);

    // ── Join room berdasarkan role ──
    socket.on('join:kitchen', () => {
      socket.join(ROOMS.KITCHEN);
      console.log(`[Socket] ${socket.id} bergabung ke kitchen`);
    });

    socket.on('join:cashier', () => {
      socket.join(ROOMS.CASHIER);
      console.log(`[Socket] ${socket.id} bergabung ke cashier`);
    });

    // Customer join room meja mereka (untuk update status pesanan)
    socket.on('join:table', (tableId) => {
      socket.join(ROOMS.table(tableId));
      console.log(`[Socket] ${socket.id} bergabung ke meja ${tableId}`);
    });

    socket.on('disconnect', () => {
      console.log(`[Socket] Client terputus: ${socket.id}`);
    });
  });
}

/**
 * Emit helper — dipanggil dari controller
 */
export function emitToKitchen(io, event, data) {
  io.to(ROOMS.KITCHEN).emit(event, data);
}

export function emitToCashier(io, event, data) {
  io.to(ROOMS.CASHIER).emit(event, data);
}

export function emitToTable(io, tableId, event, data) {
  io.to(ROOMS.table(tableId)).emit(event, data);
}

export function emitToAll(io, event, data) {
  io.emit(event, data);
}
