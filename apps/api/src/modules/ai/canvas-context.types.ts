export type AICanvasNodeType = 'sticky' | 'text' | 'diagram' | 'shape';
export type AIStickyTone = 'butter' | 'sage' | 'clay' | 'stone';
export type AIShapeKind = 'rectangle' | 'circle';
export type AICanvasEdgeType = 'smoothstep' | 'straight' | 'bezier';

export interface AICanvasPosition {
  x: number;
  y: number;
}

export interface AICanvasDimensions {
  width: number;
  height: number;
}

export interface AIStickyNodeContext {
  id: string;
  type: 'sticky';
  content: string;
  tone: AIStickyTone;
  position: AICanvasPosition;
  dimensions: AICanvasDimensions;
}

export interface AITextNodeContext {
  id: string;
  type: 'text';
  content: string;
  position: AICanvasPosition;
  dimensions: AICanvasDimensions;
}

export interface AIDiagramNodeContext {
  id: string;
  type: 'diagram';
  title: string;
  description: string;
  tag?: string;
  position: AICanvasPosition;
  dimensions: AICanvasDimensions;
}

export interface AIShapeNodeContext {
  id: string;
  type: 'shape';
  shapeKind: AIShapeKind;
  label: string;
  position: AICanvasPosition;
  dimensions: AICanvasDimensions;
}

export type AICanvasNodeContext =
  | AIStickyNodeContext
  | AITextNodeContext
  | AIDiagramNodeContext
  | AIShapeNodeContext;

export interface AICanvasEdgeContext {
  id: string;
  source: string;
  target: string;
  type: AICanvasEdgeType;
  label?: string;
}

export interface CanvasBoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface NormalizedCanvasContext {
  workspace: {
    id: string;
    name: string;
  };
  roomId: string;
  source: 'active-room' | 'persisted-doc';
  revision: string;
  stats: {
    nodeCount: number;
    edgeCount: number;
    totalTextChars: number;
  };
  bounds: CanvasBoundingBox | null;
  nodes: AICanvasNodeContext[];
  edges: AICanvasEdgeContext[];
}
