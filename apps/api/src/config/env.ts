import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first, then allow apps/api/.env to override if present.
// Skip automatic .env loading under Vitest/test mode so local production .env values
// (e.g. COOKIE_SECURE=true) do not break HTTP-based Supertest integration suites.
if (process.env.NODE_ENV !== 'test' && process.env.VITEST !== 'true') {
  dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().trim().min(1).default('mongodb://127.0.0.1:27017/benclub'),
    MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(2).max(200).default(20),
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
    MONGODB_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(45000),
    SESSION_SECRET: z
      .string()
      .min(16, 'SESSION_SECRET must be at least 16 characters')
      .default('benclub-local-dev-session-secret-change-in-prod'),
    WEB_ORIGIN: z
      .string()
      .trim()
      .url()
      .default('http://localhost:5173')
      .transform((val) => new URL(val).origin),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).optional(),
    GEMINI_API_KEY: z.string().trim().optional().default(''),
    GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
    AI_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .default('true')
      .transform((val) => val === 'true'),
    AI_MAX_CANVAS_NODES: z.coerce.number().int().min(1).max(2000).default(300),
    AI_MAX_CANVAS_EDGES: z.coerce.number().int().min(1).max(5000).default(500),
    AI_MAX_PROMPT_LENGTH: z.coerce.number().int().min(50).max(20000).default(4000),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(60000),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(16384).default(4096),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!process.env.MONGODB_URI) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'MONGODB_URI is required in production',
        });
      }
      if (!process.env.SESSION_SECRET || data.SESSION_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SESSION_SECRET'],
          message: 'SESSION_SECRET must be explicitly set and at least 32 characters in production',
        });
      }
      if (!process.env.WEB_ORIGIN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['WEB_ORIGIN'],
          message: 'WEB_ORIGIN is required in production',
        });
      } else if (
        data.WEB_ORIGIN.includes('localhost') ||
        data.WEB_ORIGIN.includes('127.0.0.1')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['WEB_ORIGIN'],
          message: 'WEB_ORIGIN must not point to localhost in production',
        });
      }

      if (data.COOKIE_SAMESITE === 'none' && data.COOKIE_SECURE === false) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE must be true when COOKIE_SAMESITE is none',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

const resolvedCookieSecure = parsed.data.COOKIE_SECURE ?? parsed.data.NODE_ENV === 'production';

export const env = {
  ...parsed.data,
  COOKIE_SECURE: resolvedCookieSecure,
  TRUST_PROXY: parsed.data.TRUST_PROXY ?? (parsed.data.NODE_ENV === 'production' ? 1 : 0),
};
