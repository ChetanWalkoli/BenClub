import { buildSummarizePrompt } from '../ai.prompts.js';
import {
  canvasSummaryJsonSchema,
  canvasSummarySchema,
  validateSummarySemantics,
  type CanvasSummaryData,
} from '../ai.schemas.js';
import type { NormalizedCanvasContext } from '../canvas-context.types.js';
import type { StructuredAIProvider } from '../gemini.client.js';
import { runStructuredOperation } from './run-structured.js';

export async function runSummarizeOperation(
  provider: StructuredAIProvider,
  context: NormalizedCanvasContext,
  prompt: string
): Promise<{ data: CanvasSummaryData; model: string; attempts: number }> {
  const built = buildSummarizePrompt(context, prompt);
  const validNodeIds = new Set(context.nodes.map((n) => n.id));

  return runStructuredOperation({
    provider,
    operation: 'summarize',
    systemInstruction: built.systemInstruction,
    input: built.input,
    jsonSchema: canvasSummaryJsonSchema,
    zodSchema: canvasSummarySchema,
    semanticValidator: (parsed) => validateSummarySemantics(parsed, validNodeIds),
  });
}
