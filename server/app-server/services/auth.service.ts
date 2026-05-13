import bcrypt from 'bcrypt';
import { SignJWT } from 'jose';

import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import { db } from './db.js';
import { getSettingsSnapshot } from './settings-cache.js';

const JWT_SECRET = new TextEncoder().encode(env.jwt.secret);
const SALT_ROUNDS = 12;

export async function login(username: string, password: string) {
  const user = await db.user.findUnique({ where: { username } });
  if (!user) throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) throw new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS');

  const snap = getSettingsSnapshot();
  const [accessToken, refreshToken] = await Promise.all([
    _signToken({ sub: user.id, username: user.username, role: user.role }, snap.jwtAccessExpires),
    _signToken({ sub: user.id, type: 'refresh' }, snap.jwtRefreshExpires),
  ]);

  return { accessToken, refreshToken, user: { id: user.id, username: user.username, role: user.role } };
}

export async function refreshAccessToken(refreshToken: string) {
  const { jwtVerify } = await import('jose');
  let payload: Record<string, unknown>;
  try {
    const result = await jwtVerify(refreshToken, JWT_SECRET);
    payload = result.payload as Record<string, unknown>;
  } catch {
    throw new AppError('Refresh token invalid or expired', 401, 'TOKEN_INVALID');
  }

  if (payload.type !== 'refresh') throw new AppError('Not a refresh token', 401, 'TOKEN_INVALID');

  const user = await db.user.findUnique({ where: { id: payload.sub as string } });
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

  const accessToken = await _signToken(
    { sub: user.id, username: user.username, role: user.role },
    getSettingsSnapshot().jwtAccessExpires,
  );
  return { accessToken };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

async function _signToken(claims: Record<string, unknown>, expirationTime: string) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expirationTime)
    .sign(JWT_SECRET);
}
