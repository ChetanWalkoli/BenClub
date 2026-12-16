import { apiRequest, setCsrfToken } from '../../../lib/api-client';
import type { User } from '../../../types/api';

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

interface AuthResponseData {
  user: User;
  csrfToken: string;
}

export async function register(payload: RegisterPayload): Promise<User> {
  const res = await apiRequest<AuthResponseData>('/api/auth/register', {
    method: 'POST',
    body: payload,
  });
  return res.data.user;
}

export async function login(payload: LoginPayload): Promise<User> {
  const res = await apiRequest<AuthResponseData>('/api/auth/login', {
    method: 'POST',
    body: payload,
  });
  return res.data.user;
}

export async function logout(): Promise<void> {
  await apiRequest<{ csrfToken: string }>('/api/auth/logout', {
    method: 'POST',
  });
  setCsrfToken(null);
}

export async function getCurrentUser(): Promise<User> {
  const res = await apiRequest<AuthResponseData>('/api/auth/me');
  return res.data.user;
}
