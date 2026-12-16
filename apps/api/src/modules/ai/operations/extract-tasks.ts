import crypto from 'node:crypto';
import { buildExtractTasksPrompt } from '../ai.prompts.js';
import {
  extractTasksJsonSchema,
  extractTasksSchema,
  validateExtractedTasksSemantics,
  type ExtractedTasksData,
} from '../ai.schemas.js';
import type {
  AIStickyTone,
  CanvasBoundingBox,
  NormalizedCanvasContext,
} from '../canvas-context.types.js';
import type { StructuredAIProvider } from '../gemini.client.js';
import {
  clampCoord,
  computeProposalOrigin,
  type CanvasProposalPayload,
  type ProposedCanvasEdge,
  type ProposedCanvasNode,
} from './generate-canvas.js';
import { runStructuredOperation } from './run-structured.js';

export interface ExtractTasksOperationResult extends ExtractedTasksData {
  canvasProposal: CanvasProposalPayload;
}

function toneForPriority(priority: 'low' | 'medium' | 'high'): AIStickyTone {
  if (priority === 'high') return 'clay';
  if (priority === 'medium') return 'butter';
  return 'sage';
}

export function buildTasksCanvasProposal(
  extracted: ExtractedTasksData,
  existingBounds: CanvasBoundingBox | null
): CanvasProposalPayload {
  const origin = computeProposalOrigin(existingBounds);
  const proposalId = `prop_tasks_${crypto.randomUUID().slice(0, 12)}`;
  const colSpacing = 280;
  const rowSpacing = 188;

  const ordered = [...extracted.tasks].sort((a, b) => a.suggestedSequence - b.suggestedSequence);
  const nodes: ProposedCanvasNode[] = [];
  const edges: ProposedCanvasEdge[] = [];
  const taskNodeIds = new Map<string, string>();

  ordered.forEach((task, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const nodeId = `node_ai_${crypto.randomUUID().slice(0, 10)}`;
    taskNodeIds.set(task.id, nodeId);

    const tone = toneForPriority(task.priority);
    const content = `#${task.suggestedSequence} [${task.priority.toUpperCase()}] ${task.title}\n${task.description}`.slice(
      0,
      480
    );

    nodes.push({
      id: nodeId,
      type: 'sticky',
      position: {
        x: clampCoord(origin.x + col * colSpacing),
        y: clampCoord(origin.y + row * rowSpacing),
      },
      dimensions: { width: 236, height: 156 },
      data: { content, tone },
      style: { tone },
    });
  });

  const seenEdges = new Set<string>();
  for (const task of ordered) {
    const targetId = taskNodeIds.get(task.id);
    if (!targetId) continue;
    for (const depId of task.dependencies) {
      const sourceId = taskNodeIds.get(depId);
      if (!sourceId || sourceId === targetId) continue;
      const key = `${sourceId}->${targetId}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      edges.push({
        id: `edge_ai_${crypto.randomUUID().slice(0, 10)}`,
        source: sourceId,
        target: targetId,
        sourceHandle: null,
        targetHandle: null,
        type: 'smoothstep',
        label: 'depends on',
      });
    }
  }

  return {
    proposalId,
    title: 'Extracted implementation tasks',
    summary: extracted.overview,
    nodes,
    edges,
  };
}

export async function runExtractTasksOperation(
  provider: StructuredAIProvider,
  context: NormalizedCanvasContext,
  prompt: string
): Promise<{ data: ExtractTasksOperationResult; model: string; attempts: number }> {
  const built = buildExtractTasksPrompt(context, prompt);
  const validNodeIds = new Set(context.nodes.map((n) => n.id));

  const result = await runStructuredOperation({
    provider,
    operation: 'extract-tasks',
    systemInstruction: built.systemInstruction,
    input: built.input,
    jsonSchema: extractTasksJsonSchema,
    zodSchema: extractTasksSchema,
    semanticValidator: (parsed) => validateExtractedTasksSemantics(parsed, validNodeIds),
  });

  return {
    data: {
      ...result.data,
      canvasProposal: buildTasksCanvasProposal(result.data, context.bounds),
    },
    model: result.model,
    attempts: result.attempts,
  };
}
