import type {
  CanvasSnapshot,
  DiagramNodeData,
  ShapeNodeData,
  StickyNodeData,
  TextNodeData,
} from '../types/canvas.types';

/**
 * Deterministic dual-32-bit FNV-1a hex fingerprint matching backend `CanvasContextService`.
 * Used to detect whether the collaborative canvas changed while an AI preview was generating.
 */
function dualFnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }

  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `rev_${p1}${p2}`;
}

export function computeCanvasRevision(
  snapshot: Pick<CanvasSnapshot, 'nodes' | 'edges'>
): string {
  const canonicalNodes = [...snapshot.nodes]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((node) => {
      const base = {
        id: node.id,
        type: node.type,
        x: Math.round(node.position.x),
        y: Math.round(node.position.y),
      };
      switch (node.type) {
        case 'sticky': {
          const data = node.data as StickyNodeData;
          return { ...base, content: data.content, tone: data.tone };
        }
        case 'text': {
          const data = node.data as TextNodeData;
          return { ...base, content: data.content };
        }
        case 'diagram': {
          const data = node.data as DiagramNodeData;
          return {
            ...base,
            title: data.title,
            description: data.description,
            tag: data.tag ?? '',
          };
        }
        case 'shape': {
          const data = node.data as ShapeNodeData;
          return { ...base, shapeKind: data.shapeKind, label: data.label };
        }
      }
    });

  const canonicalEdges = [...snapshot.edges]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: edge.type,
      label: edge.label ?? '',
    }));

  return dualFnv1aHex(JSON.stringify({ nodes: canonicalNodes, edges: canonicalEdges }));
}
