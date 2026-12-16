import type { ZodType } from 'zod';
import { AIInvalidOutputError } from '../ai.errors.js';
import type { AIOperationName } from '../ai.schemas.js';
import type { StructuredAIProvider } from '../gemini.client.js';

export interface RunStructuredOperationParams<T> {
  provider: StructuredAIProvider;
  operation: AIOperationName;
  systemInstruction: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  zodSchema: ZodType<T>;
  semanticValidator: (parsed: T) => T;
  maxRetries?: number;
}

export interface RunStructuredOperationResult<T> {
  data: T;
  model: string;
  attempts: number;
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * Executes a structured Gemini call with strict JSON parsing, Zod schema validation,
 * semantic post-validation, and at most one bounded retry for recoverable output errors.
 */
export async function runStructuredOperation<T>(
  params: RunStructuredOperationParams<T>
): Promise<RunStructuredOperationResult<T>> {
  const maxAttempts = 1 + Math.max(0, Math.min(params.maxRetries ?? 1, 1));
  let lastValidationReason = '';
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const attemptInput =
      attempt === 1
        ? params.input
        : `${params.input}\n\nPREVIOUS OUTPUT FAILED VALIDATION (${lastValidationReason}). Return ONLY a valid JSON object conforming strictly to the schema and referencing only real canvas node IDs.`;

    // Provider errors (timeout, quota, disabled, missing key) propagate immediately without retry
    const response = await params.provider.generateStructuredJson({
      operation: params.operation,
      systemInstruction: params.systemInstruction,
      input: attemptInput,
      jsonSchema: params.jsonSchema,
    });

    try {
      const cleaned = stripJsonFence(response.rawText);
      let jsonValue: unknown;
      try {
        jsonValue = JSON.parse(cleaned);
      } catch {
        throw new AIInvalidOutputError('AI returned malformed JSON that could not be parsed');
      }

      const parsed = params.zodSchema.safeParse(jsonValue);
      if (!parsed.success) {
        const issueSummary = parsed.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
          .join('; ');
        throw new AIInvalidOutputError(`AI response failed schema validation (${issueSummary})`);
      }

      const validated = params.semanticValidator(parsed.data);

      return {
        data: validated,
        model: response.model,
        attempts: attempt,
      };
    } catch (err) {
      lastError = err;
      if (err instanceof AIInvalidOutputError) {
        lastValidationReason = err.message;
        if (attempt < maxAttempts) {
          continue;
        }
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new AIInvalidOutputError();
}
