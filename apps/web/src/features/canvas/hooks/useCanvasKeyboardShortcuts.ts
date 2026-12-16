import { useEffect } from 'react';
import type { CanvasTool } from '../types/canvas.types';

export interface CanvasShortcutHandlers {
  onDelete: () => void;
  onSelectAll: () => void;
  onDuplicate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClearSelection: () => void;
  onSetTool?: (tool: CanvasTool) => void;
  onQuickAdd?: (kind: 'sticky' | 'text' | 'diagram' | 'rectangle' | 'circle') => void;
  disabled?: boolean;
}

export function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return target.isContentEditable;
}

export function useCanvasKeyboardShortcuts(handlers: CanvasShortcutHandlers): void {
  useEffect(() => {
    if (handlers.disabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const editingText = isTextEditingTarget(event.target) || isTextEditingTarget(document.activeElement);

      if (event.key === 'Escape') {
        if (editingText && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        handlers.onClearSelection();
        return;
      }

      // Never intercept typing, text deletion, or text clipboard shortcuts inside form fields
      if (editingText) {
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'a') {
        event.preventDefault();
        handlers.onSelectAll();
        return;
      }

      if (mod && key === 'd') {
        event.preventDefault();
        handlers.onDuplicate();
        return;
      }

      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handlers.onRedo();
        } else {
          handlers.onUndo();
        }
        return;
      }

      if (mod && key === 'y') {
        event.preventDefault();
        handlers.onRedo();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        handlers.onDelete();
        return;
      }

      // Single-key tool & quick-add shortcuts (only when no modifier keys are held)
      if (!mod && !event.altKey) {
        if (key === 'v') {
          handlers.onSetTool?.('select');
        } else if (key === 'h') {
          handlers.onSetTool?.('pan');
        } else if (key === 's') {
          handlers.onQuickAdd?.('sticky');
        } else if (key === 't') {
          handlers.onQuickAdd?.('text');
        } else if (key === 'd') {
          handlers.onQuickAdd?.('diagram');
        } else if (key === 'r') {
          handlers.onQuickAdd?.('rectangle');
        } else if (key === 'o') {
          handlers.onQuickAdd?.('circle');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers]);
}
