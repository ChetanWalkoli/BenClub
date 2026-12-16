import { memo, useEffect, useRef, useState } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useCanvasUiStore } from '../../state/canvasStore';
import type { StickyNodeData, StickyTone } from '../../types/canvas.types';
import { useCanvasActions } from '../Canvas/CanvasContext';
import { RemoteSelectionIndicator } from '../../../collaboration/components/RemoteSelectionIndicator';
import { NodeHandles } from '../CanvasNode/NodeHandles';
import styles from '../../styles/CanvasNodes.module.scss';

const TONE_CLASS: Record<StickyTone, string> = {
  butter: styles.stickyButter,
  sage: styles.stickySage,
  clay: styles.stickyClay,
  stone: styles.stickyStone,
};

export const StickyNoteNode = memo(function StickyNoteNode({ id, data, selected }: NodeProps) {
  const noteData = data as unknown as StickyNodeData;
  const { updateNode, checkpoint } = useCanvasActions();
  const editingNodeId = useCanvasUiStore((s) => s.editingNodeId);
  const setEditingNodeId = useCanvasUiStore((s) => s.setEditingNodeId);

  const isEditing = editingNodeId === id;
  const [draft, setDraft] = useState(noteData.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setDraft(noteData.content);
  }, [noteData.content]);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  const commitDraft = () => {
    if (draft !== noteData.content) {
      updateNode(id, { data: { content: draft } });
    }
    if (editingNodeId === id) {
      setEditingNodeId(null);
    }
  };

  const toneClass = TONE_CLASS[noteData.tone] ?? styles.stickyButter;

  return (
    <div
      className={`${styles.nodeRoot} ${selected ? styles.nodeSelected : ''}`}
      onDoubleClick={() => setEditingNodeId(id)}
      data-testid={`canvas-node-sticky-${id}`}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={140}
        minHeight={104}
        onResizeStart={() => checkpoint()}
      />
      <NodeHandles />
      <RemoteSelectionIndicator nodeId={id} />

      <div className={`${styles.sticky} ${toneClass}`}>
        <div className={styles.stickyHeader}>
          <span className={styles.stickyMeta}>Sticky note</span>
        </div>

        {isEditing ? (
          <textarea
            ref={textareaRef}
            className={`${styles.stickyTextarea} nodrag nopan nowheel`}
            value={draft}
            aria-label="Sticky note content"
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
          <div className={styles.stickyContent}>{noteData.content || 'Double-click to write'}</div>
        )}
      </div>
    </div>
  );
});
