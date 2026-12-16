import { z } from 'zod';
import type { CanvasEdge, CanvasNode, CanvasSnapshot } from '../types/canvas.types';

const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const dimensionsSchema = z.object({
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
});

const stickyToneSchema = z.enum(['butter', 'sage', 'clay', 'stone']);

const nodeStyleSchema = z
  .object({
    tone: stickyToneSchema.optional(),
    accentBorder: z.boolean().optional(),
  })
  .optional();

const baseNodeSchema = z.object({
  id: z.string().min(1),
  position: positionSchema,
  dimensions: dimensionsSchema,
  style: nodeStyleSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  createdBy: z.string().optional(),
});

const canvasNodeSchema = z.discriminatedUnion('type', [
  baseNodeSchema.extend({
    type: z.literal('sticky'),
    data: z.object({
      content: z.string(),
      tone: stickyToneSchema,
    }),
  }),
  baseNodeSchema.extend({
    type: z.literal('text'),
    data: z.object({
      content: z.string(),
    }),
  }),
  baseNodeSchema.extend({
    type: z.literal('diagram'),
    data: z.object({
      title: z.string(),
      description: z.string(),
      tag: z.string().optional(),
    }),
  }),
  baseNodeSchema.extend({
    type: z.literal('shape'),
    data: z.object({
      shapeKind: z.enum(['rectangle', 'circle']),
      label: z.string(),
    }),
  }),
]);

const canvasEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().nullable().optional(),
  targetHandle: z.string().nullable().optional(),
  type: z.enum(['smoothstep', 'straight', 'bezier']),
  label: z.string().optional(),
  style: z
    .object({
      dashed: z.boolean().optional(),
    })
    .optional(),
});

const canvasSnapshotSchema = z.object({
  version: z.literal(1),
  roomId: z.string().min(1),
  nodes: z.array(canvasNodeSchema),
  edges: z.array(canvasEdgeSchema),
  updatedAt: z.string().min(1),
});

export function serializeCanvasSnapshot(snapshot: CanvasSnapshot): string {
  const normalized: CanvasSnapshot = {
    version: 1,
    roomId: snapshot.roomId,
    nodes: snapshot.nodes.map((node) => ({
      id: node.id,
      type: node.type,
      position: { x: node.position.x, y: node.position.y },
      dimensions: { width: node.dimensions.width, height: node.dimensions.height },
      data: { ...node.data },
      ...(node.style ? { style: { ...node.style } } : {}),
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
      ...(node.createdBy ? { createdBy: node.createdBy } : {}),
    })) as CanvasNode[],
    edges: snapshot.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? null,
      type: edge.type,
      ...(edge.label ? { label: edge.label } : {}),
      ...(edge.style ? { style: { ...edge.style } } : {}),
    })) as CanvasEdge[],
    updatedAt: snapshot.updatedAt,
  };

  return JSON.stringify(normalized);
}

export function deserializeCanvasSnapshot(raw: string): CanvasSnapshot | null {
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const validated = canvasSnapshotSchema.safeParse(parsedJson);
    if (!validated.success) {
      return null;
    }

    const nodeIds = new Set(validated.data.nodes.map((n) => n.id));
    // Filter out any orphaned or self-referencing edges defensively
    const cleanEdges = validated.data.edges.filter(
      (edge) =>
        edge.source !== edge.target && nodeIds.has(edge.source) && nodeIds.has(edge.target)
    );

    return {
      version: 1,
      roomId: validated.data.roomId,
      nodes: validated.data.nodes as CanvasNode[],
      edges: cleanEdges as CanvasEdge[],
      updatedAt: validated.data.updatedAt,
    };
  } catch {
    return null;
  }
}
