import crypto from 'node:crypto';
import { buildRoadmapPrompt } from '../ai.prompts.js';
import {
  roadmapJsonSchema,
  roadmapSchema,
  validateRoadmapSemantics,
  type RoadmapData,
} from '../ai.schemas.js';
import type { CanvasBoundingBox, NormalizedCanvasContext } from '../canvas-context.types.js';
import type { StructuredAIProvider } from '../gemini.client.js';
import {
  clampCoord,
  computeProposalOrigin,
  type CanvasProposalPayload,
  type ProposedCanvasEdge,
  type ProposedCanvasNode,
} from './generate-canvas.js';
import { runStructuredOperation } from './run-structured.js';

export interface RoadmapOperationResult extends RoadmapData {
  canvasProposal: CanvasProposalPayload;
}

/**
 * Deterministically converts a validated roadmap into Benclub diagram nodes and dependency
 * edges arranged in vertical phase columns, ready for explicit user preview and approval.
 */
export function buildRoadmapCanvasProposal(
  roadmap: RoadmapData,
  existingBounds: CanvasBoundingBox | null
): CanvasProposalPayload {
  const origin = computeProposalOrigin(existingBounds);
  const proposalId = `prop_rm_${crypto.randomUUID().slice(0, 12)}`;
  const colSpacing = 360;
  const rowGap = 48;

  const nodes: ProposedCanvasNode[] = [];
  const edges: ProposedCanvasEdge[] = [];
  const taskNodeIdMap = new Map<string, string>();
  const taskPhaseIdxMap = new Map<string, number>();
  const phaseHeaderIds: string[] = [];

  roadmap.phases.forEach((phase, phaseIdx) => {
    const colX = clampCoord(origin.x + phaseIdx * colSpacing);
    let cursorY = origin.y;

    const headerText = `${phase.title}\n${phase.description}`.slice(0, 220);
    const estimatedLines = Math.max(2, Math.ceil(headerText.length / 32));
    const headerHeight = Math.min(148, Math.max(88, estimatedLines * 24 + 28));

    const headerId = `node_ai_${crypto.randomUUID().slice(0, 10)}`;
    phaseHeaderIds.push(headerId);
    nodes.push({
      id: headerId,
      type: 'text',
      position: { x: colX, y: clampCoord(cursorY) },
      dimensions: { width: 272, height: headerHeight },
      data: {
        content: headerText,
      },
    });
    cursorY += headerHeight + rowGap;

    const orderedTasks = [...phase.tasks].sort((a, b) => a.suggestedOrder - b.suggestedOrder);
    let previousInPhaseId = headerId;

    for (const task of orderedTasks) {
      const nodeId = `node_ai_${crypto.randomUUID().slice(0, 10)}`;
      taskNodeIdMap.set(task.id, nodeId);
      taskPhaseIdxMap.set(task.id, phaseIdx);

      const priorityTag = `${task.priority.toUpperCase()} · #${task.suggestedOrder}`;
      const cardHeight = 138;
      nodes.push({
        id: nodeId,
        type: 'diagram',
        position: { x: colX, y: clampCoord(cursorY) },
        dimensions: { width: 272, height: cardHeight },
        data: {
          title: task.title.slice(0, 140),
          description: task.description.slice(0, 320),
          tag: priorityTag,
        },
      });
      cursorY += cardHeight + rowGap;

      // Connect vertical phase flow cleanly when task has no explicit cross-task dependencies
      if (task.dependencies.length === 0 && previousInPhaseId !== headerId) {
        edges.push({
          id: `edge_ai_${crypto.randomUUID().slice(0, 10)}`,
          source: previousInPhaseId,
          target: nodeId,
          sourceHandle: 'bottom',
          targetHandle: 'top',
          type: 'smoothstep',
        });
      }
      previousInPhaseId = nodeId;
    }
  });

  // Connect consecutive phase headers horizontally right -> left
  for (let i = 0; i < phaseHeaderIds.length - 1; i += 1) {
    edges.push({
      id: `edge_ai_${crypto.randomUUID().slice(0, 10)}`,
      source: phaseHeaderIds[i],
      target: phaseHeaderIds[i + 1],
      sourceHandle: 'right',
      targetHandle: 'left',
      type: 'straight',
      label: 'next phase',
      style: { dashed: true },
    });
  }

  // Connect explicit task dependencies using directional handles
  const seenEdges = new Set<string>(edges.map((e) => `${e.source}->${e.target}`));
  for (const phase of roadmap.phases) {
    for (const task of phase.tasks) {
      const targetId = taskNodeIdMap.get(task.id);
      if (!targetId) continue;
      const tgtPhase = taskPhaseIdxMap.get(task.id) ?? 0;

      for (const depId of task.dependencies) {
        const sourceId = taskNodeIdMap.get(depId);
        if (!sourceId || sourceId === targetId) continue;
        const key = `${sourceId}->${targetId}`;
        if (seenEdges.has(key)) continue;
        seenEdges.add(key);

        const srcPhase = taskPhaseIdxMap.get(depId) ?? 0;
        const sourceHandle = srcPhase < tgtPhase ? 'right' : srcPhase > tgtPhase ? 'left' : 'bottom';
        const targetHandle = srcPhase < tgtPhase ? 'left' : srcPhase > tgtPhase ? 'right' : 'top';

        edges.push({
          id: `edge_ai_${crypto.randomUUID().slice(0, 10)}`,
          source: sourceId,
          target: targetId,
          sourceHandle,
          targetHandle,
          type: 'smoothstep',
          label: 'blocks',
        });
      }
    }
  }

  return {
    proposalId,
    title: roadmap.title,
    summary: roadmap.overview,
    nodes,
    edges,
  };
}

export async function runGenerateRoadmapOperation(
  provider: StructuredAIProvider,
  context: NormalizedCanvasContext,
  prompt: string
): Promise<{ data: RoadmapOperationResult; model: string; attempts: number }> {
  const built = buildRoadmapPrompt(context, prompt);
  const validNodeIds = new Set(context.nodes.map((n) => n.id));

  const result = await runStructuredOperation({
    provider,
    operation: 'roadmap',
    systemInstruction: built.systemInstruction,
    input: built.input,
    jsonSchema: roadmapJsonSchema,
    zodSchema: roadmapSchema,
    semanticValidator: (parsed) => validateRoadmapSemantics(parsed, validNodeIds),
  });

  return {
    data: {
      ...result.data,
      canvasProposal: buildRoadmapCanvasProposal(result.data, context.bounds),
    },
    model: result.model,
    attempts: result.attempts,
  };
}
