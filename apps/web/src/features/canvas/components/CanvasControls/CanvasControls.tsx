import { Maximize2, Minus, Plus } from 'lucide-react';
import styles from '../../styles/CanvasToolbar.module.scss';

interface CanvasControlsProps {
  zoom: number;
  nodeCount: number;
  edgeCount: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
}

export function CanvasControls({
  zoom,
  nodeCount,
  edgeCount,
  onZoomIn,
  onZoomOut,
  onFitView,
}: CanvasControlsProps) {
  const zoomPercent = Math.round(zoom * 100);
  const totalItems = nodeCount + edgeCount;

  return (
    <div className={styles.controlsBar} role="toolbar" aria-label="Viewport controls">
      <button
        type="button"
        className={styles.controlButton}
        onClick={onZoomOut}
        aria-label="Zoom out"
        title="Zoom out"
      >
        <Minus size={15} strokeWidth={1.5} aria-hidden="true" />
      </button>

      <span className={styles.zoomReadout} aria-live="polite">
        {zoomPercent}%
      </span>

      <button
        type="button"
        className={styles.controlButton}
        onClick={onZoomIn}
        aria-label="Zoom in"
        title="Zoom in"
      >
        <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
      </button>

      <div className={styles.controlsDivider} role="separator" />

      <button
        type="button"
        className={styles.controlButton}
        onClick={onFitView}
        aria-label="Fit view"
        title="Fit view"
      >
        <Maximize2 size={15} strokeWidth={1.5} aria-hidden="true" />
      </button>

      <div className={`${styles.controlsDivider} ${styles.itemCountDivider}`} role="separator" />

      <span className={styles.itemCount}>
        {totalItems} {totalItems === 1 ? 'item' : 'items'}
      </span>
    </div>
  );
}
