import { Background, BackgroundVariant } from '@xyflow/react';

export function CanvasBackground() {
  return (
    <Background
      variant={BackgroundVariant.Dots}
      gap={20}
      size={1.25}
      color="var(--color-canvas-dot)"
    />
  );
}
