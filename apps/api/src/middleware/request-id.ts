import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../utils/logger.js';

const REQUEST_ID_HEADER = 'x-request-id';

function sanitizeRequestPath(rawPath: string): string {
  // Never log raw invitation tokens or sensitive path credentials
  return rawPath.replace(/(\/api\/invitations\/)[^/?#]+/i, '$1[REDACTED]');
}

export function requestCorrelation(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get(REQUEST_ID_HEADER);
  const requestId =
    incoming && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const safePath = sanitizeRequestPath(req.originalUrl.split('?')[0]);

    // Skip verbose info logs for routine health polling
    if (safePath === '/api/health' || safePath === '/api/ready') {
      return;
    }

    logger.info('HTTP request completed', {
      requestId,
      method: req.method,
      path: safePath,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
    });
  });

  next();
}
