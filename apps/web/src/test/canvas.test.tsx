import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalCanvasAdapter } from '../features/canvas/adapters/LocalCanvasAdapter';
import { Canvas } from '../features/canvas/components/Canvas/Canvas';
import { useCanvasUiStore } from '../features/canvas/state/canvasStore';
import type { DiagramNodeData, StickyNodeData } from '../features/canvas/types/canvas.types';
import {
  deserializeCanvasSnapshot,
  serializeCanvasSnapshot,
} from '../features/canvas/utils/canvasSerialization';
import { createCanvasEdge, isConnectionValid } from '../features/canvas/utils/createEdge';
import { createCanvasNode } from '../features/canvas/utils/createNode';
import { WorkspacePage } from '../features/workspaces/pages/WorkspacePage';
import * as workspaceService from '../features/workspaces/services/workspace.service';
import { useAuthStore } from '../stores/auth.store';
import { useThemeStore } from '../stores/theme.store';

describe('Benclub Day 2 — Canvas Adapter, Serialization & Workflow', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCanvasUiStore.getState().reset();
    document.documentElement.setAttribute('data-theme', 'light');
    useThemeStore.setState({ theme: 'light' });
    useAuthStore.setState({
      user: {
        id: 'u1',
        name: 'Maya Lin',
        email: 'maya@benclub.dev',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      status: 'authenticated',
    });
    vi.restoreAllMocks();
  });

  it('supports node creation, updates, deletion, edge creation, edge deletion, and subscriptions', () => {
    const adapter = new LocalCanvasAdapter('ws_room_unit', { persistDraft: false });
    const listener = vi.fn();
    const unsubscribe = adapter.subscribe(listener);

    const n1 = createCanvasNode('sticky', { position: { x: 40, y: 80 }, createdBy: 'u1' });
    const n2 = createCanvasNode('diagram', { position: { x: 320, y: 80 }, createdBy: 'u1' });

    adapter.addNode(n1);
    adapter.addNode(n2);
    expect(adapter.getSnapshot().nodes).toHaveLength(2);
    expect(listener).toHaveBeenCalledTimes(2);

    adapter.updateNode(n1.id, {
      position: { x: 100, y: 120 },
      data: { content: 'Capture offline edits', tone: 'sage' },
      style: { tone: 'sage' },
    });

    const updatedN1 = adapter.getSnapshot().nodes.find((n) => n.id === n1.id)!;
    expect(updatedN1.position).toEqual({ x: 100, y: 120 });
    expect((updatedN1.data as StickyNodeData).content).toBe('Capture offline edits');
    expect((updatedN1.data as StickyNodeData).tone).toBe('sage');

    const edge = createCanvasEdge({ source: n1.id, target: n2.id, label: 'syncs to' });
    adapter.addEdge(edge);
    expect(adapter.getSnapshot().edges).toHaveLength(1);
    expect(adapter.getSnapshot().edges[0].label).toBe('syncs to');

    adapter.deleteEdges([edge.id]);
    expect(adapter.getSnapshot().edges).toHaveLength(0);

    // Re-add edge then verify deleting a connected node removes attached edges
    adapter.addEdge(edge);
    adapter.deleteNodes([n1.id]);
    expect(adapter.getSnapshot().nodes).toHaveLength(1);
    expect(adapter.getSnapshot().edges).toHaveLength(0);

    unsubscribe();
    const countBefore = listener.mock.calls.length;
    adapter.addNode(createCanvasNode('text', { position: { x: 0, y: 0 } }));
    expect(listener).toHaveBeenCalledTimes(countBefore);
    adapter.dispose();
  });

  it('rejects self-connections and duplicate handle connections', () => {
    const adapter = new LocalCanvasAdapter('ws_room_conn', { persistDraft: false });
    const a = createCanvasNode('diagram', { position: { x: 0, y: 0 } });
    const b = createCanvasNode('diagram', { position: { x: 260, y: 0 } });
    adapter.addNodes([a, b]);

    // Self-connection rejected
    const selfEdge = createCanvasEdge({ source: a.id, target: a.id });
    expect(isConnectionValid(selfEdge, [])).toBe(false);
    adapter.addEdge(selfEdge);
    expect(adapter.getSnapshot().edges).toHaveLength(0);

    // Valid connection accepted
    const validEdge = createCanvasEdge({
      source: a.id,
      target: b.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    });
    adapter.addEdge(validEdge);
    expect(adapter.getSnapshot().edges).toHaveLength(1);

    // Duplicate handle connection rejected
    const dupEdge = createCanvasEdge({
      source: a.id,
      target: b.id,
      sourceHandle: 'right',
      targetHandle: 'left',
    });
    expect(isConnectionValid(dupEdge, adapter.getSnapshot().edges)).toBe(false);
    adapter.addEdge(dupEdge);
    expect(adapter.getSnapshot().edges).toHaveLength(1);
    adapter.dispose();
  });

  it('serializes and deserializes snapshots cleanly while rejecting invalid or orphaned data', () => {
    const adapter = new LocalCanvasAdapter('ws_room_serial', { persistDraft: false });
    const n1 = createCanvasNode('sticky', { position: { x: 10, y: 20 } });
    const n2 = createCanvasNode('shape', { position: { x: 200, y: 40 }, shapeKind: 'circle' });
    adapter.addNodes([n1, n2]);
    adapter.addEdge(createCanvasEdge({ source: n1.id, target: n2.id }));

    const serialized = serializeCanvasSnapshot(adapter.getSnapshot());
    const restored = deserializeCanvasSnapshot(serialized);
    expect(restored).not.toBeNull();
    expect(restored!.roomId).toBe('ws_room_serial');
    expect(restored!.nodes).toHaveLength(2);
    expect(restored!.edges).toHaveLength(1);

    // Malformed JSON returns null
    expect(deserializeCanvasSnapshot('{bad json')).toBeNull();
    expect(deserializeCanvasSnapshot(JSON.stringify({ version: 99 }))).toBeNull();

    // Orphaned edges pointing to missing nodes are stripped defensively
    const withOrphan = JSON.parse(serialized);
    withOrphan.edges.push({
      id: 'edge_orphan',
      source: n1.id,
      target: 'node_missing',
      type: 'smoothstep',
    });
    const cleaned = deserializeCanvasSnapshot(JSON.stringify(withOrphan));
    expect(cleaned!.edges).toHaveLength(1);
    adapter.dispose();
  });

  it('executes the full 7-step Day 2 board workflow with undo/redo verification', () => {
    const adapter = new LocalCanvasAdapter('ws_room_workflow', { persistDraft: false });

    // 1. Create three sticky notes
    const s1 = createCanvasNode('sticky', { position: { x: 40, y: 60 }, tone: 'butter' });
    const s2 = createCanvasNode('sticky', { position: { x: 300, y: 60 }, tone: 'sage' });
    const s3 = createCanvasNode('sticky', { position: { x: 560, y: 60 }, tone: 'clay' });
    adapter.addNode(s1);
    adapter.addNode(s2);
    adapter.addNode(s3);

    // 2. Edit their contents
    adapter.updateNode(s1.id, { data: { content: 'Auth & Sessions' } });
    adapter.updateNode(s2.id, { data: { content: 'React Flow Canvas' } });
    adapter.updateNode(s3.id, { data: { content: 'Yjs CRDT Sync' } });

    // 3. Move their positions
    adapter.updateNode(s1.id, { position: { x: 80, y: 120 } });
    adapter.updateNode(s2.id, { position: { x: 360, y: 120 } });
    adapter.updateNode(s3.id, { position: { x: 640, y: 120 } });

    // 4. Connect two notes
    const edge = createCanvasEdge({ source: s1.id, target: s2.id, label: 'leads to' });
    adapter.addEdge(edge);

    // 5. Create a diagram node
    const diagram = createCanvasNode('diagram', { position: { x: 360, y: 320 } });
    adapter.addNode(diagram);
    adapter.updateNode(diagram.id, {
      data: { title: 'Canvas Adapter', description: 'Decouples React Flow from Yjs' },
    });

    // 6. Delete a selected object (s3)
    adapter.deleteNodes([s3.id]);

    // 7. Verify remaining canvas state
    const finalSnap = adapter.getSnapshot();
    expect(finalSnap.nodes).toHaveLength(3);
    expect(finalSnap.nodes.map((n) => n.id)).toEqual(expect.arrayContaining([s1.id, s2.id, diagram.id]));
    expect(finalSnap.nodes.find((n) => n.id === s1.id)!.position).toEqual({ x: 80, y: 120 });
    expect((finalSnap.nodes.find((n) => n.id === diagram.id)!.data as DiagramNodeData).title).toBe(
      'Canvas Adapter'
    );
    expect(finalSnap.edges).toHaveLength(1);
    expect(finalSnap.edges[0].source).toBe(s1.id);
    expect(finalSnap.edges[0].target).toBe(s2.id);

    // Undo restores s3; redo deletes s3 again
    expect(adapter.undo()).toBe(true);
    expect(adapter.getSnapshot().nodes).toHaveLength(4);
    expect(adapter.redo()).toBe(true);
    expect(adapter.getSnapshot().nodes).toHaveLength(3);
    adapter.dispose();
  });

  it('handles toolbar creation, multi-selection, duplicate, delete, and keyboard shortcuts safely', async () => {
    const adapter = new LocalCanvasAdapter('ws_room_ui', { persistDraft: false });

    render(<Canvas roomId="ws_room_ui" currentUserId="u1" adapter={adapter} />);

    // Empty state renders initially
    expect(screen.getByText('Blank canvas')).toBeInTheDocument();

    // Create objects via toolbar
    const toolbar = screen.getByLabelText('Canvas toolbar');
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Add sticky note' }));
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Add diagram node' }));
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Add rectangle' }));

    expect(adapter.getSnapshot().nodes).toHaveLength(3);
    expect(screen.queryByText('Blank canvas')).not.toBeInTheDocument();

    // Ctrl+A selects all nodes
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    expect(useCanvasUiStore.getState().selectedNodeIds).toHaveLength(3);
    expect(screen.getByText('3 selected')).toBeInTheDocument();

    // Ctrl+D duplicates selected nodes (3 -> 6)
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
    expect(adapter.getSnapshot().nodes).toHaveLength(6);

    // Delete removes the 3 newly selected duplicated nodes (6 -> 3)
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(adapter.getSnapshot().nodes).toHaveLength(3);

    // Ctrl+Z undoes deletion (3 -> 6)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(adapter.getSnapshot().nodes).toHaveLength(6);

    // Ctrl+Shift+Z redoes deletion (6 -> 3)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(adapter.getSnapshot().nodes).toHaveLength(3);

    // Keyboard shortcuts must NOT delete nodes while typing in an input/textarea
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    const tempInput = document.createElement('textarea');
    document.body.appendChild(tempInput);
    tempInput.focus();
    fireEvent.keyDown(tempInput, { key: 'Backspace', bubbles: true });
    expect(adapter.getSnapshot().nodes).toHaveLength(3);

    // Escape clears selection
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(useCanvasUiStore.getState().selectedNodeIds).toHaveLength(0);
    });

    document.body.removeChild(tempInput);
    adapter.dispose();
  });

  it('mounts the interactive canvas inside WorkspacePage in both light and dark themes', async () => {
    vi.spyOn(workspaceService, 'getWorkspace').mockResolvedValueOnce({
      id: 'ws_1',
      name: 'System Architecture',
      description: 'Interactive Day 2 canvas',
      ownerId: 'u1',
      collaborationRoomId: 'ws_room_page_test',
      role: 'owner',
      memberCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      members: [
        {
          id: 'm1',
          userId: 'u1',
          name: 'Maya Lin',
          email: 'maya@benclub.dev',
          role: 'owner',
          joinedAt: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/workspaces/ws_1']}>
        <Routes>
          <Route path="/workspaces/:id" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('System Architecture')).toBeInTheDocument();
    expect(await screen.findByTestId('benclub-canvas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Workspaces' })).toBeInTheDocument();

    // Switch theme to dark and verify canvas remains mounted
    fireEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByTestId('benclub-canvas')).toBeInTheDocument();
  });
});
