import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';

export const CSRF_COOKIE_NAME = 'benclub.csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function issueCsrfCookie(res: Response, existingToken?: string): string {
  const token = existingToken && existingToken.length >= 32 ? existingToken : generateCsrfToken();
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: env.COOKIE_SAMESITE,
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
  });
  return token;
}

function safeCompare(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function isOriginAllowed(req: Request): boolean {
  const origin = req.get('origin');
  const referer = req.get('referer');

  if (origin) {
    return origin === env.WEB_ORIGIN;
  }
  if (referer) {
    try {
      return new URL(referer).origin === new URL(env.WEB_ORIGIN).origin;
    } catch {
      return false;
    }
  }
  // Allow non-browser clients (e.g. Supertest/curl) that don't send Origin/Referer,
  // provided they still pass the double-submit CSRF cookie+header check below.
  return true;
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  if (!isOriginAllowed(req)) {
    next(new ForbiddenError('Invalid request origin'));
    return;
  }

  const cookieToken = typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string' ? req.cookies[CSRF_COOKIE_NAME] : '';
  const headerToken = req.get(CSRF_HEADER_NAME) ?? '';

  if (!cookieToken || !headerToken || !safeCompare(cookieToken, headerToken)) {
    next(new ForbiddenError('Invalid or missing CSRF token'));
    return;
  }

  next();
}
