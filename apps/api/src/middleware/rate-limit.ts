import type { Request } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again in a few minutes.',
  },
});

export interface CreateAIRateLimiterOptions {
  windowMs?: number;
  limit?: number;
  skipInTest?: boolean;
}

export function createAIRateLimiter(options: CreateAIRateLimiterOptions = {}) {
  return rateLimit({
    windowMs: options.windowMs ?? 10 * 60 * 1000, // 10 minutes
    limit: options.limit ?? 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => req.currentUser?.id ?? req.ip ?? 'anonymous',
    skip: () => (options.skipInTest ?? true) && env.NODE_ENV === 'test',
    message: {
      success: false,
      code: 'AI_RATE_LIMITED',
      message: 'Too many AI requests. Wait a moment before generating again.',
    },
  });
}

export const aiRateLimiter = createAIRateLimiter();

export const invitationCreateRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.currentUser?.id ?? req.ip ?? 'anonymous',
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many invitations created recently. Please wait before creating more.',
  },
});

export const invitationLookupRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many invitation requests. Please try again later.',
  },
});

export const snapshotCreateRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => req.currentUser?.id ?? req.ip ?? 'anonymous',
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    message: 'Too many snapshots created recently. Please wait a moment before creating another.',
  },
});
