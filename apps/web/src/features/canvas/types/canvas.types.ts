export type CanvasNodeType = 'sticky' | 'text' | 'diagram' | 'shape';

export type StickyTone = 'butter' | 'sage' | 'clay' | 'stone';
export type ShapeKind = 'rectangle' | 'circle';
export type CanvasEdgeType = 'smoothstep' | 'straight' | 'bezier';

export interface CanvasPosition {
  x: number;
  y: number;
}

export interface CanvasDimensions {
  width: number;
  height: number;
}

export interface StickyNodeData {
  content: string;
  tone: StickyTone;
}

export interface TextNodeData {
  content: string;
}

export interface DiagramNodeData {
  title: string;
  description: string;
  tag?: string;
}

export interface ShapeNodeData {
  shapeKind: ShapeKind;
  label: string;
}

export type CanvasNodeData =
  | StickyNodeData
  | TextNodeData
  | DiagramNodeData
  | ShapeNodeData;

export interface CanvasNodeStyle {
  tone?: StickyTone;
  accentBorder?: boolean;
}

/**
 * Shared, serializable canvas node document record.
 * Designed to map 1:1 into a Yjs Y.Map<nodeId, Y.Map> entry in Day 3.
 * Transient UI fields (selection, dragging, hover, editing) are intentionally excluded.
 */
export interface CanvasNode<TData extends CanvasNodeData = CanvasNodeData> {
  id: string;
  type: CanvasNodeType;
  position: CanvasPosition;
  dimensions: CanvasDimensions;
  data: TData;
  style?: CanvasNodeStyle;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export type StickyCanvasNode = CanvasNode<StickyNodeData> & { type: 'sticky' };
export type TextCanvasNode = CanvasNode<TextNodeData> & { type: 'text' };
export type DiagramCanvasNode = CanvasNode<DiagramNodeData> & { type: 'diagram' };
export type ShapeCanvasNode = CanvasNode<ShapeNodeData> & { type: 'shape' };

export interface CanvasEdgeStyle {
  dashed?: boolean;
}

/**
 * Shared, serializable canvas edge document record.
 * Designed to map 1:1 into a Yjs Y.Map<edgeId, Y.Map> entry in Day 3.
 */
export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type: CanvasEdgeType;
  label?: string;
  style?: CanvasEdgeStyle;
}

export interface CanvasSnapshot {
  version: 1;
  roomId: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  updatedAt: string;
}

export interface CanvasNodePatch {
  position?: CanvasPosition;
  dimensions?: CanvasDimensions;
  data?: Partial<StickyNodeData & TextNodeData & DiagramNodeData & ShapeNodeData>;
  style?: Partial<CanvasNodeStyle>;
}

export interface CanvasEdgePatch {
  source?: string;
  target?: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  type?: CanvasEdgeType;
  label?: string;
  style?: CanvasEdgeStyle;
}

export type CanvasTool = 'select' | 'pan';
