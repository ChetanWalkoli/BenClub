import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiClientError } from '../../../lib/api-client';
import type { CanvasStateAdapter } from '../../canvas/adapters/CanvasStateAdapter';
import type { CanvasEdge, CanvasNode } from '../../canvas/types/canvas.types';
import { computeCanvasRevision } from '../../canvas/utils/canvasRevision';
import { runAIOperation } from '../services/ai.service';
import {
  AI_OPERATIONS,
  getProposalFromResult,
  type AIOperation,
  type AIOperationResult,
} from '../types/ai.types';

export interface AIErrorInfo {
  message: string;
  code?: string;
  status?: number;
}

export interface UseAIAssistantOptions {
  workspaceId: string;
  currentUserId: string;
  adapter: CanvasStateAdapter | null;
}

export function useAIAssistant({
  workspaceId,
  currentUserId,
  adapter,
}: UseAIAssistantOptions) {
  const [operation, setOperation] = useState<AIOperation>('roadmap');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIOperationResult | null>(null);
  const [error, setError] = useState<AIErrorInfo | null>(null);
  const [appliedProposalIds, setAppliedProposalIds] = useState<Set<string>>(() => new Set());
  const [appliedMessage, setAppliedMessage] = useState<string | null>(null);
  const [currentRevision, setCurrentRevision] = useState<string>(() =>
    adapter ? computeCanvasRevision(adapter.getSnapshot()) : ''
  );
  const [nodeCount, setNodeCount] = useState<number>(() =>
    adapter ? adapter.getSnapshot().nodes.length : 0
  );

  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastSubmittedRef = useRef<{ operation: AIOperation; prompt: string } | null>(null);

  // Track live canvas revision so stale-context detection updates immediately when anyone edits
  useEffect(() => {
    if (!adapter) {
      setCurrentRevision('');
      setNodeCount(0);
      return;
    }

    const syncFromAdapter = () => {
      const snap = adapter.getSnapshot();
      setCurrentRevision(computeCanvasRevision(snap));
      setNodeCount(snap.nodes.length);
    };

    syncFromAdapter();
    return adapter.subscribe(syncFromAdapter);
  }, [adapter]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const activeOperationDef = useMemo(
    () => AI_OPERATIONS.find((op) => op.id === operation) ?? AI_OPERATIONS[0],
    [operation]
  );

  const proposal = useMemo(() => getProposalFromResult(result), [result]);

  const isApplied = proposal ? appliedProposalIds.has(proposal.proposalId) : false;

  const isStale = Boolean(
    result &&
      !isApplied &&
      currentRevision &&
      result.canvasRevision &&
      currentRevision !== result.canvasRevision
  );

  const submit = useCallback(
    async (overrideOp?: AIOperation, overridePrompt?: string) => {
      if (inFlightRef.current) return;

      const targetOp = overrideOp ?? operation;
      const targetPrompt = (overridePrompt ?? prompt).trim();
      const opDef = AI_OPERATIONS.find((item) => item.id === targetOp);

      if (opDef?.requiresPrompt && targetPrompt.length < 3) {
        setError({
          message: 'Describe what you want generated on the canvas before running this operation.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      inFlightRef.current = true;
      setLoading(true);
      setError(null);
      setAppliedMessage(null);
      lastSubmittedRef.current = { operation: targetOp, prompt: targetPrompt };

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const nextResult = await runAIOperation(
          workspaceId,
          targetOp,
          targetPrompt,
          controller.signal
        );
        setResult(nextResult);
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        if (err instanceof ApiClientError) {
          setError({
            message: err.message,
            code: err.code,
            status: err.status,
          });
        } else {
          setError({
            message: 'Unable to complete the AI request. Try again in a moment.',
          });
        }
      } finally {
        inFlightRef.current = false;
        abortControllerRef.current = null;
        setLoading(false);
      }
    },
    [operation, prompt, workspaceId]
  );

  const retry = useCallback(() => {
    const last = lastSubmittedRef.current;
    if (last) {
      void submit(last.operation, last.prompt);
    } else {
      void submit();
    }
  }, [submit]);

  const selectOperation = useCallback((nextOp: AIOperation) => {
    setOperation(nextOp);
    setError(null);
  }, []);

  const runSuggestedPrompt = useCallback(
    (nextOp: AIOperation, suggestedPrompt: string) => {
      setOperation(nextOp);
      setPrompt(suggestedPrompt);
      void submit(nextOp, suggestedPrompt);
    },
    [submit]
  );

  const discardResult = useCallback(() => {
    setResult(null);
    setError(null);
    setAppliedMessage(null);
  }, []);

  const applyProposal = useCallback((): boolean => {
    if (!adapter || !proposal) return false;
    if (appliedProposalIds.has(proposal.proposalId)) return false;

    // Never silently apply stale proposals
    const latestRevision = computeCanvasRevision(adapter.getSnapshot());
    if (result && latestRevision !== result.canvasRevision) {
      setCurrentRevision(latestRevision);
      return false;
    }

    const now = new Date().toISOString();
    const nodes: CanvasNode[] = proposal.nodes.map((node) => ({
      id: node.id,
      type: node.type,
      position: { ...node.position },
      dimensions: { ...node.dimensions },
      data: { ...node.data } as CanvasNode['data'],
      ...(node.style ? { style: { ...node.style } } : {}),
      createdAt: now,
      updatedAt: now,
      createdBy: currentUserId,
    }));

    const edges: CanvasEdge[] = proposal.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? null,
      type: edge.type,
      ...(edge.label ? { label: edge.label } : {}),
      ...(edge.style ? { style: { ...edge.style } } : {}),
    }));

    adapter.applyBatch({ nodes, edges });

    setAppliedProposalIds((prev) => {
      const next = new Set(prev);
      next.add(proposal.proposalId);
      return next;
    });
    setAppliedMessage(
      `Added ${nodes.length} ${nodes.length === 1 ? 'object' : 'objects'} and ${edges.length} ${
        edges.length === 1 ? 'connector' : 'connectors'
      } to the canvas`
    );

    return true;
  }, [adapter, appliedProposalIds, currentUserId, proposal, result]);

  return {
    operation,
    activeOperationDef,
    prompt,
    setPrompt,
    loading,
    result,
    proposal,
    error,
    isStale,
    isApplied,
    appliedMessage,
    nodeCount,
    selectOperation,
    submit,
    retry,
    runSuggestedPrompt,
    discardResult,
    applyProposal,
  };
}
