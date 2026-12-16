import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import { UnauthorizedError } from '../../utils/errors.js';
import type { SnapshotService } from './snapshot.service.js';
import type {
  CreateSnapshotInput,
  ListSnapshotsQuery,
  RestoreSnapshotInput,
} from './snapshot.validation.js';

export function createSnapshotController(snapshotService: SnapshotService) {
  function requireUserId(req: Request): string {
    if (!req.currentUser) {
      throw new UnauthorizedError('Authentication required');
    }
    return req.currentUser.id;
  }

  return {
    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const userId = requireUserId(req);
        const { name } = req.body as CreateSnapshotInput;
        const snapshot = await snapshotService.createSnapshot(req.params.id, userId, name);
        sendSuccess(res, 201, { snapshot }, 'Snapshot saved');
      } catch (err) {
        next(err);
      }
    },

    list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        requireUserId(req);
        const { limit } = req.query as unknown as ListSnapshotsQuery;
        const result = await snapshotService.listSnapshots(req.params.id, limit);
        sendSuccess(res, 200, result, 'Snapshots loaded');
      } catch (err) {
        next(err);
      }
    },

    getById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        requireUserId(req);
        const snapshot = await snapshotService.getSnapshotDetail(
          req.params.id,
          req.params.snapshotId
        );
        sendSuccess(res, 200, { snapshot }, 'Snapshot loaded');
      } catch (err) {
        next(err);
      }
    },

    restore: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const ownerId = requireUserId(req);
        const { expectedRevision } = req.body as RestoreSnapshotInput;
        const result = await snapshotService.restoreSnapshot(
          req.params.id,
          req.params.snapshotId,
          ownerId,
          expectedRevision
        );
        sendSuccess(res, 200, result, 'Snapshot restored to workspace canvas');
      } catch (err) {
        next(err);
      }
    },
  };
}
