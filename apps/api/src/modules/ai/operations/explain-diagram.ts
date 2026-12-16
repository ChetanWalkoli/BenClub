import { buildExplainDiagramPrompt } from '../ai.prompts.js';
import {
  diagramExplanationJsonSchema,
  diagramExplanationSchema,
  validateDiagramExplanationSemantics,
  type DiagramExplanationData,
} from '../ai.schemas.js';
import type { NormalizedCanvasContext } from '../canvas-context.types.js';
import type { StructuredAIProvider } from '../gemini.client.js';
import { runStructuredOperation } from './run-structured.js';

export async function runExplainDiagramOperation(
  provider: StructuredAIProvider,
  context: NormalizedCanvasContext,
  prompt: string
): Promise<{ data: DiagramExplanationData; model: string; attempts: number }> {
  const built = buildExplainDiagramPrompt(context, prompt);
  const validNodeIds = new Set(context.nodes.map((n) => n.id));

  return runStructuredOperation({
    provider,
    operation: 'explain-diagram',
    systemInstruction: built.systemInstruction,
    input: built.input,
    jsonSchema: diagramExplanationJsonSchema,
    zodSchema: diagramExplanationSchema,
    semanticValidator: (parsed) => validateDiagramExplanationSemantics(parsed, validNodeIds),
  });
}
