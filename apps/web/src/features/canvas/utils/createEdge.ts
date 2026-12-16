import type { CanvasEdge, CanvasEdgeType } from '../types/canvas.types';

function createEdgeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `edge_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `edge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface CreateEdgeInput {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type?: CanvasEdgeType;
  label?: string;
}

export function isConnectionValid(
  candidate: Pick<CreateEdgeInput, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>,
  existingEdges: CanvasEdge[]
): boolean {
  if (!candidate.source || !candidate.target) {
    return false;
  }

  // Prevent invalid self-connections
  if (candidate.source === candidate.target) {
    return false;
  }

  // Prevent exact duplicate edges between the same handles
  const duplicate = existingEdges.some(
    (edge) =>
      edge.source === candidate.source &&
      edge.target === candidate.target &&
      (edge.sourceHandle ?? null) === (candidate.sourceHandle ?? null) &&
      (edge.targetHandle ?? null) === (candidate.targetHandle ?? null)
  );

  return !duplicate;
}

export function createCanvasEdge(input: CreateEdgeInput): CanvasEdge {
  return {
    id: createEdgeId(),
    source: input.source,
    target: input.target,
    sourceHandle: input.sourceHandle ?? null,
    targetHandle: input.targetHandle ?? null,
    type: input.type ?? 'smoothstep',
    label: input.label ?? '',
  };
}
