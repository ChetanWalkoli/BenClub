import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import { UnauthorizedError } from '../../utils/errors.js';
import type { AIService } from './ai.service.js';
import type { OptionalPromptRequest, RequiredPromptRequest } from './ai.validation.js';

export function createAIController(aiService: AIService) {
  function requireUserId(req: Request): string {
    if (!req.currentUser) {
      throw new UnauthorizedError('Authentication required');
    }
    return req.currentUser.id;
  }

  return {
    summarize: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const { prompt } = req.body as OptionalPromptRequest;
        const result = await aiService.summarize(req.params.id, userId, prompt);
        sendSuccess(res, 200, result, 'Canvas summary generated');
      } catch (err) {
        next(err);
      }
    },

    roadmap: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const { prompt } = req.body as OptionalPromptRequest;
        const result = await aiService.generateRoadmap(req.params.id, userId, prompt);
        sendSuccess(res, 200, result, 'Development roadmap generated');
      } catch (err) {
        next(err);
      }
    },

    explainDiagram: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const { prompt } = req.body as OptionalPromptRequest;
        const result = await aiService.explainDiagram(req.params.id, userId, prompt);
        sendSuccess(res, 200, result, 'Diagram explanation generated');
      } catch (err) {
        next(err);
      }
    },

    generateCanvas: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const { prompt } = req.body as RequiredPromptRequest;
        const result = await aiService.generateCanvas(req.params.id, userId, prompt);
        sendSuccess(res, 200, result, 'Canvas proposal generated');
      } catch (err) {
        next(err);
      }
    },

    extractTasks: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const { prompt } = req.body as OptionalPromptRequest;
        const result = await aiService.extractTasks(req.params.id, userId, prompt);
        sendSuccess(res, 200, result, 'Implementation tasks extracted');
      } catch (err) {
        next(err);
      }
    },
  };
}
