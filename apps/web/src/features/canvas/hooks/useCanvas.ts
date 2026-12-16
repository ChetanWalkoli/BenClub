import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import {
  MarkerType,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import type { CanvasStateAdapter } from '../adapters/CanvasStateAdapter';
import { LocalCanvasAdapter } from '../adapters/LocalCanvasAdapter';
import { useCanvasUiStore } from '../state/canvasStore';
import type {
  CanvasEdge,
  CanvasNode,
  CanvasNodePatch,
  CanvasNodeType,
  CanvasPosition,
  ShapeKind,
  StickyTone,
} from '../types/canvas.types';
import { createCanvasEdge, isConnectionValid } from '../utils/createEdge';
import { createCanvasNode, duplicateCanvasNodes } from '../utils/createNode';

export interface UseCanvasOptions {
  roomId: string;
  currentUserId?: string;
  adapter?: CanvasStateAdapter;
}

export function useCanvas({ roomId, currentUserId, adapter: providedAdapter }: UseCanvasOptions) {
  const ownedAdapterRef = useRef<LocalCanvasAdapter | null>(null);
  const cascadeOffsetRef = useRef(0);

  const adapter = useMemo<CanvasStateAdapter>(() => {
    if (providedAdapter) {
      return providedAdapter;
    }
    const local = new LocalCanvasAdapter(roomId, { persistDraft: true });
    ownedAdapterRef.current = local;
    return local;
  }, [providedAdapter, roomId]);

  useEffect(() => {
    useCanvasUiStore.getState().reset();
    return () => {
      if (ownedAdapterRef.current && ownedAdapterRef.current === adapter) {
        ownedAdapterRef.current.dispose();
        ownedAdapterRef.current = null;
      }
    };
  }, [adapter]);

  const snapshot = useSyncExternalStore(
    useCallback((listener) => adapter.subscribe(listener), [adapter]),
    useCallback(() => adapter.getSnapshot(), [adapter])
  );

  const selectedNodeIds = useCanvasUiStore((s) => s.selectedNodeIds);
  const selectedEdgeIds = useCanvasUiStore((s) => s.selectedEdgeIds);
  const setSelection = useCanvasUiStore((s) => s.setSelection);
  const clearSelection = useCanvasUiStore((s) => s.clearSelection);
  const setEditingNodeId = useCanvasUiStore((s) => s.setEditingNodeId);

  const selectedNodeSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const selectedEdgeSet = useMemo(() => new Set(selectedEdgeIds), [selectedEdgeIds]);

  // Project shared document nodes into React Flow nodes (injecting transient selection only here)
  const flowNodes = useMemo<Node[]>(
    () =>
      snapshot.nodes.map((node) => ({
        id: node.id,
        type: node.type,
        position: node.position,
        width: node.dimensions.width,
        height: node.dimensions.height,
        style: {
          width: node.dimensions.width,
          height: node.dimensions.height,
        },
        data: node.data as unknown as Record<string, unknown>,
        selected: selectedNodeSet.has(node.id),
      })),
    [snapshot.nodes, selectedNodeSet]
  );

  // Project shared document edges into React Flow edges
  const flowEdges = useMemo<Edge[]>(
    () =>
      snapshot.edges.map((edge) => {
        const isSelected = selectedEdgeSet.has(edge.id);
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: edge.sourceHandle ?? undefined,
          targetHandle: edge.targetHandle ?? undefined,
          type: edge.type,
          label: edge.label || undefined,
          selected: isSelected,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 14,
            height: 14,
            color: isSelected ? 'var(--color-accent)' : 'var(--color-text-muted)',
          },
          style: {
            stroke: isSelected ? 'var(--color-accent)' : 'var(--color-text-muted)',
            strokeWidth: isSelected ? 2 : 1.5,
            strokeDasharray: edge.style?.dashed ? '5 4' : undefined,
          },
        };
      }),
    [snapshot.edges, selectedEdgeSet]
  );

  const addNodeAt = useCallback(
    (
      type: CanvasNodeType,
      position: CanvasPosition,
      options?: { tone?: StickyTone; shapeKind?: ShapeKind; select?: boolean }
    ): CanvasNode => {
      const step = (cascadeOffsetRef.current % 6) * 24;
      cascadeOffsetRef.current += 1;

      const node = createCanvasNode(type, {
        position: { x: position.x + step, y: position.y + step },
        createdBy: currentUserId,
        tone: options?.tone,
        shapeKind: options?.shapeKind,
      });

      adapter.addNode(node);
      if (options?.select !== false) {
        setSelection([node.id], []);
      }
      return node;
    },
    [adapter, currentUserId, setSelection]
  );

  const updateNode = useCallback(
    (id: string, changes: CanvasNodePatch) => {
      adapter.updateNode(id, changes);
    },
    [adapter]
  );

  const checkpoint = useCallback(() => {
    adapter.checkpoint();
  }, [adapter]);

  const onNodesChange: OnNodesChange<Node> = useCallback(
    (changes) => {
      const positionUpdates: Array<{ id: string; changes: CanvasNodePatch }> = [];
      const dimensionUpdates: Array<{ id: string; changes: CanvasNodePatch }> = [];
      const removals: string[] = [];
      let selectionChanged = false;
      const nextSelected = new Set(useCanvasUiStore.getState().selectedNodeIds);

      for (const change of changes) {
        switch (change.type) {
          case 'position':
            if (change.position) {
              positionUpdates.push({
                id: change.id,
                changes: {
                  position: {
                    x: Math.round(change.position.x),
                    y: Math.round(change.position.y),
                  },
                },
              });
            }
            break;
          case 'dimensions':
            if (change.dimensions && change.resizing) {
              dimensionUpdates.push({
                id: change.id,
                changes: {
                  dimensions: {
                    width: Math.max(80, Math.round(change.dimensions.width)),
                    height: Math.max(48, Math.round(change.dimensions.height)),
                  },
                },
              });
            }
            break;
          case 'select':
            selectionChanged = true;
            if (change.selected) nextSelected.add(change.id);
            else nextSelected.delete(change.id);
            break;
          case 'remove':
            removals.push(change.id);
            break;
          default:
            break;
        }
      }

      if (positionUpdates.length > 0) {
        adapter.updateNodes(positionUpdates, { recordHistory: false });
      }
      if (dimensionUpdates.length > 0) {
        adapter.updateNodes(dimensionUpdates, { recordHistory: false });
      }
      if (removals.length > 0) {
        adapter.deleteNodes(removals);
        for (const id of removals) nextSelected.delete(id);
        selectionChanged = true;
      }
      if (selectionChanged) {
        const currentEdges = useCanvasUiStore.getState().selectedEdgeIds;
        setSelection(Array.from(nextSelected), currentEdges);
      }
    },
    [adapter, setSelection]
  );

  const onEdgesChange: OnEdgesChange<Edge> = useCallback(
    (changes) => {
      const removals: string[] = [];
      let selectionChanged = false;
      const nextSelected = new Set(useCanvasUiStore.getState().selectedEdgeIds);

      for (const change of changes) {
        if (change.type === 'select') {
          selectionChanged = true;
          if (change.selected) nextSelected.add(change.id);
          else nextSelected.delete(change.id);
        } else if (change.type === 'remove') {
          removals.push(change.id);
        }
      }

      if (removals.length > 0) {
        adapter.deleteEdges(removals);
        for (const id of removals) nextSelected.delete(id);
        selectionChanged = true;
      }

      if (selectionChanged) {
        const currentNodes = useCanvasUiStore.getState().selectedNodeIds;
        setSelection(currentNodes, Array.from(nextSelected));
      }
    },
    [adapter, setSelection]
  );

  const validateConnection = useCallback(
    (connection: Connection | Edge): boolean => {
      return isConnectionValid(
        {
          source: connection.source ?? '',
          target: connection.target ?? '',
          sourceHandle: connection.sourceHandle ?? null,
          targetHandle: connection.targetHandle ?? null,
        },
        adapter.getSnapshot().edges
      );
    },
    [adapter]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (!validateConnection(connection)) return;

      const edge = createCanvasEdge({
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? null,
        targetHandle: connection.targetHandle ?? null,
      });
      adapter.addEdge(edge);
      setSelection([], [edge.id]);
    },
    [adapter, validateConnection, setSelection]
  );

  const deleteSelected = useCallback(() => {
    const { selectedNodeIds: nodeIds, selectedEdgeIds: edgeIds } = useCanvasUiStore.getState();
    if (nodeIds.length === 0 && edgeIds.length === 0) return;

    if (nodeIds.length > 0) {
      adapter.deleteNodes(nodeIds);
    }
    if (edgeIds.length > 0) {
      adapter.deleteEdges(edgeIds);
    }
    clearSelection();
  }, [adapter, clearSelection]);

  const selectAll = useCallback(() => {
    const current = adapter.getSnapshot();
    setSelection(
      current.nodes.map((n) => n.id),
      current.edges.map((e) => e.id)
    );
  }, [adapter, setSelection]);

  const duplicateSelected = useCallback(() => {
    const { selectedNodeIds: nodeIds } = useCanvasUiStore.getState();
    if (nodeIds.length === 0) return;

    const current = adapter.getSnapshot();
    const idSet = new Set(nodeIds);
    const toDuplicate = current.nodes.filter((n) => idSet.has(n.id));
    if (toDuplicate.length === 0) return;

    const { duplicatedNodes, idMap } = duplicateCanvasNodes(toDuplicate, currentUserId);
    adapter.addNodes(duplicatedNodes);

    // Preserve edges whose endpoints were both duplicated
    const edgesToCopy: CanvasEdge[] = current.edges
      .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
      .map((edge) =>
        createCanvasEdge({
          source: idMap.get(edge.source)!,
          target: idMap.get(edge.target)!,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          type: edge.type,
          label: edge.label,
        })
      );

    for (const edge of edgesToCopy) {
      adapter.addEdge(edge, { recordHistory: false });
    }

    setSelection(
      duplicatedNodes.map((n) => n.id),
      edgesToCopy.map((e) => e.id)
    );
  }, [adapter, currentUserId, setSelection]);

  const updateEdgeLabel = useCallback(
    (edgeId: string, label: string) => {
      adapter.updateEdge(edgeId, { label });
    },
    [adapter]
  );

  const undo = useCallback(() => {
    if (adapter.undo()) {
      setEditingNodeId(null);
    }
  }, [adapter, setEditingNodeId]);

  const redo = useCallback(() => {
    if (adapter.redo()) {
      setEditingNodeId(null);
    }
  }, [adapter, setEditingNodeId]);

  const selectedNodes = useMemo(
    () => snapshot.nodes.filter((n) => selectedNodeSet.has(n.id)),
    [snapshot.nodes, selectedNodeSet]
  );

  const selectedEdges = useMemo(
    () => snapshot.edges.filter((e) => selectedEdgeSet.has(e.id)),
    [snapshot.edges, selectedEdgeSet]
  );

  return {
    adapter,
    snapshot,
    flowNodes,
    flowEdges,
    selectedNodes,
    selectedEdges,
    canUndo: adapter.canUndo(),
    canRedo: adapter.canRedo(),
    addNodeAt,
    updateNode,
    updateEdgeLabel,
    checkpoint,
    onNodesChange,
    onEdgesChange,
    onConnect,
    validateConnection,
    deleteSelected,
    selectAll,
    duplicateSelected,
    clearSelection,
    undo,
    redo,
  };
}
