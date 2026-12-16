import { z } from 'zod';
import { env } from '../../config/env.js';

export function buildOptionalPromptSchema(maxLength = env.AI_MAX_PROMPT_LENGTH) {
  return z.object({
    prompt: z
      .string()
      .trim()
      .max(maxLength, `Prompt must be at most ${maxLength} characters`)
      .optional()
      .default(''),
  });
}

export function buildRequiredPromptSchema(maxLength = env.AI_MAX_PROMPT_LENGTH) {
  return z.object({
    prompt: z
      .string()
      .trim()
      .min(3, 'Enter a prompt describing what to generate on the canvas')
      .max(maxLength, `Prompt must be at most ${maxLength} characters`),
  });
}

export const summarizeRequestSchema = buildOptionalPromptSchema();
export const roadmapRequestSchema = buildOptionalPromptSchema();
export const explainDiagramRequestSchema = buildOptionalPromptSchema();
export const generateCanvasRequestSchema = buildRequiredPromptSchema();
export const extractTasksRequestSchema = buildOptionalPromptSchema();

export type OptionalPromptRequest = z.infer<typeof summarizeRequestSchema>;
export type RequiredPromptRequest = z.infer<typeof generateCanvasRequestSchema>;
