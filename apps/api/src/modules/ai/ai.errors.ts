import { AppError } from '../../utils/errors.js';

export class AIDisabledError extends AppError {
  constructor(message = 'AI assistant is currently disabled on this server') {
    super(503, message, undefined, 'AI_DISABLED');
  }
}

export class AIConfigurationError extends AppError {
  constructor(
    message = 'AI assistant is not configured. Set GEMINI_API_KEY on the server to enable Gemini operations.'
  ) {
    super(503, message, undefined, 'AI_NOT_CONFIGURED');
  }
}

export class AIEmptyCanvasError extends AppError {
  constructor(
    message = 'This canvas has no objects yet. Add sticky notes, text, or diagram nodes first, or use Generate Canvas.'
  ) {
    super(400, message, undefined, 'AI_EMPTY_CANVAS');
  }
}

export class AIContextLimitError extends AppError {
  constructor(message: string, details?: Record<string, string[]>) {
    super(413, message, details, 'AI_CONTEXT_TOO_LARGE');
  }
}

export class AIInvalidOutputError extends AppError {
  constructor(
    message = 'AI returned an invalid structured response that failed safety and schema validation. Please retry.'
  ) {
    super(502, message, undefined, 'AI_INVALID_OUTPUT');
  }
}

export class AIProviderTimeoutError extends AppError {
  constructor(message = 'The AI request timed out before completing. Please try again.') {
    super(504, message, undefined, 'AI_TIMEOUT');
  }
}

export class AIQuotaExceededError extends AppError {
  constructor(
    message = 'The AI provider quota or rate limit was reached. Wait a moment before retrying.'
  ) {
    super(429, message, undefined, 'AI_QUOTA_EXCEEDED');
  }
}

export class AIProviderError extends AppError {
  constructor(message = 'Unable to complete the AI request with the provider. Please try again.') {
    super(502, message, undefined, 'AI_PROVIDER_ERROR');
  }
}
