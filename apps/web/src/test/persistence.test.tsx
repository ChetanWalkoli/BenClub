import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import type { StickyNodeData } from '../features/canvas/types/canvas.types';
import { createCanvasEdge } from '../features/canvas/utils/createEdge';
import { createCanvasNode } from '../features/canvas/utils/createNode';
import { YjsCanvasAdapter } from '../features/collaboration/adapters/YjsCanvasAdapter';
import { ConnectionStatus } from '../features/collaboration/components/ConnectionStatus';

describe('Benclub Day 4 — Client IndexedDB Persistence & Status UI', () => {
  it('persists nodes, edges, and text edits in IndexedDB across doc destroy and reload', async () => {
    const roomId = `ws_idb_roundtrip_${Date.now()}`;
    const dbKey = `benclub:doc:${roomId}`;

    // Session 1: Create sticky note, diagram node, edit text, connect them
    const doc1 = new Y.Doc();
    const idb1 = new IndexeddbPersistence(dbKey, doc1);
    await idb1.whenSynced;

    const adapter1 = new YjsCanvasAdapter(roomId, doc1);
    const sticky = createCanvasNode('sticky', { position: { x: 80, y: 120 }, tone: 'sage' });
    const diagram = createCanvasNode('diagram', { position: { x: 360, y: 120 } });
    adapter1.addNodes([sticky, diagram]);
    adapter1.updateNode(sticky.id, {
      position: { x: 140, y: 160 },
      data: { content: 'Saved in IndexedDB offline' },
    });
    const edge = createCanvasEdge({ source: sticky.id, target: diagram.id, label: 'persists' });
    adapter1.addEdge(edge);

    // Allow microtask IndexedDB transaction commit
    await new Promise((r) => setTimeout(r, 80));

    adapter1.dispose();
    await idb1.destroy();
    doc1.destroy();

    // Session 2: Fresh Y.Doc with same roomId restores all edits from IndexedDB
    const doc2 = new Y.Doc();
    const idb2 = new IndexeddbPersistence(dbKey, doc2);
    await idb2.whenSynced;

    const adapter2 = new YjsCanvasAdapter(roomId, doc2);
    const restored = adapter2.getSnapshot();

    expect(restored.nodes).toHaveLength(2);
    expect(restored.edges).toHaveLength(1);
    const restoredSticky = restored.nodes.find((n) => n.id === sticky.id)!;
    expect(restoredSticky.position).toEqual({ x: 140, y: 160 });
    expect((restoredSticky.data as StickyNodeData).content).toBe('Saved in IndexedDB offline');
    expect((restoredSticky.data as StickyNodeData).tone).toBe('sage');
    expect(restored.edges[0].label).toBe('persists');

    adapter2.dispose();
    await idb2.destroy();
    doc2.destroy();
  });

  it('isolates IndexedDB local documents between different workspace rooms', async () => {
    const roomA = `ws_idb_roomA_${Date.now()}`;
    const roomB = `ws_idb_roomB_${Date.now()}`;

    const docA = new Y.Doc();
    const idbA = new IndexeddbPersistence(`benclub:doc:${roomA}`, docA);
    await idbA.whenSynced;
    const adapterA = new YjsCanvasAdapter(roomA, docA);
    adapterA.addNode(createCanvasNode('sticky', { position: { x: 10, y: 10 } }));
    await new Promise((r) => setTimeout(r, 60));

    const docB = new Y.Doc();
    const idbB = new IndexeddbPersistence(`benclub:doc:${roomB}`, docB);
    await idbB.whenSynced;
    const adapterB = new YjsCanvasAdapter(roomB, docB);

    expect(adapterA.getSnapshot().nodes).toHaveLength(1);
    expect(adapterB.getSnapshot().nodes).toHaveLength(0);

    adapterA.dispose();
    adapterB.dispose();
    await idbA.destroy();
    await idbB.destroy();
    docA.destroy();
    docB.destroy();
  });

  it('renders accurate distinct states for local, network sync, and server durability', () => {
    const { rerender } = render(
      <ConnectionStatus
        status="loading-local"
        localPersistenceStatus="loading"
        serverPersistenceStatus="idle"
      />
    );
    expect(screen.getByText('Loading local data')).toBeInTheDocument();

    rerender(
      <ConnectionStatus
        status="disconnected"
        localPersistenceStatus="ready"
        serverPersistenceStatus="idle"
      />
    );
    expect(screen.getByText('Offline · Local')).toBeInTheDocument();

    rerender(
      <ConnectionStatus
        status="synced"
        localPersistenceStatus="ready"
        serverPersistenceStatus="saving"
      />
    );
    expect(screen.getByText('Synced · Saving')).toBeInTheDocument();

    rerender(
      <ConnectionStatus
        status="synced"
        localPersistenceStatus="ready"
        serverPersistenceStatus="saved"
        lastSavedAt={new Date().toISOString()}
      />
    );
    expect(screen.getByText('Saved to server')).toBeInTheDocument();

    rerender(
      <ConnectionStatus
        status="synced"
        localPersistenceStatus="ready"
        serverPersistenceStatus="error"
        persistenceError="MongoDB timeout"
      />
    );
    expect(screen.getByText('Persistence error')).toBeInTheDocument();
  });
});
