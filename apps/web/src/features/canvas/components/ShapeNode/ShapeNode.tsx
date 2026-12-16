import { memo, useEffect, useRef, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useCanvasUiStore } from '../../state/canvasStore';
import type { ShapeNodeData } from '../../types/canvas.types';
import { useCanvasActions } from '../Canvas/CanvasContext';
import { RemoteSelectionIndicator } from '../../../collaboration/components/RemoteSelectionIndicator';
import { NodeHandles } from '../CanvasNode/NodeHandles';
import styles from '../../styles/CanvasNodes.module.scss';

export const ShapeNode = memo(function ShapeNode({ id, data, selected }: NodeProps) {
  const shapeData = data as unknown as ShapeNodeData;
  const { updateNode, checkpoint } = useCanvasActions();
  const editingNodeId = useCanvasUiStore((s) => s.editingNodeId);
  const setEditingNodeId = useCanvasUiStore((s) => s.setEditingNodeId);

  const isEditing = editingNodeId === id;
  const [draft, setDraft] = useState(shapeData.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(shapeData.label);
  }, [shapeData.label]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commitDraft = () => {
    if (draft !== shapeData.label) {
      updateNode(id, { data: { label: draft } });
    }
    if (editingNodeId === id) {
      setEditingNodeId(null);
    }
  };

  const shapeClass =
    shapeData.shapeKind === 'circle' ? styles.shapeCircle : styles.shapeRectangle;

  return (
    <div
      className={`${styles.nodeRoot} ${selected ? styles.nodeSelected : ''}`}
      onDoubleClick={() => setEditingNodeId(id)}
      data-testid={`canvas-node-shape-${id}`}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={72}
        minHeight={72}
        keepAspectRatio={shapeData.shapeKind === 'circle'}
        onResizeStart={() => checkpoint()}
      />
      <NodeHandles />
      <RemoteSelectionIndicator nodeId={id} />

      <div className={`${styles.shapeBox} ${shapeClass}`}>
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            className={`${styles.shapeLabelInput} nodrag nopan nowheel`}
            value={draft}
            aria-label="Shape label"
            placeholder="Label"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || e.key === 'Enter') {
                e.stopPropagation();
                commitDraft();
              }
            }}
          />
        ) : (
          <span className={styles.shapeLabel}>{shapeData.label}</span>
        )}
      </div>
    </div>
  );
});
