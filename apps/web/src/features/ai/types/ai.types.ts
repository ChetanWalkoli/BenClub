import type {
  CanvasEdgeType,
  CanvasNodeType,
  ShapeKind,
  StickyTone,
} from '../../canvas/types/canvas.types';

export type AIOperation =
  | 'summarize'
  | 'roadmap'
  | 'explain-diagram'
  | 'generate-canvas'
  | 'extract-tasks';

export type TaskPriority = 'low' | 'medium' | 'high';

export interface ProposedCanvasNode {
  id: string;
  type: CanvasNodeType;
  position: { x: number; y: number };
  dimensions: { width: number; height: number };
  data:
    | { content: string; tone: StickyTone }
    | { content: string }
    | { title: string; description: string; tag?: string }
    | { shapeKind: ShapeKind; label: string };
  style?: { tone?: StickyTone };
}

export interface ProposedCanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
  type: CanvasEdgeType;
  label?: string;
  style?: { dashed?: boolean };
}

export interface CanvasProposalPayload {
  proposalId: string;
  title: string;
  summary: string;
  nodes: ProposedCanvasNode[];
  edges: ProposedCanvasEdge[];
}

export interface CanvasSummaryData {
  title: string;
  overview: string;
  mainThemes: string[];
  importantIdeas: string[];
  decisions: string[];
  unresolvedQuestions: string[];
  keyRelationships: Array<{
    fromNodeId: string;
    toNodeId: string;
    summary: string;
  }>;
  sourceNodeIds: string[];
}

export interface RoadmapTask {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  suggestedOrder: number;
  dependencies: string[];
  sourceNodeIds: string[];
  grounded: 'direct' | 'inferred';
}

export interface RoadmapPhase {
  id: string;
  title: string;
  description: string;
  tasks: RoadmapTask[];
}

export interface RoadmapData {
  title: string;
  overview: string;
  phases: RoadmapPhase[];
  assumptions: string[];
  canvasProposal: CanvasProposalPayload;
}

export interface DiagramExplanationData {
  overview: string;
  nodeExplanations: Array<{
    nodeId: string;
    role: string;
    explanation: string;
  }>;
  executionFlow: string[];
  dependencies: string[];
  architecturalRelationships: string[];
  designConcerns: string[];
  assumptionsAndAmbiguities: string[];
}

export interface ExtractedTask {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  suggestedSequence: number;
  dependencies: string[];
  sourceNodeIds: string[];
  status: 'actionable' | 'incomplete' | 'unclear';
}

export interface ExtractedTasksData {
  overview: string;
  tasks: ExtractedTask[];
  incompleteIdeas: string[];
  possibleDuplicates: string[];
  unclearRequirements: string[];
  canvasProposal: CanvasProposalPayload;
}

export interface AIOperationMeta {
  contextSource: 'active-room' | 'persisted-doc';
  nodeCount: number;
  edgeCount: number;
  durationMs: number;
  attempts: number;
}

export interface AIOperationEnvelope<TOp extends AIOperation, TData> {
  operation: TOp;
  workspaceId: string;
  canvasRevision: string;
  generatedAt: string;
  model: string;
  data: TData;
  meta: AIOperationMeta;
}

export type AIOperationResult =
  | AIOperationEnvelope<'summarize', CanvasSummaryData>
  | AIOperationEnvelope<'roadmap', RoadmapData>
  | AIOperationEnvelope<'explain-diagram', DiagramExplanationData>
  | AIOperationEnvelope<'generate-canvas', CanvasProposalPayload>
  | AIOperationEnvelope<'extract-tasks', ExtractedTasksData>;

export interface AIOperationDefinition {
  id: AIOperation;
  label: string;
  shortLabel: string;
  description: string;
  suggestedPrompt: string;
  requiresPrompt: boolean;
  allowsEmptyCanvas: boolean;
  producesCanvasProposal: boolean;
}

export const AI_OPERATIONS: AIOperationDefinition[] = [
  {
    id: 'summarize',
    label: 'Summarize canvas',
    shortLabel: 'Summary',
    description: 'Synthesize themes, decisions, and open questions from current objects',
    suggestedPrompt: 'Summarize this canvas',
    requiresPrompt: false,
    allowsEmptyCanvas: false,
    producesCanvasProposal: false,
  },
  {
    id: 'roadmap',
    label: 'Turn notes into a roadmap',
    shortLabel: 'Roadmap',
    description: 'Group ideas into ordered phases with priorities and dependencies',
    suggestedPrompt: 'Turn notes into a roadmap',
    requiresPrompt: false,
    allowsEmptyCanvas: false,
    producesCanvasProposal: true,
  },
  {
    id: 'explain-diagram',
    label: 'Explain this diagram',
    shortLabel: 'Diagram',
    description: 'Trace execution flow, component roles, and design concerns',
    suggestedPrompt: 'Explain this diagram',
    requiresPrompt: false,
    allowsEmptyCanvas: false,
    producesCanvasProposal: false,
  },
  {
    id: 'generate-canvas',
    label: 'Generate canvas objects',
    shortLabel: 'Draft',
    description: 'Draft structured diagram nodes, notes, and connectors from a prompt',
    suggestedPrompt:
      'Generate an architecture diagram for a collaborative task app with React, Express, MongoDB, and WebSockets',
    requiresPrompt: true,
    allowsEmptyCanvas: true,
    producesCanvasProposal: true,
  },
  {
    id: 'extract-tasks',
    label: 'Extract development tasks',
    shortLabel: 'Tasks',
    description: 'Convert board notes into prioritized implementation tasks',
    suggestedPrompt: 'Extract development tasks',
    requiresPrompt: false,
    allowsEmptyCanvas: false,
    producesCanvasProposal: true,
  },
];

export function getProposalFromResult(result: AIOperationResult | null): CanvasProposalPayload | null {
  if (!result) return null;
  if (result.operation === 'generate-canvas') {
    return result.data;
  }
  if (result.operation === 'roadmap' || result.operation === 'extract-tasks') {
    return result.data.canvasProposal;
  }
  return null;
}
