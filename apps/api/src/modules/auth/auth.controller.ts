import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { CSRF_COOKIE_NAME, issueCsrfCookie } from '../../middleware/csrf.js';
import { sendSuccess } from '../../utils/api-response.js';
import * as authService from './auth.service.js';
import type { LoginInput, RegisterInput } from './auth.validation.js';

export const SESSION_COOKIE_NAME = 'benclub.sid';

function regenerateSession(req: Request, userId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenErr) => {
      if (regenErr) {
        reject(regenErr);
        return;
      }
      req.session.userId = userId;
      req.session.save((saveErr) => {
        if (saveErr) {
          reject(saveErr);
          return;
        }
        resolve();
      });
    });
  });
}

function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

export function getCsrfToken(req: Request, res: Response): void {
  const existing = typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string' ? req.cookies[CSRF_COOKIE_NAME] : undefined;
  const csrfToken = issueCsrfCookie(res, existing);
  sendSuccess(res, 200, { csrfToken }, 'CSRF token ready');
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = req.body as RegisterInput;
    const user = await authService.registerUser(input);
    await regenerateSession(req, user.id);
    const csrfToken = issueCsrfCookie(res);

    sendSuccess(res, 201, { user, csrfToken }, 'Account created successfully');
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = req.body as LoginInput;
    const user = await authService.authenticateUser(input);
    await regenerateSession(req, user.id);
    const csrfToken = issueCsrfCookie(res);

    sendSuccess(res, 200, { user, csrfToken }, 'Signed in successfully');
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      path: '/',
    });
    const csrfToken = issueCsrfCookie(res);
    sendSuccess(res, 200, { csrfToken }, 'Signed out successfully');
  } catch (err) {
    next(err);
  }
}

export function me(req: Request, res: Response): void {
  const existing = typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string' ? req.cookies[CSRF_COOKIE_NAME] : undefined;
  const csrfToken = issueCsrfCookie(res, existing);
  sendSuccess(res, 200, { user: req.currentUser, csrfToken }, 'Session active');
}
