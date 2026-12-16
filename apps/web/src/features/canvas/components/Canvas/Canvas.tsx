import { useCallback, useMemo, useRef, type PointerEvent } from 'react';
import {
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type NodeTypes,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { StickyNote, Workflow } from 'lucide-react';
import { Button } from '../../../../components/ui';
import { RemoteCursors } from '../../../collaboration/components/RemoteCursors';
import { useAwareness } from '../../../collaboration/hooks/useAwareness';
import type { CanvasStateAdapter } from '../../adapters/CanvasStateAdapter';
import { useCanvas } from '../../hooks/useCanvas';
import { useCanvasKeyboardShortcuts } from '../../hooks/useCanvasKeyboardShortcuts';
import { useCanvasUiStore } from '../../state/canvasStore';
import type { StickyTone } from '../../types/canvas.types';
import { CanvasBackground } from '../CanvasBackground/CanvasBackground';
import { CanvasControls } from '../CanvasControls/CanvasControls';
import { CanvasToolbar, type QuickAddKind } from '../CanvasToolbar/CanvasToolbar';
import { DiagramNode } from '../DiagramNode/DiagramNode';
import { SelectionToolbar } from '../SelectionToolbar/SelectionToolbar';
import { ShapeNode } from '../ShapeNode/ShapeNode';
import { StickyNoteNode } from '../StickyNoteNode/StickyNoteNode';
import { TextNode } from '../TextNode/TextNode';
import { CanvasActionsProvider } from './CanvasContext';
import styles from '../../styles/Canvas.module.scss';

// Defined at module scope so React Flow never remounts custom node components on re-render
const nodeTypes: NodeTypes = {
  sticky: StickyNoteNode,
  text: TextNode,
  diagram: DiagramNode,
  shape: ShapeNode,
};

export interface CanvasProps {
  roomId: string;
  currentUserId?: string;
  adapter?: CanvasStateAdapter;
  shortcutsDisabled?: boolean;
}

function CanvasInner({ roomId, currentUserId, adapter, shortcutsDisabled = false }: CanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const reactFlow = useReactFlow();

  const activeTool = useCanvasUiStore((s) => s.activeTool);
  const setActiveTool = useCanvasUiStore((s) => s.setActiveTool);
  const zoom = useCanvasUiStore((s) => s.zoom);
  const setZoom = useCanvasUiStore((s) => s.setZoom);
  const { updateLocalCursor } = useAwareness();

  const {
    snapshot,
    flowNodes,
    flowEdges,
    selectedNodes,
    selectedEdges,
    canUndo,
    canRedo,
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
  } = useCanvas({ roomId, currentUserId, adapter });

  const getViewportCenterFlowPosition = useCallback(() => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { x: 160, y: 140 };
    }
    const center = reactFlow.screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
    return {
      x: center.x - 110,
      y: center.y - 68,
    };
  }, [reactFlow]);

  const handleAddObject = useCallback(
    (kind: QuickAddKind) => {
      const position = getViewportCenterFlowPosition();
      setActiveTool('select');

      switch (kind) {
        case 'sticky':
          addNodeAt('sticky', position, { tone: 'butter' });
          break;
        case 'text':
          addNodeAt('text', position);
          break;
        case 'diagram':
          addNodeAt('diagram', position);
          break;
        case 'rectangle':
          addNodeAt('shape', position, { shapeKind: 'rectangle' });
          break;
        case 'circle':
          addNodeAt('shape', position, { shapeKind: 'circle' });
          break;
      }
    },
    [addNodeAt, getViewportCenterFlowPosition, setActiveTool]
  );

  const handleChangeStickyTone = useCallback(
    (tone: StickyTone) => {
      for (const node of selectedNodes) {
        if (node.type === 'sticky') {
          updateNode(node.id, { data: { tone }, style: { tone } });
        }
      }
    },
    [selectedNodes, updateNode]
  );

  const handleMove = useCallback(
    (_event: unknown, viewport: Viewport) => {
      setZoom(viewport.zoom);
    },
    [setZoom]
  );

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const flowPos = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      updateLocalCursor({ x: flowPos.x, y: flowPos.y });
    },
    [reactFlow, updateLocalCursor]
  );

  const handlePointerLeave = useCallback(() => {
    updateLocalCursor(null);
  }, [updateLocalCursor]);

  const shortcutHandlers = useMemo(
    () => ({
      onDelete: deleteSelected,
      onSelectAll: selectAll,
      onDuplicate: duplicateSelected,
      onUndo: undo,
      onRedo: redo,
      onClearSelection: clearSelection,
      onSetTool: setActiveTool,
      onQuickAdd: handleAddObject,
      disabled: shortcutsDisabled,
    }),
    [
      deleteSelected,
      selectAll,
      duplicateSelected,
      undo,
      redo,
      clearSelection,
      setActiveTool,
      handleAddObject,
      shortcutsDisabled,
    ]
  );

  useCanvasKeyboardShortcuts(shortcutHandlers);

  const actionsContextValue = useMemo(
    () => ({
      updateNode,
      checkpoint,
    }),
    [updateNode, checkpoint]
  );

  const isPanMode = activeTool === 'pan';

  return (
    <CanvasActionsProvider value={actionsContextValue}>
      <div
        ref={hostRef}
        className={styles.canvasHost}
        data-testid="benclub-canvas"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <CanvasToolbar
          activeTool={activeTool}
          canUndo={canUndo}
          canRedo={canRedo}
          onSelectTool={setActiveTool}
          onAddObject={handleAddObject}
          onUndo={undo}
          onRedo={redo}
        />

        <SelectionToolbar
          selectedNodes={selectedNodes}
          selectedEdges={selectedEdges}
          onChangeStickyTone={handleChangeStickyTone}
          onUpdateEdgeLabel={updateEdgeLabel}
          onDuplicate={duplicateSelected}
          onDelete={deleteSelected}
        />

        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={validateConnection}
          onNodeDragStart={() => checkpoint()}
          onNodeDragStop={() => checkpoint()}
          onPaneClick={() => clearSelection()}
          onMove={handleMove}
          connectionMode={ConnectionMode.Loose}
          selectionOnDrag={!isPanMode}
          selectionMode={SelectionMode.Partial}
          panOnDrag={isPanMode ? true : [1, 2]}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          minZoom={0.25}
          maxZoom={2.5}
          deleteKeyCode={null}
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          proOptions={{ hideAttribution: true }}
        >
          <CanvasBackground />
          <RemoteCursors />
        </ReactFlow>

        {snapshot.nodes.length === 0 && (
          <div className={styles.emptyOverlay}>
            <div className={styles.emptyCard}>
              <h2 className={styles.emptyTitle}>Blank canvas</h2>
              <p className={styles.emptyCopy}>
                Add sticky notes, text blocks, diagram nodes, or shapes to start organizing ideas.
              </p>
              <div className={styles.emptyActions}>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<StickyNote size={15} strokeWidth={1.5} />}
                  onClick={() => handleAddObject('sticky')}
                >
                  Add sticky note
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Workflow size={15} strokeWidth={1.5} />}
                  onClick={() => handleAddObject('diagram')}
                >
                  Add diagram node
                </Button>
              </div>
              <div className={styles.emptyHints}>
                <span>
                  <kbd className={styles.keycap}>S</kbd>Sticky
                </span>
                <span>
                  <kbd className={styles.keycap}>D</kbd>Diagram
                </span>
                <span>
                  <kbd className={styles.keycap}>T</kbd>Text
                </span>
              </div>
            </div>
          </div>
        )}

        <CanvasControls
          zoom={zoom}
          nodeCount={snapshot.nodes.length}
          edgeCount={snapshot.edges.length}
          onZoomIn={() => void reactFlow.zoomIn({ duration: 160 })}
          onZoomOut={() => void reactFlow.zoomOut({ duration: 160 })}
          onFitView={() =>
            void reactFlow.fitView({
              padding: { left: 0.14, right: 0.08, top: 0.14, bottom: 0.14 },
              maxZoom: 1,
              duration: 200,
            })
          }
        />
      </div>
    </CanvasActionsProvider>
  );
}

export function Canvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
