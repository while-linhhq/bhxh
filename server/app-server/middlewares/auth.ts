import type { NextFunction, Request, Response } from 'express';
import { jwtVerify } from 'jose';

import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

const JWT_SECRET = new TextEncoder().encode(env.jwt.secret);

export interface AuthUser {
  id: string;
  username: string;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function extractAccessToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    return header.slice(7);
  }
  const q = req.query.access_token;
  if (typeof q === 'string' && q.trim()) {
    return q.trim();
  }
  return null;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractAccessToken(req);
  if (!token) {
    return next(new AppError('Unauthorized', 401, 'UNAUTHORIZED'));
  }
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    req.user = {
      id: payload.sub as string,
      username: payload.username as string,
      role: payload.role as string,
    };
    next();
  } catch {
    next(new AppError('Token invalid or expired', 401, 'TOKEN_INVALID'));
  }
}

export function authorize(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError('Forbidden', 403, 'FORBIDDEN'));
    }
    next();
  };
}
