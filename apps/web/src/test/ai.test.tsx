import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { AIAssistantPanel } from '../features/ai/components/AIAssistantPanel';
import * as aiService from '../features/ai/services/ai.service';
import type { AIOperationResult } from '../features/ai/types/ai.types';
import { computeCanvasRevision } from '../features/canvas/utils/canvasRevision';
import { createCanvasNode } from '../features/canvas/utils/createNode';
import { YjsCanvasAdapter } from '../features/collaboration/adapters/YjsCanvasAdapter';
import { ApiClientError } from '../lib/api-client';

function buildRoadmapResponse(revision: string): AIOperationResult {
  return {
    operation: 'roadmap',
    workspaceId: 'ws_1',
    canvasRevision: revision,
    generatedAt: '2026-12-16T12:00:00.000Z',
    model: 'gemini-2.5-flash',
    meta: {
      contextSource: 'active-room',
      nodeCount: 2,
      edgeCount: 0,
      durationMs: 420,
      attempts: 1,
    },
    data: {
      title: 'MVP Delivery Roadmap',
      overview: 'Phased roadmap grounded in brainstorming notes.',
      phases: [
        {
          id: 'phase-1',
          title: 'Phase 1 — Foundation',
          description: 'Authentication and workspace setup',
          tasks: [
            {
              id: 'task-1',
              title: 'Build session authentication',
              description: 'HttpOnly cookie session and CSRF middleware',
              priority: 'high',
              suggestedOrder: 1,
              dependencies: [],
              sourceNodeIds: ['n_seed_1'],
              grounded: 'direct',
            },
          ],
        },
      ],
      assumptions: ['MongoDB is provisioned'],
      canvasProposal: {
        proposalId: 'prop_rm_1234',
        title: 'MVP Delivery Roadmap',
        summary: 'Phased roadmap grounded in brainstorming notes.',
        nodes: [
          {
            id: 'node_ai_phase1',
            type: 'text',
            position: { x: 420, y: 80 },
            dimensions: { width: 256, height: 68 },
            data: { content: 'Phase 1 — Foundation' },
          },
          {
            id: 'node_ai_task1',
            type: 'diagram',
            position: { x: 420, y: 180 },
            dimensions: { width: 256, height: 122 },
            data: {
              title: 'Build session authentication',
              description: 'HttpOnly cookie session and CSRF middleware',
              tag: 'HIGH · #1',
            },
          },
        ],
        edges: [
          {
            id: 'edge_ai_1',
            source: 'node_ai_phase1',
            target: 'node_ai_task1',
            sourceHandle: null,
            targetHandle: null,
            type: 'smoothstep',
            label: 'includes',
          },
        ],
      },
    },
  };
}

describe('Benclub Day 5 — Frontend AI Assistant Panel & Preview-Before-Apply', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.documentElement.setAttribute('data-theme', 'light');
  });

  function createSeededAdapter() {
    const doc = new Y.Doc();
    const adapter = new YjsCanvasAdapter('ws_room_ai_test', doc);
    const seed = createCanvasNode('sticky', { position: { x: 80, y: 80 }, tone: 'butter' });
    seed.id = 'n_seed_1';
    adapter.addNode(seed);
    adapter.checkpoint();
    return { doc, adapter };
  }

  it('previews generated roadmap without mutating canvas, applies in one undoable Yjs transaction, and prevents duplicate apply', async () => {
    const { doc, adapter } = createSeededAdapter();
    const initialRevision = computeCanvasRevision(adapter.getSnapshot());
    const response = buildRoadmapResponse(initialRevision);

    const runSpy = vi
      .spyOn(aiService, 'runAIOperation')
      .mockResolvedValue(response);
    const onClose = vi.fn();

    render(
      <AIAssistantPanel
        workspaceId="ws_1"
        currentUserId="user_maya"
        adapter={adapter}
        onClose={onClose}
      />
    );

    // Privacy notice is visible before invoking Gemini
    expect(
      screen.getByText(/Canvas content is sent to Gemini only when you run an operation/i)
    ).toBeInTheDocument();

    // Trigger roadmap generation
    fireEvent.click(screen.getByRole('button', { name: /Generate$/i }));

    await waitFor(() => {
      expect(screen.getByText('MVP Delivery Roadmap')).toBeInTheDocument();
    });

    expect(runSpy).toHaveBeenCalledTimes(1);

    // Preview-before-apply invariant: canvas still only has the 1 seed node!
    expect(adapter.getSnapshot().nodes).toHaveLength(1);
    expect(adapter.getSnapshot().edges).toHaveLength(0);

    // Approve & apply inserts all proposed nodes and edges atomically
    const applyButton = screen.getByRole('button', { name: /Approve & apply/i });
    fireEvent.click(applyButton);

    expect(adapter.getSnapshot().nodes).toHaveLength(3);
    expect(adapter.getSnapshot().edges).toHaveLength(1);

    // Duplicate apply is prevented
    const appliedButton = screen.getByRole('button', { name: /Applied to canvas/i });
    expect(appliedButton).toBeDisabled();
    fireEvent.click(appliedButton);
    expect(adapter.getSnapshot().nodes).toHaveLength(3);

    // Single Undo reverses the entire AI insertion cleanly
    let undone = false;
    act(() => {
      undone = adapter.undo();
    });
    expect(undone).toBe(true);
    expect(adapter.getSnapshot().nodes).toHaveLength(1);
    expect(adapter.getSnapshot().edges).toHaveLength(0);

    // Close button invokes callback
    fireEvent.click(screen.getByRole('button', { name: /Close assistant/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    adapter.dispose();
    doc.destroy();
  });

  it('discards preview without modifying canvas', async () => {
    const { doc, adapter } = createSeededAdapter();
    const rev = computeCanvasRevision(adapter.getSnapshot());
    vi.spyOn(aiService, 'runAIOperation').mockResolvedValue(buildRoadmapResponse(rev));

    render(
      <AIAssistantPanel
        workspaceId="ws_1"
        currentUserId="user_maya"
        adapter={adapter}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Generate$/i }));
    await waitFor(() => {
      expect(screen.getByText('MVP Delivery Roadmap')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    expect(screen.queryByText('MVP Delivery Roadmap')).not.toBeInTheDocument();
    expect(adapter.getSnapshot().nodes).toHaveLength(1);

    adapter.dispose();
    doc.destroy();
  });

  it('detects stale canvas context when canvas changes while previewing and blocks silent apply', async () => {
    const { doc, adapter } = createSeededAdapter();
    const revBefore = computeCanvasRevision(adapter.getSnapshot());
    vi.spyOn(aiService, 'runAIOperation').mockResolvedValue(buildRoadmapResponse(revBefore));

    render(
      <AIAssistantPanel
        workspaceId="ws_1"
        currentUserId="user_maya"
        adapter={adapter}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Generate$/i }));
    await waitFor(() => {
      expect(screen.getByText('MVP Delivery Roadmap')).toBeInTheDocument();
    });

    // Simulate a collaborator editing the canvas while preview is open
    act(() => {
      adapter.addNode(createCanvasNode('sticky', { position: { x: 220, y: 220 } }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Canvas changed since generation/i)).toBeInTheDocument();
    });

    const applyButton = screen.getByRole('button', { name: /Approve & apply/i });
    expect(applyButton).toBeDisabled();
    expect(screen.getByRole('button', { name: /Regenerate/i })).toBeInTheDocument();

    adapter.dispose();
    doc.destroy();
  });

  it('shows honest loading state, handles API errors cleanly, and recovers via Retry', async () => {
    const { doc, adapter } = createSeededAdapter();
    const rev = computeCanvasRevision(adapter.getSnapshot());

    let resolveSecond!: (val: AIOperationResult) => void;
    const secondPromise = new Promise<AIOperationResult>((resolve) => {
      resolveSecond = resolve;
    });

    const runSpy = vi
      .spyOn(aiService, 'runAIOperation')
      .mockRejectedValueOnce(
        new ApiClientError(504, 'The AI request timed out before completing.', undefined, 'AI_TIMEOUT')
      )
      .mockReturnValueOnce(secondPromise);

    render(
      <AIAssistantPanel
        workspaceId="ws_1"
        currentUserId="user_maya"
        adapter={adapter}
        onClose={vi.fn()}
      />
    );

    // Switch operation tabs
    fireEvent.click(screen.getByRole('tab', { name: /Summary/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate$/i }));

    await waitFor(() => {
      expect(screen.getByText('Request timed out')).toBeInTheDocument();
    });

    // Retry shows loading state and disables duplicate submits
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/Running summary/i);
    expect(runSpy).toHaveBeenCalledTimes(2);

    resolveSecond(buildRoadmapResponse(rev));
    await waitFor(() => {
      expect(screen.getByText('MVP Delivery Roadmap')).toBeInTheDocument();
    });

    adapter.dispose();
    doc.destroy();
  });

  it('renders cleanly in both light and dark themes', () => {
    const { doc, adapter } = createSeededAdapter();

    document.documentElement.setAttribute('data-theme', 'dark');
    const { rerender } = render(
      <AIAssistantPanel
        workspaceId="ws_1"
        currentUserId="user_maya"
        adapter={adapter}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByTestId('ai-assistant-panel')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Roadmap/i })).toHaveAttribute('aria-selected', 'true');

    document.documentElement.setAttribute('data-theme', 'light');
    rerender(
      <AIAssistantPanel
        workspaceId="ws_1"
        currentUserId="user_maya"
        adapter={adapter}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('ai-assistant-panel')).toBeInTheDocument();

    adapter.dispose();
    doc.destroy();
  });
});
