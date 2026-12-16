import { memo, useEffect, useRef, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useCanvasUiStore } from '../../state/canvasStore';
import type { DiagramNodeData } from '../../types/canvas.types';
import { useCanvasActions } from '../Canvas/CanvasContext';
import { RemoteSelectionIndicator } from '../../../collaboration/components/RemoteSelectionIndicator';
import { NodeHandles } from '../CanvasNode/NodeHandles';
import styles from '../../styles/CanvasNodes.module.scss';

export const DiagramNode = memo(function DiagramNode({ id, data, selected }: NodeProps) {
  const diagramData = data as unknown as DiagramNodeData;
  const { updateNode, checkpoint } = useCanvasActions();
  const editingNodeId = useCanvasUiStore((s) => s.editingNodeId);
  const setEditingNodeId = useCanvasUiStore((s) => s.setEditingNodeId);

  const isEditing = editingNodeId === id;
  const [titleDraft, setTitleDraft] = useState(diagramData.title);
  const [descDraft, setDescDraft] = useState(diagramData.description);
  const titleRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTitleDraft(diagramData.title);
    setDescDraft(diagramData.description);
  }, [diagramData.title, diagramData.description]);

  useEffect(() => {
    if (isEditing && titleRef.current) {
      titleRef.current.focus();
      titleRef.current.select();
    }
  }, [isEditing]);

  const commitDraft = () => {
    const trimmedTitle = titleDraft.trim() || 'Untitled component';
    if (trimmedTitle !== diagramData.title || descDraft !== diagramData.description) {
      updateNode(id, {
        data: {
          title: trimmedTitle,
          description: descDraft,
        },
      });
    }
    if (editingNodeId === id) {
      setEditingNodeId(null);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`${styles.nodeRoot} ${styles.diagramHandlesAlways} ${selected ? styles.nodeSelected : ''}`}
      onDoubleClick={() => setEditingNodeId(id)}
      data-testid={`canvas-node-diagram-${id}`}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={180}
        minHeight={92}
        onResizeStart={() => checkpoint()}
      />
      <NodeHandles />
      <RemoteSelectionIndicator nodeId={id} />

      <div
        className={styles.diagram}
        onBlur={(e) => {
          if (isEditing && containerRef.current && !containerRef.current.contains(e.relatedTarget as Node)) {
            commitDraft();
          }
        }}
      >
        <span className={styles.diagramTag}>{diagramData.tag || 'Node'}</span>

        {isEditing ? (
          <>
            <input
              ref={titleRef}
              type="text"
              className={`${styles.diagramTitleInput} nodrag nopan nowheel`}
              value={titleDraft}
              aria-label="Diagram node title"
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Enter') {
                  e.stopPropagation();
                  commitDraft();
                }
              }}
            />
            <textarea
              className={`${styles.diagramDescInput} nodrag nopan nowheel`}
              value={descDraft}
              aria-label="Diagram node description"
              placeholder="Add description"
              onChange={(e) => setDescDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  commitDraft();
                }
              }}
            />
          </>
        ) : (
          <>
            <div className={styles.diagramTitle}>{diagramData.title}</div>
            {diagramData.description && (
              <div className={styles.diagramDesc}>{diagramData.description}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
});
