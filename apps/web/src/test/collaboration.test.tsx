import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { DiagramNodeData, StickyNodeData } from '../features/canvas/types/canvas.types';
import {
  deserializeCanvasSnapshot,
  serializeCanvasSnapshot,
} from '../features/canvas/utils/canvasSerialization';
import { createCanvasEdge } from '../features/canvas/utils/createEdge';
import { createCanvasNode } from '../features/canvas/utils/createNode';
import {
  YjsCanvasAdapter,
  applyMinimalTextDiff,
} from '../features/collaboration/adapters/YjsCanvasAdapter';

function syncDocs(docA: Y.Doc, docB: Y.Doc): void {
  const updateA = Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB));
  const updateB = Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA));
  Y.applyUpdate(docB, updateA, 'remote-sync');
  Y.applyUpdate(docA, updateB, 'remote-sync');
}

describe('Benclub Day 3 — YjsCanvasAdapter & Collaboration Unit Tests', () => {
  it('supports CRUD, observer subscriptions, orphan edge cleanup, and snapshot serialization', () => {
    const doc = new Y.Doc();
    const adapter = new YjsCanvasAdapter('ws_unit_1', doc);
    const listener = vi.fn();
    const unsubscribe = adapter.subscribe(listener);

    const n1 = createCanvasNode('sticky', { position: { x: 40, y: 60 }, tone: 'butter' });
    const n2 = createCanvasNode('diagram', { position: { x: 300, y: 60 } });
    adapter.addNodes([n1, n2]);

    expect(adapter.getSnapshot().nodes).toHaveLength(2);
    expect(listener).toHaveBeenCalled();

    adapter.updateNode(n1.id, {
      position: { x: 100, y: 120 },
      data: { content: 'Collaborative note', tone: 'sage' },
    });

    const updated = adapter.getSnapshot().nodes.find((n) => n.id === n1.id)!;
    expect(updated.position).toEqual({ x: 100, y: 120 });
    expect((updated.data as StickyNodeData).content).toBe('Collaborative note');
    expect((updated.data as StickyNodeData).tone).toBe('sage');

    const edge = createCanvasEdge({ source: n1.id, target: n2.id, label: 'connects' });
    adapter.addEdge(edge);
    adapter.updateEdge(edge.id, { label: 'streams to' });
    expect(adapter.getSnapshot().edges[0].label).toBe('streams to');

    // Serialization round-trip + binary Yjs state encoding
    const serialized = serializeCanvasSnapshot(adapter.getSnapshot());
    const parsed = deserializeCanvasSnapshot(serialized);
    expect(parsed?.nodes).toHaveLength(2);
    expect(parsed?.edges).toHaveLength(1);
    expect(adapter.encodeStateAsUpdate().byteLength).toBeGreaterThan(0);

    // Deleting a node removes attached edges
    adapter.deleteNodes([n1.id]);
    expect(adapter.getSnapshot().nodes).toHaveLength(1);
    expect(adapter.getSnapshot().edges).toHaveLength(0);

    unsubscribe();
    const callCount = listener.mock.calls.length;
    adapter.addNode(createCanvasNode('text', { position: { x: 10, y: 10 } }));
    expect(listener).toHaveBeenCalledTimes(callCount);

    adapter.dispose();
    doc.destroy();
  });

  it('tracks only local transaction origins in Y.UndoManager and never undoes remote edits', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const adapterA = new YjsCanvasAdapter('ws_undo_1', docA);
    const adapterB = new YjsCanvasAdapter('ws_undo_1', docB);

    const nodeA = createCanvasNode('sticky', { position: { x: 20, y: 20 } });
    adapterA.addNode(nodeA);
    adapterA.checkpoint();
    syncDocs(docA, docB);

    const nodeB = createCanvasNode('diagram', { position: { x: 260, y: 20 } });
    adapterB.addNode(nodeB);
    syncDocs(docA, docB);

    expect(adapterA.getSnapshot().nodes).toHaveLength(2);
    expect(adapterA.canUndo()).toBe(true);

    // Client A undoes its own local node creation — Client B's node must stay intact
    expect(adapterA.undo()).toBe(true);
    syncDocs(docA, docB);

    expect(adapterA.getSnapshot().nodes.map((n) => n.id)).toEqual([nodeB.id]);
    expect(adapterB.getSnapshot().nodes.map((n) => n.id)).toEqual([nodeB.id]);

    // Client A redoes its local node creation
    expect(adapterA.redo()).toBe(true);
    syncDocs(docA, docB);
    expect(adapterA.getSnapshot().nodes).toHaveLength(2);

    adapterA.dispose();
    adapterB.dispose();
    docA.destroy();
    docB.destroy();
  });

  it('merges concurrent Y.Text edits and property updates across replicas without data loss', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const adapterA = new YjsCanvasAdapter('ws_text_1', docA);
    const adapterB = new YjsCanvasAdapter('ws_text_1', docB);

    const diagram = createCanvasNode('diagram', { position: { x: 50, y: 50 } });
    adapterA.addNode(diagram);
    adapterA.updateNode(diagram.id, {
      data: { title: 'Sync Engine', description: 'Handles updates' },
    });
    syncDocs(docA, docB);

    // Concurrent edits while disconnected: A edits prefix & x, B edits suffix & y
    adapterA.updateNode(diagram.id, {
      position: { x: 180, y: 50 },
      data: { title: 'Core Sync Engine' },
    });
    adapterB.updateNode(diagram.id, {
      position: { x: 50, y: 220 },
      data: { title: 'Sync Engine v2' },
    });

    syncDocs(docA, docB);

    const finalA = adapterA.getSnapshot().nodes[0];
    const finalB = adapterB.getSnapshot().nodes[0];

    expect((finalA.data as DiagramNodeData).title).toBe('Core Sync Engine v2');
    expect((finalB.data as DiagramNodeData).title).toBe('Core Sync Engine v2');
    expect(finalA.position).toEqual(finalB.position);

    // Verify minimal diff helper directly
    const yText = adapterA.getNodeYText(diagram.id, 'description')!;
    applyMinimalTextDiff(yText, 'Handles binary updates');
    expect(yText.toString()).toBe('Handles binary updates');

    adapterA.dispose();
    adapterB.dispose();
    docA.destroy();
    docB.destroy();
  });

  it('imports Day 2 local drafts idempotently only into empty shared rooms', () => {
    const doc = new Y.Doc();
    const adapter = new YjsCanvasAdapter('ws_migrate_1', doc);

    const draftNode = createCanvasNode('sticky', { position: { x: 10, y: 20 } });
    const draftSnapshot = {
      version: 1 as const,
      roomId: 'ws_migrate_1',
      nodes: [draftNode],
      edges: [],
      updatedAt: '2026-12-16T10:00:00.000Z',
    };

    // First import into empty room succeeds
    expect(adapter.importSnapshotIfEmpty(draftSnapshot)).toBe(true);
    expect(adapter.getSnapshot().nodes).toHaveLength(1);

    // Repeat import is a no-op (no duplicate objects)
    expect(adapter.importSnapshotIfEmpty(draftSnapshot)).toBe(false);
    expect(adapter.getSnapshot().nodes).toHaveLength(1);

    // Deleting the node and attempting re-import with same draft key is still rejected
    adapter.deleteNodes([draftNode.id]);
    expect(adapter.importSnapshotIfEmpty(draftSnapshot)).toBe(false);
    expect(adapter.getSnapshot().nodes).toHaveLength(0);

    adapter.dispose();
    doc.destroy();
  });
});
