import { logger } from '../../utils/logger.js';
import type {
  AIOperationName,
  CanvasSummaryData,
  DiagramExplanationData,
} from './ai.schemas.js';
import { CanvasContextService } from './canvas-context.service.js';
import { GeminiClient, type StructuredAIProvider } from './gemini.client.js';
import { runExplainDiagramOperation } from './operations/explain-diagram.js';
import {
  runExtractTasksOperation,
  type ExtractTasksOperationResult,
} from './operations/extract-tasks.js';
import {
  runGenerateCanvasOperation,
  type CanvasProposalPayload,
} from './operations/generate-canvas.js';
import {
  runGenerateRoadmapOperation,
  type RoadmapOperationResult,
} from './operations/generate-roadmap.js';
import { runSummarizeOperation } from './operations/summarize.js';

export interface AIOperationResponse<T> {
  operation: AIOperationName;
  workspaceId: string;
  canvasRevision: string;
  generatedAt: string;
  model: string;
  data: T;
  meta: {
    contextSource: 'active-room' | 'persisted-doc';
    nodeCount: number;
    edgeCount: number;
    durationMs: number;
    attempts: number;
  };
}

export interface AIServiceOptions {
  contextService?: CanvasContextService;
  provider?: StructuredAIProvider;
}

export class AIService {
  private readonly contextService: CanvasContextService;
  private readonly provider: StructuredAIProvider;

  constructor(options: AIServiceOptions = {}) {
    this.contextService = options.contextService ?? new CanvasContextService();
    this.provider = options.provider ?? new GeminiClient();
  }

  public async summarize(
    workspaceId: string,
    userId: string,
    prompt: string
  ): Promise<AIOperationResponse<CanvasSummaryData>> {
    return this.executeOperation('summarize', workspaceId, userId, false, (context) =>
      runSummarizeOperation(this.provider, context, prompt)
    );
  }

  public async generateRoadmap(
    workspaceId: string,
    userId: string,
    prompt: string
  ): Promise<AIOperationResponse<RoadmapOperationResult>> {
    return this.executeOperation('roadmap', workspaceId, userId, false, (context) =>
      runGenerateRoadmapOperation(this.provider, context, prompt)
    );
  }

  public async explainDiagram(
    workspaceId: string,
    userId: string,
    prompt: string
  ): Promise<AIOperationResponse<DiagramExplanationData>> {
    return this.executeOperation('explain-diagram', workspaceId, userId, false, (context) =>
      runExplainDiagramOperation(this.provider, context, prompt)
    );
  }

  public async generateCanvas(
    workspaceId: string,
    userId: string,
    prompt: string
  ): Promise<AIOperationResponse<CanvasProposalPayload>> {
    return this.executeOperation('generate-canvas', workspaceId, userId, true, (context) =>
      runGenerateCanvasOperation(this.provider, context, prompt)
    );
  }

  public async extractTasks(
    workspaceId: string,
    userId: string,
    prompt: string
  ): Promise<AIOperationResponse<ExtractTasksOperationResult>> {
    return this.executeOperation('extract-tasks', workspaceId, userId, false, (context) =>
      runExtractTasksOperation(this.provider, context, prompt)
    );
  }

  private async executeOperation<T>(
    operation: AIOperationName,
    workspaceId: string,
    userId: string,
    allowEmpty: boolean,
    runner: (
      context: Awaited<ReturnType<CanvasContextService['extractContext']>>
    ) => Promise<{ data: T; model: string; attempts: number }>
  ): Promise<AIOperationResponse<T>> {
    const startedAt = Date.now();
    const context = await this.contextService.extractContext(workspaceId, { allowEmpty });

    try {
      const result = await runner(context);
      const durationMs = Date.now() - startedAt;

      // Privacy requirement: log structured request metadata only — never prompts, canvas contents, or API keys
      logger.info('AI canvas operation completed', {
        operation,
        workspaceId,
        userId,
        model: result.model,
        contextSource: context.source,
        nodeCount: context.stats.nodeCount,
        edgeCount: context.stats.edgeCount,
        attempts: result.attempts,
        durationMs,
      });

      return {
        operation,
        workspaceId,
        canvasRevision: context.revision,
        generatedAt: new Date().toISOString(),
        model: result.model,
        data: result.data,
        meta: {
          contextSource: context.source,
          nodeCount: context.stats.nodeCount,
          edgeCount: context.stats.edgeCount,
          durationMs,
          attempts: result.attempts,
        },
      };
    } catch (err) {
      logger.warn('AI canvas operation failed', {
        operation,
        workspaceId,
        userId,
        nodeCount: context.stats.nodeCount,
        edgeCount: context.stats.edgeCount,
        durationMs: Date.now() - startedAt,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }
}
