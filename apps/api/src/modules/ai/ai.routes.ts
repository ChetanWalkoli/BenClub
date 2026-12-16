import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireWorkspaceRole } from '../../middleware/authorize.js';
import { csrfProtection } from '../../middleware/csrf.js';
import {
  aiRateLimiter,
  createAIRateLimiter,
  type CreateAIRateLimiterOptions,
} from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { createAIController } from './ai.controller.js';
import { AIService, type AIServiceOptions } from './ai.service.js';
import {
  buildOptionalPromptSchema,
  buildRequiredPromptSchema,
} from './ai.validation.js';

export interface CreateAIRouterOptions extends AIServiceOptions {
  rateLimitOptions?: CreateAIRateLimiterOptions;
  maxPromptLength?: number;
}

export function createAIRouter(options: CreateAIRouterOptions = {}): Router {
  const router = Router();
  const aiService = new AIService({
    contextService: options.contextService,
    provider: options.provider,
  });
  const controller = createAIController(aiService);
  const limiter = options.rateLimitOptions
    ? createAIRateLimiter(options.rateLimitOptions)
    : aiRateLimiter;

  const optionalPromptSchema = buildOptionalPromptSchema(options.maxPromptLength);
  const requiredPromptSchema = buildRequiredPromptSchema(options.maxPromptLength);
  const memberRoles: Array<'owner' | 'editor'> = ['owner', 'editor'];

  router.use(authenticate);

  router.post(
    '/workspaces/:id/summarize',
    csrfProtection,
    requireWorkspaceRole(memberRoles),
    limiter,
    validate(optionalPromptSchema),
    controller.summarize
  );

  router.post(
    '/workspaces/:id/roadmap',
    csrfProtection,
    requireWorkspaceRole(memberRoles),
    limiter,
    validate(optionalPromptSchema),
    controller.roadmap
  );

  router.post(
    '/workspaces/:id/explain-diagram',
    csrfProtection,
    requireWorkspaceRole(memberRoles),
    limiter,
    validate(optionalPromptSchema),
    controller.explainDiagram
  );

  router.post(
    '/workspaces/:id/generate-canvas',
    csrfProtection,
    requireWorkspaceRole(memberRoles),
    limiter,
    validate(requiredPromptSchema),
    controller.generateCanvas
  );

  router.post(
    '/workspaces/:id/extract-tasks',
    csrfProtection,
    requireWorkspaceRole(memberRoles),
    limiter,
    validate(optionalPromptSchema),
    controller.extractTasks
  );

  return router;
}
