import { z } from 'zod';
import { AIInvalidOutputError } from './ai.errors.js';

export type AIOperationName =
  | 'summarize'
  | 'roadmap'
  | 'explain-diagram'
  | 'generate-canvas'
  | 'extract-tasks';

const DANGEROUS_CONTENT_PATTERN =
  /<\s*\/?\s*(script|iframe|object|embed|style|svg|link|meta|form)\b|javascript\s*:|on[a-z]+\s*=/i;

export function assertSafeText(value: string, fieldLabel: string): void {
  if (DANGEROUS_CONTENT_PATTERN.test(value)) {
    throw new AIInvalidOutputError(
      `AI response contained disallowed HTML or script content in ${fieldLabel}`
    );
  }
}

function walkStrings(value: unknown, path: string): void {
  if (typeof value === 'string') {
    assertSafeText(value, path);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => walkStrings(item, `${path}[${idx}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      walkStrings(v, `${path}.${k}`);
    }
  }
}

function assertValidSourceIds(
  ids: string[],
  validNodeIds: Set<string>,
  label: string
): void {
  for (const id of ids) {
    if (!validNodeIds.has(id)) {
      throw new AIInvalidOutputError(
        `AI response referenced unknown canvas node "${id}" in ${label}`
      );
    }
  }
}

const priorityEnum = z.enum(['low', 'medium', 'high']);

// ---------------------------------------------------------------------------
// 1. Canvas Summary
// ---------------------------------------------------------------------------

export const canvasSummarySchema = z.object({
  title: z.string().trim().min(1).max(160),
  overview: z.string().trim().min(1).max(2000),
  mainThemes: z.array(z.string().trim().min(1).max(200)).max(12),
  importantIdeas: z.array(z.string().trim().min(1).max(320)).max(20),
  decisions: z.array(z.string().trim().min(1).max(320)).max(15),
  unresolvedQuestions: z.array(z.string().trim().min(1).max(320)).max(15),
  keyRelationships: z
    .array(
      z.object({
        fromNodeId: z.string().trim().min(1).max(120),
        toNodeId: z.string().trim().min(1).max(120),
        summary: z.string().trim().min(1).max(320),
      })
    )
    .max(20),
  sourceNodeIds: z.array(z.string().trim().min(1).max(120)).max(100),
});

export type CanvasSummaryData = z.infer<typeof canvasSummarySchema>;

export const canvasSummaryJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    overview: { type: 'string' },
    mainThemes: { type: 'array', items: { type: 'string' } },
    importantIdeas: { type: 'array', items: { type: 'string' } },
    decisions: { type: 'array', items: { type: 'string' } },
    unresolvedQuestions: { type: 'array', items: { type: 'string' } },
    keyRelationships: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fromNodeId: { type: 'string' },
          toNodeId: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['fromNodeId', 'toNodeId', 'summary'],
      },
    },
    sourceNodeIds: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'title',
    'overview',
    'mainThemes',
    'importantIdeas',
    'decisions',
    'unresolvedQuestions',
    'keyRelationships',
    'sourceNodeIds',
  ],
};

export function validateSummarySemantics(
  data: CanvasSummaryData,
  validNodeIds: Set<string>
): CanvasSummaryData {
  walkStrings(data, 'summary');
  assertValidSourceIds(data.sourceNodeIds, validNodeIds, 'summary.sourceNodeIds');
  for (const rel of data.keyRelationships) {
    assertValidSourceIds([rel.fromNodeId, rel.toNodeId], validNodeIds, 'summary.keyRelationships');
  }
  return data;
}

// ---------------------------------------------------------------------------
// 2. Roadmap Generation
// ---------------------------------------------------------------------------

export const roadmapTaskSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(600),
  priority: priorityEnum,
  suggestedOrder: z.number().int().min(1).max(200),
  dependencies: z.array(z.string().trim().min(1).max(64)).max(15),
  sourceNodeIds: z.array(z.string().trim().min(1).max(120)).max(30),
  grounded: z.enum(['direct', 'inferred']),
});

export const roadmapPhaseSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(600),
  tasks: z.array(roadmapTaskSchema).min(1).max(20),
});

export const roadmapSchema = z.object({
  title: z.string().trim().min(1).max(160),
  overview: z.string().trim().min(1).max(1500),
  phases: z.array(roadmapPhaseSchema).min(1).max(8),
  assumptions: z.array(z.string().trim().min(1).max(320)).max(15),
});

export type RoadmapTask = z.infer<typeof roadmapTaskSchema>;
export type RoadmapPhase = z.infer<typeof roadmapPhaseSchema>;
export type RoadmapData = z.infer<typeof roadmapSchema>;

export const roadmapJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    overview: { type: 'string' },
    phases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                description: { type: 'string' },
                priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                suggestedOrder: { type: 'integer' },
                dependencies: { type: 'array', items: { type: 'string' } },
                sourceNodeIds: { type: 'array', items: { type: 'string' } },
                grounded: { type: 'string', enum: ['direct', 'inferred'] },
              },
              required: [
                'id',
                'title',
                'description',
                'priority',
                'suggestedOrder',
                'dependencies',
                'sourceNodeIds',
                'grounded',
              ],
            },
          },
        },
        required: ['id', 'title', 'description', 'tasks'],
      },
    },
    assumptions: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'overview', 'phases', 'assumptions'],
};

export function validateRoadmapSemantics(
  data: RoadmapData,
  validNodeIds: Set<string>
): RoadmapData {
  walkStrings(data, 'roadmap');

  const phaseIds = new Set<string>();
  const taskIds = new Set<string>();

  for (const phase of data.phases) {
    if (phaseIds.has(phase.id)) {
      throw new AIInvalidOutputError(`Duplicate roadmap phase ID "${phase.id}"`);
    }
    phaseIds.add(phase.id);

    for (const task of phase.tasks) {
      if (taskIds.has(task.id)) {
        throw new AIInvalidOutputError(`Duplicate roadmap task ID "${task.id}"`);
      }
      taskIds.add(task.id);
      assertValidSourceIds(task.sourceNodeIds, validNodeIds, `roadmap.task.${task.id}.sourceNodeIds`);
    }
  }

  for (const phase of data.phases) {
    for (const task of phase.tasks) {
      for (const depId of task.dependencies) {
        if (depId === task.id) {
          throw new AIInvalidOutputError(`Roadmap task "${task.id}" cannot depend on itself`);
        }
        if (!taskIds.has(depId)) {
          throw new AIInvalidOutputError(
            `Roadmap task "${task.id}" references unknown dependency "${depId}"`
          );
        }
      }
    }
  }

  return data;
}

// ---------------------------------------------------------------------------
// 3. Diagram Explanation
// ---------------------------------------------------------------------------

export const diagramExplanationSchema = z.object({
  overview: z.string().trim().min(1).max(2000),
  nodeExplanations: z
    .array(
      z.object({
        nodeId: z.string().trim().min(1).max(120),
        role: z.string().trim().min(1).max(140),
        explanation: z.string().trim().min(1).max(500),
      })
    )
    .max(50),
  executionFlow: z.array(z.string().trim().min(1).max(360)).max(25),
  dependencies: z.array(z.string().trim().min(1).max(320)).max(25),
  architecturalRelationships: z.array(z.string().trim().min(1).max(360)).max(25),
  designConcerns: z.array(z.string().trim().min(1).max(360)).max(20),
  assumptionsAndAmbiguities: z.array(z.string().trim().min(1).max(360)).max(20),
});

export type DiagramExplanationData = z.infer<typeof diagramExplanationSchema>;

export const diagramExplanationJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    overview: { type: 'string' },
    nodeExplanations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nodeId: { type: 'string' },
          role: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['nodeId', 'role', 'explanation'],
      },
    },
    executionFlow: { type: 'array', items: { type: 'string' } },
    dependencies: { type: 'array', items: { type: 'string' } },
    architecturalRelationships: { type: 'array', items: { type: 'string' } },
    designConcerns: { type: 'array', items: { type: 'string' } },
    assumptionsAndAmbiguities: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'overview',
    'nodeExplanations',
    'executionFlow',
    'dependencies',
    'architecturalRelationships',
    'designConcerns',
    'assumptionsAndAmbiguities',
  ],
};

export function validateDiagramExplanationSemantics(
  data: DiagramExplanationData,
  validNodeIds: Set<string>
): DiagramExplanationData {
  walkStrings(data, 'diagramExplanation');
  for (const item of data.nodeExplanations) {
    assertValidSourceIds([item.nodeId], validNodeIds, 'diagramExplanation.nodeExplanations');
  }
  return data;
}

// ---------------------------------------------------------------------------
// 4. Prompt to Canvas (Generated Canvas Proposal)
// ---------------------------------------------------------------------------

export const rawGeneratedNodeSchema = z.object({
  tempId: z.string().trim().min(1).max(64),
  type: z.enum(['sticky', 'text', 'diagram', 'shape']),
  content: z.string().trim().max(500).optional(),
  tone: z.enum(['butter', 'sage', 'clay', 'stone']).optional(),
  title: z.string().trim().max(140).optional(),
  description: z.string().trim().max(360).optional(),
  tag: z.string().trim().max(48).optional(),
  shapeKind: z.enum(['rectangle', 'circle']).optional(),
  label: z.string().trim().max(120).optional(),
  lane: z.number().int().min(0).max(8).optional(),
  order: z.number().int().min(0).max(30).optional(),
});

export const rawGeneratedEdgeSchema = z.object({
  sourceTempId: z.string().trim().min(1).max(64),
  targetTempId: z.string().trim().min(1).max(64),
  label: z.string().trim().max(80).optional(),
  type: z.enum(['smoothstep', 'straight', 'bezier']).optional(),
  dashed: z.boolean().optional(),
});

export const rawGeneratedCanvasSchema = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1).max(1000),
  nodes: z.array(rawGeneratedNodeSchema).min(1).max(30),
  edges: z.array(rawGeneratedEdgeSchema).max(50),
});

export type RawGeneratedCanvasData = z.infer<typeof rawGeneratedCanvasSchema>;

export const generatedCanvasJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tempId: { type: 'string' },
          type: { type: 'string', enum: ['sticky', 'text', 'diagram', 'shape'] },
          content: { type: 'string' },
          tone: { type: 'string', enum: ['butter', 'sage', 'clay', 'stone'] },
          title: { type: 'string' },
          description: { type: 'string' },
          tag: { type: 'string' },
          shapeKind: { type: 'string', enum: ['rectangle', 'circle'] },
          label: { type: 'string' },
          lane: { type: 'integer' },
          order: { type: 'integer' },
        },
        required: ['tempId', 'type'],
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sourceTempId: { type: 'string' },
          targetTempId: { type: 'string' },
          label: { type: 'string' },
          type: { type: 'string', enum: ['smoothstep', 'straight', 'bezier'] },
          dashed: { type: 'boolean' },
        },
        required: ['sourceTempId', 'targetTempId'],
      },
    },
  },
  required: ['title', 'summary', 'nodes', 'edges'],
};

export function validateGeneratedCanvasSemantics(
  data: RawGeneratedCanvasData
): RawGeneratedCanvasData {
  walkStrings(data, 'generatedCanvas');

  const tempIds = new Set<string>();
  for (const node of data.nodes) {
    if (tempIds.has(node.tempId)) {
      throw new AIInvalidOutputError(`Duplicate generated node identifier "${node.tempId}"`);
    }
    tempIds.add(node.tempId);

    if (node.type === 'sticky' && (!node.content || node.content.length === 0)) {
      throw new AIInvalidOutputError(`Generated sticky node "${node.tempId}" is missing content`);
    }
    if (node.type === 'text' && (!node.content || node.content.length === 0)) {
      throw new AIInvalidOutputError(`Generated text node "${node.tempId}" is missing content`);
    }
    if (node.type === 'diagram' && (!node.title || node.title.length === 0)) {
      throw new AIInvalidOutputError(`Generated diagram node "${node.tempId}" is missing title`);
    }
  }

  const seenEdges = new Set<string>();
  for (const edge of data.edges) {
    if (edge.sourceTempId === edge.targetTempId) {
      throw new AIInvalidOutputError(
        `Generated edge cannot connect node "${edge.sourceTempId}" to itself`
      );
    }
    if (!tempIds.has(edge.sourceTempId)) {
      throw new AIInvalidOutputError(
        `Generated edge references unknown source node "${edge.sourceTempId}"`
      );
    }
    if (!tempIds.has(edge.targetTempId)) {
      throw new AIInvalidOutputError(
        `Generated edge references unknown target node "${edge.targetTempId}"`
      );
    }
    const edgeKey = `${edge.sourceTempId}->${edge.targetTempId}`;
    if (seenEdges.has(edgeKey)) {
      throw new AIInvalidOutputError(`Duplicate generated edge "${edgeKey}"`);
    }
    seenEdges.add(edgeKey);
  }

  return data;
}

// ---------------------------------------------------------------------------
// 5. Task Extraction
// ---------------------------------------------------------------------------

export const extractedTaskSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(600),
  priority: priorityEnum,
  suggestedSequence: z.number().int().min(1).max(200),
  dependencies: z.array(z.string().trim().min(1).max(64)).max(15),
  sourceNodeIds: z.array(z.string().trim().min(1).max(120)).max(30),
  status: z.enum(['actionable', 'incomplete', 'unclear']),
});

export const extractTasksSchema = z.object({
  overview: z.string().trim().min(1).max(1500),
  tasks: z.array(extractedTaskSchema).max(40),
  incompleteIdeas: z.array(z.string().trim().min(1).max(320)).max(20),
  possibleDuplicates: z.array(z.string().trim().min(1).max(320)).max(20),
  unclearRequirements: z.array(z.string().trim().min(1).max(320)).max(20),
});

export type ExtractedTask = z.infer<typeof extractedTaskSchema>;
export type ExtractedTasksData = z.infer<typeof extractTasksSchema>;

export const extractTasksJsonSchema: Record<string, unknown> = {
  type: 'object',
  properties: {
    overview: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
          suggestedSequence: { type: 'integer' },
          dependencies: { type: 'array', items: { type: 'string' } },
          sourceNodeIds: { type: 'array', items: { type: 'string' } },
          status: { type: 'string', enum: ['actionable', 'incomplete', 'unclear'] },
        },
        required: [
          'id',
          'title',
          'description',
          'priority',
          'suggestedSequence',
          'dependencies',
          'sourceNodeIds',
          'status',
        ],
      },
    },
    incompleteIdeas: { type: 'array', items: { type: 'string' } },
    possibleDuplicates: { type: 'array', items: { type: 'string' } },
    unclearRequirements: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'overview',
    'tasks',
    'incompleteIdeas',
    'possibleDuplicates',
    'unclearRequirements',
  ],
};

export function validateExtractedTasksSemantics(
  data: ExtractedTasksData,
  validNodeIds: Set<string>
): ExtractedTasksData {
  walkStrings(data, 'extractTasks');

  const taskIds = new Set<string>();
  for (const task of data.tasks) {
    if (taskIds.has(task.id)) {
      throw new AIInvalidOutputError(`Duplicate extracted task ID "${task.id}"`);
    }
    taskIds.add(task.id);
    assertValidSourceIds(task.sourceNodeIds, validNodeIds, `extractTasks.${task.id}.sourceNodeIds`);
  }

  for (const task of data.tasks) {
    for (const depId of task.dependencies) {
      if (depId === task.id) {
        throw new AIInvalidOutputError(`Extracted task "${task.id}" cannot depend on itself`);
      }
      if (!taskIds.has(depId)) {
        throw new AIInvalidOutputError(
          `Extracted task "${task.id}" references unknown dependency "${depId}"`
        );
      }
    }
  }

  return data;
}
