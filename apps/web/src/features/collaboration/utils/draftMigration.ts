import type { CanvasSnapshot } from '../../canvas/types/canvas.types';
import { deserializeCanvasSnapshot } from '../../canvas/utils/canvasSerialization';

const DAY2_DRAFT_PREFIX = 'benclub:day2-draft:';

export function readDay2LocalDraft(roomId: string): CanvasSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${DAY2_DRAFT_PREFIX}${roomId}`);
    if (!raw) return null;
    const parsed = deserializeCanvasSnapshot(raw);
    if (!parsed || (parsed.nodes.length === 0 && parsed.edges.length === 0)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearDay2LocalDraft(roomId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${DAY2_DRAFT_PREFIX}${roomId}`);
  } catch {
    // ignore storage errors
  }
}
