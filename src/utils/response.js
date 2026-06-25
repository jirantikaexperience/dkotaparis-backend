// src/utils/response.js
// Standarisasi format response API dkotaparis

/**
 * Response sukses
 * { success: true, data: {...}, message: '...' }
 */
export function successResponse(res, data, message = 'Berhasil', statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

/**
 * Response error
 * { success: false, message: '...', errors: [...] }
 */
export function errorResponse(res, message = 'Terjadi kesalahan', statusCode = 500, errors = null) {
  const body = { success: false, message };
  if (errors) body.errors = errors;
  return res.status(statusCode).json(body);
}

/**
 * Response paginasi
 */
export function paginatedResponse(res, data, pagination, message = 'Berhasil') {
  return res.status(200).json({
    success: true,
    message,
    data,
    pagination,
  });
}

/**
 * Helper hitung pagination
 */
export function getPagination(page = 1, limit = 20) {
  const take = Math.min(parseInt(limit), 100); // max 100 per page
  const skip = (Math.max(parseInt(page), 1) - 1) * take;
  return { take, skip, page: parseInt(page) };
}

export function buildPaginationMeta(total, take, page) {
  return {
    total,
    page,
    limit: take,
    totalPages: Math.ceil(total / take),
    hasNext: page * take < total,
    hasPrev: page > 1,
  };
}
