import type { ApiErrorResponse, ApiSuccessResponse } from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

let cachedCsrfToken: string | null = null;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly errors?: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    errors?: Record<string, string[]>,
    code?: string
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [rawKey, ...rawVal] = part.trim().split('=');
    if (rawKey === name) {
      return decodeURIComponent(rawVal.join('='));
    }
  }
  return null;
}

export function setCsrfToken(token: string | null): void {
  cachedCsrfToken = token;
}

export async function ensureCsrfToken(): Promise<string> {
  const fromCookie = readCookie('benclub.csrf');
  if (fromCookie) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) {
    return cachedCsrfToken;
  }

  const res = await fetch(`${API_BASE}/api/auth/csrf`, {
    method: 'GET',
    credentials: 'include',
  });
  const body = (await res.json()) as ApiSuccessResponse<{ csrfToken: string }>;
  cachedCsrfToken = body.data.csrfToken;
  return cachedCsrfToken;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiSuccessResponse<T>> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET') {
    const token = await ensureCsrfToken();
    headers['X-CSRF-Token'] = token;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch {
    throw new ApiClientError(0, 'Unable to reach the server. Check your connection and try again');
  }

  let payload: ApiSuccessResponse<T> | ApiErrorResponse;
  try {
    payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  } catch {
    throw new ApiClientError(response.status, 'Received an unexpected response from the server');
  }

  if (!response.ok || !payload.success) {
    const errorPayload = payload as ApiErrorResponse;
    // Clear cached CSRF token if server rejected it so the next request fetches a fresh one
    if (response.status === 403 && errorPayload.message?.toLowerCase().includes('csrf')) {
      cachedCsrfToken = null;
    }
    throw new ApiClientError(
      response.status,
      errorPayload.message || 'Request failed',
      errorPayload.errors,
      errorPayload.code
    );
  }

  const maybeCsrf = (payload.data as { csrfToken?: unknown } | null)?.csrfToken;
  if (typeof maybeCsrf === 'string' && maybeCsrf.length > 0) {
    cachedCsrfToken = maybeCsrf;
  }

  return payload;
}
