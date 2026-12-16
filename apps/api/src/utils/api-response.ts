import type { Response } from 'express';

export interface ApiSuccessBody<T> {
  success: true;
  data: T;
  message: string;
}

export interface ApiErrorBody {
  success: false;
  message: string;
  errors?: Record<string, string[]>;
}

export function sendSuccess<T>(
  res: Response,
  statusCode: number,
  data: T,
  message: string
): Response<ApiSuccessBody<T>> {
  return res.status(statusCode).json({
    success: true,
    data,
    message,
  });
}
