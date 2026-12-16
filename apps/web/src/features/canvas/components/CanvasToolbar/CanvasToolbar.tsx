import {
  Circle,
  Hand,
  MousePointer2,
  Redo2,
  Square,
  StickyNote,
  Type,
  Undo2,
  Workflow,
} from 'lucide-react';
import type { CanvasTool } from '../../types/canvas.types';
import styles from '../../styles/CanvasToolbar.module.scss';

export type QuickAddKind = 'sticky' | 'text' | 'diagram' | 'rectangle' | 'circle';

interface CanvasToolbarProps {
  activeTool: CanvasTool;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: CanvasTool) => void;
  onAddObject: (kind: QuickAddKind) => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function CanvasToolbar({
  activeTool,
  canUndo,
  canRedo,
  onSelectTool,
  onAddObject,
  onUndo,
  onRedo,
}: CanvasToolbarProps) {
  return (
    <aside className={styles.toolbarRail} aria-label="Canvas toolbar">
      <div className={styles.toolGroup} role="group" aria-label="Interaction mode">
        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === 'select' ? styles.toolButtonActive : ''}`}
          onClick={() => onSelectTool('select')}
          aria-pressed={activeTool === 'select'}
          aria-label="Select tool"
          title="Select (V)"
        >
          <MousePointer2 size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`${styles.toolButton} ${activeTool === 'pan' ? styles.toolButtonActive : ''}`}
          onClick={() => onSelectTool('pan')}
          aria-pressed={activeTool === 'pan'}
          aria-label="Pan tool"
          title="Pan (H)"
        >
          <Hand size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.divider} role="separator" />

      <div className={styles.toolGroup} role="group" aria-label="Add canvas objects">
        <button
          type="button"
          className={styles.toolButton}
          onClick={() => onAddObject('sticky')}
          aria-label="Add sticky note"
          title="Sticky note (S)"
        >
          <StickyNote size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.toolButton}
          onClick={() => onAddObject('text')}
          aria-label="Add text block"
          title="Text block (T)"
        >
          <Type size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.toolButton}
          onClick={() => onAddObject('diagram')}
          aria-label="Add diagram node"
          title="Diagram node (D)"
        >
          <Workflow size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.toolButton}
          onClick={() => onAddObject('rectangle')}
          aria-label="Add rectangle"
          title="Rectangle (R)"
        >
          <Square size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.toolButton}
          onClick={() => onAddObject('circle')}
          aria-label="Add circle"
          title="Circle (O)"
        >
          <Circle size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.divider} role="separator" />

      <div className={styles.toolGroup} role="group" aria-label="History">
        <button
          type="button"
          className={styles.toolButton}
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.toolButton}
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
        >
          <Redo2 size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
