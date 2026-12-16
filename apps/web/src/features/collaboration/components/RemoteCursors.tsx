import { useViewport } from '@xyflow/react';
import { useAwareness } from '../hooks/useAwareness';
import styles from './Collaboration.module.scss';

/**
 * Renders live remote collaborator cursors projected from React Flow coordinate space
 * into viewport screen coordinates so cursors stay accurate across pan and zoom.
 */
export function RemoteCursors() {
  const { x: vpX, y: vpY, zoom } = useViewport();
  const { remoteCursors } = useAwareness();

  if (remoteCursors.length === 0) return null;

  return (
    <div className={styles.cursorsLayer} aria-hidden="true" data-testid="remote-cursors-layer">
      {remoteCursors.map((entry) => {
        if (!entry.cursor) return null;
        const screenX = entry.cursor.x * zoom + vpX;
        const screenY = entry.cursor.y * zoom + vpY;

        return (
          <div
            key={entry.clientId}
            className={styles.remoteCursor}
            style={{
              transform: `translate3d(${screenX}px, ${screenY}px, 0)`,
            }}
            data-testid={`remote-cursor-${entry.user.id}`}
          >
            <svg width="12" height="14" viewBox="0 0 12 14" fill="none">
              <path
                d="M1 1L11 6.4L6.1 7.7L4.1 12.6L1 1Z"
                fill={entry.user.color}
                stroke="var(--color-surface)"
                strokeWidth="1.1"
              />
            </svg>
            <span
              className={styles.cursorLabel}
              style={{ backgroundColor: entry.user.color }}
            >
              {entry.user.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
