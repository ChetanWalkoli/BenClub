import { memo, useEffect, useRef, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useCanvasUiStore } from '../../state/canvasStore';
import type { TextNodeData } from '../../types/canvas.types';
import { useCanvasActions } from '../Canvas/CanvasContext';
import { RemoteSelectionIndicator } from '../../../collaboration/components/RemoteSelectionIndicator';
import { NodeHandles } from '../CanvasNode/NodeHandles';
import styles from '../../styles/CanvasNodes.module.scss';

export const TextNode = memo(function TextNode({ id, data, selected }: NodeProps) {
  const textData = data as unknown as TextNodeData;
  const { updateNode, checkpoint } = useCanvasActions();
  const editingNodeId = useCanvasUiStore((s) => s.editingNodeId);
  const setEditingNodeId = useCanvasUiStore((s) => s.setEditingNodeId);

  const isEditing = editingNodeId === id;
  const [draft, setDraft] = useState(textData.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(textData.content);
  }, [textData.content]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const commitDraft = () => {
    if (draft !== textData.content) {
      updateNode(id, { data: { content: draft } });
    }
    if (editingNodeId === id) {
      setEditingNodeId(null);
    }
  };

  return (
    <div
      className={`${styles.nodeRoot} ${selected ? styles.nodeSelected : ''}`}
      onDoubleClick={() => setEditingNodeId(id)}
      data-testid={`canvas-node-text-${id}`}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={120}
        minHeight={44}
        onResizeStart={() => checkpoint()}
      />
      <NodeHandles />
      <RemoteSelectionIndicator nodeId={id} />

      <div className={styles.textNode}>
        {isEditing ? (
          <textarea
            ref={textareaRef}
            className={`${styles.textInput} nodrag nopan nowheel`}
            value={draft}
            aria-label="Text block content"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                commitDraft();
              }
            }}
          />
        ) : (
          <div
            className={`${styles.textDisplay} ${!textData.content ? styles.textPlaceholder : ''}`}
          >
            {textData.content || 'Double-click to edit text'}
          </div>
        )}
      </div>
    </div>
  );
});
