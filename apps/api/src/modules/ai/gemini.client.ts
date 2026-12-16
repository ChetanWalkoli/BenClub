import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import {
  AIConfigurationError,
  AIDisabledError,
  AIProviderError,
  AIProviderTimeoutError,
  AIQuotaExceededError,
} from './ai.errors.js';

export interface StructuredJsonRequest {
  operation: string;
  systemInstruction: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface StructuredJsonResponse {
  rawText: string;
  model: string;
  interactionId?: string;
}

export interface StructuredAIProvider {
  generateStructuredJson(request: StructuredJsonRequest): Promise<StructuredJsonResponse>;
}

export interface GeminiClientOptions {
  apiKey?: string;
  model?: string;
  enabled?: boolean;
  timeoutMs?: number;
  maxOutputTokens?: number;
}

function classifyProviderError(err: unknown): Error {
  if (
    err instanceof AIConfigurationError ||
    err instanceof AIDisabledError ||
    err instanceof AIProviderTimeoutError ||
    err instanceof AIQuotaExceededError ||
    err instanceof AIProviderError
  ) {
    return err;
  }

  const status =
    typeof err === 'object' && err !== null
      ? Number(
          (err as { status?: unknown; statusCode?: unknown; code?: unknown }).status ??
            (err as { statusCode?: unknown }).statusCode ??
            0
        )
      : 0;
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  if (
    status === 408 ||
    status === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('abort')
  ) {
    return new AIProviderTimeoutError();
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return new AIQuotaExceededError();
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return new AIConfigurationError(
      'The server Gemini API credentials were rejected by the provider. Verify GEMINI_API_KEY configuration.'
    );
  }

  if (
    status === 404 ||
    lower.includes('no longer available') ||
    lower.includes('model not found')
  ) {
    return new AIConfigurationError(
      'The configured Gemini model is unavailable. Update GEMINI_MODEL on the server (e.g. gemini-3.5-flash-lite).'
    );
  }

  return new AIProviderError();
}

/**
 * Backend-only Gemini client built on the official `@google/genai` Interactions API
 * (`ai.interactions.create()`) with strict structured JSON output and `store: false`.
 */
export class GeminiClient implements StructuredAIProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly enabled: boolean;
  private readonly defaultTimeoutMs: number;
  private readonly defaultMaxOutputTokens: number;
  private sdkClient: GoogleGenAI | null = null;

  constructor(options: GeminiClientOptions = {}) {
    this.apiKey = options.apiKey ?? env.GEMINI_API_KEY;
    this.model = options.model ?? env.GEMINI_MODEL;
    this.enabled = options.enabled ?? env.AI_ENABLED;
    this.defaultTimeoutMs = options.timeoutMs ?? env.AI_REQUEST_TIMEOUT_MS;
    this.defaultMaxOutputTokens = options.maxOutputTokens ?? env.AI_MAX_OUTPUT_TOKENS;
  }

  public async generateStructuredJson(
    request: StructuredJsonRequest
  ): Promise<StructuredJsonResponse> {
    if (!this.enabled) {
      throw new AIDisabledError();
    }

    if (!this.apiKey || this.apiKey.trim().length === 0) {
      throw new AIConfigurationError();
    }

    if (!this.sdkClient) {
      this.sdkClient = new GoogleGenAI({ apiKey: this.apiKey });
    }

    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const maxOutputTokens = request.maxOutputTokens ?? this.defaultMaxOutputTokens;

    try {
      const interaction = await this.sdkClient.interactions.create(
        {
          model: this.model,
          system_instruction: request.systemInstruction,
          input: request.input,
          store: false,
          stream: false,
          generation_config: {
            max_output_tokens: maxOutputTokens,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: request.jsonSchema,
          },
        },
        {
          timeout_ms: timeoutMs,
        }
      );

      const rawText = interaction.output_text?.trim() ?? '';
      if (!rawText) {
        throw new AIProviderError('AI provider returned an empty response. Please try again.');
      }

      return {
        rawText,
        model: interaction.model ?? this.model,
        interactionId: interaction.id,
      };
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null
          ? Number(
              (err as { status?: unknown; statusCode?: unknown }).status ??
                (err as { statusCode?: unknown }).statusCode ??
                0
            )
          : 0;
      logger.warn('Gemini provider request error', {
        operation: request.operation,
        model: this.model,
        status: status || undefined,
      });
      throw classifyProviderError(err);
    }
  }
}
