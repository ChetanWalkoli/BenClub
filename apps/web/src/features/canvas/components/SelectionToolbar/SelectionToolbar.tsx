import { Copy, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import type { CanvasEdge, CanvasNode, StickyNodeData, StickyTone } from '../../types/canvas.types';
import styles from '../../styles/CanvasToolbar.module.scss';

interface SelectionToolbarProps {
  selectedNodes: CanvasNode[];
  selectedEdges: CanvasEdge[];
  onChangeStickyTone: (tone: StickyTone) => void;
  onUpdateEdgeLabel: (edgeId: string, label: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const STICKY_TONES: Array<{ id: StickyTone; label: string; className: string }> = [
  { id: 'butter', label: 'Butter', className: styles.swatchButter },
  { id: 'sage', label: 'Sage', className: styles.swatchSage },
  { id: 'clay', label: 'Clay', className: styles.swatchClay },
  { id: 'stone', label: 'Stone', className: styles.swatchStone },
];

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export function SelectionToolbar({
  selectedNodes,
  selectedEdges,
  onChangeStickyTone,
  onUpdateEdgeLabel,
  onDuplicate,
  onDelete,
}: SelectionToolbarProps) {
  const totalSelected = selectedNodes.length + selectedEdges.length;
  const allStickies =
    selectedNodes.length > 0 &&
    selectedEdges.length === 0 &&
    selectedNodes.every((n) => n.type === 'sticky');
  const activeStickyTone =
    allStickies && selectedNodes.length === 1
      ? (selectedNodes[0].data as StickyNodeData).tone
      : null;

  const singleEdge = selectedNodes.length === 0 && selectedEdges.length === 1 ? selectedEdges[0] : null;

  return (
    <AnimatePresence>
      {totalSelected > 0 && (
        <motion.div
          className={styles.selectionBar}
          role="toolbar"
          aria-label="Selection actions"
          initial={{ opacity: 0, y: -6, x: '-50%' }}
          animate={{ opacity: 1, y: 0, x: '-50%' }}
          exit={{ opacity: 0, y: -4, x: '-50%' }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
        >
          <span className={styles.selectionCount}>{totalSelected} selected</span>

          {allStickies && (
            <>
              <div className={styles.controlsDivider} role="separator" />
              <div className={styles.swatches} role="group" aria-label="Sticky note color">
                {STICKY_TONES.map((tone) => (
                  <button
                    key={tone.id}
                    type="button"
                    className={`${styles.swatch} ${tone.className} ${activeStickyTone === tone.id ? styles.swatchActive : ''}`}
                    onClick={() => onChangeStickyTone(tone.id)}
                    aria-label={`${tone.label} note style`}
                    title={tone.label}
                  />
                ))}
              </div>
            </>
          )}

          {singleEdge && (
            <>
              <div className={styles.controlsDivider} role="separator" />
              <input
                type="text"
                className={styles.edgeLabelInput}
                value={singleEdge.label ?? ''}
                placeholder="Edge label"
                aria-label="Connector label"
                onChange={(e) => onUpdateEdgeLabel(singleEdge.id, e.target.value)}
              />
            </>
          )}

          {selectedNodes.length > 0 && (
            <>
              <div className={styles.controlsDivider} role="separator" />
              <button
                type="button"
                className={styles.selectionAction}
                onClick={onDuplicate}
                aria-label="Duplicate selected"
                title="Duplicate (Ctrl+D)"
              >
                <Copy size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>Duplicate</span>
              </button>
            </>
          )}

          <button
            type="button"
            className={`${styles.selectionAction} ${styles.selectionActionDanger}`}
            onClick={onDelete}
            aria-label="Delete selected"
            title="Delete (Backspace / Delete)"
          >
            <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Delete</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
