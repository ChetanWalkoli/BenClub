import type {
  CanvasNode,
  CanvasNodeType,
  CanvasPosition,
  DiagramNodeData,
  ShapeKind,
  ShapeNodeData,
  StickyNodeData,
  StickyTone,
  TextNodeData,
} from '../types/canvas.types';

function createStableId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface CreateNodeOptions {
  position: CanvasPosition;
  createdBy?: string;
  tone?: StickyTone;
  shapeKind?: ShapeKind;
}

export function createCanvasNode(type: CanvasNodeType, options: CreateNodeOptions): CanvasNode {
  const now = new Date().toISOString();
  const base = {
    id: createStableId('node'),
    position: {
      x: Math.round(options.position.x),
      y: Math.round(options.position.y),
    },
    createdAt: now,
    updatedAt: now,
    ...(options.createdBy ? { createdBy: options.createdBy } : {}),
  };

  switch (type) {
    case 'sticky': {
      const tone: StickyTone = options.tone ?? 'butter';
      const data: StickyNodeData = {
        content: 'New note',
        tone,
      };
      return {
        ...base,
        type: 'sticky',
        dimensions: { width: 224, height: 152 },
        data,
        style: { tone },
      };
    }
    case 'text': {
      const data: TextNodeData = {
        content: 'Double-click to edit text',
      };
      return {
        ...base,
        type: 'text',
        dimensions: { width: 240, height: 68 },
        data,
      };
    }
    case 'diagram': {
      const data: DiagramNodeData = {
        title: 'Untitled component',
        description: 'Describe responsibility or state',
        tag: 'Module',
      };
      return {
        ...base,
        type: 'diagram',
        dimensions: { width: 236, height: 112 },
        data,
      };
    }
    case 'shape': {
      const shapeKind: ShapeKind = options.shapeKind ?? 'rectangle';
      const data: ShapeNodeData = {
        shapeKind,
        label: '',
      };
      return {
        ...base,
        type: 'shape',
        dimensions: shapeKind === 'circle' ? { width: 136, height: 136 } : { width: 184, height: 112 },
        data,
      };
    }
  }
}

export function duplicateCanvasNodes(
  nodes: CanvasNode[],
  createdBy?: string,
  offset = { x: 32, y: 32 }
): { duplicatedNodes: CanvasNode[]; idMap: Map<string, string> } {
  const now = new Date().toISOString();
  const idMap = new Map<string, string>();

  const duplicatedNodes = nodes.map((node) => {
    const nextId = createStableId('node');
    idMap.set(node.id, nextId);

    return {
      ...node,
      id: nextId,
      position: {
        x: Math.round(node.position.x + offset.x),
        y: Math.round(node.position.y + offset.y),
      },
      dimensions: { ...node.dimensions },
      data: { ...node.data },
      style: node.style ? { ...node.style } : undefined,
      createdAt: now,
      updatedAt: now,
      createdBy: createdBy ?? node.createdBy,
    };
  });

  return { duplicatedNodes, idMap };
}
