// src/utils/jwt.js
// Helper untuk generate & verify JWT token

import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET;
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

/**
 * Generate access token (pendek masa berlakunya)
 */
export function generateAccessToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: EXPIRES_IN });
}

/**
 * Generate refresh token (lebih lama)
 */
export function generateRefreshToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: REFRESH_EXPIRES_IN });
}

/**
 * Verify token — return payload atau throw error
 */
export function verifyToken(token) {
  return jwt.verify(token, SECRET);
}

/**
 * Generate token pair (access + refresh)
 */
export function generateTokenPair(user) {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  };
  return {
    accessToken: generateAccessToken(payload),
    refreshToken: generateRefreshToken({ id: user.id }),
    expiresIn: EXPIRES_IN,
  };
}
